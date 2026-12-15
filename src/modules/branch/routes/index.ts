import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@core/errors/index.js';
import { sendCreated, sendPaginated, sendSuccess } from '@core/utils/response.js';
import { UserRole } from '@core/types/index.js';
import { Hub, Parcel, Rider, RiderDeposit, RiderWallet, User } from '@dbmodels/models/index.js';
import {
  Branch,
  BranchStaff,
  BranchTransfer,
  CodReconciliation,
  FinancialLedger,
  Franchise,
  FranchiseBranch,
  Organization,
} from '@dbmodels/enterprise.models.js';
import { assertInScope, pageParams, pagedMeta, scopeFilter } from '@core/utils/scope.js';

const ADMIN_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.FRANCHISE_ADMIN] as const;
const MANAGE_ROLES = [...ADMIN_ROLES, UserRole.BRANCH_MANAGER] as const;
const READ_ROLES = [...MANAGE_ROLES, UserRole.HUB_MANAGER, UserRole.OPERATIONS_MANAGER, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] as const;

const BRANCH_SCOPE = { organization: 'organizationId', franchise: 'franchiseId', branch: '_id' } as const;
const CHILD_SCOPE = { organization: 'organizationId', franchise: 'franchiseId', branch: 'branchId' } as const;

function view(doc: any) {
  return { ...doc, id: doc._id };
}

async function loadBranch(id: string, user: any) {
  const branch = await Branch.findById(id).lean();
  if (!branch) throw new NotFoundError('Branch not found');
  assertInScope(user, branch, BRANCH_SCOPE);
  return branch as any;
}

export async function branchRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.post('/', {
    schema: { tags: ['Branches'], summary: 'Create branch' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const body = (request.body || {}) as any;
    const actor = request.user!;
    if (!body.name || !body.code) throw new BadRequestError('name and code are required');
    const organizationId = body.organizationId || actor.organizationId;
    if (!organizationId) throw new BadRequestError('organizationId is required');
    if (actor.organizationId && String(organizationId) !== String(actor.organizationId)) {
      throw new ForbiddenError('Cannot create a branch outside your organization');
    }
    if (!(await Organization.findById(organizationId).lean())) throw new BadRequestError('organizationId does not exist');
    const franchiseId = body.franchiseId || actor.franchiseId;
    if (actor.franchiseId && franchiseId && String(franchiseId) !== String(actor.franchiseId)) {
      throw new ForbiddenError('Cannot create a branch for another franchise');
    }
    let franchise: any = null;
    if (franchiseId) {
      franchise = await Franchise.findById(franchiseId).lean();
      if (!franchise) throw new BadRequestError('franchiseId does not exist');
      if (String(franchise.organizationId) !== String(organizationId)) {
        throw new BadRequestError('Franchise does not belong to this organization');
      }
    }
    if (body.hubId) {
      const hub = await Hub.findById(body.hubId).select('_id').lean();
      if (!hub) throw new BadRequestError('hubId does not exist');
    }
    const code = String(body.code).trim().toUpperCase();
    if (await Branch.findOne({ code }).lean()) throw new ConflictError('Branch code already exists');
    const branch = await Branch.create({
      name: String(body.name).trim(),
      code,
      organizationId,
      franchiseId,
      hubId: body.hubId,
      type: body.type ? String(body.type).toUpperCase() : 'FRANCHISE_BRANCH',
      managerUserId: body.managerUserId,
      phone: body.phone,
      email: body.email,
      address: body.address,
      district: body.district,
      division: body.division,
      status: 'ACTIVE',
      workingHours: body.workingHours || [
        { day: 'SUN', open: '09:00', close: '18:00', closed: false },
        { day: 'MON', open: '09:00', close: '18:00', closed: false },
        { day: 'TUE', open: '09:00', close: '18:00', closed: false },
        { day: 'WED', open: '09:00', close: '18:00', closed: false },
        { day: 'THU', open: '09:00', close: '18:00', closed: false },
        { day: 'FRI', open: '09:00', close: '18:00', closed: true },
        { day: 'SAT', open: '09:00', close: '18:00', closed: false },
      ],
      capacity: body.capacity,
      createdBy: actor.id,
    });
    if (franchiseId) {
      await FranchiseBranch.findOneAndUpdate(
        { franchiseId, branchId: String((branch as any)._id) },
        { $set: { isActive: true, assignedBy: actor.id, assignedAt: new Date() } },
        { upsert: true, new: true },
      );
    }
    sendCreated(reply, view(branch.toObject()), 'Branch created');
  });

  app.get('/', {
    schema: { tags: ['Branches'], summary: 'List branches' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const actor = request.user!;
    const filter: Record<string, any> = scopeFilter(actor, BRANCH_SCOPE);
    if (query.status) filter.status = String(query.status).toUpperCase();
    else filter.status = { $ne: 'ARCHIVED' };
    if (query.organizationId && !actor.organizationId) filter.organizationId = query.organizationId;
    if (query.franchiseId && !actor.franchiseId) filter.franchiseId = query.franchiseId;
    if (query.hubId) filter.hubId = query.hubId;
    if (query.type) filter.type = String(query.type).toUpperCase();
    if (query.search) {
      const rx = new RegExp(String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: rx }, { code: rx }, { phone: rx }, { email: rx }, { district: rx }];
    }
    const [rows, total] = await Promise.all([
      Branch.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Branch.countDocuments(filter),
    ]);
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit));
  });

  app.get('/:id', {
    schema: { tags: ['Branches'], summary: 'Get branch details' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const branch = await loadBranch((request.params as any).id, request.user!);
    const [staff, riders, parcelCount, transfers] = await Promise.all([
      BranchStaff.countDocuments({ branchId: branch._id, isActive: true }),
      User.countDocuments({ role: UserRole.RIDER, branchId: branch._id, deletedAt: null }),
      Parcel.countDocuments({ $or: [{ originBranchId: branch._id }, { currentBranchId: branch._id }] }),
      BranchTransfer.countDocuments({ $or: [{ fromId: branch._id }, { toId: branch._id }] }),
    ]);
    sendSuccess(reply, { ...view(branch), counts: { staff, riders, parcels: parcelCount, transfers } });
  });

  app.put('/:id', {
    schema: { tags: ['Branches'], summary: 'Update branch' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const branch = await loadBranch((request.params as any).id, request.user!);
    const body = (request.body || {}) as any;
    const update: Record<string, any> = {};
    for (const field of ['name', 'franchiseId', 'hubId', 'type', 'managerUserId', 'phone', 'email', 'address', 'district', 'division', 'workingHours', 'capacity']) {
      if (body[field] !== undefined) update[field] = body[field];
    }
    if (body.type) update.type = String(body.type).toUpperCase();
    if (body.franchiseId) {
      const franchise = await Franchise.findById(body.franchiseId).lean();
      if (!franchise) throw new BadRequestError('franchiseId does not exist');
      update.organizationId = (franchise as any).organizationId;
    }
    const updated = await Branch.findByIdAndUpdate(branch._id, { $set: update }, { new: true }).lean();
    sendSuccess(reply, view(updated), 'Branch updated');
  });

  app.patch('/:id/status', {
    schema: { tags: ['Branches'], summary: 'Change branch status' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const branch = await loadBranch((request.params as any).id, request.user!);
    const status = String((request.body as any)?.status || '').toUpperCase();
    if (!['ACTIVE', 'SUSPENDED', 'INACTIVE'].includes(status)) {
      throw new BadRequestError('status must be ACTIVE, SUSPENDED or INACTIVE');
    }
    const updated = await Branch.findByIdAndUpdate(branch._id, { $set: { status } }, { new: true }).lean();
    sendSuccess(reply, view(updated), 'Branch status updated');
  });

  app.delete('/:id', {
    schema: { tags: ['Branches'], summary: 'Archive branch (soft delete)' },
    preHandler: [authorize(...ADMIN_ROLES)],
  }, async (request, reply) => {
    const branch = await loadBranch((request.params as any).id, request.user!);
    if (branch.status === 'ARCHIVED') throw new BadRequestError('Branch is already archived');
    const updated = await Branch.findByIdAndUpdate(
      branch._id,
      { $set: { status: 'ARCHIVED', archivedAt: new Date(), archivedBy: request.user!.id } },
      { new: true },
    ).lean();
    await BranchStaff.updateMany({ branchId: branch._id, isActive: true }, { $set: { isActive: false } });
    sendSuccess(reply, view(updated), 'Branch archived');
  });

  // ---- Staff --------------------------------------------------------------
  app.get('/:id/staff', {
    schema: { tags: ['Branches'], summary: 'List branch staff' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const branch = await loadBranch((request.params as any).id, request.user!);
    const rows = await BranchStaff.find({ branchId: branch._id, isActive: true }).sort({ assignedAt: -1 }).lean();
    const users = await User.find({ _id: { $in: rows.map((r: any) => r.userId) } })
      .select('fullName phone email role isActive').lean();
    const userMap = new Map((users as any[]).map((u) => [String(u._id), u]));
    sendSuccess(reply, {
      branchId: branch._id,
      total: rows.length,
      staff: rows.map((r: any) => ({ ...view(r), user: userMap.get(String(r.userId)) ? { id: r.userId, ...userMap.get(String(r.userId)) } : null })),
    });
  });

  app.post('/:id/staff', {
    schema: { tags: ['Branches'], summary: 'Assign staff to a branch' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const branch = await loadBranch((request.params as any).id, request.user!);
    const body = (request.body || {}) as any;
    if (!body.userId) throw new BadRequestError('userId is required');
    const user = await User.findById(body.userId).select('fullName phone email role').lean();
    if (!user) throw new NotFoundError('User not found');
    const assignment = await BranchStaff.findOneAndUpdate(
      { branchId: branch._id, userId: body.userId },
      {
        $set: {
          designation: body.designation,
          role: body.role || (user as any).role,
          assignedBy: request.user!.id,
          assignedAt: new Date(),
          isActive: true,
        },
      },
      { upsert: true, new: true },
    ).lean();
    await User.updateOne({ _id: body.userId }, { $set: { branchId: String(branch._id), ...(branch.franchiseId ? { franchiseId: branch.franchiseId } : {}), organizationId: branch.organizationId } });
    sendCreated(reply, { ...view(assignment), user: { id: (user as any)._id, ...user } }, 'Staff assigned to branch');
  });

  app.delete('/:id/staff/:userId', {
    schema: { tags: ['Branches'], summary: 'Remove staff from a branch' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const branch = await loadBranch((request.params as any).id, request.user!);
    const { userId } = request.params as any;
    const result = await BranchStaff.updateOne({ branchId: branch._id, userId, isActive: true }, { $set: { isActive: false } });
    if (result.matchedCount === 0) throw new NotFoundError('Branch staff assignment not found');
    sendSuccess(reply, { branchId: branch._id, userId, removed: true }, 'Staff removed from branch');
  });

  app.get('/:id/riders', {
    schema: { tags: ['Branches'], summary: 'List riders attached to a branch' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const branch = await loadBranch((request.params as any).id, request.user!);
    const staff = await BranchStaff.find({ branchId: branch._id, isActive: true }).select('userId').lean();
    const userIds = staff.map((s: any) => String(s.userId));
    const users = await User.find({
      deletedAt: null,
      $or: [{ role: UserRole.RIDER, branchId: branch._id }, ...(userIds.length ? [{ _id: { $in: userIds }, role: UserRole.RIDER }] : [])],
    }).select('fullName phone email role isActive branchId').lean();
    const riders = await Rider.find({ userId: { $in: users.map((u: any) => u._id) } }).lean();
    const riderMap = new Map((riders as any[]).map((r) => [String(r.userId), r]));
    sendSuccess(reply, {
      branchId: branch._id,
      total: users.length,
      riders: users.map((u: any) => ({
        id: u._id,
        user: { ...u, id: u._id },
        rider: riderMap.get(String(u._id)) ? { id: riderMap.get(String(u._id))._id, ...riderMap.get(String(u._id)) } : null,
      })),
    });
  });

  // ---- Parcels / COD / ledger / performance -------------------------------
  app.get('/:id/parcels', {
    schema: { tags: ['Branches'], summary: 'List parcels linked to a branch' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const branch = await loadBranch((request.params as any).id, request.user!);
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = { $or: [{ originBranchId: branch._id }, { currentBranchId: branch._id }] };
    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.search) {
      const rx = new RegExp(String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$and = [{ $or: [{ trackingNumber: rx }, { recipientPhone: rx }, { recipientName: rx }] }];
    }
    const [rows, total] = await Promise.all([
      Parcel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Parcel.countDocuments(filter),
    ]);
    sendPaginated(reply, rows.map((p: any) => ({ ...p, id: p._id })), pagedMeta(total, page, limit));
  });

  app.get('/:id/cod', {
    schema: { tags: ['Branches'], summary: 'Branch COD summary' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const branch = await loadBranch((request.params as any).id, request.user!);
    const hubIds = [branch.hubId, branch._id, branch.code].filter(Boolean) as string[];
    const filter = { hubId: { $in: hubIds } };
    const [agg, walletAgg, reconciliation] = await Promise.all([
      RiderDeposit.aggregate([
        { $match: { ...filter, status: { $ne: 'COLLECTED' } } },
        { $group: { _id: '$status', total: { $sum: '$amount' }, count: { $sum: 1 } } },
      ]),
      RiderWallet.aggregate([{ $group: { _id: null, codBalance: { $sum: '$codBalance' }, codDeposited: { $sum: '$codDeposited' } } }]),
      CodReconciliation.findOne({ $or: [{ branchId: branch._id }, ...(branch.hubId ? [{ hubId: branch.hubId }] : [])] }).sort({ createdAt: -1 }).lean(),
    ]);
    const byStatus: Record<string, { total: number; count: number }> = {};
    for (const row of agg as any[]) byStatus[row._id] = { total: row.total, count: row.count };
    const pendingHandovers = (byStatus.SUBMITTED?.count || 0) + (byStatus.VERIFIED?.count || 0) + (byStatus.DISPUTED?.count || 0);
    sendSuccess(reply, {
      branchId: branch._id,
      hubId: branch.hubId || null,
      byStatus,
      totals: {
        collected: byStatus.COLLECTED?.total || 0,
        submitted: byStatus.SUBMITTED?.total || 0,
        verified: byStatus.VERIFIED?.total || 0,
        approved: byStatus.APPROVED?.total || 0,
        rejected: byStatus.REJECTED?.total || 0,
        disputed: byStatus.DISPUTED?.total || 0,
      },
      pendingHandovers,
      riderOutstandingCash: Number(((walletAgg as any[])[0] as any)?.codBalance || 0),
      riderDeposited: Number(((walletAgg as any[])[0] as any)?.codDeposited || 0),
      latestReconciliation: reconciliation || null,
    });
  });

  app.get('/:id/ledger', {
    schema: { tags: ['Branches'], summary: 'Branch financial ledger' },
    preHandler: [authorize(...READ_ROLES, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT)],
  }, async (request, reply) => {
    const branch = await loadBranch((request.params as any).id, request.user!);
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = { branchId: branch._id };
    if (query.type) filter.type = query.type;
    if (query.direction) filter.direction = String(query.direction).toUpperCase();
    if (query.from || query.to) {
      filter.createdAt = {};
      if (query.from) filter.createdAt.$gte = new Date(query.from);
      if (query.to) filter.createdAt.$lte = new Date(query.to);
    }
    const [rows, total, agg] = await Promise.all([
      FinancialLedger.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      FinancialLedger.countDocuments(filter),
      FinancialLedger.aggregate([
        { $match: { branchId: branch._id } },
        { $group: { _id: '$direction', total: { $sum: '$amount' } } },
      ]),
    ]);
    const credits = Number((agg as any[]).find((r) => r._id === 'CREDIT')?.total || 0);
    const debits = Number((agg as any[]).find((r) => r._id === 'DEBIT')?.total || 0);
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit), 'Success', {
      summary: { credits, debits, net: Math.round((credits - debits) * 100) / 100, currency: 'BDT' },
    });
  });

  app.get('/:id/performance', {
    schema: { tags: ['Branches'], summary: 'Branch performance report' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const branch = await loadBranch((request.params as any).id, request.user!);
    const [parcelStatus, staffCount, riderCount, transfersOut, transfersIn, depositsAgg] = await Promise.all([
      Parcel.aggregate([
        { $match: { $or: [{ originBranchId: branch._id }, { currentBranchId: branch._id }] } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      BranchStaff.countDocuments({ branchId: branch._id, isActive: true }),
      User.countDocuments({ role: UserRole.RIDER, branchId: branch._id, deletedAt: null }),
      BranchTransfer.countDocuments({ fromId: branch._id }),
      BranchTransfer.countDocuments({ toId: branch._id }),
      RiderDeposit.aggregate([
        { $match: { hubId: { $in: [branch.hubId, branch._id, branch.code].filter(Boolean) }, status: 'APPROVED' } },
        { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
      ]),
    ]);
    const byStatus: Record<string, number> = {};
    let totalParcels = 0;
    for (const row of parcelStatus as any[]) {
      byStatus[row._id] = row.count;
      totalParcels += row.count;
    }
    const delivered = byStatus.DELIVERED || 0;
    const deposits = (depositsAgg as any[])[0] || {};
    sendSuccess(reply, {
      branchId: branch._id,
      staff: staffCount,
      riders: riderCount,
      parcels: {
        total: totalParcels,
        delivered,
        byStatus,
        deliverySuccessRate: totalParcels ? Math.round((delivered / totalParcels) * 10000) / 100 : 0,
      },
      transfers: { outbound: transfersOut, inbound: transfersIn },
      cod: { approvedAmount: deposits.total || 0, approvedHandovers: deposits.count || 0 },
    });
  });

  app.get('/:id/working-hours', {
    schema: { tags: ['Branches'], summary: 'Get branch working hours' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const branch = await loadBranch((request.params as any).id, request.user!);
    sendSuccess(reply, { branchId: branch._id, workingHours: branch.workingHours || [] });
  });

  app.put('/:id/working-hours', {
    schema: { tags: ['Branches'], summary: 'Update branch working hours' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const branch = await loadBranch((request.params as any).id, request.user!);
    const body = (request.body || {}) as any;
    const workingHours = body.workingHours ?? body;
    if (!workingHours || (!Array.isArray(workingHours) && typeof workingHours !== 'object')) {
      throw new BadRequestError('workingHours array or object is required');
    }
    const updated = await Branch.findByIdAndUpdate(branch._id, { $set: { workingHours } }, { new: true }).lean();
    sendSuccess(reply, { branchId: branch._id, workingHours: (updated as any).workingHours }, 'Working hours updated');
  });
}
