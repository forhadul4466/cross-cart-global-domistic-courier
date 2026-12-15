import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@core/errors/index.js';
import { sendCreated, sendPaginated, sendSuccess } from '@core/utils/response.js';
import { UserRole } from '@core/types/index.js';
import { Parcel, User } from '@dbmodels/models/index.js';
import {
  Branch,
  BranchStaff,
  BranchTransfer,
  FinancialLedger,
  Franchise,
  FranchiseBranch,
  FranchiseCommissionRule,
  FranchiseDocument,
  FranchiseSettlement,
  Organization,
} from '@dbmodels/enterprise.models.js';
import { assertInScope, isGlobalScope, newNumber, pageParams, pagedMeta, scopeFilter } from '@core/utils/scope.js';
import { postLedgerEntry } from '@core/utils/ledger.js';

const ADMIN_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.FRANCHISE_ADMIN] as const;
const MANAGE_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN] as const;
const READ_ROLES = [...ADMIN_ROLES, UserRole.BRANCH_MANAGER, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.OPERATIONS_MANAGER] as const;

const FRANCHISE_SCOPE = { organization: 'organizationId', franchise: '_id' } as const;
const CHILD_SCOPE = { organization: 'organizationId', franchise: 'franchiseId', branch: '_id' } as const;

function view(doc: any) {
  return { ...doc, id: doc._id };
}

async function loadFranchise(id: string, user: any) {
  const franchise = await Franchise.findById(id).lean();
  if (!franchise || (franchise as any).deletedAt) throw new NotFoundError('Franchise not found');
  assertInScope(user, franchise, FRANCHISE_SCOPE);
  return franchise as any;
}

async function loadOwnedBranch(franchiseId: string, branchId: string) {
  const branch = await Branch.findById(branchId).lean();
  if (!branch) throw new NotFoundError('Branch not found');
  if (String((branch as any).franchiseId || '') && String((branch as any).franchiseId) !== franchiseId) {
    throw new ConflictError('Branch is already assigned to another franchise');
  }
  return branch as any;
}

export async function franchiseRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.post('/', {
    schema: { tags: ['Franchises'], summary: 'Create franchise' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const body = (request.body || {}) as any;
    const actor = request.user!;
    if (!body.name || !body.code) throw new BadRequestError('name and code are required');
    const organizationId = body.organizationId || actor.organizationId;
    if (!organizationId) throw new BadRequestError('organizationId is required');
    if (actor.organizationId && String(organizationId) !== String(actor.organizationId)) {
      throw new ForbiddenError('Cannot create a franchise outside your organization');
    }
    const org = await Organization.findById(organizationId).lean();
    if (!org) throw new BadRequestError('organizationId does not exist');
    const code = String(body.code).trim().toUpperCase();
    if (await Franchise.findOne({ code }).lean()) throw new ConflictError('Franchise code already exists');
    const franchise = await Franchise.create({
      name: String(body.name).trim(),
      code,
      organizationId,
      ownerUserId: body.ownerUserId,
      ownerName: body.ownerName,
      ownerPhone: body.ownerPhone,
      ownerEmail: body.ownerEmail,
      address: body.address,
      district: body.district,
      division: body.division,
      territory: body.territory,
      status: 'PENDING',
      commissionRate: Number(body.commissionRate) || 0,
      notes: body.notes,
      createdBy: actor.id,
    });
    if (body.commissionRate !== undefined) {
      await FranchiseCommissionRule.create({
        franchiseId: String((franchise as any)._id),
        ratePercent: Number(body.commissionRate),
        fixedFee: Number(body.fixedFee) || 0,
        tiers: body.tiers || [],
        effectiveFrom: body.effectiveFrom || new Date(),
        notes: 'Initial commission rule',
        isActive: true,
        updatedBy: actor.id,
      });
    }
    sendCreated(reply, view(franchise.toObject()), 'Franchise created');
  });

  app.get('/', {
    schema: { tags: ['Franchises'], summary: 'List franchises' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const actor = request.user!;
    const filter: Record<string, any> = {
      deletedAt: null,
      ...scopeFilter(actor, FRANCHISE_SCOPE),
    };
    if (query.organizationId && !actor.organizationId) filter.organizationId = query.organizationId;
    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.search) {
      const rx = new RegExp(String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: rx }, { code: rx }, { ownerName: rx }, { ownerPhone: rx }, { ownerEmail: rx }];
    }
    const [rows, total] = await Promise.all([
      Franchise.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Franchise.countDocuments(filter),
    ]);
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit));
  });

  app.get('/:id', {
    schema: { tags: ['Franchises'], summary: 'Get franchise details' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const franchise = await loadFranchise((request.params as any).id, request.user!);
    const [branchCount, settlementCount, ledgerCount, rule] = await Promise.all([
      FranchiseBranch.countDocuments({ franchiseId: (franchise as any)._id, isActive: true }),
      FranchiseSettlement.countDocuments({ franchiseId: (franchise as any)._id }),
      FinancialLedger.countDocuments({ franchiseId: (franchise as any)._id }),
      FranchiseCommissionRule.findOne({ franchiseId: (franchise as any)._id, isActive: true }).sort({ createdAt: -1 }).lean(),
    ]);
    sendSuccess(reply, {
      ...view(franchise),
      counts: { branches: branchCount, settlements: settlementCount, ledgerEntries: ledgerCount },
      commissionRule: rule || null,
    });
  });

  app.put('/:id', {
    schema: { tags: ['Franchises'], summary: 'Update franchise' },
    preHandler: [authorize(...ADMIN_ROLES)],
  }, async (request, reply) => {
    const franchise = await loadFranchise((request.params as any).id, request.user!);
    const body = (request.body || {}) as any;
    const update: Record<string, any> = {};
    for (const field of ['name', 'ownerUserId', 'ownerName', 'ownerPhone', 'ownerEmail', 'address', 'district', 'division', 'territory', 'notes']) {
      if (body[field] !== undefined) update[field] = body[field];
    }
    if (body.commissionRate !== undefined) update.commissionRate = Number(body.commissionRate);
    const updated = await Franchise.findByIdAndUpdate((franchise as any)._id, { $set: update }, { new: true }).lean();
    sendSuccess(reply, view(updated), 'Franchise updated');
  });

  app.patch('/:id/status', {
    schema: { tags: ['Franchises'], summary: 'Change franchise status' },
    preHandler: [authorize(...ADMIN_ROLES)],
  }, async (request, reply) => {
    const franchise = await loadFranchise((request.params as any).id, request.user!);
    const status = String((request.body as any)?.status || '').toUpperCase();
    if (!['ACTIVE', 'SUSPENDED', 'PENDING', 'INACTIVE'].includes(status)) {
      throw new BadRequestError('status must be ACTIVE, SUSPENDED, PENDING or INACTIVE');
    }
    const updated = await Franchise.findByIdAndUpdate((franchise as any)._id, { $set: { status } }, { new: true }).lean();
    sendSuccess(reply, view(updated), 'Franchise status updated');
  });

  app.post('/:id/approve', {
    schema: { tags: ['Franchises'], summary: 'Approve franchise application' },
    preHandler: [authorize(...MANAGE_ROLES, UserRole.FRANCHISE_ADMIN)],
  }, async (request, reply) => {
    const actor = request.user!;
    if (![UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN].includes(actor.role as any)) {
      throw new ForbiddenError('Only organization admins can approve franchises');
    }
    const franchise = await loadFranchise((request.params as any).id, actor);
    if (!['PENDING', 'REJECTED'].includes(String(franchise.status))) {
      throw new BadRequestError(`Franchise in ${franchise.status} status cannot be approved`);
    }
    const updated = await Franchise.findByIdAndUpdate(
      franchise._id,
      { $set: { status: 'ACTIVE', approvedBy: actor.id, approvedAt: new Date(), rejectionReason: null } },
      { new: true },
    ).lean();
    sendSuccess(reply, view(updated), 'Franchise approved');
  });

  app.post('/:id/reject', {
    schema: { tags: ['Franchises'], summary: 'Reject franchise application' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const franchise = await loadFranchise((request.params as any).id, request.user!);
    if (!['PENDING', 'APPROVED'].includes(String(franchise.status))) {
      throw new BadRequestError(`Franchise in ${franchise.status} status cannot be rejected`);
    }
    const reason = (request.body as any)?.reason || (request.body as any)?.rejectionReason;
    if (!reason) throw new BadRequestError('reason is required');
    const updated = await Franchise.findByIdAndUpdate(
      franchise._id,
      { $set: { status: 'REJECTED', rejectedBy: request.user!.id, rejectedAt: new Date(), rejectionReason: String(reason) } },
      { new: true },
    ).lean();
    sendSuccess(reply, view(updated), 'Franchise rejected');
  });

  // ---- Branches -----------------------------------------------------------
  app.get('/:id/branches', {
    schema: { tags: ['Franchises'], summary: 'List franchise branches' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const franchise = await loadFranchise((request.params as any).id, request.user!);
    const branches = await Branch.find({ franchiseId: (franchise as any)._id, status: { $ne: 'ARCHIVED' } }).sort({ name: 1 }).lean();
    sendSuccess(reply, { franchiseId: (franchise as any)._id, total: branches.length, branches: branches.map(view) });
  });

  app.post('/:id/branches', {
    schema: { tags: ['Franchises'], summary: 'Assign a branch to a franchise' },
    preHandler: [authorize(...ADMIN_ROLES)],
  }, async (request, reply) => {
    const franchise = await loadFranchise((request.params as any).id, request.user!);
    const body = (request.body || {}) as any;
    if (!body.branchId) throw new BadRequestError('branchId is required');
    const branch = await loadOwnedBranch(String(franchise._id), String(body.branchId));
    assertInScope(request.user!, branch, CHILD_SCOPE);
    await Branch.updateOne(
      { _id: branch._id },
      { $set: { franchiseId: String(franchise._id), organizationId: String(franchise.organizationId) } },
    );
    const link = await FranchiseBranch.findOneAndUpdate(
      { franchiseId: String(franchise._id), branchId: String(branch._id) },
      { $set: { isActive: true, assignedBy: request.user!.id, assignedAt: new Date() } },
      { upsert: true, new: true },
    ).lean();
    sendCreated(reply, { franchiseId: franchise._id, branchId: branch._id, branch: view({ ...branch, franchiseId: franchise._id }), link }, 'Branch assigned');
  });

  // ---- Commission ---------------------------------------------------------
  app.get('/:id/commission', {
    schema: { tags: ['Franchises'], summary: 'Commission summary for a franchise' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const franchise = await loadFranchise((request.params as any).id, request.user!);
    const [rule, settlements] = await Promise.all([
      FranchiseCommissionRule.findOne({ franchiseId: (franchise as any)._id, isActive: true }).sort({ createdAt: -1 }).lean(),
      FranchiseSettlement.find({ franchiseId: (franchise as any)._id }).select('grossAmount commissionAmount netPayable status periodStart periodEnd').lean(),
    ]);
    const commissionTotal = settlements.reduce((s: number, x: any) => s + Number(x.commissionAmount || 0), 0);
    const grossTotal = settlements.reduce((s: number, x: any) => s + Number(x.grossAmount || 0), 0);
    sendSuccess(reply, {
      franchiseId: franchise._id,
      ratePercent: rule ? (rule as any).ratePercent : Number(franchise.commissionRate || 0),
      fixedFee: rule ? (rule as any).fixedFee : 0,
      tiers: rule ? (rule as any).tiers : [],
      rule: rule || null,
      summary: { grossTotal, commissionTotal, settlements: settlements.length },
    });
  });

  app.put('/:id/commission', {
    schema: { tags: ['Franchises'], summary: 'Update commission rules for a franchise' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const franchise = await loadFranchise((request.params as any).id, request.user!);
    const body = (request.body || {}) as any;
    const ratePercent = Number(body.ratePercent);
    if (!Number.isFinite(ratePercent) || ratePercent < 0 || ratePercent > 100) {
      throw new BadRequestError('ratePercent must be between 0 and 100');
    }
    await FranchiseCommissionRule.updateMany({ franchiseId: franchise._id, isActive: true }, { $set: { isActive: false } });
    const rule = await FranchiseCommissionRule.create({
      franchiseId: franchise._id,
      ratePercent,
      fixedFee: Number(body.fixedFee) || 0,
      tiers: body.tiers || [],
      effectiveFrom: body.effectiveFrom ? new Date(body.effectiveFrom) : new Date(),
      notes: body.notes,
      isActive: true,
      updatedBy: request.user!.id,
    });
    await Franchise.updateOne({ _id: franchise._id }, { $set: { commissionRate: ratePercent } });
    sendSuccess(reply, view(rule.toObject()), 'Commission rule updated');
  });

  // ---- Settlements --------------------------------------------------------
  app.get('/:id/settlements', {
    schema: { tags: ['Franchises'], summary: 'List franchise settlements' },
    preHandler: [authorize(...READ_ROLES, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT)],
  }, async (request, reply) => {
    const franchise = await loadFranchise((request.params as any).id, request.user!);
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = { franchiseId: franchise._id };
    if (query.status) filter.status = String(query.status).toUpperCase();
    const [rows, total] = await Promise.all([
      FranchiseSettlement.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      FranchiseSettlement.countDocuments(filter),
    ]);
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit));
  });

  app.post('/:id/settlements', {
    schema: { tags: ['Franchises'], summary: 'Create a franchise settlement' },
    preHandler: [authorize(...MANAGE_ROLES, UserRole.FRANCHISE_ADMIN)],
  }, async (request, reply) => {
    const franchise = await loadFranchise((request.params as any).id, request.user!);
    const body = (request.body || {}) as any;
    if (!body.periodStart || !body.periodEnd) throw new BadRequestError('periodStart and periodEnd are required');
    const periodStart = new Date(body.periodStart);
    const periodEnd = new Date(body.periodEnd);
    if (Number.isNaN(periodStart.getTime()) || Number.isNaN(periodEnd.getTime())) throw new BadRequestError('Invalid period dates');
    if (periodEnd < periodStart) throw new BadRequestError('periodEnd must be after periodStart');
    const branches = await Branch.find({ franchiseId: franchise._id }).select('_id').lean();
    const branchIds = branches.map((b: any) => String(b._id));
    const parcelMatch: Record<string, any> = {
      status: 'DELIVERED',
      deliveredAt: { $gte: periodStart, $lte: periodEnd },
      $or: [{ franchiseId: String(franchise._id) }, ...(branchIds.length ? [{ originBranchId: { $in: branchIds } }, { currentBranchId: { $in: branchIds } }] : [])],
    };
    const agg = await Parcel.aggregate([
      { $match: parcelMatch },
      { $group: { _id: null, gross: { $sum: { $add: [{ $ifNull: ['$codAmount', 0] }, { $ifNull: ['$deliveryCharge', 0] }] } }, parcels: { $sum: 1 } } },
    ]);
    const computedGross = Number((agg as any[])[0]?.gross || 0);
    const parcels = Number((agg as any[])[0]?.parcels || 0);
    const grossAmount = body.grossAmount !== undefined ? Number(body.grossAmount) : computedGross;
    if (!Number.isFinite(grossAmount) || grossAmount < 0) throw new BadRequestError('grossAmount must be a non-negative number');
    const rule = await FranchiseCommissionRule.findOne({ franchiseId: franchise._id, isActive: true }).sort({ createdAt: -1 }).lean();
    const commissionRate = rule ? Number((rule as any).ratePercent) : Number(franchise.commissionRate || 0);
    const fixedFee = rule ? Number((rule as any).fixedFee || 0) : 0;
    const commissionAmount = Math.round(((grossAmount * commissionRate) / 100 + fixedFee) * 100) / 100;
    const netPayable = Math.round((grossAmount - commissionAmount) * 100) / 100;
    const settlement = await FranchiseSettlement.create({
      settlementNumber: newNumber('FS'),
      franchiseId: franchise._id,
      organizationId: franchise.organizationId,
      periodStart,
      periodEnd,
      grossAmount,
      commissionRate,
      commissionAmount,
      netPayable,
      status: 'PENDING',
      notes: body.notes,
      createdBy: request.user!.id,
    });
    sendCreated(reply, { ...view(settlement.toObject()), parcelsCounted: parcels }, 'Franchise settlement created');
  });

  app.post('/:id/settlements/:settlementId/approve', {
    schema: { tags: ['Franchises'], summary: 'Approve a franchise settlement' },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.FINANCE_MANAGER)],
  }, async (request, reply) => {
    const franchise = await loadFranchise((request.params as any).id, request.user!);
    const { settlementId } = request.params as any;
    const settlement = await FranchiseSettlement.findOne({ _id: settlementId, franchiseId: franchise._id });
    if (!settlement) throw new NotFoundError('Franchise settlement not found');
    if (String((settlement as any).status) !== 'PENDING') {
      throw new BadRequestError(`Settlement in ${(settlement as any).status} status cannot be approved`);
    }
    (settlement as any).status = 'APPROVED';
    (settlement as any).approvedBy = request.user!.id;
    (settlement as any).approvedAt = new Date();
    await settlement.save();
    const doc = (settlement as any).toObject();
    if (Number(doc.grossAmount) > 0) {
      await postLedgerEntry({
        organizationId: doc.organizationId,
        franchiseId: doc.franchiseId,
        type: 'FRANCHISE_SETTLEMENT',
        direction: 'CREDIT',
        amount: Number(doc.grossAmount),
        referenceType: 'FranchiseSettlement',
        referenceId: doc._id,
        description: `Franchise settlement ${doc.settlementNumber} gross collection`,
      }, request.user!.id);
    }
    if (Number(doc.commissionAmount) > 0) {
      await postLedgerEntry({
        organizationId: doc.organizationId,
        franchiseId: doc.franchiseId,
        type: 'COMMISSION',
        direction: 'DEBIT',
        amount: Number(doc.commissionAmount),
        referenceType: 'FranchiseSettlement',
        referenceId: doc._id,
        description: `Franchise commission ${doc.settlementNumber} (${doc.commissionRate}%)`,
      }, request.user!.id);
    }
    sendSuccess(reply, view(doc), 'Franchise settlement approved');
  });

  // ---- Ledger / performance / documents ----------------------------------
  app.get('/:id/ledger', {
    schema: { tags: ['Franchises'], summary: 'Franchise financial ledger' },
    preHandler: [authorize(...READ_ROLES, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT)],
  }, async (request, reply) => {
    const franchise = await loadFranchise((request.params as any).id, request.user!);
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = { franchiseId: franchise._id };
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
        { $match: { franchiseId: franchise._id } },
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
    schema: { tags: ['Franchises'], summary: 'Franchise performance report' },
    preHandler: [authorize(...READ_ROLES, UserRole.OPERATIONS_MANAGER)],
  }, async (request, reply) => {
    const franchise = await loadFranchise((request.params as any).id, request.user!);
    const branches = await Branch.find({ franchiseId: franchise._id }).select('_id status').lean();
    const branchIds = branches.map((b: any) => String(b._id));
    const branchFilter = branchIds.length ? { $in: branchIds } : { $in: ['__none__'] };
    const [parcelStatus, transferCount, transfersInTransit, staffCount, riderCount, settlementsAgg] = await Promise.all([
      Parcel.aggregate([
        { $match: { $or: [{ franchiseId: String(franchise._id) }, { originBranchId: branchFilter }, { currentBranchId: branchFilter }] } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      BranchTransfer.countDocuments({ $or: [{ franchiseId: String(franchise._id) }, { fromId: branchFilter }, { toId: branchFilter }] }),
      BranchTransfer.countDocuments({ status: { $in: ['DISPATCHED', 'IN_TRANSIT', 'DISCREPANCY'] }, $or: [{ franchiseId: String(franchise._id) }, { fromId: branchFilter }, { toId: branchFilter }] }),
      BranchStaff.countDocuments({ branchId: branchFilter, isActive: true }),
      User.countDocuments({ role: UserRole.RIDER, branchId: branchFilter, deletedAt: null }),
      FranchiseSettlement.aggregate([
        { $match: { franchiseId: String(franchise._id) } },
        { $group: { _id: null, gross: { $sum: '$grossAmount' }, commission: { $sum: '$commissionAmount' }, net: { $sum: '$netPayable' }, count: { $sum: 1 } } },
      ]),
    ]);
    const byStatus: Record<string, number> = {};
    let totalParcels = 0;
    for (const row of parcelStatus as any[]) {
      byStatus[row._id] = row.count;
      totalParcels += row.count;
    }
    const delivered = byStatus.DELIVERED || 0;
    const settled = (settlementsAgg as any[])[0] || {};
    sendSuccess(reply, {
      franchiseId: franchise._id,
      branches: { total: branches.length, active: branches.filter((b: any) => b.status === 'ACTIVE').length },
      staff: staffCount,
      riders: riderCount,
      parcels: {
        total: totalParcels,
        delivered,
        byStatus,
        deliverySuccessRate: totalParcels ? Math.round((delivered / totalParcels) * 10000) / 100 : 0,
      },
      transfers: { total: transferCount, activeOrInTransit: transfersInTransit },
      settlements: { count: settled.count || 0, gross: settled.gross || 0, commission: settled.commission || 0, netPayable: settled.net || 0 },
    });
  });

  app.get('/:id/documents', {
    schema: { tags: ['Franchises'], summary: 'List franchise documents' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const franchise = await loadFranchise((request.params as any).id, request.user!);
    const documents = await FranchiseDocument.find({ franchiseId: franchise._id }).sort({ createdAt: -1 }).lean();
    sendSuccess(reply, { franchiseId: franchise._id, total: documents.length, documents: documents.map(view) });
  });

  app.post('/:id/documents', {
    schema: { tags: ['Franchises'], summary: 'Upload a franchise document record' },
    preHandler: [authorize(...ADMIN_ROLES)],
  }, async (request, reply) => {
    const franchise = await loadFranchise((request.params as any).id, request.user!);
    const body = (request.body || {}) as any;
    if (!body.title || !body.url) throw new BadRequestError('title and url are required');
    const doc = await FranchiseDocument.create({
      franchiseId: franchise._id,
      title: String(body.title),
      type: body.type ? String(body.type).toUpperCase() : 'OTHER',
      url: String(body.url),
      fileName: body.fileName,
      notes: body.notes,
      uploadedBy: request.user!.id,
      status: 'UPLOADED',
    });
    sendCreated(reply, view(doc.toObject()), 'Document added');
  });
}
