import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { BadRequestError, NotFoundError } from '@core/errors/index.js';
import { sendCreated, sendSuccess } from '@core/utils/response.js';
import { UserRole } from '@core/types/index.js';
import { Hub, Parcel } from '@dbmodels/models/index.js';
import { HubReconciliation } from '@dbmodels/enterprise.models.js';
import { isGlobalScope, todayKey } from '@core/utils/scope.js';

const READ_ROLES = [
  UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.FRANCHISE_ADMIN,
  UserRole.BRANCH_MANAGER, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.OPERATIONS_MANAGER,
  UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT,
] as const;
const WRITE_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.OPERATIONS_MANAGER] as const;
const RECON_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.OPERATIONS_MANAGER, UserRole.HUB_MANAGER, UserRole.FINANCE_MANAGER] as const;

const ACTIVE_PARCEL_STATUSES = [
  'PICKED_UP', 'ARRIVED_HUB', 'SORTED', 'DISPATCHED', 'IN_TRANSIT',
  'ARRIVED_DESTINATION_HUB', 'ON_HOLD', 'AT_ORIGIN_LOCKER', 'AT_PICKUP_SHOP',
  'AT_DESTINATION_LOCKER', 'LOST',
];

async function loadHub(id: string, user: any): Promise<any> {
  const hub = await Hub.findById(id).lean() as any;
  if (!hub || hub.deletedAt) throw new NotFoundError('Hub not found');
  if (!isGlobalScope(user)) {
    if (user.hubId && String(user.hubId) !== String(hub._id)) throw new BadRequestError('Hub is outside your assigned scope');
    if (user.organizationId && hub.organizationId && String(user.organizationId) !== String(hub.organizationId)) {
      throw new BadRequestError('Hub is outside your organization');
    }
  }
  return hub;
}

async function currentHubStock(hubId: string) {
  const parcels = await Parcel.find({ currentHubId: hubId, status: { $in: ACTIVE_PARCEL_STATUSES } })
    .select('weight codAmount status').lean() as any[];
  const weightKg = parcels.reduce((s, p) => s + Number(p.weight || 0), 0);
  const codAmount = parcels.reduce((s, p) => s + Number(p.codAmount || 0), 0);
  return { parcels, count: parcels.length, weightKg: Math.round(weightKg * 1000) / 1000, codAmount };
}

export async function hubExtensionRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.get('/:id/capacity', {
    schema: { tags: ['Hubs'], summary: 'Hub capacity and current utilization' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const hub = await loadHub((request.params as any).id, request.user);
    const stock = await currentHubStock(String(hub._id));
    const capacity = Number(hub.capacity || 0);
    const utilizationPercent = capacity > 0 ? Math.round((stock.count / capacity) * 10000) / 100 : null;
    sendSuccess(reply, {
      hubId: hub._id,
      hubName: hub.name,
      hubCode: hub.code,
      capacity,
      currentParcels: stock.count,
      availableCapacity: capacity > 0 ? Math.max(0, capacity - stock.count) : null,
      utilizationPercent,
      status: capacity === 0 ? 'UNLIMITED' : stock.count >= capacity ? 'FULL' : utilizationPercent! >= 80 ? 'NEAR_CAPACITY' : 'AVAILABLE',
      currentWeightKg: stock.weightKg,
      currentCodValue: stock.codAmount,
      statuses: ACTIVE_PARCEL_STATUSES,
    });
  });

  app.put('/:id/capacity', {
    schema: { tags: ['Hubs'], summary: 'Update hub parcel capacity' },
    preHandler: [authorize(...WRITE_ROLES)],
  }, async (request, reply) => {
    const hub = await loadHub((request.params as any).id, request.user);
    const body = (request.body || {}) as any;
    const capacity = Number(body.capacity);
    if (!Number.isFinite(capacity) || capacity < 0) throw new BadRequestError('capacity must be a non-negative number');
    await Hub.updateOne({ _id: hub._id }, { $set: { capacity } });
    const stock = await currentHubStock(String(hub._id));
    sendSuccess(reply, {
      hubId: hub._id,
      capacity,
      currentParcels: stock.count,
      utilizationPercent: capacity > 0 ? Math.round((stock.count / capacity) * 10000) / 100 : null,
    }, 'Hub capacity updated');
  });

  app.get('/:id/reconciliation', {
    schema: { tags: ['Hubs'], summary: 'Hub stock reconciliation' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const hub = await loadHub((request.params as any).id, request.user);
    const query = (request.query || {}) as any;
    const dateKey = query.date ? String(query.date) : todayKey();
    const [stock, latest, byStatus] = await Promise.all([
      currentHubStock(String(hub._id)),
      HubReconciliation.findOne({ hubId: hub._id, date: dateKey }).sort({ createdAt: -1 }).lean(),
      Parcel.aggregate([
        { $match: { currentHubId: String(hub._id), status: { $in: ACTIVE_PARCEL_STATUSES } } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
    ]);
    sendSuccess(reply, {
      hubId: hub._id,
      date: dateKey,
      systemParcels: stock.count,
      systemWeightKg: stock.weightKg,
      systemCodValue: stock.codAmount,
      byStatus: Object.fromEntries((byStatus as any[]).map((r) => [r._id, r.count])),
      latestReconciliation: latest ? { ...(latest as any), id: (latest as any)._id } : null,
      physicalParcels: (latest as any)?.physicalParcels ?? null,
      difference: (latest as any)?.difference ?? 0,
      status: (latest as any)?.status || 'NOT_COUNTED',
    });
  });

  app.post('/:id/reconciliation', {
    schema: { tags: ['Hubs'], summary: 'Record physical hub stock count' },
    preHandler: [authorize(...RECON_ROLES)],
  }, async (request, reply) => {
    const hub = await loadHub((request.params as any).id, request.user);
    const body = (request.body || {}) as any;
    const physicalParcels = Number(body.physicalParcels);
    if (!Number.isFinite(physicalParcels) || physicalParcels < 0) throw new BadRequestError('physicalParcels is required');
    const dateKey = body.date ? String(body.date) : todayKey();
    const stock = await currentHubStock(String(hub._id));
    const physicalWeightKg = body.physicalWeightKg !== undefined ? Number(body.physicalWeightKg) : undefined;
    const difference = physicalParcels - stock.count;
    const record = await HubReconciliation.findOneAndUpdate(
      { hubId: hub._id, date: dateKey },
      {
        $set: {
          status: difference === 0 ? 'VERIFIED' : 'DISCREPANCY',
          systemParcels: stock.count,
          physicalParcels,
          difference,
          systemWeightKg: stock.weightKg,
          physicalWeightKg,
          notes: body.notes,
          countedBy: request.user!.id,
          countedAt: new Date(),
        },
      },
      { upsert: true, new: true },
    ).lean();
    sendCreated(reply, { ...(record as any), id: (record as any)._id }, 'Hub reconciliation recorded');
  });
}
