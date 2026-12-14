import { eventBus, DomainEvent } from '@infra/event-bus/event-bus.js';
import { Webhook, WebhookDelivery, Parcel } from '@dbmodels/models/index.js';
import { enqueue, QueueName } from '@infra/queue/job-queue.js';
import { logger } from '@infra/logger/logger.js';
import { isAutomationEnabled } from '@core/automation/index.js';

const WEBHOOK_EVENTS = new Set([
  // canonical spec event names
  'shipment.created',
  'shipment.picked_up',
  'shipment.in_transit',
  'shipment.out_for_delivery',
  'shipment.delivered',
  'shipment.failed',
  'shipment.returned',
  // legacy aliases
  'parcel.created',
  'parcel.cancelled',
  'parcel.pickedup',
  'parcel.dispatched',
  'parcel.out_for_delivery',
  'parcel.failed_delivery',
  'parcel.delivered',
  'parcel.returned',
  'return.processed',
  'payment.completed',
]);

/** Map legacy parcel.* events to canonical shipment.* webhook event names. */
const EVENT_ALIASES: Record<string, string> = {
  'parcel.created': 'shipment.created',
  'parcel.pickedup': 'shipment.picked_up',
  'parcel.dispatched': 'shipment.in_transit',
  'parcel.out_for_delivery': 'shipment.out_for_delivery',
  'parcel.failed_delivery': 'shipment.failed',
  'parcel.delivered': 'shipment.delivered',
  'parcel.returned': 'shipment.returned',
  'parcel.cancelled': 'shipment.cancelled',
};

/** Canonicalize a (possibly legacy) event name for webhook delivery. */
export function resolveCanonicalEvent(eventName: string): string {
  return EVENT_ALIASES[eventName] || eventName;
}

/**
 * Subscriptions may reference either the canonical or the legacy name —
 * match both so aliasing never silently drops deliveries.
 */
export function webhookEventMatchFilter(eventName: string): { $in: string[] } {
  const canonical = resolveCanonicalEvent(eventName);
  return { $in: canonical === eventName ? [eventName] : [eventName, canonical] };
}

export function initWebhookDispatcher(): void {
  eventBus.subscribeAll(async (event: DomainEvent) => {
    if (!WEBHOOK_EVENTS.has(event.eventName)) return;

    try {
      // Merchant webhook automation can be paused by an administrator.
      if (!(await isAutomationEnabled('automation.webhooks'))) return;

      const canonical = resolveCanonicalEvent(event.eventName);
      const payload = event.payload as any;
      let merchantId = payload?.merchantId || payload?.merchant?.id;

      // Cross-merchant leak guard: when the payload carries no merchantId the
      // filter used to omit the field entirely — matching EVERY merchant's
      // webhooks. Resolve the owning merchant from the parcel instead, and
      // when it cannot be resolved, do not deliver at all.
      if (!merchantId) {
        const parcelId = payload?.parcelId
          ?? (event.aggregateType === 'parcel' ? event.aggregateId : undefined);
        merchantId = parcelId
          ? (await Parcel.findById(parcelId).select('merchantId').lean() as any)?.merchantId
          : undefined;
      }
      if (!merchantId) return;

      const filter: Record<string, any> = {
        isActive: true,
        events: webhookEventMatchFilter(event.eventName),
        merchantId,
      };

      const webhooks = await Webhook.find(filter).lean();
      if (!webhooks.length) return;

      for (const webhook of webhooks) {
        const delivery = await WebhookDelivery.create({
          webhookId: webhook._id,
          event: canonical,
          payload: {
            event: canonical,
            occurredAt: event.occurredAt,
            aggregateType: event.aggregateType,
            aggregateId: event.aggregateId,
            data: event.payload,
          },
          status: 'PENDING',
          attempt: 0,
        });

        await enqueue(QueueName.WEBHOOK_DELIVERY, { deliveryId: (delivery as any)._id });
      }
    } catch (error: any) {
      logger.error({ event: event.eventName, error: error.message }, 'Webhook dispatcher failed');
    }
  });

  logger.info('Webhook dispatcher initialized');
}
