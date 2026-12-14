import { Parcel, TrackingEvent, ScanHistory, Merchant, AuditLog, DeliveryAssignment, Rider, RiderDeposit, ReturnRequest, OperationException, User } from '@dbmodels/models/index.js';
import { getRedis } from '@infra/cache/redis.js';
import { NotFoundError } from '@core/errors/index.js';
import { ParcelStatus } from '@core/types/index.js';

export class TrackingService {
  async getTrackingByNumber(trackingNumber: string) {
    const cacheKey = `tracking:${trackingNumber}`;

    const cached = await getRedis().get(cacheKey);
    if (cached) {
      return JSON.parse(cached);
    }

    const parcel = await Parcel.findOne({ trackingNumber })
      .select('trackingNumber status senderName recipientName recipientCity recipientDistrict weight packageType codAmount priority expectedDelivery createdAt deliveredAt deliveryCharge totalCharge merchantId senderLatitude senderLongitude recipientLatitude recipientLongitude deliveryPhoto deliveryLocation deliveryLatitude deliveryLongitude receivedBy')
      .lean();

    if (!parcel) throw new NotFoundError('Tracking number not found');

    const [trackingEvents, merchant] = await Promise.all([
      TrackingEvent.find({ parcelId: (parcel as any)._id })
        .select('status location note createdAt')
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
      Merchant.findById((parcel as any).merchantId).select('companyName').lean(),
    ]);

    // Live rider location for the customer-facing map. Only active delivery
    // statuses expose it, and coordinates are rounded to ~100 m so the exact
    // drop-off address is never leaked.
    let riderLocation: { latitude: number; longitude: number; updatedAt?: Date } | null = null;
    let riderName: string | null = null;
    let deliveryProof: Record<string, any> | null = null;
    const activeDelivery = [ParcelStatus.OUT_FOR_DELIVERY, ParcelStatus.RIDER_ASSIGNED, ParcelStatus.IN_TRANSIT].includes(
      (parcel as any).status,
    );
    if (activeDelivery || (parcel as any).status === ParcelStatus.DELIVERED) {
      const assignment = await DeliveryAssignment.findOne({
        parcelId: (parcel as any)._id,
        ...(activeDelivery ? { status: { $in: ['ASSIGNED', 'IN_TRANSIT'] } } : {}),
      })
        .sort({ createdAt: -1 })
        .select('riderId status deliveryPhoto deliveryLatitude deliveryLongitude deliveryLocation deliveredAt signature')
        .lean();
      if ((assignment as any)?.riderId) {
        const rider = await Rider.findById((assignment as any).riderId)
          .select('currentLatitude currentLongitude lastLocationUpdate')
          .lean();
        const riderUser = rider
          ? await User.findById((rider as any).userId).select('fullName').lean()
          : null;
        riderName = (riderUser as any)?.fullName ?? null;
        const lat = Number((rider as any)?.currentLatitude);
        const lng = Number((rider as any)?.currentLongitude);
        if (activeDelivery && Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
          riderLocation = {
            latitude: Math.round(lat * 1000) / 1000,
            longitude: Math.round(lng * 1000) / 1000,
            updatedAt: (rider as any)?.lastLocationUpdate,
          };
        }
      }

      if ((parcel as any).status === ParcelStatus.DELIVERED) {
        const proofLat = Number((assignment as any)?.deliveryLatitude ?? (parcel as any).deliveryLatitude);
        const proofLng = Number((assignment as any)?.deliveryLongitude ?? (parcel as any).deliveryLongitude);
        deliveryProof = {
          photo: (assignment as any)?.deliveryPhoto || (parcel as any).deliveryPhoto || null,
          location: (assignment as any)?.deliveryLocation || (parcel as any).deliveryLocation || null,
          latitude: Number.isFinite(proofLat) && proofLat !== 0 ? Math.round(proofLat * 1000) / 1000 : null,
          longitude: Number.isFinite(proofLng) && proofLng !== 0 ? Math.round(proofLng * 1000) / 1000 : null,
          deliveredAt: (assignment as any)?.deliveredAt || (parcel as any).deliveredAt || null,
          receivedBy: (parcel as any).receivedBy || null,
        };
      }
    }

    // Public tracking is unauthenticated: never leak phone numbers, full
    // addresses, OTPs or proof-of-delivery artefacts. The recipient's name is
    // masked to first name + initial.
    const recipientName = String((parcel as any).recipientName || '');
    const maskedRecipient = recipientName
      ? recipientName.trim().split(/\s+/).map((part, index, all) => (index === all.length - 1 && all.length > 1 ? `${part.charAt(0)}.` : part)).join(' ')
      : undefined;

    const result = {
      id: (parcel as any)._id,
      trackingNumber: (parcel as any).trackingNumber,
      status: (parcel as any).status,
      currentStatus: (parcel as any).status,
      recipientName: maskedRecipient,
      recipientCity: (parcel as any).recipientCity,
      recipientDistrict: (parcel as any).recipientDistrict,
      pickupLocation:
        Number.isFinite(Number((parcel as any).senderLatitude)) &&
        Number.isFinite(Number((parcel as any).senderLongitude)) &&
        (Number((parcel as any).senderLatitude) !== 0 || Number((parcel as any).senderLongitude) !== 0)
          ? {
              latitude: Math.round(Number((parcel as any).senderLatitude) * 1000) / 1000,
              longitude: Math.round(Number((parcel as any).senderLongitude) * 1000) / 1000,
              city: null,
              district: null,
            }
          : null,
      dropoffLocation:
        Number.isFinite(Number((parcel as any).recipientLatitude)) &&
        Number.isFinite(Number((parcel as any).recipientLongitude)) &&
        (Number((parcel as any).recipientLatitude) !== 0 || Number((parcel as any).recipientLongitude) !== 0)
          ? {
              latitude: Math.round(Number((parcel as any).recipientLatitude) * 1000) / 1000,
              longitude: Math.round(Number((parcel as any).recipientLongitude) * 1000) / 1000,
              city: (parcel as any).recipientCity ?? null,
              district: (parcel as any).recipientDistrict ?? null,
            }
          : null,
      weight: (parcel as any).weight,
      packageType: (parcel as any).packageType,
      codAmount: (parcel as any).codAmount,
      priority: (parcel as any).priority,
      expectedDelivery: (parcel as any).expectedDelivery,
      createdAt: (parcel as any).createdAt,
      deliveredAt: (parcel as any).deliveredAt,
      deliveryCharge: (parcel as any).deliveryCharge,
      totalCharge: (parcel as any).totalCharge,
      trackingEvents: trackingEvents.map((e: any) => ({
        id: e._id,
        status: e.status,
        label: this.getStatusLabel(e.status as ParcelStatus),
        location: e.location,
        note: e.note,
        description: e.note || this.getStatusLabel(e.status as ParcelStatus),
        createdAt: e.createdAt,
      })),
      merchant: merchant ? { companyName: (merchant as any).companyName } : null,
      riderName,
      riderLocation,
      deliveryProof,
      trackingUrl: `https://track.crosscart.com.bd/${trackingNumber}`,
      lastUpdate: (trackingEvents[0] as any)?.createdAt || (parcel as any).createdAt,
    };

    await getRedis().setex(cacheKey, riderLocation ? 30 : 60, JSON.stringify(result));

    return result;
  }

  async getTimeline(trackingNumber: string) {
    const parcel = await Parcel.findOne({ trackingNumber }).select('_id').lean();
    if (!parcel) throw new NotFoundError('Tracking number not found');

    const events = await TrackingEvent.find({ parcelId: (parcel as any)._id })
      .sort({ createdAt: 1 })
      .select('status location note createdAt')
      .lean();

    return events.map((e: any) => ({
      ...e,
      id: e._id,
      icon: this.getStatusIcon(e.status as ParcelStatus),
      label: this.getStatusLabel(e.status as ParcelStatus),
    }));
  }

  async getScanHistory(parcelId: string) {
    const data = await ScanHistory.find({ parcelId }).sort({ createdAt: -1 }).lean();
    return data.map((d: any) => ({ ...d, id: d._id }));
  }

  async getActivity(parcelId: string) {
    const [events, audits, assignments, deposits, returns, exceptions] = await Promise.all([
      TrackingEvent.find({ parcelId })
        .select('status location note createdBy createdAt')
        .sort({ createdAt: 1 })
        .lean(),
      AuditLog.find({ resourceType: 'parcel', resourceId: parcelId })
        .select('action actorId actorRole details createdAt')
        .sort({ createdAt: 1 })
        .lean(),
      DeliveryAssignment.find({ parcelId })
        .select('riderId status failReason deliveryAttempts createdAt acceptedAt startedAt deliveredAt deliveryLocation deliveryLatitude deliveryLongitude deliveryPhoto signature otpVerified')
        .lean(),
      RiderDeposit.find({ parcelIds: parcelId })
        .select('depositNumber amount status createdAt verifiedAt')
        .lean(),
      ReturnRequest.find({ parcelId })
        .select('reason status returnCharge createdAt returnedAt')
        .lean(),
      OperationException.find({ parcelId })
        .select('type severity description status createdAt resolvedAt')
        .lean(),
    ]);

    const items: any[] = [];

    for (const e of events as any[]) {
      items.push({
        type: 'tracking',
        id: e._id,
        status: e.status,
        label: this.getStatusLabel(e.status as ParcelStatus),
        icon: this.getStatusIcon(e.status as ParcelStatus),
        description: e.note || this.getStatusLabel(e.status as ParcelStatus),
        location: e.location,
        createdAt: e.createdAt,
      });
    }

    for (const a of audits as any[]) {
      let details: Record<string, unknown> = {};
      try {
        details = a.details ? JSON.parse(a.details) : {};
      } catch {
        details = { raw: a.details };
      }

      // Status transitions are already represented as tracking events.
      if (a.action === 'PARCEL_CREATED') continue;
      if (a.action === 'PARCEL_UPDATED' && details.from && details.to) continue;

      const meta = this.getAuditLabel(a.action as string, details);
      items.push({
        type: 'audit',
        id: a._id,
        action: a.action,
        label: meta.label,
        icon: meta.icon,
        description: meta.description,
        actorId: a.actorId,
        actorRole: a.actorRole,
        createdAt: a.createdAt,
      });
    }

    for (const assignment of assignments as any[]) {
      const labels: Record<string, string> = {
        ASSIGNED: 'Delivery rider assigned',
        ACCEPTED: 'Rider accepted delivery',
        IN_TRANSIT: 'Delivery started',
        DELIVERED: 'Delivered to recipient',
        FAILED: 'Delivery attempt failed',
        REJECTED: 'Rider rejected delivery',
        CANCELLED: 'Delivery cancelled',
      };
      const at = assignment.deliveredAt || assignment.startedAt || assignment.acceptedAt || assignment.createdAt;
      items.push({
        type: 'delivery',
        id: assignment._id,
        action: assignment.status,
        label: labels[assignment.status] || `Delivery ${String(assignment.status).toLowerCase()}`,
        icon: assignment.status === 'DELIVERED' ? '\u2705' : assignment.status === 'FAILED' ? '\u274C' : '\u{1F6F5}',
        description: assignment.failReason
          ? `Reason: ${assignment.failReason}`
          : assignment.deliveryAttempts
            ? `Attempt ${assignment.deliveryAttempts}`
            : assignment.otpVerified
              ? 'Recipient OTP verified'
              : '',
        location: assignment.deliveryLocation ?? undefined,
        proofPhoto: assignment.deliveryPhoto ?? undefined,
        createdAt: at,
      });
    }

    for (const deposit of deposits as any[]) {
      const labels: Record<string, string> = {
        COLLECTED: 'COD collected by rider',
        SUBMITTED: 'COD handover submitted',
        VERIFIED: 'COD handover verified',
        APPROVED: 'COD handover approved',
        REJECTED: 'COD handover rejected',
      };
      items.push({
        type: 'cod',
        id: deposit._id,
        action: deposit.status,
        label: labels[deposit.status] || `COD ${String(deposit.status).toLowerCase()}`,
        icon: '\u{1F4B5}',
        description: `৳${Number(deposit.amount || 0).toLocaleString()} · ${deposit.depositNumber || ''}`,
        createdAt: deposit.verifiedAt || deposit.createdAt,
      });
    }

    for (const ret of returns as any[]) {
      items.push({
        type: 'return',
        id: ret._id,
        action: ret.status,
        label: ret.status === 'COMPLETED' ? 'Return completed' : 'Return requested',
        icon: '\u21A9\uFE0F',
        description: [ret.reason, ret.returnCharge ? `charge ৳${Number(ret.returnCharge).toLocaleString()}` : null].filter(Boolean).join(' · '),
        createdAt: ret.returnedAt || ret.createdAt,
      });
    }

    for (const ex of exceptions as any[]) {
      items.push({
        type: 'exception',
        id: ex._id,
        action: ex.status,
        label: `Exception: ${String(ex.type).replace(/_/g, ' ').toLowerCase()}`,
        icon: '\u26A0\uFE0F',
        description: ex.description,
        createdAt: ex.resolvedAt || ex.createdAt,
      });
    }

    items.sort((x, y) => new Date(x.createdAt).getTime() - new Date(y.createdAt).getTime());

    return items;
  }

  /** Full parcel timeline (movement + assignments + COD + returns + exceptions). */
  async getParcelTimeline(parcelId: string) {
    return this.getActivity(parcelId);
  }

  private getAuditLabel(action: string, details: Record<string, unknown>): { label: string; icon: string; description: string } {
    const labels: Record<string, string> = {
      PARCEL_CREATED: 'Parcel Created',
      PARCEL_UPDATED: 'Parcel Updated',
      PARCEL_DELIVERED: 'Parcel Delivered',
      RETURN_CREATED: 'Return Requested',
      DELIVERY_ASSIGNED: 'Rider Assigned',
      PICKUP_ASSIGNED: 'Pickup Assigned',
      HUB_SCAN_INBOUND: 'Scanned Inbound',
      HUB_SCAN_OUTBOUND: 'Scanned Outbound',
      HUB_SORT_PARCELS: 'Sorted at Hub',
      MANIFEST_CREATED: 'Added to Manifest',
      MANIFEST_DISPATCHED: 'Manifest Dispatched',
      MANIFEST_RECEIVED: 'Manifest Received',
      PAYMENT_PROCESSED: 'Payment Processed',
    };

    if (action === 'PARCEL_UPDATED' && details.priority) {
      return {
        label: `Priority Changed`,
        icon: '\u26A1',
        description: `Priority set to ${String(details.priority)}`,
      };
    }

    const label = labels[action] || action.replace(/_/g, ' ');
    return { label, icon: '\u{1F4CB}', description: '' };
  }

  private getStatusIcon(status: ParcelStatus): string {
    const icons: Record<string, string> = {
      CREATED: '\u{1F4E6}', PICKUP_REQUESTED: '\u{1F4DE}', PICKUP_ASSIGNED: '\u{1F464}',
      PICKED_UP: '\u{1F4E5}', ARRIVED_HUB: '\u{1F3E2}', SORTED: '\u{1F4CB}',
      DISPATCHED: '\u{1F69A}', IN_TRANSIT: '\u{1F69B}', ARRIVED_DESTINATION_HUB: '\u{1F3ED}',
      OUT_FOR_DELIVERY: '\u{1F6B4}', DELIVERED: '\u2705', FAILED_DELIVERY: '\u274C',
      RETURN_REQUESTED: '\u21A9\uFE0F', RETURNED: '\u{1F4E6}', CANCELLED: '\u{1F6AB}',
    };
    return icons[status] || '\u{1F4CD}';
  }

  private getStatusLabel(status: ParcelStatus): string {
    const labels: Record<string, string> = {
      CREATED: 'Order Created', PICKUP_REQUESTED: 'Pickup Requested',
      PICKUP_ASSIGNED: 'Rider Assigned', PICKED_UP: 'Picked Up',
      ARRIVED_HUB: 'Arrived at Hub', SORTED: 'Sorted',
      DISPATCHED: 'Dispatched', IN_TRANSIT: 'In Transit',
      ARRIVED_DESTINATION_HUB: 'Arrived at Destination',
      OUT_FOR_DELIVERY: 'Out for Delivery', DELIVERED: 'Delivered',
      FAILED_DELIVERY: 'Delivery Failed', RETURN_REQUESTED: 'Return Requested',
      RETURNED: 'Returned to Sender', CANCELLED: 'Cancelled',
    };
    return labels[status] || status;
  }
}
