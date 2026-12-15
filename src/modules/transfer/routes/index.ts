import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '@core/errors/index.js';
import { sendCreated, sendPaginated, sendSuccess } from '@core/utils/response.js';
import { UserRole, AuthUser } from '@core/types/index.js';
import { Hub, Parcel, TrackingEvent } from '@dbmodels/models/index.js';
import { Branch, BranchTransfer } from '@dbmodels/enterprise.models.js';
import { isGlobalScope, newNumber, pageParams, pagedMeta } from '@core/utils/scope.js';

const READ_ROLES = [
  UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.FRANCHISE_ADMIN,
  UserRole.BRANCH_MANAGER, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.OPERATIONS_MANAGER,
] as const;
const WRITE_ROLES = [
  UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.FRANCHISE_ADMIN,
  UserRole.BRANCH_MANAGER, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.OPERATIONS_MANAGER,
] as const;

function view(doc: any) {
  return { ...doc, id: doc._id };
}

function timelineEntry(status: string, by: string, note?: string, location?: string) {
  return { status, at: new Date(), by, ...(note ? { note } : {}), ...(location ? { location } : {}) };
}

async function resolveTransferParty(type: string, id: string) {
  if (type === 'BRANCH') {
    const branch = await Branch.findById(id).lean();
    if (!branch) throw new BadRequestError('Source/destination branch not found');
    return branch as any;
  }
  if (type === 'HUB') {
    const hub = await Hub.findById(id).lean();
    if (!hub) throw new BadRequestError('Source/destination hub not found');
    return hub as any;
  }
  throw new BadRequestError('type must be BRANCH or HUB');
}

function assertTransferScope(user: AuthUser, transfer: any): void {
  if (isGlobalScope(user)) return;
  const actor = user as any;
  if (user.organizationId && transfer.organizationId && String(transfer.organizationId) !== String(user.organizationId)) {
    throw new ForbiddenError('Transfer is outside your organization scope');
  }
  if (user.franchiseId && transfer.franchiseId && String(transfer.franchiseId) !== String(user.franchiseId)) {
    throw new ForbiddenError('Transfer is outside your franchise scope');
  }
  if (user.branchId) {
    const touchesBranch = transfer.fromType === 'BRANCH' && String(transfer.fromId) === String(user.branchId);
    const arrivesBranch = transfer.toType === 'BRANCH' && String(transfer.toId) === String(user.branchId);
    if (!touchesBranch && !arrivesBranch) throw new ForbiddenError('Transfer is outside your branch scope');
  }
  if (user.hubId) {
    const touchesHub = transfer.fromType === 'HUB' && String(transfer.fromId) === String(user.hubId);
    const arrivesHub = transfer.toType === 'HUB' && String(transfer.toId) === String(user.hubId);
    if (!touchesHub && !arrivesHub && !actor.branchId) throw new ForbiddenError('Transfer is outside your hub scope');
  }
}

async function loadTransfer(id: string, user: AuthUser) {
  const transfer = await BranchTransfer.findById(id);
  if (!transfer) throw new NotFoundError('Transfer not found');
  assertTransferScope(user, transfer);
  return transfer;
}

/**
 * `items` and `timeline` are flexible mixed paths (they hold snapshots of
 * parcel metadata). In-place array mutations require markModified() so
 * Mongoose persists the updated array instead of the empty initial value.
 */
async function saveTransfer(transfer: any): Promise<any> {
  transfer.markModified('items');
  transfer.markModified('timeline');
  await transfer.save();
  return transfer;
}

async function addParcelsToTransfer(transfer: any, parcelIds: string[]) {
  const existingIds = new Set<string>(transfer.items.map((i: any) => String(i.parcelId)));
  const requested = [...new Set(parcelIds.map(String))].filter((id) => !existingIds.has(id));
  if (requested.length === 0) return transfer;
  const parcels = await Parcel.find({ _id: { $in: requested } }).select('_id trackingNumber status codAmount weight recipientName recipientPhone').lean();
  if (parcels.length !== requested.length) throw new NotFoundError('One or more parcels were not found');
  const terminal = ['DELIVERED', 'CANCELLED', 'RETURNED'];
  for (const parcel of parcels as any[]) {
    if (terminal.includes(String(parcel.status))) {
      throw new BadRequestError(`Parcel ${parcel.trackingNumber || parcel._id} is ${parcel.status} and cannot be transferred`);
    }
    if (transfer.items.some((i: any) => String(i.parcelId) === String(parcel._id))) continue;
    transfer.items.push({
      parcelId: String(parcel._id),
      trackingNumber: parcel.trackingNumber,
      status: 'PENDING',
      addedAt: new Date(),
    });
  }
  return transfer;
}

export async function transferRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.post('/', {
    schema: { tags: ['Transfers'], summary: 'Create an inter-branch / hub transfer' },
    preHandler: [authorize(...WRITE_ROLES)],
  }, async (request, reply) => {
    const body = (request.body || {}) as any;
    const actor = request.user as AuthUser;
    const fromType = String(body.fromType || '').toUpperCase();
    const toType = String(body.toType || '').toUpperCase();
    if (!['BRANCH', 'HUB'].includes(fromType) || !['BRANCH', 'HUB'].includes(toType)) {
      throw new BadRequestError('fromType and toType must be BRANCH or HUB');
    }
    if (!body.fromId || !body.toId) throw new BadRequestError('fromId and toId are required');
    if (fromType === toType && String(body.fromId) === String(body.toId)) {
      throw new BadRequestError('Source and destination must be different');
    }
    if (actor.branchId) {
      const actorTouches = (fromType === 'BRANCH' && String(body.fromId) === String(actor.branchId)) ||
        (toType === 'BRANCH' && String(body.toId) === String(actor.branchId));
      if (!actorTouches) throw new ForbiddenError('Branch-scoped users can only create transfers involving their branch');
    }
    const [from, to] = await Promise.all([resolveTransferParty(fromType, String(body.fromId)), resolveTransferParty(toType, String(body.toId))]);
    const origin = fromType === 'BRANCH' ? from : toType === 'BRANCH' ? to : null;
    const organizationId = origin?.organizationId || body.organizationId || actor.organizationId;
    const franchiseId = (fromType === 'BRANCH' ? from.franchiseId : toType === 'BRANCH' ? to.franchiseId : undefined) || body.franchiseId || actor.franchiseId;
    const transfer = await BranchTransfer.create({
      transferNumber: newNumber('TRF'),
      manifestNumber: newNumber('MAN'),
      organizationId,
      franchiseId,
      fromType: fromType as 'BRANCH' | 'HUB',
      fromId: String(body.fromId),
      toType: toType as 'BRANCH' | 'HUB',
      toId: String(body.toId),
      status: 'DRAFT',
      items: [],
      timeline: [timelineEntry('DRAFT', actor.id, body.notes || 'Transfer created')],
      vehicleId: body.vehicleId,
      driverName: body.driverName,
      sealNumber: body.sealNumber,
      notes: body.notes,
      createdBy: actor.id,
    });
    const parcelIds: string[] = Array.isArray(body.parcelIds) ? body.parcelIds : body.parcelId ? [body.parcelId] : [];
    if (parcelIds.length > 0) {
      await addParcelsToTransfer(transfer, parcelIds);
      await saveTransfer(transfer);
    }
    sendCreated(reply, view(transfer.toObject()), 'Transfer created');
  });

  app.get('/', {
    schema: { tags: ['Transfers'], summary: 'List transfers' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const actor = request.user as AuthUser;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = {};
    if (actor.organizationId) filter.organizationId = actor.organizationId;
    if (actor.franchiseId) filter.franchiseId = actor.franchiseId;
    if (actor.branchId) filter.$or = [{ fromId: actor.branchId }, { toId: actor.branchId }];
    if (actor.hubId && !actor.branchId) filter.$or = [{ fromId: actor.hubId }, { toId: actor.hubId }];
    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.fromId) filter.fromId = query.fromId;
    if (query.toId) filter.toId = query.toId;
    if (query.type) filter.fromType = String(query.type).toUpperCase();
    if (query.search) {
      const rx = new RegExp(String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$and = [...(filter.$and || []), { $or: [{ transferNumber: rx }, { manifestNumber: rx }, { sealNumber: rx }, { driverName: rx }] }];
    }
    const [rows, total] = await Promise.all([
      BranchTransfer.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      BranchTransfer.countDocuments(filter),
    ]);
    const mapped = rows.map((t: any) => ({
      ...view(t),
      parcelCount: (t.items || []).length,
      receivedCount: (t.items || []).filter((i: any) => i.status === 'RECEIVED').length,
    }));
    sendPaginated(reply, mapped, pagedMeta(total, page, limit));
  });

  app.get('/manifest', {
    schema: { tags: ['Transfers'], summary: 'List transfer manifests' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = { manifestNumber: { $exists: true, $ne: null } };
    if (query.status) filter.status = String(query.status).toUpperCase();
    const [rows, total] = await Promise.all([
      BranchTransfer.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      BranchTransfer.countDocuments(filter),
    ]);
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit));
  });

  app.get('/:id', {
    schema: { tags: ['Transfers'], summary: 'Get transfer details' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const transfer = await loadTransfer((request.params as any).id, request.user as AuthUser);
    sendSuccess(reply, view(transfer.toObject()));
  });

  app.post('/:id/parcels', {
    schema: { tags: ['Transfers'], summary: 'Add parcels to a draft transfer' },
    preHandler: [authorize(...WRITE_ROLES)],
  }, async (request, reply) => {
    const transfer = await loadTransfer((request.params as any).id, request.user as AuthUser);
    if (transfer.status !== 'DRAFT') throw new BadRequestError('Parcels can only be added to a DRAFT transfer');
    const body = (request.body || {}) as any;
    const parcelIds: string[] = Array.isArray(body.parcelIds) ? body.parcelIds : body.parcelId ? [body.parcelId] : [];
    if (parcelIds.length === 0) throw new BadRequestError('parcelIds is required');
    const before = transfer.items.length;
    await addParcelsToTransfer(transfer, parcelIds);
    transfer.timeline.push(timelineEntry('PARCELS_ADDED', request.user!.id, `${transfer.items.length - before} parcel(s) added`));
    await saveTransfer(transfer);
    sendSuccess(reply, view(transfer.toObject()), 'Parcels added');
  });

  app.delete('/:id/parcels/:parcelId', {
    schema: { tags: ['Transfers'], summary: 'Remove a parcel from a draft transfer' },
    preHandler: [authorize(...WRITE_ROLES)],
  }, async (request, reply) => {
    const transfer = await loadTransfer((request.params as any).id, request.user as AuthUser);
    if (transfer.status !== 'DRAFT') throw new BadRequestError('Parcels can only be removed from a DRAFT transfer');
    const { parcelId } = request.params as any;
    const before = transfer.items.length;
    transfer.items = transfer.items.filter((i: any) => String(i.parcelId) !== String(parcelId));
    if (transfer.items.length === before) throw new NotFoundError('Parcel is not part of this transfer');
    transfer.timeline.push(timelineEntry('PARCEL_REMOVED', request.user!.id, `Parcel ${parcelId} removed`));
    await saveTransfer(transfer);
    sendSuccess(reply, view(transfer.toObject()), 'Parcel removed');
  });

  app.post('/:id/verify', {
    schema: { tags: ['Transfers'], summary: 'Verify parcels loaded on a transfer' },
    preHandler: [authorize(...WRITE_ROLES)],
  }, async (request, reply) => {
    const transfer = await loadTransfer((request.params as any).id, request.user as AuthUser);
    if (transfer.status !== 'DRAFT') throw new BadRequestError('Only DRAFT transfers can be verified');
    if (transfer.items.length === 0) throw new BadRequestError('Add at least one parcel before verifying');
    const body = (request.body || {}) as any;
    const allowed = Array.isArray(body.parcelIds) && body.parcelIds.length > 0 ? new Set(body.parcelIds.map(String)) : null;
    const now = new Date();
    for (const item of transfer.items) {
      if (!allowed || allowed.has(String(item.parcelId))) {
        item.status = 'VERIFIED';
        item.verifiedAt = now;
      }
    }
    const pending = transfer.items.filter((i: any) => i.status === 'PENDING');
    if (pending.length > 0) {
      // The caller explicitly excluded some pending parcels: keep the transfer
      // in DRAFT until every loaded parcel is verified.
      transfer.timeline.push(timelineEntry('PARTIAL_VERIFY', request.user!.id, `${pending.length} parcel(s) still pending verification`));
      await saveTransfer(transfer);
      return sendSuccess(reply, view(transfer.toObject()), 'Partial verification recorded');
    }
    transfer.status = 'VERIFIED';
    transfer.verifiedBy = request.user!.id;
    transfer.verifiedAt = now;
    transfer.timeline.push(timelineEntry('VERIFIED', request.user!.id, `${transfer.items.length} parcel(s) verified`));
    await saveTransfer(transfer);
    sendSuccess(reply, view(transfer.toObject()), 'Transfer verified');
  });

  app.post('/:id/dispatch', {
    schema: { tags: ['Transfers'], summary: 'Dispatch a verified transfer' },
    preHandler: [authorize(...WRITE_ROLES)],
  }, async (request, reply) => {
    const transfer = await loadTransfer((request.params as any).id, request.user as AuthUser);
    if (transfer.status !== 'VERIFIED') throw new BadRequestError('Only VERIFIED transfers can be dispatched');
    const now = new Date();
    const body = (request.body || {}) as any;
    if (body.vehicleId) transfer.vehicleId = body.vehicleId;
    if (body.driverName) transfer.driverName = body.driverName;
    if (body.sealNumber) transfer.sealNumber = body.sealNumber;
    transfer.status = 'IN_TRANSIT';
    transfer.dispatchedBy = request.user!.id;
    transfer.dispatchedAt = now;
    transfer.timeline.push(timelineEntry('DISPATCHED', request.user!.id, body.note || 'Transfer dispatched', `${transfer.fromType}:${transfer.fromId}`));
    const parcelIds: string[] = [];
    for (const item of transfer.items) {
      item.status = 'IN_TRANSIT';
      parcelIds.push(String(item.parcelId));
    }
    const parcelSet: Record<string, any> = {};
    if (transfer.organizationId) parcelSet.organizationId = transfer.organizationId;
    if (transfer.franchiseId) parcelSet.franchiseId = transfer.franchiseId;
    if (transfer.fromType === 'BRANCH') parcelSet.currentBranchId = transfer.fromId;
    else parcelSet.currentHubId = transfer.fromId;
    await Parcel.updateMany(
      { _id: { $in: parcelIds }, status: { $nin: ['DELIVERED', 'CANCELLED', 'RETURNED'] } },
      { $set: { status: 'DISPATCHED', ...parcelSet } },
    );
    for (const item of transfer.items) {
      await TrackingEvent.create({
        parcelId: item.parcelId,
        status: 'DISPATCHED',
        location: `${transfer.fromType}:${transfer.fromId} -> ${transfer.toType}:${transfer.toId}`,
        note: `Dispatched on transfer ${transfer.transferNumber}`,
        createdBy: request.user!.id,
        metadata: { transferId: String(transfer._id), transferNumber: transfer.transferNumber },
      });
    }
    await saveTransfer(transfer);
    sendSuccess(reply, view(transfer.toObject()), 'Transfer dispatched');
  });

  app.post('/:id/receive', {
    schema: { tags: ['Transfers'], summary: 'Receive an in-transit transfer' },
    preHandler: [authorize(...WRITE_ROLES)],
  }, async (request, reply) => {
    const transfer = await loadTransfer((request.params as any).id, request.user as AuthUser);
    if (!['IN_TRANSIT', 'DISPATCHED'].includes(String(transfer.status))) {
      throw new BadRequestError('Only an IN_TRANSIT transfer can be received');
    }
    const body = (request.body || {}) as any;
    const shortageIds = new Set<string>((body.shortages || body.shortageParcelIds || []).map((s: any) => String(typeof s === 'string' ? s : s.parcelId)));
    const damageIds = new Set<string>((body.damaged || body.damageParcelIds || []).map((d: any) => String(typeof d === 'string' ? d : d.parcelId)));
    const receiveSet = Array.isArray(body.receivedParcelIds) && body.receivedParcelIds.length > 0
      ? new Set<string>(body.receivedParcelIds.map(String))
      : null;
    const now = new Date();
    let received = 0;
    let shortages = 0;
    let damaged = 0;
    const receivedParcelIds: string[] = [];
    const issueNotes = new Map<string, string>();
    for (const s of body.shortages || []) if (typeof s === 'object' && s?.parcelId) issueNotes.set(String(s.parcelId), String(s.note || 'Shortage reported'));
    for (const d of body.damaged || []) if (typeof d === 'object' && d?.parcelId) issueNotes.set(String(d.parcelId), String(d.note || 'Damage reported'));
    for (const item of transfer.items) {
      if (item.status !== 'IN_TRANSIT') continue;
      const pid = String(item.parcelId);
      if (shortageIds.has(pid)) {
        item.status = 'SHORTAGE';
        item.notes = issueNotes.get(pid) || item.notes || 'Reported missing on receipt';
        item.receivedAt = now;
        shortages += 1;
      } else if (damageIds.has(pid)) {
        item.status = 'DAMAGED';
        item.notes = issueNotes.get(pid) || item.notes || 'Reported damaged on receipt';
        item.receivedAt = now;
        damaged += 1;
      } else if (receiveSet && !receiveSet.has(pid)) {
        item.status = 'SHORTAGE';
        item.notes = 'Not present in received parcel list';
        item.receivedAt = now;
        shortages += 1;
      } else {
        item.status = 'RECEIVED';
        item.receivedAt = now;
        received += 1;
        receivedParcelIds.push(pid);
      }
    }
    const allReceived = received === transfer.items.length;
    transfer.status = allReceived ? 'RECEIVED' : shortages + damaged > 0 ? 'DISCREPANCY' : 'PARTIALLY_RECEIVED';
    transfer.receivedBy = request.user!.id;
    transfer.receivedAt = now;
    transfer.timeline.push(timelineEntry(
      transfer.status,
      request.user!.id,
      body.note || `Received ${received}, shortage ${shortages}, damaged ${damaged}`,
      `${transfer.toType}:${transfer.toId}`,
    ));
    if (receivedParcelIds.length > 0) {
      const destinationSet: Record<string, any> = {};
      if (transfer.toType === 'BRANCH') destinationSet.currentBranchId = transfer.toId;
      else destinationSet.currentHubId = transfer.toId;
      await Parcel.updateMany(
        { _id: { $in: receivedParcelIds }, status: { $nin: ['DELIVERED', 'CANCELLED', 'RETURNED'] } },
        { $set: { status: 'ARRIVED_HUB', ...destinationSet } },
      );
      for (const pid of receivedParcelIds) {
        await TrackingEvent.create({
          parcelId: pid,
          status: 'ARRIVED_HUB',
          location: `${transfer.toType}:${transfer.toId}`,
          note: `Received on transfer ${transfer.transferNumber}`,
          createdBy: request.user!.id,
          metadata: { transferId: String(transfer._id), transferNumber: transfer.transferNumber },
        });
      }
    }
    const discrepancyItems = transfer.items.filter((i: any) => ['SHORTAGE', 'DAMAGED'].includes(String(i.status)));
    for (const item of discrepancyItems) {
      await Parcel.updateOne(
        { _id: item.parcelId, status: { $nin: ['DELIVERED', 'CANCELLED', 'RETURNED'] } },
        { $set: { status: 'ON_HOLD' } },
      );
      await TrackingEvent.create({
        parcelId: item.parcelId,
        status: 'ON_HOLD',
        location: `${transfer.toType}:${transfer.toId}`,
        note: `${item.status === 'DAMAGED' ? 'Damaged' : 'Shortage'} on transfer ${transfer.transferNumber}${item.notes ? `: ${item.notes}` : ''}`,
        createdBy: request.user!.id,
        metadata: { transferId: String(transfer._id), itemStatus: item.status },
      });
    }
    await saveTransfer(transfer);
    sendSuccess(reply, { ...view(transfer.toObject()), summary: { received, shortages, damaged } }, 'Transfer received');
  });

  app.post('/:id/shortage', {
    schema: { tags: ['Transfers'], summary: 'Report a missing parcel on a transfer' },
    preHandler: [authorize(...WRITE_ROLES)],
  }, async (request, reply) => {
    const transfer = await loadTransfer((request.params as any).id, request.user as AuthUser);
    const body = (request.body || {}) as any;
    if (!body.parcelId) throw new BadRequestError('parcelId is required');
    const item = transfer.items.find((i: any) => String(i.parcelId) === String(body.parcelId));
    if (!item) throw new NotFoundError('Parcel is not part of this transfer');
    item.status = 'SHORTAGE';
    item.notes = body.note || body.notes || item.notes || 'Missing parcel reported';
    transfer.status = 'DISCREPANCY';
    transfer.timeline.push(timelineEntry('SHORTAGE_REPORTED', request.user!.id, item.notes, `${transfer.toType}:${transfer.toId}`));
    await saveTransfer(transfer);
    sendSuccess(reply, view(transfer.toObject()), 'Shortage reported');
  });

  app.post('/:id/damage', {
    schema: { tags: ['Transfers'], summary: 'Report a damaged parcel on a transfer' },
    preHandler: [authorize(...WRITE_ROLES)],
  }, async (request, reply) => {
    const transfer = await loadTransfer((request.params as any).id, request.user as AuthUser);
    const body = (request.body || {}) as any;
    if (!body.parcelId) throw new BadRequestError('parcelId is required');
    const item = transfer.items.find((i: any) => String(i.parcelId) === String(body.parcelId));
    if (!item) throw new NotFoundError('Parcel is not part of this transfer');
    item.status = 'DAMAGED';
    item.notes = body.note || body.notes || item.notes || 'Damaged parcel reported';
    transfer.status = 'DISCREPANCY';
    transfer.timeline.push(timelineEntry('DAMAGE_REPORTED', request.user!.id, item.notes, `${transfer.toType}:${transfer.toId}`));
    await saveTransfer(transfer);
    sendSuccess(reply, view(transfer.toObject()), 'Damage reported');
  });

  app.get('/:id/timeline', {
    schema: { tags: ['Transfers'], summary: 'Transfer history timeline' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const transfer = await loadTransfer((request.params as any).id, request.user as AuthUser);
    sendSuccess(reply, { transferId: transfer._id, transferNumber: transfer.transferNumber, status: transfer.status, timeline: transfer.timeline || [] });
  });

  app.get('/:id/manifest', {
    schema: { tags: ['Transfers'], summary: 'Transfer manifest with parcel details' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const transfer = await loadTransfer((request.params as any).id, request.user as AuthUser);
    const parcelIds = transfer.items.map((i: any) => String(i.parcelId));
    const parcels = await Parcel.find({ _id: { $in: parcelIds } }).select('trackingNumber status weight codAmount recipientName recipientPhone recipientDistrict weight').lean();
    const parcelMap = new Map((parcels as any[]).map((p) => [String(p._id), p]));
    const items = transfer.items.map((i: any) => ({
      ...i,
      parcel: parcelMap.get(String(i.parcelId)) ? { id: i.parcelId, ...parcelMap.get(String(i.parcelId)) } : null,
    }));
    const totalWeight = parcels.reduce((s: number, p: any) => s + Number(p.weight || 0), 0);
    const totalCod = parcels.reduce((s: number, p: any) => s + Number(p.codAmount || 0), 0);
    sendSuccess(reply, {
      ...view(transfer.toObject()),
      items,
      totals: { parcels: items.length, received: items.filter((i: any) => i.status === 'RECEIVED').length, totalWeightKg: totalWeight, totalCod },
    });
  });
}
