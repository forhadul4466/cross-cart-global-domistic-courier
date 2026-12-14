/**
 * Stale pickup auto-cancellation.
 *
 * PENDING pickup requests nobody claimed (or auto-assignment could not find a
 * rider for) keep their parcels stuck in PICKUP_REQUESTED. This sweep cancels
 * requests older than the configured window: the pickup becomes CANCELLED and
 * the parcels return to CREATED so the merchant can schedule a new pickup.
 */
import { PickupRequest } from '@dbmodels/models/index.js';
import { getAutomationNumber, isAutomationEnabled } from '@core/automation/index.js';
import { logger } from '@infra/logger/logger.js';
import { PickupService } from './pickup.service.js';

/** Cap per run so a large backlog cannot stall the sweep. */
const MAX_PER_RUN = 100;

export interface StalePickupResult {
  cancelled: number;
  alreadyCancelled: number;
  failed: number;
}

const SYSTEM_ACTOR = { id: 'system', role: 'SYSTEM' } as any;

export async function runStalePickupCancellationSweep(): Promise<StalePickupResult> {
  if (!(await isAutomationEnabled('automation.stalePickupCancellation'))) {
    return { cancelled: 0, alreadyCancelled: 0, failed: 0 };
  }

  const afterHours = Math.max(1, await getAutomationNumber('automation.stalePickupCancelAfterHours'));
  const cutoff = new Date(Date.now() - afterHours * 3_600_000);

  const stale = await PickupRequest.find({ status: 'PENDING', createdAt: { $lt: cutoff } })
    .select('_id requestNumber merchantId customerId source totalParcels')
    .sort({ createdAt: 1 })
    .limit(MAX_PER_RUN)
    .lean();

  if (stale.length === 0) return { cancelled: 0, alreadyCancelled: 0, failed: 0 };

  const service = new PickupService();
  let cancelled = 0;
  let alreadyCancelled = 0;
  let failed = 0;

  for (const pickup of stale as any[]) {
    try {
      // Reuses the exact manual-cancel path: parcels detach back to CREATED,
      // active assignments are cancelled, all inside one transaction. The
      // AUTO_STALE reason flows into the merchant/customer notification.
      const result = await service.cancel(String(pickup._id), SYSTEM_ACTOR, { reason: 'AUTO_STALE' });
      if (result?.alreadyCancelled) {
        alreadyCancelled += 1;
        continue;
      }
      cancelled += 1;
    } catch (error: any) {
      failed += 1;
      logger.warn(
        { pickupId: String(pickup._id), error: error?.message },
        'Stale pickup cancellation failed',
      );
    }
  }

  if (cancelled > 0) {
    logger.info({ cancelled, alreadyCancelled, failed }, 'Stale pickups auto-cancelled');
  }
  return { cancelled, alreadyCancelled, failed };
}
