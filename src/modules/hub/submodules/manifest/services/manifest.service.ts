import { Manifest, ManifestParcel, Hub, Parcel, TrackingEvent } from '@dbmodels/models/index.js';
import { AuthUser, AuditAction, ParcelStatus, UserRole } from '@core/types/index.js';
import { auditService } from '@core/audit/audit.service.js';
import { NotFoundError, BadRequestError, ForbiddenError } from '@core/errors/index.js';
import { parsePagination } from '@core/utils/helpers.js';
import { eventBus } from '@core/infrastructure/event-bus/event-bus.js';
import { getAutomationValue } from '@core/automation/index.js';
import { exceptionService } from '@modules/exceptions/services/exception.service.js';
import mongoose from 'mongoose';

/**
 * Pure reconciliation for manifest verification: split the expected manifest
 * rows into received (parcel is ARRIVED_DESTINATION_HUB at the destination
 * hub) and missing (everything else). Exported for unit testing.
 */
export function reconcileManifestRows(rows: any[], destinationHubId: string): { received: any[]; missing: any[] } {
  const dest = String(destinationHubId || '');
  const received: any[] = [];
  const missing: any[] = [];
  for (const row of rows) {
    const parcel = (row as any).parcelId;
    const isArrived = parcel
      && String((parcel as any).currentHubId || '') === dest
      && (parcel as any).status === ParcelStatus.ARRIVED_DESTINATION_HUB;
    (isArrived ? received : missing).push(row);
  }
  return { received, missing };
}

export class ManifestService {
  /** Hub-scoped staff may only see manifests touching their own hub. */
  private assertHubAccess(actor: AuthUser | undefined, sourceHubId: string, destinationHubId: string): void {
    if (!actor || ![UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role)) return;
    if (!actor.hubId) return;
    if (String(actor.hubId) !== String(sourceHubId) && String(actor.hubId) !== String(destinationHubId)) {
      throw new ForbiddenError('Access denied to this manifest');
    }
  }

  async list(query: Record<string, any>, actor?: AuthUser) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (query.sourceHubId) filter.sourceHubId = query.sourceHubId;
    if (query.destinationHubId) filter.destinationHubId = query.destinationHubId;
    if (query.status) filter.status = query.status;
    // The hub list page has from/to date inputs: filter on creation date.
    if (query.fromDate || query.toDate) {
      filter.createdAt = {
        ...(query.fromDate ? { $gte: new Date(query.fromDate) } : {}),
        ...(query.toDate ? { $lte: new Date(query.toDate) } : {}),
      };
    }
    const scopes: Record<string, any>[] = [];
    if (actor?.hubId && [UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role)) {
      scopes.push({ $or: [{ sourceHubId: actor.hubId }, { destinationHubId: actor.hubId }] });
    }
    if (query.search) {
      const terms: Array<() => Record<string, any>> = [
        () => ({ manifestNumber: { $regex: String(query.search), $options: 'i' } }),
        () => ({ notes: { $regex: String(query.search), $options: 'i' } }),
      ];
      scopes.push({ $or: terms.map((build) => build()) });
    }
    if (scopes.length === 1) Object.assign(filter, scopes[0]);
    else if (scopes.length > 1) filter.$and = scopes;

    const [data, total] = await Promise.all([
      Manifest.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Manifest.countDocuments(filter),
    ]);

    const hubIds = [...new Set(data.flatMap((m: any) => [m.sourceHubId, m.destinationHubId]))];
    const hubs = await Hub.find({ _id: { $in: hubIds } }).select('name code').lean();
    const hubMap: Record<string, any> = {};
    for (const h of hubs) hubMap[(h as any)._id] = h;

    return {
      data: data.map((m: any) => ({
        ...m,
        id: m._id,
        sourceHub: hubMap[m.sourceHubId] ? { ...hubMap[m.sourceHubId], id: (hubMap[m.sourceHubId] as any)._id } : null,
        destinationHub: hubMap[m.destinationHubId] ? { ...hubMap[m.destinationHubId], id: (hubMap[m.destinationHubId] as any)._id } : null,
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async create(data: { sourceHubId: string; destinationHubId: string; parcelIds: string[]; vehicleInfo?: string; driverInfo?: string; notes?: string }, actor: AuthUser) {
    if (!data.sourceHubId) throw new BadRequestError('sourceHubId is required');
    if (String(data.sourceHubId) === String(data.destinationHubId)) {
      throw new BadRequestError('Source and destination hub must differ');
    }
    const sourceHub = await Hub.findById(data.sourceHubId).lean();
    if (!sourceHub) throw new NotFoundError('Source hub not found');

    const destHub = await Hub.findById(data.destinationHubId).lean();
    if (!destHub) throw new NotFoundError('Destination hub not found');

    const parcels = await Parcel.find({ _id: { $in: data.parcelIds } }).lean();
    if (parcels.length !== data.parcelIds.length) {
      throw new BadRequestError('Some parcels not found');
    }
    // Every parcel must physically be at the source hub; otherwise a manifest
    // could be used to move stock the hub does not hold.
    for (const parcel of parcels as any[]) {
      if (String(parcel.currentHubId || '') !== String(data.sourceHubId)) {
        throw new BadRequestError(`Parcel ${parcel.trackingNumber || parcel._id} is not at the source hub`);
      }
      // A parcel already on a line-haul leg can never be manifested again —
      // it is not in any hub's possession right now.
      if ([ParcelStatus.DISPATCHED, ParcelStatus.IN_TRANSIT].includes(parcel.status)) {
        throw new BadRequestError(
          `Parcel ${parcel.trackingNumber || parcel._id} is already dispatched (${parcel.status})`,
        );
      }
    }

    // A parcel already queued on another open (created / dispatched) manifest
    // must not be double-manifested: the second dispatch would move hub stock
    // that is already accounted for elsewhere. Rows on a received / verified
    // manifest no longer block a fresh leg.
    const requestedIds = (parcels as any[]).map((p) => String((p as any)._id));
    const membershipRows = await ManifestParcel.find({ parcelId: { $in: requestedIds } })
      .populate('manifestId', 'status')
      .lean() as any[];
    for (const row of membershipRows) {
      const manifestStatus = (row.manifestId as any)?.status;
      if (manifestStatus && manifestStatus !== 'RECEIVED' && manifestStatus !== 'VERIFIED') {
        const parcel = (parcels as any[]).find((p) => String((p as any)._id) === String(row.parcelId));
        throw new BadRequestError(
          `Parcel ${parcel?.trackingNumber || row.parcelId} is already on another open manifest`,
        );
      }
    }

    const totalWeight = parcels.reduce((sum, p: any) => sum + p.weight, 0);

    const session = await mongoose.startSession();
    let manifestId = '';
    try {
      session.startTransaction();

      const [manifest] = await Manifest.create([{
        manifestNumber: `MF-${Date.now()}-${Math.random().toString(36).substr(2, 4).toUpperCase()}`,
        sourceHubId: data.sourceHubId,
        destinationHubId: data.destinationHubId,
        status: 'CREATED',
        totalParcels: data.parcelIds.length,
        totalWeight,
        dispatchedBy: actor.id,
        vehicleInfo: data.vehicleInfo,
        driverInfo: data.driverInfo,
        notes: data.notes,
      }], { session });

      manifestId = String((manifest as any)._id);

      for (const parcelId of data.parcelIds) {
        await ManifestParcel.create([{
          manifestId,
          parcelId,
          status: 'PENDING',
        }], { session });
      }

      await session.commitTransaction();
    } finally {
      session.endSession();
    }

    await auditService.record({
      action: AuditAction.MANIFEST_CREATED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'manifest', resourceId: manifestId,
      details: { hubId: data.sourceHubId, destinationHubId: data.destinationHubId, count: data.parcelIds.length },
    });

    return { ...(await Manifest.findById(manifestId).lean()), id: manifestId };
  }

  async getById(id: string, actor?: AuthUser) {
    const manifest = await Manifest.findById(id).lean();
    if (!manifest) throw new NotFoundError('Manifest not found');
    this.assertHubAccess(actor, (manifest as any).sourceHubId, (manifest as any).destinationHubId);

    const [sourceHub, destinationHub, manifestParcels] = await Promise.all([
      Hub.findById((manifest as any).sourceHubId).lean(),
      Hub.findById((manifest as any).destinationHubId).lean(),
      ManifestParcel.find({ manifestId: id }).populate('parcelId', 'trackingNumber recipientName recipientDistrict weight status').lean(),
    ]);

    return {
      ...manifest,
      id: (manifest as any)._id,
      sourceHub: sourceHub ? { ...sourceHub, id: (sourceHub as any)._id } : null,
      destinationHub: destinationHub ? { ...destinationHub, id: (destinationHub as any)._id } : null,
      parcels: manifestParcels.map((mp: any) => ({
        ...mp,
        id: mp._id,
        parcel: mp.parcelId ? { ...mp.parcelId, id: (mp.parcelId as any)._id } : null,
      })),
    };
  }

  async dispatch(id: string, data: { vehicleInfo?: string; driverInfo?: string; notes?: string }, actor: AuthUser): Promise<any> {
    const manifest = await Manifest.findById(id).lean();
    if (!manifest) throw new NotFoundError('Manifest not found');
    this.assertHubAccess(actor, (manifest as any).sourceHubId, (manifest as any).destinationHubId);
    if ([UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role) && actor.hubId
      && String(actor.hubId) !== String((manifest as any).sourceHubId)) {
      throw new ForbiddenError('Only the source hub can dispatch this manifest');
    }

    let dispatchedParcels: any[] = [];

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      // ---- Pre-dispatch verification ------------------------------------
      // Never dispatch a manifest whose contents have drifted since it was
      // created: every expected parcel must still be physically at the source
      // hub and in a dispatchable (non-terminal) state.
      const manifestRows = await ManifestParcel.find({ manifestId: id })
        .select('parcelId').session(session).lean();
      const expectedIds = (manifestRows as any[]).map((r) => String(r.parcelId || '')).filter(Boolean);
      if (expectedIds.length !== Number((manifest as any).totalParcels || expectedIds.length)) {
        throw new BadRequestError(
          `Manifest verification failed: expected ${(manifest as any).totalParcels} parcels, found ${expectedIds.length}`,
        );
      }
      const sourceParcels = await Parcel.find({ _id: { $in: expectedIds } })
        .select('trackingNumber status currentHubId').session(session).lean() as any[];
      if (sourceParcels.length !== expectedIds.length) {
        throw new BadRequestError('Manifest verification failed: one or more parcels no longer exist');
      }
      const terminal = [
        ParcelStatus.DELIVERED,
        ParcelStatus.CANCELLED,
        ParcelStatus.RETURNED,
        ParcelStatus.RETURN_IN_TRANSIT,
        ParcelStatus.RETURN_REQUESTED,
      ];
      const invalid = sourceParcels.filter(
        (p) => String(p.currentHubId || '') !== String((manifest as any).sourceHubId) || terminal.includes(p.status),
      );
      if (invalid.length > 0) {
        const trackingNumbers = invalid.map((p) => p.trackingNumber || String(p._id)).slice(0, 20);
        await exceptionService.recordException({
          type: 'MANIFEST_MISMATCH',
          severity: 'HIGH',
          description: `Manifest ${(manifest as any).manifestNumber} failed pre-dispatch verification for ${invalid.length} parcel(s)`,
          manifestId: id,
          hubId: (manifest as any).sourceHubId,
          details: { expected: expectedIds.length, invalidParcels: trackingNumbers },
          detectedBy: actor.id,
        });
        throw new BadRequestError(
          `Manifest verification failed: parcel(s) not at the source hub or no longer dispatchable: ${trackingNumbers.join(', ')}`,
        );
      }

      // Only a CREATED manifest can be dispatched (idempotent guard against
      // double dispatch / duplicate audit trails).
      const claimed = await Manifest.findOneAndUpdate(
        { _id: id, status: 'CREATED' },
        {
          $set: {
            status: 'DISPATCHED',
            dispatchedAt: new Date(),
            vehicleInfo: data.vehicleInfo,
            driverInfo: data.driverInfo,
            notes: data.notes,
          },
        },
        { session, new: true },
      ).lean();
      if (!claimed) throw new BadRequestError('Only a created manifest can be dispatched');

      await ManifestParcel.updateMany({ manifestId: id }, { $set: { status: 'LOADED' } }, { session });

      // Dispatch moves every parcel on the manifest in transit. The tracking
      // event is the movement history record used by tracking/ETA views.
      const parcelIds = expectedIds;

      dispatchedParcels = parcelIds.length > 0
        ? await Parcel.find({ _id: { $in: parcelIds } })
            .select('trackingNumber merchantId').session(session).lean() as any[]
        : [];

      if (parcelIds.length > 0) {
        await Parcel.updateMany(
          { _id: { $in: parcelIds } },
          // currentHubId is cleared exactly like scanOutbound does: the
          // parcels are on a truck, not in the source hub's inventory, so
          // hub stock stays accurate and they cannot join a second manifest.
          { $set: { status: ParcelStatus.IN_TRANSIT, currentHubId: null } },
          { session },
        );
        await TrackingEvent.create(
          parcelIds.map((parcelId) => ({
            parcelId,
            status: ParcelStatus.IN_TRANSIT,
            note: `Dispatched on manifest ${(manifest as any).manifestNumber}`,
            createdBy: actor.id,
          })),
          { session },
        );
      }

      await session.commitTransaction();
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }

    for (const parcel of dispatchedParcels) {
      eventBus.publish({
        eventName: 'parcel.dispatched',
        aggregateId: String(parcel._id),
        aggregateType: 'parcel',
        payload: {
          parcelId: String(parcel._id),
          trackingNumber: parcel.trackingNumber,
          merchantId: parcel.merchantId,
          manifestId: id,
          status: ParcelStatus.IN_TRANSIT,
        },
        occurredAt: new Date(),
      });
    }

    // Destination hub notification: one event per manifest, not per parcel.
    eventBus.publish({
      eventName: 'manifest.dispatched',
      aggregateId: id,
      aggregateType: 'manifest',
      payload: {
        manifestId: id,
        manifestNumber: (manifest as any).manifestNumber,
        sourceHubId: (manifest as any).sourceHubId,
        destinationHubId: (manifest as any).destinationHubId,
        totalParcels: dispatchedParcels.length,
        vehicleInfo: data.vehicleInfo,
        driverInfo: data.driverInfo,
      },
      occurredAt: new Date(),
    });

    await auditService.record({
      action: AuditAction.MANIFEST_DISPATCHED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'manifest', resourceId: id,
      details: { hubId: (manifest as any).sourceHubId, destinationHubId: (manifest as any).destinationHubId },
    });

    return { ...(await Manifest.findById(id).lean()), id };
  }

  async receive(id: string, data: { notes?: string }, actor: AuthUser): Promise<any> {
    const manifest = await Manifest.findById(id).lean();
    if (!manifest) throw new NotFoundError('Manifest not found');
    this.assertHubAccess(actor, (manifest as any).sourceHubId, (manifest as any).destinationHubId);
    if ([UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role) && actor.hubId
      && String(actor.hubId) !== String((manifest as any).destinationHubId)) {
      throw new ForbiddenError('Only the destination hub can receive this manifest');
    }

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      const claimed = await Manifest.findOneAndUpdate(
        { _id: id, status: 'DISPATCHED' },
        { $set: { status: 'RECEIVED', receivedAt: new Date(), receivedBy: actor.id, notes: data.notes } },
        { session, new: true },
      ).lean();
      if (!claimed) throw new BadRequestError('Only a dispatched manifest can be received');

      await ManifestParcel.updateMany({ manifestId: id }, { $set: { status: 'UNLOADED' } }, { session });

      // Do NOT mark every parcel as received here. Physical receipt is proven
      // by per-parcel inbound scans; verification compares those scans against
      // the manifest and raises MISSING_PARCEL exceptions for anything that
      // never arrived. Marking the whole manifest received would make that
      // reconciliation meaningless.

      await session.commitTransaction();
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }

    await auditService.record({
      action: AuditAction.MANIFEST_RECEIVED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'manifest', resourceId: id,
      details: { hubId: (manifest as any).destinationHubId, sourceHubId: (manifest as any).sourceHubId },
    });

    return { ...(await Manifest.findById(id).lean()), id };
  }

  async verify(id: string, actor: AuthUser) {
    const manifest = await Manifest.findById(id).lean();
    if (!manifest) throw new NotFoundError('Manifest not found');
    this.assertHubAccess(actor, (manifest as any).sourceHubId, (manifest as any).destinationHubId);
    // Verification reconciles the physical stock of the DESTINATION hub, so
    // source-hub staff cannot verify it (mirrors receive's scoping).
    if ([UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role) && actor.hubId
      && String(actor.hubId) !== String((manifest as any).destinationHubId)) {
      throw new ForbiddenError('Only the destination hub can verify this manifest');
    }
    if ((manifest as any).status !== 'RECEIVED') {
      throw new BadRequestError('Only a received manifest can be verified');
    }

    // ---- Reconciliation ------------------------------------------------
    // Expected = every row on the manifest; received = parcel is at the
    // destination hub in ARRIVED_DESTINATION_HUB. Missing parcels are the rest.
    const rows = await ManifestParcel.find({ manifestId: id })
      .populate('parcelId', 'trackingNumber status currentHubId')
      .lean();
    const { received, missing } = reconcileManifestRows(rows as any[], (manifest as any).destinationHubId);

    // Excess: parcels that arrived at the destination hub but are not on
    // this manifest AND are not manifested on any other manifest either —
    // arrivals of other manifests are expected for those manifests, not
    // mis-loads on this one.
    const onManifestIds = (rows as any[])
      .map((r) => String((r as any).parcelId?._id || (r as any).parcelId))
      .filter(Boolean);
    const otherManifestedIds = (await ManifestParcel.find({ parcelId: { $nin: onManifestIds } })
      .distinct('parcelId')) as any[];
    const excessCandidateExclusions = [...new Set([
      ...onManifestIds,
      ...otherManifestedIds.map((pid: any) => String(pid)),
    ])];
    const excessParcels = await Parcel.find({
      _id: { $nin: excessCandidateExclusions },
      currentHubId: (manifest as any).destinationHubId,
      status: ParcelStatus.ARRIVED_DESTINATION_HUB,
    }).select('trackingNumber').lean();

    const missingTracking = (missing as any[])
      .map((r) => (r as any).parcelId?.trackingNumber)
      .filter(Boolean);
    const excessTracking = (excessParcels as any[]).map((p: any) => p.trackingNumber).filter(Boolean);

    const hasMismatch = missingTracking.length > 0 || excessTracking.length > 0;
    if (hasMismatch) {
      await exceptionService.recordException({
        type: 'MANIFEST_MISMATCH',
        severity: missingTracking.length > 0 ? 'HIGH' : 'MEDIUM',
        description: `Manifest ${(manifest as any).manifestNumber} reconciled with ${missingTracking.length} missing and ${excessTracking.length} excess parcels`,
        manifestId: id,
        hubId: (manifest as any).destinationHubId,
        details: {
          expected: (rows as any[]).length,
          received: (received as any[]).length,
          missingParcels: missingTracking,
          excessParcels: excessTracking,
        },
        detectedBy: actor.id,
      });
      for (const row of missing as any[]) {
        const parcel = row.parcelId;
        await exceptionService.recordException({
          type: 'MISSING_PARCEL',
          severity: 'HIGH',
          description: `Parcel ${parcel?.trackingNumber || parcel?._id || '(unknown)'} is on manifest ${(manifest as any).manifestNumber} but did not arrive at the destination hub`,
          manifestId: id,
          parcelId: parcel?._id ? String(parcel._id) : undefined,
          hubId: (manifest as any).destinationHubId,
          details: { trackingNumber: parcel?.trackingNumber },
          detectedBy: actor.id,
        });
      }
    }

    eventBus.publish({
      eventName: 'manifest.reconciled',
      aggregateId: id,
      aggregateType: 'manifest',
      payload: { manifestId: id, missing: missingTracking.length, excess: excessTracking.length },
      occurredAt: new Date(),
    });

    // Verification only hard-fails on missing parcels when configured to.
    const blockOnMismatch = (await getAutomationValue('manifest.blockVerifyOnMismatch')) === true;
    if (blockOnMismatch && missingTracking.length > 0) {
      throw new BadRequestError(
        `Manifest verification blocked: ${missingTracking.length} parcel(s) missing (manifest.blockVerifyOnMismatch)`,
      );
    }

    const updated = await Manifest.findOneAndUpdate(
      { _id: id, status: 'RECEIVED' },
      { $set: { status: 'VERIFIED', verifiedAt: new Date() } },
      { new: true },
    ).lean();
    if (!updated) throw new BadRequestError('Only a received manifest can be verified');

    await auditService.record({
      action: AuditAction.MANIFEST_VERIFIED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'manifest', resourceId: id,
      details: {
        hubId: (manifest as any).destinationHubId, sourceHubId: (manifest as any).sourceHubId,
        missing: missingTracking.length, excess: excessTracking.length,
      },
    });

    return {
      ...(updated as any),
      id: (updated as any)._id,
      // Reconciliation detail so the hub UI can show exactly what did not
      // match instead of making staff dig through the exceptions queue.
      reconciliation: {
        expected: (rows as any[]).length,
        received: (received as any[]).length,
        missingParcels: missingTracking,
        excessParcels: excessTracking,
      },
    };
  }
}
