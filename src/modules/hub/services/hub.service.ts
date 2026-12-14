import { Hub, HubInventory, Parcel, TrackingEvent, ScanHistory, Rider, Manifest, ManifestParcel, RiderDeposit, DeliveryAssignment, User, UserPermission } from '@dbmodels/models/index.js';
import { AuthUser, ParcelStatus, AuditAction, UserRole } from '@core/types/index.js';
import { auditService } from '@core/audit/audit.service.js';
import { NotFoundError } from '@core/errors/index.js';
import { parsePagination } from '@core/utils/helpers.js';
import { exceptionService } from '@modules/exceptions/services/exception.service.js';
import { eventBus } from '@core/infrastructure/event-bus/event-bus.js';
import { riderCommissionService } from '@modules/settlement/services/rider-commission.service.js';
import mongoose from 'mongoose';

export type InboundScanDecision =
  | 'RECEIVE_HUB'
  | 'RECEIVE_DESTINATION'
  | 'DUPLICATE_SCAN'
  | 'WRONG_HUB';

export interface InboundSkip {
  input: string;
  reason: string;
  parcelId?: string;
}

/** Optional evidence captured with a hub/rider scan. */
export interface ScanEvidence {
  photo?: string;
  latitude?: number;
  longitude?: number;
}

/**
 * Pure classification for an inbound scan. `expectedDestinationHubId` is the
 * destination hub of the manifest the parcel was dispatched on (optional —
 * only consulted when the parcel itself carries no `destinationHubId`).
 */
export function decideInboundArrival(
  parcel: { status: string; currentHubId?: string; destinationHubId?: string },
  hubId: string,
  expectedDestinationHubId?: string,
): InboundScanDecision {
  // Already received at this very hub: a repeated scan, not a new arrival.
  // Status-blind on purpose — a SORTED (or otherwise progressed) parcel that
  // is still physically at this hub must never be re-received, which would
  // rewind its lifecycle state.
  if (String(parcel.currentHubId || '') === String(hubId)) return 'DUPLICATE_SCAN';

  // A parcel already en route to another destination hub must not be claimed
  // by this hub. `destinationHubId` is the RECIPIENT district hub, which for
  // cross-city parcels differs from the ORIGIN hub where the parcel is
  // legitimately scanned inbound first — so this guard only applies to
  // parcels that have actually been dispatched onto a line-haul leg.
  const destination = parcel.destinationHubId ? String(parcel.destinationHubId) : '';
  if ([ParcelStatus.DISPATCHED, ParcelStatus.IN_TRANSIT].includes(parcel.status as ParcelStatus)
    && destination && destination !== String(hubId)) {
    return 'WRONG_HUB';
  }

  // Manifest-expected arrival at the destination hub.
  const expected = destination || (expectedDestinationHubId ? String(expectedDestinationHubId) : '');
  if (expected === String(hubId)) return 'RECEIVE_DESTINATION';

  // An in-transit parcel scanned at a hub is arriving at that hub by definition.
  if (parcel.status === ParcelStatus.IN_TRANSIT) return 'RECEIVE_DESTINATION';

  return 'RECEIVE_HUB';
}

export class HubService {
  async create(data: any, actor: AuthUser) {
    const doc = await Hub.create(data);
    const h = (doc as any).toObject();
    return { ...h, id: h._id };
  }

  async list(query: Record<string, any>, actor?: AuthUser) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { deletedAt: null };
    // Hub-scoped staff can only see their own hub.
    if (actor?.hubId && [UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role as UserRole)) {
      filter._id = actor.hubId;
    }
    if (query.type) filter.type = query.type;
    if (query.district) filter.district = query.district;
    if (query.isActive !== undefined) filter.isActive = query.isActive === 'true';

    const [data, total] = await Promise.all([
      Hub.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      Hub.countDocuments(filter),
    ]);

    return {
      data: data.map((h: any) => ({ ...h, id: h._id })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  /**
   * Manifest destination hubs: every active hub except the caller's own.
   * The general list is hub-scoped for hub staff, so the Create Manifest
   * destination dropdown needs this dedicated, purpose-built view.
   */
  async listTransferDestinations(excludeHubId: string) {
    const filter: Record<string, any> = { deletedAt: null };
    // `$ne: false` (not `=== true`) so hubs created before the isActive
    // default existed — or inserted without the field — still qualify.
    filter.isActive = { $ne: false };
    if (excludeHubId) filter._id = { $ne: excludeHubId };
    return Hub.find(filter)
      .select('name code district division type')
      .sort({ name: 1 })
      .limit(200)
      .lean();
  }

  async getById(id: string) {
    const hub = await Hub.findById(id).lean();
    if (!hub) throw new NotFoundError('Hub not found');    const [childHubs, parentHub, riders, users, permissions] = await Promise.all([
      Hub.find({ parentHubId: id }).lean(),
      (hub as any).parentHubId ? Hub.findById((hub as any).parentHubId).lean() : null,
      Rider.find({ hubId: id, isActive: true }).populate('userId', 'fullName phone').lean(),
      User.find({ hubId: id }).select('fullName phone email role isActive').lean(),
      UserPermission.find().lean(),
    ]);

    const permissionMap: Record<string, string[]> = {};
    for (const p of permissions) {
      const userId = String((p as any).userId);
      if (!permissionMap[userId]) permissionMap[userId] = [];
      permissionMap[userId].push((p as any).permission);
    }

    return {
      ...hub,
      id: (hub as any)._id,
      childHubs: childHubs.map((h: any) => ({ ...h, id: h._id })),
      parentHub: parentHub ? { ...parentHub, id: (parentHub as any)._id } : null,
      riders: riders.map((r: any) => ({ ...r, id: r._id })),
      users: users.map((u: any) => ({
        ...u, id: u._id,
        permissions: permissionMap[String(u._id)] || [],
      })),
      _count: { riders: riders.length, users: users.length, manifests: 0, hubTransfers: 0 },
    };
  }

  async update(id: string, data: any) {
    const hub = await Hub.findById(id).lean();
    if (!hub) throw new NotFoundError('Hub not found');
    const updated = await Hub.findByIdAndUpdate(id, { $set: data }, { returnDocument: 'after' }).lean();
    return { ...updated, id: (updated as any)._id };
  }

  async remove(id: string) {
    const hub = await Hub.findById(id).lean();
    if (!hub) throw new NotFoundError('Hub not found');
    await Hub.findByIdAndUpdate(id, { $set: { isActive: false, deletedAt: new Date() } });
    return { id };
  }

  async scanInbound(hubId: string, data: { parcelIds: string[] } & ScanEvidence, actor: AuthUser) {
    const hub = await Hub.findById(hubId).lean();
    if (!hub) throw new NotFoundError('Hub not found');

    const entries: string[] = Array.isArray(data?.parcelIds) ? data.parcelIds : [];

    // Resolve every entry — parcel _id OR tracking number — to a parcel.
    // Unknown entries are reported per-item, they never fail the batch.
    // (_id is a plain String field, so a non-id entry simply matches nothing.)
    const resolved = new Map<string, any>();
    for (const entry of entries) {
      if (resolved.has(entry)) continue;
      const parcel = await Parcel.findOne({ $or: [{ _id: entry }, { trackingNumber: entry }] }).lean();
      resolved.set(entry, parcel || null);
    }

    // Manifest-expected arrivals: a DISPATCHED parcel without its own
    // destinationHubId inherits the destination from its manifest.
    const manifestDestination = new Map<string, string>();
    for (const [entry, parcel] of resolved) {
      if (!parcel || parcel.destinationHubId
        || ![ParcelStatus.DISPATCHED, ParcelStatus.IN_TRANSIT].includes(parcel.status)) continue;
      const row = await ManifestParcel.findOne({ parcelId: parcel._id })
        .populate('manifestId', 'destinationHubId')
        .lean() as any;
      const dest = (row?.manifestId as any)?.destinationHubId;
      if (dest) manifestDestination.set(entry, String(dest));
    }

    const received: any[] = [];
    const skipped: InboundSkip[] = [];
    const duplicateScans: { entry: string; parcel: any }[] = [];
    const wrongHubScans: { entry: string; parcel: any }[] = [];
    const receivedInBatch = new Set<string>();
    const arrivalEvents: any[] = [];

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      const now = new Date();
      for (const entry of entries) {
        const parcel = resolved.get(entry);

        if (!parcel) {
          skipped.push({ input: entry, reason: 'NOT_FOUND' });
          continue;
        }

        // The same parcel scanned twice in one batch (e.g. by id and by
        // tracking number): only the first entry receives it.
        if (receivedInBatch.has(String(parcel._id))) {
          skipped.push({ input: entry, reason: 'DUPLICATE_SCAN', parcelId: String(parcel._id) });
          duplicateScans.push({ entry, parcel });
          continue;
        }

        const decision = decideInboundArrival(parcel, hubId, manifestDestination.get(entry));
        if (decision === 'DUPLICATE_SCAN') {
          skipped.push({ input: entry, reason: 'DUPLICATE_SCAN', parcelId: String(parcel._id) });
          duplicateScans.push({ entry, parcel });
          continue;
        }
        if (decision === 'WRONG_HUB') {
          skipped.push({ input: entry, reason: 'WRONG_HUB', parcelId: String(parcel._id) });
          wrongHubScans.push({ entry, parcel });
          continue;
        }

        const newStatus = decision === 'RECEIVE_DESTINATION'
          ? ParcelStatus.ARRIVED_DESTINATION_HUB
          : ParcelStatus.ARRIVED_HUB;

        await Parcel.updateOne(
          { _id: parcel._id },
          { $set: { status: newStatus, currentHubId: hubId, receivedAt: now, receivedBy: actor.id } },
          { session },
        );

        await TrackingEvent.create([{
          parcelId: parcel._id, status: newStatus, location: (hub as any).name,
          latitude: data.latitude, longitude: data.longitude, photo: data.photo,
          note: `Arrived at ${(hub as any).name}`, createdBy: actor.id,
        }], { session });
        await ScanHistory.create([{
          parcelId: parcel._id, scanType: 'INBOUND', scannedBy: actor.id, hubId, location: (hub as any).name,
          latitude: data.latitude, longitude: data.longitude, photo: data.photo,
        }], { session });

        received.push({ id: parcel._id, trackingNumber: (parcel as any).trackingNumber, status: newStatus });
        arrivalEvents.push({
          parcelId: String(parcel._id),
          trackingNumber: (parcel as any).trackingNumber,
          merchantId: (parcel as any).merchantId,
          status: newStatus,
          hubId,
          hubName: (hub as any).name,
        });
        receivedInBatch.add(String(parcel._id));
      }

      if (received.length > 0) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        await HubInventory.findOneAndUpdate(
          { hubId, date: today },
          { $inc: { totalInbound: received.length } },
          { upsert: true, session },
        );

        // The rider commission snapshot fixed at booking is now LOCKED for
        // the delivering rider — this is the amount that will be paid out
        // on delivery completion.
        await riderCommissionService.confirmManyOnHubReceive(
          received.map((r) => String(r.id)),
          session,
        );
      }

      await session.commitTransaction();
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }

    // Exceptions are recorded after the commit so they survive regardless of
    // the transaction outcome; repeated scans dedupe into one open row each.
    for (const arrival of arrivalEvents) {
      eventBus.publish({
        eventName: 'parcel.hub_arrival',
        aggregateId: arrival.parcelId,
        aggregateType: 'parcel',
        payload: arrival,
        occurredAt: new Date(),
      });
    }

    const exceptionIds: string[] = [];
    for (const { parcel } of duplicateScans) {
      const ex = await exceptionService.recordException({
        type: 'DUPLICATE_SCAN',
        severity: 'LOW',
        description: `Parcel ${(parcel as any).trackingNumber} was scanned inbound at ${(hub as any).name} again while already received there`,
        parcelId: String(parcel._id),
        hubId,
        details: { trackingNumber: (parcel as any).trackingNumber, scannedBy: actor.id },
        detectedBy: actor.id,
      });
      if (ex?._id) exceptionIds.push(String(ex._id));
    }
    for (const { parcel } of wrongHubScans) {
      const ex = await exceptionService.recordException({
        type: 'WRONG_HUB_SCAN',
        severity: 'HIGH',
        description: `Parcel ${(parcel as any).trackingNumber} was scanned at ${(hub as any).name} but is destined for another hub`,
        parcelId: String(parcel._id),
        hubId,
        details: { expectedHub: (parcel as any).destinationHubId, trackingNumber: (parcel as any).trackingNumber },
        detectedBy: actor.id,
      });
      if (ex?._id) exceptionIds.push(String(ex._id));
    }

    await auditService.record({
      action: AuditAction.HUB_SCAN_INBOUND, actorId: actor.id, actorRole: actor.role,
      resourceType: 'hub', resourceId: hubId,
      details: { count: received.length, skipped: skipped.length, type: 'INBOUND', hubId } as any,
    });

    // `scanned` keeps the legacy shape ({ scanned, hub }) so existing callers
    // keep working; `receivedCount`/`received`/`skipped` add per-item detail.
    return {
      scanned: received.length,
      receivedCount: received.length,
      received,
      skipped,
      exceptionIds,
      hub: (hub as any).name,
    };
  }

  async scanOutbound(hubId: string, data: { parcelIds: string[]; destinationHubId: string } & ScanEvidence, actor: AuthUser) {
    const hub = await Hub.findById(hubId).lean();
    if (!hub) throw new NotFoundError('Hub not found');

    // Load the parcels so anything not physically at this hub is skipped
    // instead of blindly cleared (a parcel at another hub must not vanish).
    const requested: string[] = Array.isArray(data?.parcelIds) ? data.parcelIds : [];
    const parcels = requested.length > 0
      ? await Parcel.find({ _id: { $in: requested } }).select('_id trackingNumber currentHubId').lean()
      : [];
    const atHubIds = new Set(
      (parcels as any[])
        .filter((p) => String(p.currentHubId || '') === String(hubId))
        .map((p) => String(p._id)),
    );
    const dispatchIds = [...atHubIds];
    const skipped = requested
      .filter((id) => !atHubIds.has(String(id)))
      .map((input) => ({ input, reason: 'NOT_AT_HUB' }));

    if (dispatchIds.length > 0) {
      const session = await mongoose.startSession();
      try {
        session.startTransaction();

        await Parcel.updateMany(
          { _id: { $in: dispatchIds } },
          { $set: { status: ParcelStatus.DISPATCHED, currentHubId: null } },
          { session },
        );

        for (const parcelId of dispatchIds) {
          await TrackingEvent.create([{
            parcelId, status: ParcelStatus.DISPATCHED, location: (hub as any).name,
            latitude: data.latitude, longitude: data.longitude, photo: data.photo,
            note: `Dispatched from ${(hub as any).name}`, createdBy: actor.id,
          }], { session });
          await ScanHistory.create([{
            parcelId, scanType: 'OUTBOUND', scannedBy: actor.id, hubId, location: (hub as any).name,
            latitude: data.latitude, longitude: data.longitude, photo: data.photo,
          }], { session });
        }

        const today = new Date();
        today.setHours(0, 0, 0, 0);
        await HubInventory.findOneAndUpdate(
          { hubId, date: today },
          { $inc: { totalOutbound: dispatchIds.length } },
          { upsert: true, session },
        );

        await session.commitTransaction();
      } catch (error) {
        await session.abortTransaction().catch(() => undefined);
        throw error;
      } finally {
        session.endSession();
      }
    }

    await auditService.record({
      action: AuditAction.HUB_SCAN_OUTBOUND, actorId: actor.id, actorRole: actor.role,
      resourceType: 'hub', resourceId: hubId,
      details: { count: dispatchIds.length, skipped: skipped.length, type: 'OUTBOUND', hubId, destinationHubId: data.destinationHubId } as any,
    });

    return { scanned: dispatchIds.length, skipped, hub: (hub as any).name };
  }

  async getStats(hubId: string) {
    const hub = await Hub.findById(hubId).lean();
    if (!hub) throw new NotFoundError('Hub not found');

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const last7 = new Date(today);
    last7.setDate(last7.getDate() - 6);

    const [inventory, currentOnHand, byStatus, todayScans, recentScans, pendingManifests, topDestinations] = await Promise.all([
      HubInventory.find({ hubId, date: { $gte: last7, $lt: tomorrow } }).sort({ date: 1 }).lean(),
      Parcel.countDocuments({ currentHubId: hubId, deletedAt: null }),
      Parcel.aggregate([
        { $match: { currentHubId: hubId, deletedAt: null } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      ScanHistory.countDocuments({ hubId, createdAt: { $gte: today, $lt: tomorrow } }),
      ScanHistory.find({ hubId }).sort({ createdAt: -1 }).limit(10).populate('parcelId', 'trackingNumber status').lean(),
      Manifest.countDocuments({ sourceHubId: hubId, status: { $ne: 'VERIFIED' } }),
      Parcel.aggregate([
        { $match: { currentHubId: hubId, deletedAt: null, recipientDistrict: { $ne: null } } },
        { $group: { _id: '$recipientDistrict', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 6 },
      ]),
    ]);

    const todayRecord = inventory.find((i: any) => {
      const d = new Date((i as any).date);
      return d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate();
    });

    const byStatusMap: Record<string, number> = {};
    for (const row of byStatus) byStatusMap[(row as any)._id] = (row as any).count;

    const weekly: Record<string, { inbound: number; outbound: number }> = {};
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(today);
      d.setDate(d.getDate() - (6 - i));
      const key = d.toISOString().slice(0, 10);
      weekly[key] = { inbound: 0, outbound: 0 };
    }
    for (const inv of inventory) {
      const key = new Date((inv as any).date).toISOString().slice(0, 10);
      if (weekly[key]) {
        weekly[key].inbound += (inv as any).totalInbound || 0;
        weekly[key].outbound += (inv as any).totalOutbound || 0;
      }
    }

    const capacity = Number((hub as any).capacity) || 0;
    const capacityUtilization = capacity > 0 ? Math.min(100, Math.round((currentOnHand / capacity) * 100)) : null;

    return {
      hub: { id: hubId, name: (hub as any).name, code: (hub as any).code, capacity },
      currentOnHand,
      capacityUtilization,
      today: {
        inbound: (todayRecord as any)?.totalInbound ?? 0,
        outbound: (todayRecord as any)?.totalOutbound ?? 0,
        sorted: (todayRecord as any)?.totalSorted ?? 0,
        returned: (todayRecord as any)?.totalReturned ?? 0,
        scans: todayScans,
      },
      byStatus: byStatusMap,
      topDestinations: topDestinations.map((d: any) => ({ name: (d as any)._id, count: (d as any).count })),
      pendingDispatch: byStatusMap[ParcelStatus.ARRIVED_HUB] || 0,
      pendingManifests,
      weekly: Object.entries(weekly).map(([date, counts]) => ({ date, ...counts })),
      recentScans: recentScans.map((s: any) => ({
        ...s,
        id: s._id,
        parcel: s.parcelId ? { ...s.parcelId, id: (s.parcelId as any)._id } : null,
      })),
    };
  }

  async getScans(hubId: string, query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { hubId };
    if (query.scanType) filter.scanType = query.scanType;

    const [data, total] = await Promise.all([
      ScanHistory.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('parcelId', 'trackingNumber status').lean(),
      ScanHistory.countDocuments(filter),
    ]);

    return {
      data: data.map((s: any) => ({
        ...s,
        id: s._id,
        parcel: s.parcelId ? { ...s.parcelId, id: (s.parcelId as any)._id } : null,
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async sortParcels(hubId: string, data: { parcelIds: string[] } & ScanEvidence, actor: AuthUser) {
    const hub = await Hub.findById(hubId).lean();
    if (!hub) throw new NotFoundError('Hub not found');

    // Only parcels physically at this hub and waiting to be sorted may be
    // marked SORTED. Everything else is reported back instead of silently
    // producing a tracking event for a parcel that is elsewhere.
    const requested = [...new Set((Array.isArray(data?.parcelIds) ? data.parcelIds : []).map(String))];
    const parcels = await Parcel.find({ _id: { $in: requested } })
      .select('_id trackingNumber currentHubId status')
      .lean();
    const byId = new Map((parcels as any[]).map((p) => [String(p._id), p]));

    const sortable: any[] = [];
    const wrongHub: any[] = [];
    const duplicates: any[] = [];
    const skipped: Array<{ parcelId: string; reason: string }> = [];
    const sortableStatuses = new Set<string>([
      ParcelStatus.ARRIVED_HUB,
      ParcelStatus.ARRIVED_DESTINATION_HUB,
    ]);

    for (const parcelId of requested) {
      const parcel = byId.get(parcelId);
      if (!parcel) {
        skipped.push({ parcelId, reason: 'NOT_FOUND' });
        continue;
      }
      if (String(parcel.currentHubId || '') !== String(hubId)) {
        skipped.push({ parcelId, reason: 'NOT_AT_HUB' });
        wrongHub.push(parcel);
        continue;
      }
      if (parcel.status === ParcelStatus.SORTED) {
        skipped.push({ parcelId, reason: 'ALREADY_SORTED' });
        duplicates.push(parcel);
        continue;
      }
      if (!sortableStatuses.has(String(parcel.status))) {
        skipped.push({ parcelId, reason: 'INVALID_STATUS' });
        continue;
      }
      sortable.push(parcel);
    }

    const session = await mongoose.startSession();
    let sortedCount = 0;
    try {
      session.startTransaction();

      if (sortable.length > 0) {
        const sortableIds = sortable.map((p) => p._id);
        const result = await Parcel.updateMany(
          { _id: { $in: sortableIds }, currentHubId: hubId, status: { $in: [...sortableStatuses] } },
          { $set: { status: ParcelStatus.SORTED } },
          { session },
        );
        sortedCount = result.modifiedCount;

        for (const parcelId of sortableIds) {
          await TrackingEvent.create([{
            parcelId, status: ParcelStatus.SORTED, location: (hub as any).name,
            latitude: data.latitude, longitude: data.longitude, photo: data.photo,
            note: `Sorted at ${(hub as any).name}`, createdBy: actor.id,
          }], { session });
          await ScanHistory.create([{
            parcelId, scanType: 'SORTED', scannedBy: actor.id, hubId, location: (hub as any).name,
            latitude: data.latitude, longitude: data.longitude, photo: data.photo,
          }], { session });
        }

        const today = new Date();
        today.setHours(0, 0, 0, 0);
        await HubInventory.findOneAndUpdate(
          { hubId, date: today },
          { $inc: { totalSorted: sortedCount } },
          { upsert: true, session },
        );
      }

      await session.commitTransaction();
    } finally {
      session.endSession();
    }

    // Operational exceptions: wrong-hub sorts are high severity, repeats of an
    // already-sorted parcel are low. Deduped/bumped by the exceptions service.
    for (const parcel of wrongHub) {
      await exceptionService.recordException({
        type: 'WRONG_HUB_SCAN',
        severity: 'HIGH',
        description: `Parcel ${parcel.trackingNumber || parcel._id} was scanned for sorting at the wrong hub`,
        parcelId: String(parcel._id),
        hubId,
        details: { reason: 'SORT_AT_WRONG_HUB', currentHubId: parcel.currentHubId || null, requestedHubId: hubId },
        detectedBy: actor.id,
      }).catch(() => undefined);
    }
    for (const parcel of duplicates) {
      await exceptionService.recordException({
        type: 'DUPLICATE_SCAN',
        severity: 'LOW',
        description: `Parcel ${parcel.trackingNumber || parcel._id} was sorted again`,
        parcelId: String(parcel._id),
        hubId,
        details: { reason: 'DUPLICATE_SORT' },
        detectedBy: actor.id,
      }).catch(() => undefined);
    }

    await auditService.record({
      action: AuditAction.HUB_SORT_PARCELS, actorId: actor.id, actorRole: actor.role,
      resourceType: 'hub', resourceId: hubId,
      details: { count: sortedCount, skipped: skipped.length, type: 'SORTED', hubId } as any,
    });

    return { sorted: sortedCount, hub: (hub as any).name, skipped };
  }

  async getInventory(hubId: string) {
    const [inventory, currentCount, hub, parcels] = await Promise.all([
      HubInventory.find({ hubId }).sort({ date: -1 }).limit(30).lean(),
      Parcel.countDocuments({ currentHubId: hubId, deletedAt: null }),
      Hub.findById(hubId).lean(),
      Parcel.find({ currentHubId: hubId, deletedAt: null })
        .sort({ createdAt: -1 }).limit(50)
        .populate('merchantId', 'companyName phone')
        .select('trackingNumber status codAmount weight recipientName recipientPhone recipientCity recipientDistrict merchantId priority createdAt')
        .lean(),
    ]);

    return {
      hub: (hub as any)?.name,
      currentOnHand: currentCount,
      capacity: (hub as any)?.capacity,
      history: inventory.map((i: any) => ({ ...i, id: i._id })),
      // Parcels currently held at this hub — consumed by hub/admin dashboards
      parcels: parcels.map((p: any) => ({
        id: p._id,
        trackingNumber: p.trackingNumber,
        status: p.status,
        codAmount: p.codAmount,
        weight: p.weight,
        recipientName: p.recipientName,
        recipientPhone: p.recipientPhone,
        recipientCity: p.recipientCity,
        recipientDistrict: p.recipientDistrict,
        priority: p.priority,
        createdAt: p.createdAt,
        merchantName: (p.merchantId as any)?.companyName || null,
        merchantPhone: (p.merchantId as any)?.phone || null,
      })),
    };
  }

  async getCodSummary(hubId: string) {
    const hub = await Hub.findById(hubId).lean();
    if (!hub) throw new NotFoundError('Hub not found');

    const riders = await Rider.find({ hubId, isActive: true }).select('_id name phone').lean();
    const riderIds = riders.map((r: any) => r._id);

    const delivered = await DeliveryAssignment.find({ riderId: { $in: riderIds }, status: 'DELIVERED' }).select('parcelId').lean();
    const parcelIds = [...new Set(delivered.map((a: any) => a.parcelId))];
    const deliveredParcels = await Parcel.find({
      _id: { $in: parcelIds },
      status: ParcelStatus.DELIVERED,
      codAmount: { $gt: 0 },
    }).select('trackingNumber codAmount codCollection codStatus deliveredAt').lean();

    const deposits = await RiderDeposit.find({ riderId: { $in: riderIds } }).sort({ createdAt: -1 }).limit(10).lean();

    // Parcel `codStatus` is the single source of truth for cash position:
    // COLLECTED = still with the rider, DEPOSIT_PENDING = submitted for
    // handover, DEPOSITED/SETTLED = safely with the company.
    const collectedOf = (p: any) => Number(p.codCollection || p.codAmount || 0);
    const totalCodCollected = deliveredParcels.reduce((s, p) => s + collectedOf(p), 0);
    const inHandover = deliveredParcels
      .filter((p: any) => p.codStatus === 'DEPOSIT_PENDING')
      .reduce((s, p) => s + collectedOf(p), 0);
    const totalDeposited = deliveredParcels
      .filter((p: any) => ['DEPOSITED', 'SETTLED'].includes(String(p.codStatus)))
      .reduce((s, p) => s + collectedOf(p), 0);
    const pendingParcels = deliveredParcels.filter(
      (p: any) => !['DEPOSITED', 'SETTLED', 'DEPOSIT_PENDING'].includes(String(p.codStatus)),
    );

    const pendingAtHub = await Parcel.aggregate([
      {
        $match: {
          currentHubId: hubId,
          deletedAt: null,
          codAmount: { $gt: 0 },
          status: { $in: [ParcelStatus.ARRIVED_HUB, ParcelStatus.SORTED, ParcelStatus.OUT_FOR_DELIVERY, ParcelStatus.RETURN_REQUESTED] },
        },
      },
      { $group: { _id: null, total: { $sum: '$codAmount' }, count: { $sum: 1 } } },
    ]);

    return {
      hub: { id: hubId, name: (hub as any).name, code: (hub as any).code },
      riderCount: riders.length,
      totalCodCollected,
      totalDeposited,
      inHandover,
      outstanding: Math.max(0, totalCodCollected - totalDeposited - inHandover),
      pendingParcelCount: pendingParcels.length,
      pendingAtHub: pendingAtHub[0]?.total ?? 0,
      pendingAtHubCount: pendingAtHub[0]?.count ?? 0,
      recentDeposits: deposits.map((d: any) => ({
        id: d._id,
        depositNumber: d.depositNumber,
        amount: d.amount,
        status: d.status,
        method: d.method,
        createdAt: d.createdAt,
      })),
    };
  }
}
