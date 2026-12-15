import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '@core/errors/index.js';
import { sendSuccess } from '@core/utils/response.js';
import { UserRole, AuthUser } from '@core/types/index.js';
import { DeliveryAssignment, Parcel, TrackingEvent } from '@dbmodels/models/index.js';
import { ParcelOperationalAction } from '@dbmodels/enterprise.models.js';
import { DeliveryService } from '@modules/delivery/services/delivery.service.js';
import { isGlobalScope } from '@core/utils/scope.js';

const OPERATIONS_ROLES = [
  UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.FRANCHISE_ADMIN,
  UserRole.BRANCH_MANAGER, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.OPERATIONS_MANAGER,
] as const;

const deliveryService = new DeliveryService();
const TERMINAL = ['DELIVERED', 'CANCELLED', 'RETURNED', 'FAILED_DELIVERY'];

function assertParcelScope(user: AuthUser, parcel: any): void {
  if (isGlobalScope(user)) return;
  if (user.organizationId && parcel.organizationId && String(parcel.organizationId) !== String(user.organizationId)) {
    throw new ForbiddenError('Parcel is outside your organization scope');
  }
  if (user.franchiseId && parcel.franchiseId && String(parcel.franchiseId) !== String(user.franchiseId)) {
    throw new ForbiddenError('Parcel is outside your franchise scope');
  }
  if (user.branchId) {
    const matches = [parcel.originBranchId, parcel.currentBranchId].filter(Boolean).map(String);
    if (matches.length > 0 && !matches.includes(String(user.branchId))) {
      throw new ForbiddenError('Parcel is outside your branch scope');
    }
  }
  if (user.hubId && parcel.currentHubId && String(parcel.currentHubId) !== String(user.hubId) && !user.branchId) {
    throw new ForbiddenError('Parcel is outside your hub scope');
  }
}

async function loadParcel(id: string, user: AuthUser) {
  const parcel = await Parcel.findById(id).lean();
  if (!parcel) throw new NotFoundError('Parcel not found');
  assertParcelScope(user, parcel);
  return parcel as any;
}

export async function parcelOperationalRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.post('/:id/reassign', {
    schema: { tags: ['Parcels'], summary: 'Reassign a parcel delivery or rider' },
    preHandler: [authorize(...OPERATIONS_ROLES)],
  }, async (request, reply) => {
    const actor = request.user as AuthUser;
    const parcel = await loadParcel((request.params as any).id, actor);
    const body = (request.body || {}) as any;
    if (!body.riderId) throw new BadRequestError('riderId is required');
    if (TERMINAL.includes(String(parcel.status))) {
      throw new BadRequestError(`Parcel in ${parcel.status} status cannot be reassigned`);
    }
    let result: any;
    const active = await DeliveryAssignment.findOne({ parcelId: parcel._id, status: { $in: ['ASSIGNED', 'IN_TRANSIT'] } }).lean();
    if (active) {
      result = await deliveryService.reassignDelivery({ assignmentId: String((active as any)._id), riderId: String(body.riderId) }, actor);
    } else {
      result = await deliveryService.assign({ parcelIds: [String(parcel._id)], riderId: String(body.riderId) }, actor);
    }
    const action = await ParcelOperationalAction.create({
      parcelId: parcel._id,
      action: 'REASSIGN',
      previousStatus: parcel.status,
      newStatus: 'RIDER_ASSIGNED',
      reason: body.reason || body.note,
      metadata: { riderId: body.riderId, hadActiveAssignment: Boolean(active) },
      actorId: actor.id,
      actorRole: actor.role,
    });
    sendSuccess(reply, { parcelId: parcel._id, parcel: { ...parcel, status: 'RIDER_ASSIGNED' }, delivery: result, action }, 'Parcel reassigned');
  });

  app.post('/:id/hold', {
    schema: { tags: ['Parcels'], summary: 'Place a parcel on hold' },
    preHandler: [authorize(...OPERATIONS_ROLES)],
  }, async (request, reply) => {
    const actor = request.user as AuthUser;
    const parcel = await loadParcel((request.params as any).id, actor);
    if (TERMINAL.includes(String(parcel.status))) throw new BadRequestError(`Parcel in ${parcel.status} status cannot be held`);
    if (parcel.status === 'ON_HOLD') throw new BadRequestError('Parcel is already on hold');
    const body = (request.body || {}) as any;
    const reason = body.reason || body.note;
    if (!reason) throw new BadRequestError('reason is required');
    const updated = await Parcel.findByIdAndUpdate(
      parcel._id,
      { $set: { status: 'ON_HOLD' } },
      { new: true },
    ).lean();
    const action = await ParcelOperationalAction.create({
      parcelId: parcel._id,
      action: 'HOLD',
      previousStatus: parcel.status,
      newStatus: 'ON_HOLD',
      reason: String(reason),
      metadata: { holdUntil: body.holdUntil, note: body.note },
      actorId: actor.id,
      actorRole: actor.role,
    });
    await TrackingEvent.create({
      parcelId: parcel._id,
      status: 'ON_HOLD',
      note: `Parcel placed on hold: ${reason}`,
      createdBy: actor.id,
      metadata: { actionId: String((action as any)._id), previousStatus: parcel.status },
    });
    sendSuccess(reply, { parcel: { ...(updated as any), id: (updated as any)._id }, action }, 'Parcel placed on hold');
  });

  app.post('/:id/release', {
    schema: { tags: ['Parcels'], summary: 'Release a parcel from hold' },
    preHandler: [authorize(...OPERATIONS_ROLES)],
  }, async (request, reply) => {
    const actor = request.user as AuthUser;
    const parcel = await loadParcel((request.params as any).id, actor);
    if (parcel.status !== 'ON_HOLD') throw new BadRequestError('Parcel is not on hold');
    const lastHold = await ParcelOperationalAction.findOne({ parcelId: parcel._id, action: 'HOLD' }).sort({ createdAt: -1 }).lean();
    const body = (request.body || {}) as any;
    const targetStatus = String(body.status || (lastHold as any)?.previousStatus || 'CREATED').toUpperCase();
    if (targetStatus === 'ON_HOLD' || !['CREATED', 'PICKUP_REQUESTED', 'PICKED_UP', 'ARRIVED_HUB', 'SORTED', 'DISPATCHED', 'IN_TRANSIT', 'ARRIVED_DESTINATION_HUB', 'RIDER_ASSIGNED', 'OUT_FOR_DELIVERY'].includes(targetStatus)) {
      throw new BadRequestError('A valid non-terminal release status is required');
    }
    const updated = await Parcel.findByIdAndUpdate(parcel._id, { $set: { status: targetStatus } }, { new: true }).lean();
    const action = await ParcelOperationalAction.create({
      parcelId: parcel._id,
      action: 'RELEASE',
      previousStatus: 'ON_HOLD',
      newStatus: targetStatus,
      reason: body.reason || body.note || 'Released from hold',
      metadata: { holdActionId: (lastHold as any)?._id },
      actorId: actor.id,
      actorRole: actor.role,
    });
    await TrackingEvent.create({
      parcelId: parcel._id,
      status: targetStatus,
      note: body.note || 'Parcel released from hold',
      createdBy: actor.id,
      metadata: { actionId: String((action as any)._id), releasedFrom: 'ON_HOLD' },
    });
    sendSuccess(reply, { parcel: { ...(updated as any), id: (updated as any)._id }, action }, 'Parcel released');
  });

  app.get('/:id/actions', {
    schema: { tags: ['Parcels'], summary: 'Parcel operational action history' },
    preHandler: [authorize(...OPERATIONS_ROLES)],
  }, async (request, reply) => {
    const parcel = await loadParcel((request.params as any).id, request.user as AuthUser);
    const actions = await ParcelOperationalAction.find({ parcelId: parcel._id }).sort({ createdAt: -1 }).lean();
    sendSuccess(reply, { parcelId: parcel._id, total: actions.length, actions: actions.map((a: any) => ({ ...a, id: a._id })) });
  });
}
