/**
 * SLA monitor — periodic sweep for SLA breaches and aging shipments.
 *
 * Designed to be called by the scheduler every 15 minutes. The whole run is
 * recorded through `recordRun({ automation: 'sla.monitor' })`, gated by the
 * `automation.slaMonitoring` SystemConfig key, and raises exceptions through
 * the exceptions module (which dedupes repeated findings per parcel).
 */
import { Parcel, TrackingEvent } from '@dbmodels/models/index.js';
import { ParcelStatus } from '@core/types/index.js';
import { getAutomationNumber, isAutomationEnabled } from '@core/automation/index.js';
import { recordRun } from '@core/automation/runs.js';
import { eventBus } from '@core/infrastructure/event-bus/event-bus.js';
import { exceptionService } from '@modules/exceptions/services/exception.service.js';

const HOUR_MS = 3600_000;
/** Cap per phase per run so a large backlog cannot stall the sweep. */
const MAX_PER_RUN = 200;

type Severity = 'LOW' | 'MEDIUM' | 'HIGH';

/** exceptions module exposes recordException on the shared service instance. */
const recordException = exceptionService.recordException.bind(exceptionService);

export interface SlaMonitorSummary {
  overduePickups: number;
  overdueDeliveries: number;
  overdueDispatch: number;
  overdueReturns: number;
  stuckAtHub: number;
  aging: number;
  newExceptions: number;
}

/**
 * Run one SLA monitoring sweep. Returns `{ skipped: true }` when the
 * automation is disabled, otherwise a summary of findings.
 */
export async function runSlaMonitor(): Promise<SlaMonitorSummary | { skipped: true }> {
  return recordRun({ automation: 'sla.monitor' }, async () => {
    const enabled = await isAutomationEnabled('automation.slaMonitoring');
    if (!enabled) return { skipped: true };

    const now = new Date();
    const [pickupHours, deliveryHours, hubStuckHours, agingWarnHours, dispatchHours, returnHours] = await Promise.all([
      getAutomationNumber('sla.pickupHours'),
      getAutomationNumber('sla.deliveryHours'),
      getAutomationNumber('sla.hubStuckHours'),
      getAutomationNumber('sla.agingWarnHours'),
      getAutomationNumber('sla.dispatchHours'),
      getAutomationNumber('sla.returnHours'),
    ]);

    let newExceptions = 0;
    /** Parcels whose slaBreached flag must be flipped (event sample uses these). */
    const breached: { id: string; trackingNumber: string }[] = [];

    const raise = async (input: {
      severity: Severity;
      description: string;
      parcelId: string;
      merchantId?: string;
      hubId?: string;
      details?: any;
    }): Promise<void> => {
      try {
        const doc = await recordException({
          type: 'DELAYED_SHIPMENT',
          severity: input.severity,
          description: input.description,
          parcelId: input.parcelId,
          hubId: input.hubId,
          merchantId: input.merchantId,
          details: input.details,
          detectedBy: 'sla.monitor',
        });
        if (doc) newExceptions++;
      } catch {
        // One failing exception must not abort the whole sweep.
      }
    };

    const hoursOverdue = (since: Date | undefined): number => {
      if (!since) return 0;
      return Math.max(0, Math.floor((now.getTime() - new Date(since).getTime()) / HOUR_MS));
    };

    // --- Overdue pickups -------------------------------------------------
    const overduePickupParcels = (await Parcel.find({
      slaPickupDueAt: { $lt: now },
      status: { $in: [ParcelStatus.CREATED, ParcelStatus.PICKUP_REQUESTED] },
    }).select('_id trackingNumber merchantId slaPickupDueAt slaBreached')
      .sort({ slaPickupDueAt: 1 })
      .limit(MAX_PER_RUN)
      .lean()) as any[];

    for (const p of overduePickupParcels) {
      const overdueHours = hoursOverdue(p.slaPickupDueAt);
      await raise({
        severity: overdueHours > pickupHours ? 'HIGH' : 'MEDIUM',
        description: `Pickup overdue by ${overdueHours}h`,
        parcelId: String(p._id),
        merchantId: p.merchantId ? String(p.merchantId) : undefined,
        details: { phase: 'PICKUP', dueAt: p.slaPickupDueAt, overdueHours },
      });
      if (!p.slaBreached) breached.push({ id: String(p._id), trackingNumber: p.trackingNumber });
    }

    // --- Overdue deliveries ----------------------------------------------
    const overdueDeliveryParcels = (await Parcel.find({
      slaDeliveryDueAt: { $lt: now },
      status: {
        $nin: [
          ParcelStatus.DELIVERED,
          ParcelStatus.RETURNED,
          ParcelStatus.CANCELLED,
          ParcelStatus.RETURN_REQUESTED,
        ],
      },
    }).select('_id trackingNumber merchantId slaDeliveryDueAt slaBreached')
      .sort({ slaDeliveryDueAt: 1 })
      .limit(MAX_PER_RUN)
      .lean()) as any[];

    for (const p of overdueDeliveryParcels) {
      const overdueHours = hoursOverdue(p.slaDeliveryDueAt);
      await raise({
        severity: overdueHours > deliveryHours ? 'HIGH' : 'MEDIUM',
        description: `Delivery overdue by ${overdueHours}h`,
        parcelId: String(p._id),
        merchantId: p.merchantId ? String(p.merchantId) : undefined,
        details: { phase: 'DELIVERY', dueAt: p.slaDeliveryDueAt, overdueHours },
      });
      if (!p.slaBreached) breached.push({ id: String(p._id), trackingNumber: p.trackingNumber });
    }

    // --- Stuck at hub ------------------------------------------------------
    const hubStuckCutoff = new Date(now.getTime() - Math.max(0, hubStuckHours) * HOUR_MS);
    const stuckParcels = (await Parcel.find({
      currentHubId: { $nin: [null, ''] },
      status: { $in: [ParcelStatus.ARRIVED_HUB, ParcelStatus.SORTED] },
      updatedAt: { $lt: hubStuckCutoff },
    }).select('_id trackingNumber merchantId currentHubId updatedAt')
      .sort({ updatedAt: 1 })
      .limit(MAX_PER_RUN)
      .lean()) as any[];

    for (const p of stuckParcels) {
      const stuckHours = hoursOverdue(p.updatedAt);
      await raise({
        severity: stuckHours > 2 * hubStuckHours ? 'HIGH' : 'MEDIUM',
        description: `Parcels stuck at hub for ${stuckHours}h`,
        parcelId: String(p._id),
        merchantId: p.merchantId ? String(p.merchantId) : undefined,
        hubId: p.currentHubId ? String(p.currentHubId) : undefined,
        details: { phase: 'HUB_STUCK', since: p.updatedAt, stuckHours },
      });
      if (!p.slaBreached) breached.push({ id: String(p._id), trackingNumber: p.trackingNumber });
    }

    // --- Dispatch deadline -------------------------------------------------
    const dispatchCutoff = new Date(now.getTime() - Math.max(0, dispatchHours) * HOUR_MS);
    const overdueDispatchParcels = (await Parcel.find({
      status: ParcelStatus.SORTED,
      currentHubId: { $nin: [null, ''] },
      updatedAt: { $lt: dispatchCutoff },
    }).select('_id trackingNumber merchantId currentHubId updatedAt')
      .sort({ updatedAt: 1 })
      .limit(MAX_PER_RUN)
      .lean()) as any[];

    for (const p of overdueDispatchParcels) {
      const overdueHours = hoursOverdue(p.updatedAt);
      await raise({
        severity: overdueHours > 2 * Math.max(1, dispatchHours) ? 'HIGH' : 'MEDIUM',
        description: `Sorted parcel not dispatched for ${overdueHours}h`,
        parcelId: String(p._id),
        merchantId: p.merchantId ? String(p.merchantId) : undefined,
        hubId: p.currentHubId ? String(p.currentHubId) : undefined,
        details: { phase: 'DISPATCH', since: p.updatedAt, overdueHours },
      });
      if (!p.slaBreached) breached.push({ id: String(p._id), trackingNumber: p.trackingNumber });
    }

    // --- Return deadline ---------------------------------------------------
    const returnCutoff = new Date(now.getTime() - Math.max(0, returnHours) * HOUR_MS);
    const overdueReturns = (await Parcel.find({
      status: { $in: [ParcelStatus.RETURN_REQUESTED, ParcelStatus.RETURN_IN_TRANSIT] },
      updatedAt: { $lt: returnCutoff },
    }).select('_id trackingNumber merchantId status updatedAt')
      .sort({ updatedAt: 1 })
      .limit(MAX_PER_RUN)
      .lean()) as any[];

    for (const p of overdueReturns) {
      const overdueHours = hoursOverdue(p.updatedAt);
      await raise({
        severity: overdueHours > 2 * Math.max(1, returnHours) ? 'HIGH' : 'MEDIUM',
        description: `Return workflow overdue by ${overdueHours}h (${p.status})`,
        parcelId: String(p._id),
        merchantId: p.merchantId ? String(p.merchantId) : undefined,
        details: { phase: 'RETURN', since: p.updatedAt, overdueHours, status: p.status },
      });
      if (!p.slaBreached) breached.push({ id: String(p._id), trackingNumber: p.trackingNumber });
    }

    // --- Aging in-transit alerts ------------------------------------------
    const agingCutoff = new Date(now.getTime() - Math.max(0, agingWarnHours) * HOUR_MS);
    const agingParcels = (await Parcel.find({
      status: { $in: [ParcelStatus.PICKED_UP, ParcelStatus.DISPATCHED, ParcelStatus.IN_TRANSIT] },
      updatedAt: { $lt: agingCutoff },
    }).select('_id trackingNumber merchantId status updatedAt')
      .sort({ updatedAt: 1 })
      .limit(MAX_PER_RUN)
      .lean()) as any[];

    let aging = 0;
    for (const p of agingParcels) {
      // No tracking event of any kind within the warning window.
      const recentEvent = await TrackingEvent.findOne({
        parcelId: String(p._id),
        createdAt: { $gte: agingCutoff },
      }).select('_id').lean();
      if (recentEvent) continue;

      const agingHours = hoursOverdue(p.updatedAt);
      aging++;
      await raise({
        severity: agingHours > 2 * Math.max(1, agingWarnHours) ? 'MEDIUM' : 'LOW',
        description: `No progress for ${agingHours}h (${p.status})`,
        parcelId: String(p._id),
        merchantId: p.merchantId ? String(p.merchantId) : undefined,
        details: { phase: 'AGING', lastUpdateAt: p.updatedAt, agingHours },
      });
    }

    // --- Breach flag + event ------------------------------------------------
    if (breached.length > 0) {
      await Parcel.updateMany(
        { _id: { $in: breached.map((b) => b.id) }, slaBreached: { $ne: true } },
        { $set: { slaBreached: true } },
      );

      eventBus.publish({
        eventName: 'sla.breached',
        aggregateId: 'sla-monitor',
        aggregateType: 'sla',
        payload: {
          count: breached.length,
          sample: breached.slice(0, 10),
        },
        occurredAt: now,
      });
    }

    return {
      overduePickups: overduePickupParcels.length,
      overdueDeliveries: overdueDeliveryParcels.length,
      overdueDispatch: overdueDispatchParcels.length,
      overdueReturns: overdueReturns.length,
      stuckAtHub: stuckParcels.length,
      aging,
      newExceptions,
    };
  });
}
