import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '@core/errors/index.js';
import { sendCreated, sendPaginated, sendSuccess } from '@core/utils/response.js';
import { UserRole, AuthUser } from '@core/types/index.js';
import {
  Parcel,
  Rider,
  RiderDeposit,
  RiderWallet,
  Settlement,
} from '@dbmodels/models/index.js';
import { Branch, CodReconciliation } from '@dbmodels/enterprise.models.js';
import { CodService } from '@modules/cod/services/cod.service.js';
import { SettlementService } from '@modules/settlement/services/settlement.service.js';
import { isGlobalScope, newNumber, pageParams, pagedMeta, todayKey } from '@core/utils/scope.js';
import { postLedgerEntry } from '@core/utils/ledger.js';

const FIELD_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.RIDER, UserRole.ORGANIZATION_ADMIN, UserRole.FRANCHISE_ADMIN, UserRole.BRANCH_MANAGER] as const;
const VERIFY_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.ORGANIZATION_ADMIN, UserRole.FRANCHISE_ADMIN, UserRole.BRANCH_MANAGER, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] as const;
const FINANCE_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.ORGANIZATION_ADMIN] as const;
const READ_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.FRANCHISE_ADMIN, UserRole.BRANCH_MANAGER, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.OPERATIONS_MANAGER] as const;

const codService = new CodService();
const settlementService = new SettlementService();

function view(doc: any) {
  return { ...doc, id: doc._id };
}

function dateRange(dateKey: string): { start: Date; end: Date } {
  const start = new Date(`${dateKey}T00:00:00.000Z`);
  const end = new Date(`${dateKey}T23:59:59.999Z`);
  return { start, end };
}

async function branchHubIds(branchId?: string, hubId?: string): Promise<{ branch: any; hubIds: string[] }> {
  if (branchId) {
    const branch = await Branch.findById(branchId).lean() as any;
    if (!branch) throw new NotFoundError('Branch not found');
    return { branch, hubIds: [branch.hubId, branch._id, branch.code].filter(Boolean).map(String) };
  }
  if (hubId) return { branch: null, hubIds: [String(hubId)] };
  return { branch: null, hubIds: [] };
}

async function computeReconTotals(branchId?: string, hubId?: string, dateKey?: string) {
  const { branch, hubIds } = await branchHubIds(branchId, hubId);
  const filter: Record<string, any> = {};
  if (hubIds.length > 0) filter.hubId = { $in: hubIds };
  if (dateKey) {
    const { start, end } = dateRange(dateKey);
    filter.createdAt = { $gte: start, $lte: end };
  }
  const rows = await RiderDeposit.aggregate([
    { $match: filter },
    { $group: { _id: '$status', total: { $sum: '$amount' }, count: { $sum: 1 } } },
  ]);
  const byStatus: Record<string, { total: number; count: number }> = {};
  for (const row of rows as any[]) byStatus[row._id] = { total: row.total, count: row.count };
  const handoverStatuses = ['SUBMITTED', 'VERIFIED', 'APPROVED', 'REJECTED', 'DISPUTED'];
  const totals: Record<string, any> = {
    collectedRows: byStatus.COLLECTED?.total || 0,
    collectedCount: byStatus.COLLECTED?.count || 0,
    submitted: byStatus.SUBMITTED?.total || 0,
    verified: byStatus.VERIFIED?.total || 0,
    approved: byStatus.APPROVED?.total || 0,
    rejected: byStatus.REJECTED?.total || 0,
    disputed: byStatus.DISPUTED?.total || 0,
    pendingHandovers: handoverStatuses
      .filter((s) => s !== 'APPROVED' && s !== 'REJECTED')
      .reduce((sum, s) => sum + (byStatus[s]?.count || 0), 0),
  };
  totals.expectedCash = Math.round(((totals.submitted || 0) + (totals.verified || 0) + (totals.approved || 0)) * 100) / 100;
  return { branch, hubIds, byStatus, totals };
}

async function ensureReconciliation(branchId: string, dateKey: string, actorId?: string) {
  const { branch, hubIds } = await branchHubIds(branchId);
  const computed = await computeReconTotals(branchId, undefined, dateKey);
  let doc: any = await CodReconciliation.findOne({ branchId, reconciliationDate: dateKey });
  if (!doc) {
    doc = await CodReconciliation.create({
      reconciliationDate: dateKey,
      branchId,
      hubId: branch.hubId,
      status: 'OPEN',
      totals: computed.totals,
      difference: 0,
      createdBy: actorId,
    });
    return { doc: doc.toObject(), computed };
  }
  if (doc.status === 'OPEN') {
    doc = await CodReconciliation.findByIdAndUpdate(doc._id, { $set: { totals: computed.totals } }, { new: true }).lean();
  }
  return { doc, computed };
}

async function assertCodReadyForSettlement(merchantId: string, periodStart: Date, periodEnd: Date) {
  const parcels = await Parcel.find({
    merchantId,
    status: 'DELIVERED',
    deliveredAt: { $gte: periodStart, $lte: periodEnd },
    codAmount: { $gt: 0 },
  }).select('_id trackingNumber codAmount codStatus codPaymentMethod').lean() as any[];
  const cashParcels = parcels.filter((p) => p.codPaymentMethod !== 'RECEIVER_WALLET' && p.codStatus !== 'SETTLED');
  const parcelIds = cashParcels.map((p) => String(p._id));
  if (parcelIds.length === 0) return { ready: true, pendingParcels: [] as any[] };
  const approvedDeposits = await RiderDeposit.find({
    status: 'APPROVED',
    parcelIds: { $in: parcelIds },
  }).select('parcelIds').lean() as any[];
  const approved = new Set<string>();
  for (const dep of approvedDeposits) for (const pid of dep.parcelIds || []) approved.add(String(pid));
  const pendingParcels = cashParcels
    .filter((p) => !approved.has(String(p._id)))
    .map((p) => ({ id: p._id, trackingNumber: p.trackingNumber, codAmount: p.codAmount, codStatus: p.codStatus }));
  return { ready: pendingParcels.length === 0, pendingParcels };
}

export async function codExtensionRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  // ---- Collections / deposits lists --------------------------------------
  app.get('/collections', {
    schema: { tags: ['COD'], summary: 'List COD collection rows' },
    preHandler: [authorize(...READ_ROLES, UserRole.RIDER)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = { status: 'COLLECTED' };
    if (query.riderId) filter.riderId = query.riderId;
    if (query.from || query.to) {
      filter.createdAt = {};
      if (query.from) filter.createdAt.$gte = new Date(query.from);
      if (query.to) filter.createdAt.$lte = new Date(query.to);
    }
    if (request.user!.role === UserRole.RIDER) {
      const profile = await Rider.findOne({ userId: request.user!.id }).select('_id').lean();
      if (!profile) throw new ForbiddenError('Rider profile not found');
      if (query.riderId && String(query.riderId) !== String((profile as any)._id)) {
        throw new ForbiddenError('Riders may only view their own COD collections');
      }
      filter.riderId = String((profile as any)._id);
    }
    const [rows, total] = await Promise.all([
      RiderDeposit.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      RiderDeposit.countDocuments(filter),
    ]);
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit));
  });

  app.get('/deposits', {
    schema: { tags: ['COD'], summary: 'List COD rider deposits / handovers' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = { status: { $ne: 'COLLECTED' } };
    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.riderId) filter.riderId = query.riderId;
    if (query.hubId) filter.hubId = query.hubId;
    if (query.from || query.to) {
      filter.createdAt = {};
      if (query.from) filter.createdAt.$gte = new Date(query.from);
      if (query.to) filter.createdAt.$lte = new Date(query.to);
    }
    const [rows, total] = await Promise.all([
      RiderDeposit.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      RiderDeposit.countDocuments(filter),
    ]);
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit));
  });

  app.get('/reconciliation', {
    schema: { tags: ['COD'], summary: 'List daily COD reconciliations' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = {};
    if (query.branchId) filter.branchId = query.branchId;
    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.date) filter.reconciliationDate = query.date;
    const [rows, total] = await Promise.all([
      CodReconciliation.find(filter).sort({ reconciliationDate: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
      CodReconciliation.countDocuments(filter),
    ]);
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit));
  });

  app.get('/daily-summary', {
    schema: { tags: ['COD'], summary: 'Daily COD summary' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const dateKey = query.date ? String(query.date) : todayKey();
    const { start, end } = dateRange(dateKey);
    const [rows, parcels, reconciliations] = await Promise.all([
      RiderDeposit.aggregate([
        { $match: { createdAt: { $gte: start, $lte: end }, status: { $ne: 'COLLECTED' } } },
        { $group: { _id: '$status', total: { $sum: '$amount' }, count: { $sum: 1 } } },
      ]),
      Parcel.aggregate([
        { $match: { status: 'DELIVERED', deliveredAt: { $gte: start, $lte: end }, codAmount: { $gt: 0 } } },
        { $group: { _id: null, totalCod: { $sum: '$codAmount' }, collected: { $sum: { $ifNull: ['$codCollection', 0] } }, count: { $sum: 1 } } },
      ]),
      CodReconciliation.find({ reconciliationDate: dateKey }).lean(),
    ]);
    const byStatus: Record<string, { total: number; count: number }> = {};
    for (const r of rows as any[]) byStatus[r._id] = { total: r.total, count: r.count };
    const parcelRow = (parcels as any[])[0] || {};
    sendSuccess(reply, {
      date: dateKey,
      handovers: byStatus,
      totals: {
        submitted: byStatus.SUBMITTED?.total || 0,
        verified: byStatus.VERIFIED?.total || 0,
        approved: byStatus.APPROVED?.total || 0,
        rejected: byStatus.REJECTED?.total || 0,
        disputed: byStatus.DISPUTED?.total || 0,
        pendingCount: (byStatus.SUBMITTED?.count || 0) + (byStatus.VERIFIED?.count || 0) + (byStatus.DISPUTED?.count || 0),
      },
      deliveredCod: { totalCod: parcelRow.totalCod || 0, collected: parcelRow.collected || 0, parcels: parcelRow.count || 0 },
      reconciliations: (reconciliations as any[]).map(view),
    });
  });

  // ---- Rider collections and cash handover -------------------------------
  app.get('/riders/:riderId/collections', {
    schema: { tags: ['COD'], summary: 'COD collections held by a rider' },
    preHandler: [authorize(...READ_ROLES, UserRole.RIDER)],
  }, async (request, reply) => {
    const actor = request.user as AuthUser;
    const { riderId } = request.params as any;
    if (actor.role === UserRole.RIDER) {
      // The path parameter is the Rider profile id; allow only the profile
      // linked to the authenticated user.
      const profile = await Rider.findOne({ userId: actor.id }).select('_id').lean();
      if (!profile || String((profile as any)._id) !== String(riderId)) {
        throw new ForbiddenError('Riders may only view their own COD collections');
      }
    }
    const [collections, wallet, deposits] = await Promise.all([
      RiderDeposit.find({ riderId, status: 'COLLECTED' }).sort({ createdAt: -1 }).lean(),
      RiderWallet.findOne({ riderId }).lean(),
      RiderDeposit.find({ riderId, status: { $ne: 'COLLECTED' } }).sort({ createdAt: -1 }).limit(20).lean(),
    ]);
    const total = collections.reduce((s: number, d: any) => s + Number(d.amount || 0), 0);
    sendSuccess(reply, {
      riderId,
      collections: collections.map(view),
      totalCollected: Math.round(total * 100) / 100,
      unhandedCount: collections.length,
      outstandingCodBalance: Number((wallet as any)?.codBalance || 0),
      totalDeposited: Number((wallet as any)?.codDeposited || 0),
      recentHandovers: deposits.map(view),
    });
  });

  app.post('/riders/:riderId/handover', {
    schema: { tags: ['COD'], summary: 'Rider hands collected cash over to a branch/hub' },
    preHandler: [authorize(...FIELD_ROLES)],
  }, async (request, reply) => {
    const actor = request.user as AuthUser;
    const { riderId } = request.params as any;
    const body = (request.body || {}) as any;
    let parcelIds: string[] = Array.isArray(body.parcelIds) ? body.parcelIds.map(String) : [];
    if (parcelIds.length === 0) {
      const rows = await RiderDeposit.find({ riderId, status: 'COLLECTED' }).select('parcelIds').lean() as any[];
      parcelIds = [...new Set(rows.flatMap((r) => (r.parcelIds || []).map(String)))];
    }
    if (parcelIds.length === 0) throw new BadRequestError('No collected COD parcels are available for handover');
    const parcels = await Parcel.find({ _id: { $in: parcelIds } }).lean() as any[];
    if (parcels.length !== parcelIds.length) throw new NotFoundError('One or more parcels were not found');
    let amount = 0;
    for (const p of parcels) {
      if (p.codStatus === 'COLLECTED') amount += Number(p.codCollection || 0);
      if (p.deliveryChargeStatus === 'COLLECTED') amount += Number(p.deliveryChargeCollection || 0);
    }
    amount = Math.round(amount * 100) / 100;
    if (amount <= 0) throw new BadRequestError('Selected parcels are not awaiting a COD handover');
    let hubId: string | undefined = body.hubId;
    if (body.branchId) {
      const branch = await Branch.findById(body.branchId).lean() as any;
      if (!branch) throw new BadRequestError('branchId does not exist');
      hubId = branch.hubId || branch.code || String(branch._id);
      if (actor.branchId && String(actor.branchId) !== String(branch._id)) throw new ForbiddenError('Cannot hand over to another branch');
    }
    const deposit = await codService.deposit({
      riderId,
      amount,
      parcelIds,
      method: body.method || 'CASH',
      hubId,
      note: body.note,
      depositNumber: body.depositNumber,
    }, actor);
    sendCreated(reply, { ...(deposit as any), id: (deposit as any).id || (deposit as any)._id, status: 'SUBMITTED', stage: 'RIDER_HANDOVER' }, 'Cash handover submitted');
  });

  app.post('/handovers/:id/confirm', {
    schema: { tags: ['COD'], summary: 'Branch confirms receipt of rider cash handover' },
    preHandler: [authorize(...VERIFY_ROLES)],
  }, async (request, reply) => {
    const actor = request.user as AuthUser;
    const { id } = request.params as any;
    const deposit = await RiderDeposit.findById(id).lean() as any;
    if (!deposit) throw new NotFoundError('Handover not found');
    if (deposit.status === 'DISPUTED') throw new BadRequestError('Disputed handover must be resolved before confirmation');
    const updated = await codService.verify({ depositId: id }, actor);
    sendSuccess(reply, { ...(updated as any), id: (updated as any)._id || id, stage: 'BRANCH_CONFIRMED' }, 'Branch confirmed cash handover');
  });

  app.post('/handovers/:id/dispute', {
    schema: { tags: ['COD'], summary: 'Raise a cash mismatch dispute on a handover' },
    preHandler: [authorize(...VERIFY_ROLES)],
  }, async (request, reply) => {
    const body = (request.body || {}) as any;
    const reason = body.reason || body.note;
    if (!reason) throw new BadRequestError('reason is required');
    const deposit = await RiderDeposit.findById((request.params as any).id) as any;
    if (!deposit) throw new NotFoundError('Handover not found');
    if (!['SUBMITTED', 'VERIFIED'].includes(String(deposit.status))) {
      throw new BadRequestError(`Handover in ${deposit.status} status cannot be disputed`);
    }
    const oldNote = deposit.note ? `${deposit.note} | ` : '';
    deposit.status = 'DISPUTED';
    deposit.note = `${oldNote}DISPUTED: ${reason}`;
    await deposit.save();
    sendSuccess(reply, { ...deposit.toObject(), id: deposit._id, disputeReason: String(reason) }, 'Cash mismatch dispute recorded');
  });

  // ---- Branch reconciliation ---------------------------------------------
  app.get('/branches/:branchId/reconciliation', {
    schema: { tags: ['COD'], summary: 'Branch daily COD reconciliation' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const dateKey = query.date ? String(query.date) : todayKey();
    const { doc, computed } = await ensureReconciliation((request.params as any).branchId, dateKey, request.user!.id);
    const pendingHandovers = await RiderDeposit.find({
      hubId: { $in: computed.hubIds },
      status: { $in: ['SUBMITTED', 'VERIFIED', 'DISPUTED'] },
    }).sort({ createdAt: -1 }).limit(100).lean();
    sendSuccess(reply, {
      ...view(doc),
      date: dateKey,
      byStatus: computed.byStatus,
      totals: computed.totals,
      pendingHandovers: pendingHandovers.map(view),
    });
  });

  app.post('/reconciliation/:id/verify', {
    schema: { tags: ['COD'], summary: 'Finance verifies a branch COD reconciliation' },
    preHandler: [authorize(...FINANCE_ROLES)],
  }, async (request, reply) => {
    const doc = await CodReconciliation.findById((request.params as any).id) as any;
    if (!doc) throw new NotFoundError('Reconciliation not found');
    if (!['OPEN', 'DISPUTED'].includes(String(doc.status))) {
      throw new BadRequestError(`Reconciliation in ${doc.status} status cannot be verified`);
    }
    if (doc.branchId) {
      const computed = await computeReconTotals(String(doc.branchId), undefined, doc.reconciliationDate);
      if (computed.totals.disputed > 0 || computed.totals.pendingHandovers > 0) {
        throw new BadRequestError('All handovers for this date must be confirmed and no dispute may remain before verification');
      }
      doc.totals = computed.totals;
    }
    doc.status = 'VERIFIED';
    doc.verifiedBy = request.user!.id;
    doc.verifiedAt = new Date();
    await doc.save();
    sendSuccess(reply, view(doc.toObject()), 'COD reconciliation verified');
  });

  app.post('/reconciliation/:id/close', {
    schema: { tags: ['COD'], summary: 'Close a verified branch COD reconciliation' },
    preHandler: [authorize(...FINANCE_ROLES)],
  }, async (request, reply) => {
    const doc = await CodReconciliation.findById((request.params as any).id) as any;
    if (!doc) throw new NotFoundError('Reconciliation not found');
    if (doc.status !== 'VERIFIED') throw new BadRequestError('Reconciliation must be verified before closing');
    if (doc.branchId) {
      const computed = await computeReconTotals(String(doc.branchId), undefined, doc.reconciliationDate);
      if (computed.totals.pendingHandovers > 0 || computed.totals.disputed > 0) {
        throw new BadRequestError('Pending or disputed handovers block closing this reconciliation');
      }
      doc.totals = computed.totals;
    }
    doc.status = 'CLOSED';
    doc.closedBy = request.user!.id;
    doc.closedAt = new Date();
    await doc.save();
    const approvedAmount = Number((doc.totals as any)?.approved || 0);
    if (approvedAmount > 0) {
      const branch = doc.branchId ? await Branch.findById(doc.branchId).lean() as any : null;
      await postLedgerEntry({
        organizationId: branch?.organizationId,
        franchiseId: branch?.franchiseId,
        branchId: doc.branchId,
        hubId: doc.hubId,
        type: 'FINANCE_VERIFICATION',
        direction: 'CREDIT',
        amount: approvedAmount,
        referenceType: 'CodReconciliation',
        referenceId: String(doc._id),
        description: `Daily COD reconciliation closed for ${doc.reconciliationDate}`,
        metadata: { reconciliationDate: doc.reconciliationDate },
      }, request.user!.id);
    }
    sendSuccess(reply, view(doc.toObject()), 'COD reconciliation closed');
  });

  // ---- Merchant payable + settlement workflow -----------------------------
  app.get('/merchants/:merchantId/payable', {
    schema: { tags: ['COD'], summary: 'Merchant COD payable with reconciliation readiness' },
    preHandler: [authorize(...FINANCE_ROLES, UserRole.FINANCE_AGENT)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const periodEnd = query.periodEnd ? new Date(query.periodEnd) : new Date();
    const periodStart = query.periodStart ? new Date(query.periodStart) : new Date(periodEnd.getTime() - 30 * 24 * 3600 * 1000);
    if (Number.isNaN(periodStart.getTime()) || Number.isNaN(periodEnd.getTime())) throw new BadRequestError('Invalid periodStart/periodEnd');
    const { merchantId } = request.params as any;
    const [calculated, readiness, pendingSettlements] = await Promise.all([
      settlementService.calculateSettlement({ merchantId, periodStart, periodEnd }),
      assertCodReadyForSettlement(merchantId, periodStart, periodEnd),
      Settlement.find({ merchantId, status: { $in: ['PENDING', 'APPROVED', 'PROCESSING', 'PARTIALLY_PAID'] } }).sort({ createdAt: -1 }).limit(20).lean(),
    ]);
    sendSuccess(reply, {
      ...calculated,
      merchantId,
      periodStart,
      periodEnd,
      codReconciled: readiness.ready,
      settlementReady: readiness.ready,
      pendingCodParcels: readiness.pendingParcels,
      pendingSettlements: pendingSettlements.map(view),
    });
  });

  app.post('/merchant-settlements/calculate', {
    schema: { tags: ['COD'], summary: 'Calculate merchant payable for a period' },
    preHandler: [authorize(...FINANCE_ROLES, UserRole.FINANCE_AGENT)],
  }, async (request, reply) => {
    const body = (request.body || {}) as any;
    if (!body.merchantId || !body.periodStart || !body.periodEnd) throw new BadRequestError('merchantId, periodStart and periodEnd are required');
    const periodStart = new Date(body.periodStart);
    const periodEnd = new Date(body.periodEnd);
    if (Number.isNaN(periodStart.getTime()) || Number.isNaN(periodEnd.getTime())) throw new BadRequestError('Invalid period dates');
    const [calculated, readiness] = await Promise.all([
      settlementService.calculateSettlement({ merchantId: body.merchantId, periodStart, periodEnd }),
      assertCodReadyForSettlement(body.merchantId, periodStart, periodEnd),
    ]);
    sendSuccess(reply, { ...calculated, codReconciled: readiness.ready, settlementReady: readiness.ready, pendingCodParcels: readiness.pendingParcels });
  });

  app.post('/merchant-settlements', {
    schema: { tags: ['COD'], summary: 'Create a COD merchant settlement after reconciliation' },
    preHandler: [authorize(...FINANCE_ROLES)],
  }, async (request, reply) => {
    const body = (request.body || {}) as any;
    if (!body.merchantId || !body.periodStart || !body.periodEnd) throw new BadRequestError('merchantId, periodStart and periodEnd are required');
    const periodStart = new Date(body.periodStart);
    const periodEnd = new Date(body.periodEnd);
    if (Number.isNaN(periodStart.getTime()) || Number.isNaN(periodEnd.getTime())) throw new BadRequestError('Invalid period dates');
    const readiness = await assertCodReadyForSettlement(body.merchantId, periodStart, periodEnd);
    if (!readiness.ready) {
      throw new BadRequestError(`COD handover/branch confirmation/finance verification is incomplete for ${readiness.pendingParcels.length} parcel(s)`);
    }
    const settlement = await settlementService.createSettlementFromPeriod({
      merchantId: body.merchantId,
      periodStart,
      periodEnd,
      paymentMethod: body.paymentMethod,
      paymentReference: body.paymentReference,
    }, request.user as AuthUser);
    sendCreated(reply, settlement, 'Merchant COD settlement created');
  });

  app.post('/merchant-settlements/:id/approve', {
    schema: { tags: ['COD'], summary: 'Approve a COD merchant settlement' },
    preHandler: [authorize(...FINANCE_ROLES)],
  }, async (request, reply) => {
    const { id } = request.params as any;
    const settlement = await Settlement.findById(id).lean() as any;
    if (!settlement) throw new NotFoundError('Settlement not found');
    const readiness = await assertCodReadyForSettlement(String(settlement.merchantId), settlement.periodStart, settlement.periodEnd);
    if (!readiness.ready) {
      throw new BadRequestError(`COD reconciliation is incomplete for ${readiness.pendingParcels.length} parcel(s); approve blocked`);
    }
    const result = await settlementService.approve(id, request.user as AuthUser);
    sendSuccess(reply, result, 'Merchant settlement approved');
  });

  app.post('/merchant-settlements/:id/pay', {
    schema: { tags: ['COD'], summary: 'Process payout for an approved merchant settlement' },
    preHandler: [authorize(...FINANCE_ROLES)],
  }, async (request, reply) => {
    const { id } = request.params as any;
    const body = (request.body || {}) as any;
    let settlement = await Settlement.findById(id).lean() as any;
    if (!settlement) throw new NotFoundError('Settlement not found');
    if (settlement.status === 'APPROVED') {
      await settlementService.process(id, request.user as AuthUser);
      settlement = await Settlement.findById(id).lean() as any;
    }
    if (settlement.status !== 'PROCESSING') {
      throw new BadRequestError(`Settlement in ${settlement.status} status cannot be paid`);
    }
    const result = await settlementService.markPaid(id, request.user as AuthUser, {
      paymentMethod: body.paymentMethod || settlement.paymentMethod,
      paymentReference: body.paymentReference || body.reference || settlement.paymentReference,
    });
    const ledgerInfo = await postLedgerEntry({
      merchantId: String(settlement.merchantId),
      type: 'SETTLEMENT',
      direction: 'DEBIT',
      amount: Number((result as any)?.netAmount ?? settlement.netAmount ?? 0),
      referenceType: 'Settlement',
      referenceId: id,
      description: `Merchant settlement paid (${settlement.settlementNumber})`,
    }, request.user!.id);
    sendSuccess(reply, { ...(result as any), ledgerEntryId: (ledgerInfo as any)._id }, 'Merchant settlement paid');
  });
}
