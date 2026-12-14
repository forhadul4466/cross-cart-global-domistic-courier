import mongoose from 'mongoose';
import { OutboxEvent } from '@dbmodels/models/index.js';
import { eventBus, DomainEvent } from '@infra/event-bus/event-bus.js';
import { logger } from '@infra/logger/logger.js';
import { metrics } from '@core/monitoring/metrics.js';

const MAX_ATTEMPTS = 10;
const LOCK_MS = 5 * 60 * 1000;

/**
 * Transactional outbox.
 *
 * Domain events are written in the same MongoDB transaction as the aggregate
 * change, then published by a background dispatcher. This removes the
 * "committed but never published" gap that a plain in-process EventEmitter has
 * when the process crashes between commit and publish.
 */
export class OutboxService {
  async enqueue(event: DomainEvent, session?: mongoose.ClientSession): Promise<void> {
    const doc = {
      eventName: event.eventName,
      aggregateId: String(event.aggregateId),
      aggregateType: event.aggregateType,
      payload: event.payload,
      correlationId: event.correlationId,
      causationId: event.causationId,
      occurredAt: event.occurredAt || new Date(),
      status: 'PENDING',
      attempts: 0,
      availableAt: new Date(),
    };

    if (session) {
      await OutboxEvent.create([doc], { session });
    } else {
      await OutboxEvent.create(doc);
    }
  }

  /**
   * Atomically claim and publish pending events. Safe to run from multiple
   * instances: only one dispatcher can claim a given row in a window.
   */
  async dispatchPending(limit = 50): Promise<number> {
    const now = new Date();
    let published = 0;

    for (let i = 0; i < limit; i++) {
      const claim = await OutboxEvent.findOneAndUpdate(
        {
          status: { $in: ['PENDING', 'PROCESSING'] },
          availableAt: { $lte: now },
        },
        {
          $set: { status: 'PROCESSING', availableAt: new Date(Date.now() + LOCK_MS) },
          $inc: { attempts: 1 },
        },
        { sort: { availableAt: 1 }, returnDocument: 'after' },
      ).lean();

      if (!claim) break;

      try {
        eventBus.publish({
          eventName: (claim as any).eventName,
          aggregateId: (claim as any).aggregateId,
          aggregateType: (claim as any).aggregateType,
          payload: (claim as any).payload || {},
          occurredAt: new Date((claim as any).occurredAt),
          correlationId: (claim as any).correlationId,
          causationId: (claim as any).causationId,
        });

        await OutboxEvent.findByIdAndUpdate((claim as any)._id, {
          $set: { status: 'PUBLISHED', publishedAt: new Date(), lastError: undefined },
        });
        published += 1;
        metrics.increment('outbox_events_published_total');
      } catch (error: any) {
        const attempts = Number((claim as any).attempts) || 1;
        const failed = attempts >= MAX_ATTEMPTS;
        const backoffMs = Math.min(60_000, 1000 * Math.pow(2, Math.min(attempts, 6)));
        await OutboxEvent.findByIdAndUpdate((claim as any)._id, {
          $set: {
            status: failed ? 'FAILED' : 'PENDING',
            availableAt: new Date(Date.now() + backoffMs),
            lastError: error?.message || String(error),
          },
        });
        metrics.increment('outbox_events_failed_total');
        logger.warn(
          { event: (claim as any).eventName, attempts, failed, error: error?.message },
          'Outbox event dispatch failed',
        );
      }
    }

    return published;
  }

  /** Publish immediately after commit without waiting for the scheduler tick. */
  async flush(limit = 20): Promise<void> {
    try {
      await this.dispatchPending(limit);
    } catch (error: any) {
      logger.warn({ error: error?.message }, 'Outbox flush failed; scheduler will retry');
    }
  }

  async stats() {
    const rows = await OutboxEvent.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]);
    return Object.fromEntries(rows.map((r: any) => [r._id, r.count]));
  }
}

export const outboxService = new OutboxService();
