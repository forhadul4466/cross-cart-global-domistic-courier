import { Cron } from 'croner';
import mongoose from 'mongoose';
import { logger } from '@infra/logger/logger.js';
import { metrics } from '@core/monitoring/metrics.js';
import { outboxService } from '@infra/outbox/outbox.service.js';
import { reconnectRedis, getRedis } from '@infra/cache/redis.js';
import { ReportingService } from '@modules/reporting/services/reporting.service.js';
import { SupportService } from '@modules/support/services/support.service.js';
import { isAutomationEnabled } from '@core/automation/index.js';
import { recordRun } from '@core/automation/runs.js';
import { runSlaMonitor } from '@modules/parcel/services/sla-monitor.service.js';
import { runPickupAutoAssignSweep } from '@modules/pickup/services/pickup.service.js';
import { pickupScheduleService } from '@modules/pickup/services/pickup-schedule.service.js';
import { runDeliveryAutoAssignSweep } from '@modules/delivery/services/delivery.service.js';
import { SettlementService } from '@modules/settlement/services/settlement.service.js';
import { runFeedbackRequestSweep } from '@modules/notification/services/feedback-request.service.js';
import { runStalePickupCancellationSweep } from '@modules/pickup/services/stale-pickup-cancel.service.js';
import { runCodDepositReminderSweep } from '@modules/cod/services/cod-reminder.service.js';
import { runHubTransferSweep } from '@modules/hub/services/hub-transfer-sweep.service.js';
import { lockerBookingService } from '@modules/locker/services/locker-booking.service.js';

const reportingService = new ReportingService();
const supportService = new SupportService();
const settlementService = new SettlementService();

const MAX_REDIS_BACKOFF_MS = 30 * 60 * 1000;

function databaseReady(): boolean {
  return mongoose.connection.readyState === 1;
}

/**
 * Background scheduler. Every job is idempotent and safe to run on multiple
 * instances (writes claim rows atomically before acting).
 *
 * Kept out of buildApp() on purpose: tests build the Fastify app without
 * starting timers, and a single `start()` owns the lifecycle in production.
 */
export class AppScheduler {
  private jobs: Cron[] = [];
  private running = false;
  private redisFailures = 0;
  private nextRedisAttempt = 0;

  start(): void {
    if (this.running) return;
    this.running = true;

    // Drain the transactional outbox frequently: event latency is the only
    // trade-off of at-least-once delivery.
    this.jobs.push(
      new Cron('*/10 * * * * *', { protect: true }, async () => {
        await this.guard('outbox', async () => {
          if (!databaseReady()) return;
          await outboxService.dispatchPending(50);
        });
      }),
    );

    // Scheduled (recurring) reports: claim rows whose nextRunAt has passed.
    this.jobs.push(
      new Cron('0 * * * * *', { protect: true }, async () => {
        await this.guard('scheduled-reports', async () => {
          if (!databaseReady()) return;
          if (!(await isAutomationEnabled('automation.dailyReports'))) return;
          const executed = await recordRun(
            { automation: 'reports.daily', triggeredBy: 'scheduler' },
            () => reportingService.runDueScheduledReports(),
          );
          if (executed > 0) logger.info({ executed }, 'Scheduled reports executed');
        });
      }),
    );

    // Persist SLA breaches so at-risk/breached dashboards stay accurate even
    // when nobody opens a ticket.
    this.jobs.push(
      new Cron('0 */5 * * * *', { protect: true }, async () => {
        await this.guard('sla-breach', async () => {
          if (!databaseReady()) return;
          const updated = await supportService.markSlaBreaches();
          if (updated > 0) logger.info({ updated }, 'Support SLA breaches persisted');
        });
      }),
    );

    // Recurring pickup schedules: create the normal pickup request when due.
    this.jobs.push(
      new Cron('*/5 * * * *', { protect: true }, async () => {
        await this.guard('automation-recurring-pickups', async () => {
          if (!databaseReady()) return;
          if (!(await isAutomationEnabled('automation.recurringPickups'))) return;
          const result = await recordRun(
            { automation: 'pickup.recurringSchedules', triggeredBy: 'scheduler' },
            () => pickupScheduleService.runDueSchedules(),
          );
          if (result.created > 0) {
            logger.info({ created: result.created }, 'Recurring pickup requests created');
          }
        });
      }),
    );

    // Pickup auto-assignment: zone + availability + workload aware. The
    // service performs its own enable check and records an automation run.
    this.jobs.push(
      new Cron('*/5 * * * *', { protect: true }, async () => {
        await this.guard('automation-pickup-assign', async () => {
          if (!databaseReady()) return;
          if (!(await isAutomationEnabled('automation.autoAssignPickupRiders'))) return;
          await runPickupAutoAssignSweep();
        });
      }),
    );

    // Delivery auto-assignment and reassignment of rejected / unaccepted tasks.
    this.jobs.push(
      new Cron('*/5 * * * *', { protect: true }, async () => {
        await this.guard('automation-delivery-assign', async () => {
          if (!databaseReady()) return;
          if (!(await isAutomationEnabled('automation.autoAssignDeliveryRiders'))) return;
          await runDeliveryAutoAssignSweep();
        });
      }),
    );

    // Locker reservations hold a compartment for 3 days at the origin and
    // 7 days at the destination. Release abandoned holdings so the locker
    // does not stay blocked.
    this.jobs.push(
      new Cron('*/5 * * * *', { protect: true }, async () => {
        await this.guard('locker-booking-expiry', async () => {
          if (!databaseReady()) return;
          const result = await lockerBookingService.expireDue();
          if (result.expired > 0) logger.info({ expired: result.expired }, 'Expired locker bookings released');
          const overdue = await lockerBookingService.expireStoredPickups();
          if (overdue.created > 0) logger.info({ created: overdue.created }, 'Overdue locker return tasks created');
        });
      }),
    );

    // SLA / aging sweep: overdue pickups, deliveries and parcels stuck at hubs.
    this.jobs.push(
      new Cron('*/15 * * * *', { protect: true }, async () => {
        await this.guard('automation-sla', async () => {
          if (!databaseReady()) return;
          if (!(await isAutomationEnabled('automation.slaMonitoring'))) return;
          await runSlaMonitor();
        });
      }),
    );

    // Automatic hub transfer manifests: group sorted parcels by destination.
    this.jobs.push(
      new Cron('*/10 * * * *', { protect: true }, async () => {
        await this.guard('automation-hub-transfers', async () => {
          if (!databaseReady()) return;
          if (!(await isAutomationEnabled('automation.autoCreateHubTransfers'))) return;
          const result = await runHubTransferSweep();
          if (result && !result.skipped && result.created > 0) {
            logger.info({ created: result.created, groups: result.groups }, 'Hub transfer manifests created');
          }
        });
      }),
    );

    // Delayed post-delivery feedback requests. The sweep is idempotent and
    // also backfills deliveries whose event was missed.
    this.jobs.push(
      new Cron('*/10 * * * *', { protect: true }, async () => {
        await this.guard('automation-feedback', async () => {
          if (!databaseReady()) return;
          if (!(await isAutomationEnabled('automation.customerFeedback'))) return;
          const result = await recordRun(
            { automation: 'feedback.requests', triggeredBy: 'scheduler' },
            () => runFeedbackRequestSweep(),
          );
          if (result.created > 0) logger.info({ created: result.created }, 'Feedback requests created');
        });
      }),
    );

    // Stale pickup auto-cancel: requests nobody claimed past the grace
    // window are cancelled and their parcels return to CREATED.
    this.jobs.push(
      new Cron('25 * * * *', { protect: true }, async () => {
        await this.guard('automation-stale-pickups', async () => {
          if (!databaseReady()) return;
          if (!(await isAutomationEnabled('automation.stalePickupCancellation'))) return;
          const result = await recordRun(
            { automation: 'pickup.staleCancel', triggeredBy: 'scheduler' },
            () => runStalePickupCancellationSweep(),
          );
          if (result.cancelled > 0) logger.info({ cancelled: result.cancelled }, 'Stale pickups auto-cancelled');
        });
      }),
    );

    // COD deposit reminders: riders holding collected cash past the grace
    // period get an in-app reminder (max one per rider per day).
    this.jobs.push(
      new Cron('40 * * * *', { protect: true }, async () => {
        await this.guard('automation-cod-reminders', async () => {
          if (!databaseReady()) return;
          if (!(await isAutomationEnabled('automation.codDepositReminders'))) return;
          const result = await recordRun(
            { automation: 'cod.depositReminders', triggeredBy: 'scheduler' },
            () => runCodDepositReminderSweep(),
          );
          if (result.reminded > 0) logger.info({ reminded: result.reminded }, 'COD deposit reminders sent');
        });
      }),
    );

    // Settlement cycle: runs daily. The configured cadence (DAILY/WEEKLY/
    // MONTHLY) decides which closed period is settled; overlapping periods are
    // skipped by the settlement service.
    this.jobs.push(
      new Cron('0 2 * * *', { protect: true }, async () => {
        await this.guard('automation-settlement', async () => {
          if (!databaseReady()) return;
          if (!(await isAutomationEnabled('automation.settlementCycles'))) return;
          await settlementService.runSettlementCycle({ id: 'scheduler', role: 'SYSTEM' });
        });
      }),
    );

    // Redis is optional: retry with exponential backoff instead of hammering
    // an unavailable endpoint every minute.
    this.jobs.push(
      new Cron('* * * * *', { protect: true }, async () => {
        if (getRedis().status === 'ready') {
          this.redisFailures = 0;
          this.nextRedisAttempt = 0;
          return;
        }
        if (Date.now() < this.nextRedisAttempt) return;

        const connected = await reconnectRedis();
        metrics.gauge('redis_connected', connected ? 1 : 0);
        if (connected) {
          this.redisFailures = 0;
          this.nextRedisAttempt = 0;
          return;
        }
        this.redisFailures += 1;
        const delay = Math.min(MAX_REDIS_BACKOFF_MS, 60_000 * Math.pow(2, Math.min(this.redisFailures - 1, 5)));
        this.nextRedisAttempt = Date.now() + delay;
        logger.warn({ nextAttemptInMs: delay }, 'Redis unavailable; next reconnect scheduled');
      }),
    );

    logger.info({ jobs: this.jobs.length }, 'Scheduler started');
  }

  async stop(): Promise<void> {
    if (!this.running) return;
    this.running = false;
    for (const job of this.jobs) {
      try {
        job.stop();
      } catch (error: any) {
        logger.warn({ error: error?.message }, 'Failed to stop scheduler job');
      }
    }
    this.jobs = [];
    // Best-effort final drain: events committed just before shutdown should
    // not wait for the next process boot.
    if (databaseReady()) {
      await outboxService.flush(100).catch(() => undefined);
    }
    logger.info('Scheduler stopped');
  }

  private async guard(name: string, run: () => Promise<void>): Promise<void> {
    const started = Date.now();
    try {
      await run();
      metrics.timing(`scheduler_${name}_duration_ms`, Date.now() - started);
    } catch (error: any) {
      metrics.increment('scheduler_job_failures_total', { job: name });
      logger.error({ job: name, error: error?.message }, 'Scheduler job failed');
    }
  }
}

export const scheduler = new AppScheduler();
