import {
  DeliveryAssignment,
  OperationException,
  Parcel,
  PickupRequest,
  Settlement,
} from '@dbmodels/models/index.js';
import { ParcelStatus } from '@core/types/index.js';

const ACTIVE_PARCEL_STATUSES = Object.values(ParcelStatus).filter(
  (status) => ![ParcelStatus.DELIVERED, ParcelStatus.RETURNED, ParcelStatus.CANCELLED].includes(status as ParcelStatus),
);

function dhakaDayRange(now = new Date()): { date: string; start: Date; end: Date } {
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const start = new Date(`${date}T00:00:00+06:00`);
  const end = new Date(start.getTime() + 86_400_000);
  return { date, start, end };
}

export class OpsService {
  async today() {
    const { date, start, end } = dhakaDayRange();
    const now = new Date();
    const inRange = { $gte: start, $lt: end };

    const [
      bookingsToday,
      pickedUpToday,
      deliveredToday,
      failedToday,
      outForDelivery,
      pendingPickups,
      rtoOpen,
      slaBreached,
      exceptionsOpen,
      codAgg,
      pendingSettlements,
      recentExceptions,
      failedDeliveries,
      overdueParcels,
      pendingSettlementRows,
    ] = await Promise.all([
      Parcel.countDocuments({ createdAt: inRange }),
      Parcel.countDocuments({ pickedUpAt: inRange }),
      Parcel.countDocuments({ deliveredAt: inRange }),
      DeliveryAssignment.countDocuments({ status: 'FAILED', updatedAt: inRange }),
      DeliveryAssignment.countDocuments({ status: { $in: ['ASSIGNED', 'IN_TRANSIT'] } }),
      PickupRequest.countDocuments({
        status: { $nin: ['COMPLETED', 'CANCELLED', 'REJECTED'] },
        pickupDate: { $lte: end },
      }),
      Parcel.countDocuments({ status: { $in: [ParcelStatus.RETURN_REQUESTED, ParcelStatus.RETURN_IN_TRANSIT] } }),
      Parcel.countDocuments({ slaBreached: true, status: { $in: ACTIVE_PARCEL_STATUSES } }),
      OperationException.countDocuments({ status: { $in: ['OPEN', 'ASSIGNED'] } }),
      Parcel.aggregate([
        {
          $group: {
            _id: null,
            collectedToday: {
              $sum: {
                $cond: [
                  { $and: [{ $gte: ['$codCollectedAt', start] }, { $lt: ['$codCollectedAt', end] }] },
                  { $ifNull: ['$codCollection', '$codAmount'] },
                  0,
                ],
              },
            },
            pendingDeposit: {
              $sum: {
                $cond: [
                  { $in: ['$codStatus', ['COLLECTED', 'DEPOSIT_PENDING']] },
                  { $ifNull: ['$codCollection', '$codAmount'] },
                  0,
                ],
              },
            },
          },
        },
      ]),
      Settlement.aggregate([
        { $match: { status: { $in: ['PENDING', 'APPROVED', 'PROCESSING'] } } },
        { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$netAmount' } } },
      ]),
      OperationException.find({ status: { $in: ['OPEN', 'ASSIGNED'] } })
        .sort({ createdAt: -1 })
        .limit(5)
        .select('type severity description status parcelId hubId createdAt')
        .populate('parcelId', 'trackingNumber')
        .lean(),
      DeliveryAssignment.find({ status: 'FAILED', updatedAt: inRange })
        .sort({ updatedAt: -1 })
        .limit(5)
        .select('parcelId riderId failReason deliveryAttempts updatedAt')
        .populate('parcelId', 'trackingNumber recipientName')
        .populate('riderId', 'name phone')
        .lean(),
      Parcel.find({
        status: { $in: ACTIVE_PARCEL_STATUSES },
        $or: [{ slaDeliveryDueAt: { $lt: now } }, { slaPickupDueAt: { $lt: now } }],
      })
        .sort({ slaDeliveryDueAt: 1, slaPickupDueAt: 1 })
        .limit(5)
        .select('trackingNumber status recipientName currentHubId slaPickupDueAt slaDeliveryDueAt')
        .lean(),
      Settlement.find({ status: { $in: ['PENDING', 'APPROVED', 'PROCESSING'] } })
        .sort({ createdAt: 1 })
        .limit(5)
        .select('settlementNumber merchantId netAmount status periodStart periodEnd')
        .populate('merchantId', 'companyName')
        .lean(),
    ]);

    const cod = (codAgg as any[])[0] || {};
    const settlement = (pendingSettlements as any[])[0] || {};

    return {
      date,
      generatedAt: now.toISOString(),
      metrics: {
        bookingsToday,
        pickedUpToday,
        deliveredToday,
        failedToday,
        outForDelivery,
        pendingPickups,
        rtoOpen,
        slaBreached,
        exceptionsOpen,
        codCollectedToday: Number(cod.collectedToday || 0),
        codPendingDeposit: Number(cod.pendingDeposit || 0),
        pendingSettlements: Number(settlement.count || 0),
        pendingSettlementAmount: Number(settlement.amount || 0),
      },
      lists: {
        recentExceptions: (recentExceptions as any[]).map((e) => ({
          id: String(e._id),
          type: e.type,
          severity: e.severity,
          description: e.description,
          status: e.status,
          trackingNumber: e.parcelId?.trackingNumber ?? null,
          createdAt: e.createdAt,
        })),
        failedDeliveries: (failedDeliveries as any[]).map((d) => ({
          id: String(d._id),
          trackingNumber: d.parcelId?.trackingNumber ?? null,
          recipientName: d.parcelId?.recipientName ?? null,
          riderName: d.riderId?.name ?? null,
          reason: d.failReason ?? 'UNSPECIFIED',
          attempts: d.deliveryAttempts ?? 0,
          at: d.updatedAt,
        })),
        overdueParcels: (overdueParcels as any[]).map((p) => ({
          id: String(p._id),
          trackingNumber: p.trackingNumber,
          status: p.status,
          recipientName: p.recipientName,
          pickupDueAt: p.slaPickupDueAt ?? null,
          deliveryDueAt: p.slaDeliveryDueAt ?? null,
        })),
        pendingSettlements: (pendingSettlementRows as any[]).map((s) => ({
          id: String(s._id),
          settlementNumber: s.settlementNumber,
          merchantName: s.merchantId?.companyName ?? null,
          netAmount: Number(s.netAmount || 0),
          status: s.status,
          periodStart: s.periodStart,
          periodEnd: s.periodEnd,
        })),
      },
    };
  }
}

export const opsService = new OpsService();
