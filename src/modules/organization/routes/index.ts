import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@core/errors/index.js';
import { sendCreated, sendPaginated, sendSuccess } from '@core/utils/response.js';
import { UserRole } from '@core/types/index.js';
import { User } from '@dbmodels/models/index.js';
import {
  Branch,
  FinancialLedger,
  Franchise,
  Organization,
} from '@dbmodels/enterprise.models.js';
import { assertInScope, isGlobalScope, pageParams, pagedMeta, scopeFilter } from '@core/utils/scope.js';

const ADMIN_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN] as const;

function orgView(doc: any) {
  return { ...doc, id: doc._id };
}

export async function organizationRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.post('/', {
    schema: { tags: ['Organizations'], summary: 'Create organization' },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, async (request, reply) => {
    const body = (request.body || {}) as any;
    if (!body.name || !body.code) throw new BadRequestError('name and code are required');
    const code = String(body.code).trim().toUpperCase();
    const existing = await Organization.findOne({ code }).lean();
    if (existing) throw new ConflictError('Organization code already exists');
    if (body.parentOrganizationId) {
      const parent = await Organization.findById(body.parentOrganizationId).lean();
      if (!parent) throw new BadRequestError('parentOrganizationId does not exist');
    }
    const org = await Organization.create({
      name: String(body.name).trim(),
      code,
      type: body.type ? String(body.type).toUpperCase() : 'FRANCHISE_NETWORK',
      parentOrganizationId: body.parentOrganizationId,
      status: body.status ? String(body.status).toUpperCase() : 'ACTIVE',
      ownerUserId: body.ownerUserId || request.user!.id,
      phone: body.phone,
      email: body.email,
      address: body.address,
      district: body.district,
      division: body.division,
      settings: body.settings,
      createdBy: request.user!.id,
    });
    sendCreated(reply, orgView(org.toObject()), 'Organization created');
  });

  app.get('/', {
    schema: { tags: ['Organizations'], summary: 'List organizations' },
    preHandler: [authorize(...ADMIN_ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const actor = request.user!;
    const filter: Record<string, any> = {
      deletedAt: null,
      ...scopeFilter(actor, { organization: '_id' }),
    };
    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.type) filter.type = String(query.type).toUpperCase();
    if (query.search) {
      const rx = new RegExp(String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: rx }, { code: rx }, { email: rx }, { phone: rx }];
    }
    const [rows, total] = await Promise.all([
      Organization.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Organization.countDocuments(filter),
    ]);
    sendPaginated(reply, rows.map(orgView), pagedMeta(total, page, limit));
  });

  app.get('/:id', {
    schema: { tags: ['Organizations'], summary: 'Get organization details' },
    preHandler: [authorize(...ADMIN_ROLES)],
  }, async (request, reply) => {
    const org = await Organization.findById((request.params as any).id).lean();
    if (!org || (org as any).deletedAt) throw new NotFoundError('Organization not found');
    assertInScope(request.user!, org, { organization: '_id' });
    const [parent, children, branches, franchises] = await Promise.all([
      (org as any).parentOrganizationId
        ? Organization.findById((org as any).parentOrganizationId).select('name code status').lean()
        : null,
      Organization.find({ parentOrganizationId: (org as any)._id, deletedAt: null }).lean(),
      Branch.find({ organizationId: (org as any)._id, status: { $ne: 'ARCHIVED' } }).select('name code status type').lean(),
      Franchise.find({ organizationId: (org as any)._id, deletedAt: null }).select('name code status commissionRate').lean(),
    ]);
    sendSuccess(reply, {
      ...orgView(org),
      parent: parent || null,
      children,
      counts: { branches: branches.length, franchises: franchises.length, childOrganizations: children.length },
      branches,
      franchises,
    });
  });

  app.put('/:id', {
    schema: { tags: ['Organizations'], summary: 'Update organization' },
    preHandler: [authorize(...ADMIN_ROLES)],
  }, async (request, reply) => {
    const org = await Organization.findById((request.params as any).id).lean();
    if (!org || (org as any).deletedAt) throw new NotFoundError('Organization not found');
    assertInScope(request.user!, org, { organization: '_id' });
    const body = (request.body || {}) as any;
    const update: Record<string, any> = {};
    for (const field of ['name', 'type', 'status', 'phone', 'email', 'address', 'district', 'division', 'settings', 'ownerUserId', 'parentOrganizationId']) {
      if (body[field] !== undefined) update[field] = body[field];
    }
    if (body.status) update.status = String(body.status).toUpperCase();
    if (body.type) update.type = String(body.type).toUpperCase();
    if (body.parentOrganizationId === (org as any)._id) throw new BadRequestError('An organization cannot be its own parent');
    const updated = await Organization.findByIdAndUpdate((org as any)._id, { $set: update }, { new: true }).lean();
    sendSuccess(reply, orgView(updated), 'Organization updated');
  });

  app.get('/:id/structure', {
    schema: { tags: ['Organizations'], summary: 'Organization hierarchy' },
    preHandler: [authorize(...ADMIN_ROLES)],
  }, async (request, reply) => {
    const org = await Organization.findById((request.params as any).id).lean();
    if (!org) throw new NotFoundError('Organization not found');
    assertInScope(request.user!, org, { organization: '_id' });
    const [children, franchises, branches] = await Promise.all([
      Organization.find({ parentOrganizationId: (org as any)._id, deletedAt: null }).lean(),
      Franchise.find({ organizationId: (org as any)._id, deletedAt: null }).lean(),
      Branch.find({ organizationId: (org as any)._id, status: { $ne: 'ARCHIVED' } }).lean(),
    ]);
    const branchesByFranchise = new Map<string, any[]>();
    for (const branch of branches as any[]) {
      const key = String(branch.franchiseId || 'unassigned');
      if (!branchesByFranchise.has(key)) branchesByFranchise.set(key, []);
      branchesByFranchise.get(key)!.push({ id: branch._id, ...branch });
    }
    sendSuccess(reply, {
      organization: orgView(org),
      childOrganizations: children,
      franchises: (franchises as any[]).map((f) => ({
        ...orgView(f),
        branches: branchesByFranchise.get(String(f._id)) || [],
      })),
      unassignedBranches: branchesByFranchise.get('unassigned') || [],
    });
  });

  app.get('/:id/users', {
    schema: { tags: ['Organizations'], summary: 'Users in an organization' },
    preHandler: [authorize(...ADMIN_ROLES)],
  }, async (request, reply) => {
    const org = await Organization.findById((request.params as any).id).lean();
    if (!org) throw new NotFoundError('Organization not found');
    assertInScope(request.user!, org, { organization: '_id' });
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = { organizationId: (org as any)._id, deletedAt: null };
    if (query.role) filter.role = query.role;
    if (query.search) {
      const rx = new RegExp(String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ fullName: rx }, { phone: rx }, { email: rx }];
    }
    const [rows, total] = await Promise.all([
      User.find(filter)
        .select('fullName phone email role isActive organizationId franchiseId branchId hubId createdAt')
        .sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      User.countDocuments(filter),
    ]);
    sendPaginated(reply, rows.map((u: any) => ({ ...u, id: u._id })), pagedMeta(total, page, limit));
  });

  app.get('/:id/branches', {
    schema: { tags: ['Organizations'], summary: 'Branches of an organization' },
    preHandler: [authorize(...ADMIN_ROLES)],
  }, async (request, reply) => {
    const org = await Organization.findById((request.params as any).id).lean();
    if (!org) throw new NotFoundError('Organization not found');
    assertInScope(request.user!, org, { organization: '_id' });
    const query = (request.query || {}) as any;
    const filter: Record<string, any> = { organizationId: (org as any)._id };
    if (query.status) filter.status = String(query.status).toUpperCase();
    else filter.status = { $ne: 'ARCHIVED' };
    if (query.franchiseId) filter.franchiseId = query.franchiseId;
    const rows = await Branch.find(filter).sort({ name: 1 }).lean();
    sendSuccess(reply, { organizationId: (org as any)._id, total: rows.length, branches: rows.map((b: any) => ({ ...b, id: b._id })) });
  });

  app.get('/:id/franchises', {
    schema: { tags: ['Organizations'], summary: 'Franchises of an organization' },
    preHandler: [authorize(...ADMIN_ROLES)],
  }, async (request, reply) => {
    const org = await Organization.findById((request.params as any).id).lean();
    if (!org) throw new NotFoundError('Organization not found');
    assertInScope(request.user!, org, { organization: '_id' });
    const query = (request.query || {}) as any;
    const filter: Record<string, any> = { organizationId: (org as any)._id, deletedAt: null };
    if (query.status) filter.status = String(query.status).toUpperCase();
    const rows = await Franchise.find(filter).sort({ name: 1 }).lean();
    sendSuccess(reply, { organizationId: (org as any)._id, total: rows.length, franchises: rows.map((f: any) => ({ ...f, id: f._id })) });
  });

  app.get('/:id/financial-summary', {
    schema: { tags: ['Organizations'], summary: 'Organization financial summary' },
    preHandler: [authorize(...ADMIN_ROLES, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT)],
  }, async (request, reply) => {
    const org = await Organization.findById((request.params as any).id).lean();
    if (!org) throw new NotFoundError('Organization not found');
    assertInScope(request.user!, org, { organization: '_id' });
    const orgId = String((org as any)._id);
    const [ledgerAgg, byType, branches, franchises, pendingFranchiseSettlements] = await Promise.all([
      FinancialLedger.aggregate([
        { $match: { organizationId: orgId } },
        {
          $group: {
            _id: '$direction',
            total: { $sum: '$amount' },
            count: { $sum: 1 },
          },
        },
      ]),
      FinancialLedger.aggregate([
        { $match: { organizationId: orgId } },
        { $group: { _id: { type: '$type', direction: '$direction' }, total: { $sum: '$amount' }, count: { $sum: 1 } } },
      ]),
      Branch.countDocuments({ organizationId: orgId, status: { $ne: 'ARCHIVED' } }),
      Franchise.countDocuments({ organizationId: orgId, deletedAt: null }),
      FinancialLedger.countDocuments({ organizationId: orgId, type: 'FRANCHISE_SETTLEMENT' }),
    ]);
    const totals = { credit: 0, debit: 0 };
    for (const row of ledgerAgg as any[]) {
      if (row._id === 'CREDIT') totals.credit = row.total;
      if (row._id === 'DEBIT') totals.debit = row.total;
    }
    sendSuccess(reply, {
      organizationId: orgId,
      currency: 'BDT',
      branches,
      franchises,
      ledgerEntries: ledgerAgg.reduce((sum: number, r: any) => sum + r.count, 0),
      credits: totals.credit,
      debits: totals.debit,
      net: Math.round((totals.credit - totals.debit) * 100) / 100,
      byType: (byType as any[]).map((r) => ({ type: r._id.type, direction: r._id.direction, total: r.total, count: r.count })),
      franchiseSettlementEntries: pendingFranchiseSettlements,
    });
  });
}
