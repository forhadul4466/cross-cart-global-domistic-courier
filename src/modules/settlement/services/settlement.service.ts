import mongoose from 'mongoose';
import {
  Settlement,
  SettlementParcel,
  Merchant,
  MerchantWallet,
  MerchantWalletTransaction,
  Parcel,
} from '@dbmodels/models/index.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@core/errors/index.js';
import { parsePagination } from '@core/utils/helpers.js';
import { eventBus } from '@infra/event-bus/event-bus.js';
import { AuditAction } from '@core/types/index.js';
import { auditService } from '@core/audit/audit.service.js';
import { recordRun, startRun, finishRun } from '@core/automation/runs.js';
import { isAutomationEnabled, getAutomationValue } from '@core/automation/index.js';

export interface SettlementAdjustmentInput {
  amount: number;
  reason: string;
}

export interface SettlementMathInput {
  grossCod: number;
  deliveryCharges: number;
  codFees: number;
  vat: number;
  refunds: number;
  /** Authorized return charges deducted from the payable amount. */
  returnCharges?: number;
  /** Sum of manual adjustments (credit positive / debit negative). */
  adjustments?: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Pure settlement math, shared by `calculateSettlement`, `createSettlement`
 * and the cycle generator (and unit-tested directly):
 *
 *   grossCod - deliveryCharges - codFees - vat - refunds - returnCharges
 *   + adjustments
 *   = netPayable
 *
 * `adjustments` may be a pre-computed sum or a list of adjustment rows
 * (amount positive = credit to merchant, negative = debit).
 */
export function computeNetPayable(
  input: Omit<SettlementMathInput, 'adjustments'> & { adjustments?: number | Array<{ amount: number }> },
): number {
  const adjustments = Array.isArray(input.adjustments)
    ? adjustmentsSum(input.adjustments)
    : Number(input.adjustments) || 0;
  return round2(
    Number(input.grossCod || 0)
      - Number(input.deliveryCharges || 0)
      - Number(input.codFees || 0)
      - Number(input.vat || 0)
      - Number(input.refunds || 0)
      - Number(input.returnCharges || 0)
      + adjustments,
  );
}

/** Sum an adjustments list (credit positive / debit negative). */
function adjustmentsSum(list?: SettlementAdjustmentInput[] | { amount: number }[]): number {
  if (!Array.isArray(list)) return 0;
  return list.reduce((s, a: any) => s + (Number(a?.amount) || 0), 0);
}

export class SettlementService {
  /**
   * Calculate merchant settlement for a period.
   *
   * Gross COD
   * - Delivery charges (postpaid parcels only)
   * - COD fees (postpaid parcels only)
   * - VAT (postpaid parcels only)
   * - Return charges
   * - Other adjustments
   * - Refunds
   * = Net payable
   *
   * Parcels already PAID from the merchant wallet at booking
   * (`paymentStatus: 'PAID'`, wallet-first policy) had their delivery charge,
   * COD fee and VAT deducted from the wallet in real time — deducting them
   * again here would double-charge the merchant, so only their COD is payable.
   */
  async calculateSettlement(data: {
    merchantId: string;
    periodStart: Date | string;
    periodEnd: Date | string;
  }) {
    // HTTP bodies carry ISO strings — aggregate $match does NOT apply schema
    // casting, so the period must be coerced to real Date objects or the
    // deliveredAt range silently matches nothing.
    const periodStart = new Date(data.periodStart as any);
    const periodEnd = new Date(data.periodEnd as any);
    if (Number.isNaN(periodStart.getTime()) || Number.isNaN(periodEnd.getTime())) {
      throw new BadRequestError('periodStart and periodEnd are required');
    }

    const merchant = await Merchant.findById(data.merchantId).select('id companyName').lean();
    if (!merchant) throw new NotFoundError('Merchant not found');

    const parcelModel = mongoose.model('Parcel');
    const range = { $gte: periodStart, $lte: periodEnd };

    const [postpaidAgg, prepaidAgg, totalReturns, totalShipments, refundAgg, returnChargeAgg] = await Promise.all([
      // Postpaid parcels: COD payable minus the company charges.
      parcelModel.aggregate([
        {
          $match: {
            merchantId: data.merchantId,
            status: 'DELIVERED',
            deliveredAt: range,
            paymentStatus: { $ne: 'PAID' },
          },
        },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            cod: { $sum: { $ifNull: ['$codAmount', 0] } },
            delivery: { $sum: { $ifNull: ['$deliveryCharge', 0] } },
            codFee: { $sum: { $ifNull: ['$codFee', 0] } },
            vat: { $sum: { $ifNull: ['$vatAmount', 0] } },
          },
        },
      ]).exec() as any,
      // Prepaid (wallet-first) parcels: charges were already collected at
      // booking, so only the collected COD is payable.
      parcelModel.aggregate([
        {
          $match: {
            merchantId: data.merchantId,
            status: 'DELIVERED',
            deliveredAt: range,
            paymentStatus: 'PAID',
          },
        },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            cod: { $sum: { $ifNull: ['$codAmount', 0] } },
          },
        },
      ]).exec() as any,
      // Completion is recorded on `returnedAt` by both the rider-scan and the
      // hub processing paths; `processedAt` is not guaranteed on older rows.
      mongoose.model('ReturnRequest').countDocuments({
        merchantId: data.merchantId,
        status: 'COMPLETED',
        returnedAt: range,
      }),
      parcelModel.countDocuments({
        merchantId: data.merchantId,
        createdAt: range,
      }),
      mongoose.model('Refund').aggregate([
        {
          $match: {
            merchantId: data.merchantId,
            status: { $in: ['PROCESSED', 'COMPLETED', 'APPROVED'] },
            processedAt: range,
          },
        },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]).exec() as any,
      // Authorized return charges: completed returns in the period that carry
      // a per-return delivery fee, deducted from the merchant's payable.
      mongoose.model('ReturnRequest').aggregate([
        {
          $match: {
            merchantId: data.merchantId,
            status: 'COMPLETED',
            returnCharge: { $gt: 0 },
            returnedAt: range,
          },
        },
        { $group: { _id: null, total: { $sum: '$returnCharge' } } },
      ]).exec() as any,
    ]);

    const postpaid = (postpaidAgg as any[])[0] || {};
    const prepaid = (prepaidAgg as any[])[0] || {};
    const grossCod = round2(Number(postpaid.cod || 0) + Number(prepaid.cod || 0));
    const dCharges = Number(postpaid.delivery || 0);
    const codFees = Number(postpaid.codFee || 0);
    const vat = Number(postpaid.vat || 0);
    const refunds = Number(((refundAgg as any[])[0] as any)?.total || 0);
    const returnCharges = Number(((returnChargeAgg as any[])[0] as any)?.total || 0);

    const netPayable = computeNetPayable({ grossCod, deliveryCharges: dCharges, codFees, vat, refunds, returnCharges });

    return {
      merchantId: data.merchantId,
      merchantName: merchant.companyName,
      periodStart,
      periodEnd,
      totalShipments,
      totalDelivered: Number(postpaid.count || 0) + Number(prepaid.count || 0),
      prepaidParcels: Number(prepaid.count || 0),
      prepaidCod: round2(Number(prepaid.cod || 0)),
      totalReturns,
      grossCod,
      totalDeliveryCharges: dCharges,
      totalCodFees: codFees,
      totalVat: vat,
      totalRefunds: refunds,
      returnCharges,
      netPayable,
      isPayable: netPayable > 0,
      currency: 'BDT',
    };
  }

  /**
   * Create a settlement record.
   *
   * `netAmount` must be provided BEFORE return charges and adjustments are
   * applied — those are applied here when present:
   *   stored net = netAmount - returnCharges + sum(adjustments)
   * (credit adjustments are positive, debits negative).
   */
  async createSettlement(data: {
    merchantId: string;
    periodStart: Date;
    periodEnd: Date;
    totalParcels: number;
    totalCodAmount: number;
    totalDeliveryCharge: number;
    totalCodFee: number;
    totalVat: number;
    netAmount: number;
    returnCharges?: number;
    adjustments?: SettlementAdjustmentInput[];
    paymentMethod?: string;
    paymentReference?: string;
    /**
     * Parcels included in this settlement (used by the automation cycle and
     * the recomputing `createSettlementFromPeriod`). `paymentStatus` drives the
     * prepaid/postpaid charge split — prepaid ('PAID') parcels only contribute
     * their COD because their charges were collected at booking.
     */
    parcels?: Array<{
      _id: string;
      codAmount?: number;
      deliveryCharge?: number;
      codFee?: number;
      vatAmount?: number;
      paymentStatus?: string;
    }>;
  }, actor: { id: string; role: string }) {
    const adjustments = (data.adjustments || []).map((a) => ({
      amount: Number(a.amount) || 0,
      reason: String(a.reason || ''),
      addedBy: actor.id,
      at: new Date(),
    }));
    const returnCharges = Number(data.returnCharges || 0);
    // Callers pass netAmount before return charges / adjustments; both are
    // applied here: stored net = netAmount - returnCharges + sum(adjustments).
    const netAmount = round2(Number(data.netAmount || 0) - returnCharges + adjustmentsSum(adjustments));

    // Never settle the same merchant period twice, regardless of which
    // service/endpoint created the settlement.
    const overlapping = await Settlement.findOne({
      merchantId: data.merchantId,
      status: { $in: ['PENDING', 'APPROVED', 'PROCESSING', 'COMPLETED'] },
      periodStart: { $lte: data.periodEnd },
      periodEnd: { $gte: data.periodStart },
    }).select('_id').lean();
    if (overlapping) {
      throw new BadRequestError('A settlement already exists for an overlapping period');
    }

    // Resolve the parcel set. An explicit list is validated; otherwise the
    // eligible delivered + deposited COD parcels for the period are used. This
    // keeps the raw endpoint and the automation cycle on the same safe path.
    let parcels = data.parcels;
    if (!parcels || parcels.length === 0) {
      parcels = await Parcel.find({
        merchantId: data.merchantId,
        status: 'DELIVERED',
        deliveredAt: { $gte: data.periodStart, $lte: data.periodEnd },
        codAmount: { $gt: 0 },
        codStatus: 'DEPOSITED',
      }).select('codAmount deliveryCharge codFee vatAmount paymentStatus').lean() as any[];
    }
    if (!parcels || parcels.length === 0) {
      throw new BadRequestError('No delivered parcels with deposited COD to settle');
    }

    const parcelIds = parcels.map((p) => String(p._id));
    const eligibleCount = await Parcel.countDocuments({
      _id: { $in: parcelIds },
      merchantId: data.merchantId,
      status: 'DELIVERED',
      codStatus: 'DEPOSITED',
    });
    if (eligibleCount !== parcelIds.length) {
      throw new BadRequestError('Only delivered parcels whose COD has been deposited can be settled');
    }

    // Store totals derived from the actual parcels instead of trusting client
    // supplied numbers. Wallet-first prepaid parcels (paymentStatus 'PAID')
    // already paid their charges at booking, so stored charges come from
    // postpaid parcels only; COD is owed on all of them.
    const isPrepaid = (p: any) => String(p.paymentStatus || '') === 'PAID';
    const postpaidParcels = parcels.filter((p) => !isPrepaid(p));
    const totalCodAmount = round2(parcels.reduce((s, p) => s + Number(p.codAmount || 0), 0));
    const totalDeliveryCharge = round2(postpaidParcels.reduce((s, p) => s + Number(p.deliveryCharge || 0), 0));
    const totalCodFee = round2(postpaidParcels.reduce((s, p) => s + Number(p.codFee || 0), 0));
    const totalVat = round2(postpaidParcels.reduce((s, p) => s + Number(p.vatAmount || 0), 0));

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      const settlementNumber = `STL-${Date.now()}-${Math.random().toString(36).substr(2, 4).toUpperCase()}`;
      const [settlement] = await Settlement.create([{
        settlementNumber,
        merchantId: data.merchantId,
        periodStart: data.periodStart,
        periodEnd: data.periodEnd,
        totalParcels: parcels.length,
        totalCodAmount,
        totalDeliveryCharge,
        totalCodFee,
        totalVat,
        netAmount,
        returnCharges,
        adjustments,
        status: 'PENDING',
        paymentMethod: data.paymentMethod,
        paymentReference: data.paymentReference,
      }], { session });

      // Per-parcel payable: postpaid parcels carry their charges; prepaid
      // (wallet-first) parcels were charged at booking so only the collected
      // COD is payable.
      await SettlementParcel.create(parcels.map((p) => {
        const prepaid = String(p.paymentStatus || '') === 'PAID';
        const parcelNet = prepaid
          ? round2(Number(p.codAmount || 0))
          : round2(
              Number(p.codAmount || 0)
              - Number(p.deliveryCharge || 0)
              - Number(p.codFee || 0)
              - Number(p.vatAmount || 0),
            );
        return {
          settlementId: (settlement as any)._id,
          parcelId: p._id,
          codAmount: p.codAmount || 0,
          deliveryCharge: p.deliveryCharge || 0,
          codFee: p.codFee || 0,
          vatAmount: p.vatAmount || 0,
          netAmount: parcelNet,
        };
      }), { session });

      // COD liability is settled: claim the parcels conditionally so a
      // concurrent settlement for an overlapping period can never double-pay
      // the same COD. Anything less than the full set means another writer
      // already settled some of them — abort the whole transaction.
      const claimResult = await Parcel.updateMany(
        { _id: { $in: parcelIds }, codStatus: 'DEPOSITED' },
        { $set: { codStatus: 'SETTLED' } },
        { session },
      );
      if (claimResult.modifiedCount !== parcelIds.length) {
        throw new ConflictError('Some parcels are already settled in an overlapping settlement');
      }

      // A pending settlement is money the merchant is owed: move it into the
      // wallet's pending balance immediately so approvals and payouts draw on
      // the correct ledger.
      await MerchantWallet.findOneAndUpdate(
        { merchantId: data.merchantId },
        {
          $inc: { pendingBalance: netAmount, totalCodCollected: totalCodAmount },
          $set: { lastTransactionAt: new Date() },
        },
        { session, upsert: true },
      );

      await session.commitTransaction();

      const doc = (settlement as any).toObject();
      const payload = { ...doc, id: doc._id };

      await auditService.record({
        action: AuditAction.SETTLEMENT_CREATED,
        actorId: actor.id,
        actorRole: actor.role,
        resourceType: 'settlement',
        resourceId: String(doc._id),
        details: { merchantId: data.merchantId, netAmount, parcels: parcelIds.length },
      });

      // Merchant notification hook (dispatcher wiring lives elsewhere).
      eventBus.publish({
        eventName: 'settlement.created',
        aggregateId: String(doc._id),
        aggregateType: 'settlement',
        payload: { settlement: payload },
        occurredAt: new Date(),
      });

      return payload;
    } catch (error: any) {
      await session.abortTransaction().catch(() => undefined);
      if (error?.code === 11000) {
        throw new BadRequestError('A settlement already exists for this period');
      }
      throw error;
    } finally {
      session.endSession();
    }
  }

  /**
   * Create a settlement for a merchant period WITHOUT trusting any
   * client-supplied amounts: the payable parcels are re-loaded server-side and
   * every total is recomputed exactly like `calculateSettlement` /
   * `FinanceService.createSettlement` do (delivered + deposited COD only,
   * charges from postpaid parcels only, refunds and authorized return charges
   * deducted). Only the period, the merchant and optional payment metadata
   * are accepted from the caller.
   */
  async createSettlementFromPeriod(
    data: {
      merchantId: string;
      periodStart: Date | string;
      periodEnd: Date | string;
      paymentMethod?: string;
      paymentReference?: string;
    },
    actor: { id: string; role: string },
  ) {
    const periodStart = new Date(data.periodStart as any);
    const periodEnd = new Date(data.periodEnd as any);
    if (Number.isNaN(periodStart.getTime()) || Number.isNaN(periodEnd.getTime())) {
      throw new BadRequestError('periodStart and periodEnd are required');
    }
    if (!data.merchantId) throw new BadRequestError('merchantId is required');

    const merchant = await Merchant.findById(data.merchantId).select('id companyName').lean();
    if (!merchant) throw new NotFoundError('Merchant not found');

    const totals = await this.computePeriodTotals(data.merchantId, periodStart, periodEnd);
    if (totals.parcels.length === 0) {
      throw new BadRequestError('No delivered parcels with deposited COD to settle');
    }

    // `netAmount` is passed BEFORE return charges: createSettlement applies
    // them (and any adjustments) itself so the stored breakdown stays exact.
    return this.createSettlement({
      merchantId: data.merchantId,
      periodStart,
      periodEnd,
      totalParcels: totals.parcels.length,
      totalCodAmount: totals.grossCod,
      totalDeliveryCharge: totals.deliveryCharges,
      totalCodFee: totals.codFees,
      totalVat: totals.vat,
      netAmount: totals.netBeforeReturnCharges,
      returnCharges: totals.returnCharges,
      parcels: totals.parcels,
      paymentMethod: data.paymentMethod,
      paymentReference: data.paymentReference,
    }, actor);
  }

  /**
   * Add a manual adjustment (credit positive / debit negative) to a pending
   * settlement. Only PENDING settlements can be adjusted; finance routes can
   * wire this to an endpoint later.
   */
  async addAdjustment(
    settlementId: string,
    data: { amount: number; reason: string },
    actor: { id: string; role: string },
  ) {
    const settlement = await Settlement.findById(settlementId).lean();
    if (!settlement) throw new NotFoundError('Settlement not found');
    const amount = Number(data.amount);
    if (!Number.isFinite(amount) || amount === 0) {
      throw new BadRequestError('amount is required and must be a non-zero number (positive = credit to merchant)');
    }
    const reason = String(data.reason || '').trim();
    if (!reason) throw new BadRequestError('reason is required');

    // Claim the pending settlement and apply the adjustment in one conditioned
    // atomic update, keeping the merchant wallet's pending balance in sync in
    // the same transaction so markPaid's later decrement always matches the
    // stored netAmount exactly.
    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      const updated = await Settlement.findOneAndUpdate(
        { _id: settlementId, status: 'PENDING' },
        {
          $push: { adjustments: { amount, reason, addedBy: actor.id, at: new Date() } },
          $inc: { netAmount: amount },
        },
        { returnDocument: 'after', session },
      ).lean();
      if (!updated) {
        throw new ConflictError('Only pending settlements can be adjusted');
      }

      // netAmount moved: the wallet's pending balance must move with it or it
      // drifts away from the payable after markPaid runs.
      await MerchantWallet.findOneAndUpdate(
        { merchantId: (updated as any).merchantId },
        {
          $inc: { pendingBalance: amount },
          $set: { lastTransactionAt: new Date() },
        },
        { session, upsert: true },
      );

      await session.commitTransaction();

      await auditService.record({
        action: AuditAction.SETTLEMENT_APPROVED,
        actorId: actor.id,
        actorRole: actor.role,
        resourceType: 'settlement',
        resourceId: settlementId,
        details: { adjustment: { amount, reason } },
      });

      return { ...(updated as any), id: (updated as any)._id };
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }
  }

  /**
   * Approve a settlement.
   */
  async approve(id: string, actor: { id: string; role: string }) {
    const updated = await Settlement.findOneAndUpdate(
      { _id: id, status: 'PENDING' },
      { $set: { status: 'APPROVED', approvedBy: actor.id, approvedAt: new Date() } },
      { returnDocument: 'after' },
    ).lean();
    if (!updated) {
      const exists = await Settlement.findById(id).lean();
      if (!exists) throw new NotFoundError('Settlement not found');
      throw new BadRequestError('Only pending settlements can be approved');
    }

    await auditService.record({
      action: AuditAction.SETTLEMENT_APPROVED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'settlement',
      resourceId: id,
    });

    return { ...updated, id: (updated as any)._id };
  }

  /**
   * Claim an approved settlement for payout. The final wallet credit happens
   * in `markPaid` so a crash between the two steps cannot double-pay. The
   * dispute hold is part of the claim filter (mirroring the partial-payout
   * path) so a dispute opened concurrently cannot be raced past.
   */
  async process(id: string, actor: { id: string; role: string }) {
    const updated = await Settlement.findOneAndUpdate(
      { _id: id, status: 'APPROVED', disputeHold: { $ne: true } },
      { $set: { status: 'PROCESSING', processedBy: actor.id, processedAt: new Date() } },
      { returnDocument: 'after' },
    ).lean();
    if (!updated) {
      const exists = await Settlement.findById(id).lean();
      if (!exists) throw new NotFoundError('Settlement not found');
      if ((exists as any).disputeHold) {
        throw new BadRequestError('Settlement is on dispute hold; resolve the dispute before paying');
      }
      throw new BadRequestError('Only approved settlements can be processed');
    }
    return { ...updated, id: (updated as any)._id };
  }

  /**
   * Mark a settlement as paid and post exactly one credit to the merchant
   * wallet. The status claim and wallet update share one transaction so a
   * retry can never credit the same settlement twice.
   */
  async markPaid(
    id: string,
    actor: { id: string; role: string },
    data: { paymentMethod?: string; paymentReference?: string } = {},
  ) {
    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      // The dispute hold is part of the claim filter so a dispute opened
      // between process() and markPaid() cannot be raced past.
      const updated = await Settlement.findOneAndUpdate(
        { _id: id, status: 'PROCESSING', disputeHold: { $ne: true } },
        {
          $set: {
            status: 'COMPLETED',
            paymentMethod: data.paymentMethod || 'BANK_TRANSFER',
            paymentReference: data.paymentReference,
            processedBy: actor.id,
            processedAt: new Date(),
          },
        },
        { new: true, session },
      ).lean();
      if (!updated) {
        const exists = await Settlement.findById(id).session(session).lean();
        if (!exists) throw new NotFoundError('Settlement not found');
        if ((exists as any).disputeHold) {
          throw new BadRequestError('Settlement is on dispute hold; resolve the dispute before paying');
        }
        throw new BadRequestError('Only processing settlements can be marked as paid');
      }

      const netAmount = Number((updated as any).netAmount || 0);
      const wallet = await MerchantWallet.findOneAndUpdate(
        { merchantId: (updated as any).merchantId },
        {
          $inc: { balance: netAmount, pendingBalance: -netAmount, totalSettled: netAmount },
          $set: { lastTransactionAt: new Date() },
        },
        { session, upsert: true, returnDocument: 'after' },
      ).lean();

      await MerchantWalletTransaction.create([{
        walletId: (wallet as any)._id,
        type: 'SETTLEMENT',
        amount: netAmount,
        balanceAfter: Number((wallet as any).balance || 0),
        reference: (updated as any).settlementNumber,
        description: `Settlement ${(updated as any).settlementNumber}`,
        status: 'COMPLETED',
      }], { session });

      await session.commitTransaction();

      const doc = { ...(updated as any), id: (updated as any)._id };

      // Merchant notification hook (dispatcher wiring lives elsewhere).
      eventBus.publish({
        eventName: 'settlement.paid',
        aggregateId: String((updated as any)._id),
        aggregateType: 'settlement',
        payload: {
          settlement: doc,
          paymentReference: data.paymentReference ?? (updated as any).paymentReference ?? null,
        },
        occurredAt: new Date(),
      });

      return doc;
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }
  }

  /**
   * List settlements for a merchant.
   */
  async getById(id: string, actor?: { id: string; role: string; merchantId?: string }) {
    const settlement = await Settlement.findById(id).lean();
    if (!settlement) throw new NotFoundError('Settlement not found');
    if (actor?.merchantId && settlement.merchantId !== actor.merchantId) {
      throw new ForbiddenError('Access denied to this settlement');
    }
    return { ...settlement, id: settlement._id };
  }

  async list(query: Record<string, any>, actor?: { id: string; role: string; merchantId?: string }) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (actor?.merchantId) {
      // Merchants may only ever see their own settlements.
      filter.merchantId = actor.merchantId;
    } else if (query.merchantId) {
      filter.merchantId = query.merchantId;
    }
    if (query.status) filter.status = query.status;

    const [data, total] = await Promise.all([
      Settlement.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Settlement.countDocuments(filter),
    ]);

    return {
      data: data.map((d: any) => ({ ...d, id: d._id })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  /**
   * Automatic settlement cycle (wired to the 'settlement.cycle' runner).
   *
   * Reads the configured cadence ('DAILY' | 'WEEKLY' | 'MONTHLY' via
   * `automation.settlementCycle`, default MONTHLY), computes the previous
   * closed period in Asia/Dhaka and creates one settlement per merchant that
   * has delivered, not-yet-settled parcels in that period. Merchants that
   * already have a settlement overlapping the period are skipped.
   */
  async runSettlementCycle(actor?: { id: string; role: string }) {
    const enabled = await isAutomationEnabled('automation.settlementCycles');
    const triggeredBy = actor?.id ?? 'scheduler';

    if (!enabled) {
      const runId = await startRun({ automation: 'settlement.cycle', triggeredBy });
      await finishRun(runId, 'SKIPPED', { reason: 'automation.settlementCycles is disabled' });
      return { created: 0, skipped: 0, merchants: 0, skippedReason: 'automation disabled' };
    }

    return recordRun({ automation: 'settlement.cycle', triggeredBy }, async () =>
      this.executeSettlementCycle(actor ?? { id: 'system', role: 'SYSTEM' }));
  }

  private async executeSettlementCycle(actor: { id: string; role: string }) {
    const cycle = String(await getAutomationValue('automation.settlementCycle') || 'MONTHLY').toUpperCase();
    const period = computePreviousSettlementPeriod(cycle);
    const range = { $gte: period.periodStart, $lte: period.periodEnd };
    const parcelModel = mongoose.model('Parcel');

    const merchantIdRows = await parcelModel.distinct('merchantId', {
      status: 'DELIVERED',
      deliveredAt: range,
      codAmount: { $gt: 0 },
      codStatus: 'DEPOSITED',
      merchantId: { $ne: null },
    });
    const merchants = (merchantIdRows as any[]).filter(Boolean).map(String);

    let created = 0;
    let skipped = 0;

    for (const merchantId of merchants) {
      // Same overlapping-period guard finance.service uses before creating.
      const existing = await Settlement.findOne({
        merchantId,
        status: { $in: ['PENDING', 'APPROVED', 'PROCESSING', 'COMPLETED'] },
        periodStart: { $lte: period.periodEnd },
        periodEnd: { $gte: period.periodStart },
      }).lean();
      if (existing) {
        skipped += 1;
        continue;
      }

      const totals = await this.computePeriodTotals(merchantId, period.periodStart, period.periodEnd);
      if (totals.parcels.length === 0) {
        skipped += 1;
        continue;
      }

      // netAmount is passed WITHOUT return charges / adjustments —
      // createSettlement applies those and stores the breakdown.
      try {
        await this.createSettlement({
          merchantId,
          periodStart: period.periodStart,
          periodEnd: period.periodEnd,
          totalParcels: totals.parcels.length,
          totalCodAmount: totals.grossCod,
          totalDeliveryCharge: totals.deliveryCharges,
          totalCodFee: totals.codFees,
          totalVat: totals.vat,
          netAmount: totals.netBeforeReturnCharges,
          returnCharges: totals.returnCharges,
          parcels: totals.parcels,
        }, actor);

        created += 1;
      } catch (error: any) {
        // A concurrent instance may have created the same settlement after our
        // overlap check; the unique index turns that into a safe skip.
        if (error instanceof BadRequestError && /already exists/i.test(error.message)) {
          skipped += 1;
          continue;
        }
        throw error;
      }
    }

    return {
      created,
      skipped,
      merchants: merchants.length,
      period: {
        cycle,
        start: period.periodStart.toISOString(),
        end: period.periodEnd.toISOString(),
      },
    };
  }

  /**
   * Shared period math for every path that CREATES money (the automation
   * cycle and `createSettlementFromPeriod`): it selects the payable parcels
   * (delivered, deposited COD), applies the same prepaid/postpaid split as
   * `calculateSettlement` (charges only from postpaid parcels, COD from both)
   * and computes the net payable with `computeNetPayable`, deducting refunds
   * and authorized return charges with the same aggregations
   * `calculateSettlement` uses.
   *
   * Returns `netBeforeReturnCharges`: `createSettlement` deducts return
   * charges itself so the stored breakdown stays exact.
   */
  private async computePeriodTotals(merchantId: string, periodStart: Date, periodEnd: Date) {
    const range = { $gte: periodStart, $lte: periodEnd };
    const parcelModel = mongoose.model('Parcel');

    const [parcels, refundAgg, returnChargeAgg] = await Promise.all([
      parcelModel.find({
        merchantId,
        status: 'DELIVERED',
        deliveredAt: range,
        codAmount: { $gt: 0 },
        codStatus: 'DEPOSITED',
      }).select('codAmount deliveryCharge codFee vatAmount paymentStatus').lean() as any,
      // Same refund aggregation as calculateSettlement: refunds already paid
      // out for this period reduce the merchant's payable.
      mongoose.model('Refund').aggregate([
        {
          $match: {
            merchantId,
            status: { $in: ['PROCESSED', 'COMPLETED', 'APPROVED'] },
            processedAt: range,
          },
        },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]) as any,
      // Same return-charge aggregation as calculateSettlement.
      mongoose.model('ReturnRequest').aggregate([
        {
          $match: {
            merchantId,
            status: 'COMPLETED',
            returnCharge: { $gt: 0 },
            returnedAt: range,
          },
        },
        { $group: { _id: null, total: { $sum: '$returnCharge' } } },
      ]) as any,
    ]);

    const payable = (parcels as any[]) || [];
    // Wallet-first prepaid parcels were charged at booking — only their
    // collected COD is payable, never their charges.
    const postpaid = payable.filter((p) => String(p.paymentStatus || '') !== 'PAID');
    const prepaid = payable.filter((p) => String(p.paymentStatus || '') === 'PAID');

    const grossCod = round2(payable.reduce((s, p) => s + Number(p.codAmount || 0), 0));
    const deliveryCharges = round2(postpaid.reduce((s, p) => s + Number(p.deliveryCharge || 0), 0));
    const codFees = round2(postpaid.reduce((s, p) => s + Number(p.codFee || 0), 0));
    const vat = round2(postpaid.reduce((s, p) => s + Number(p.vatAmount || 0), 0));
    const refunds = round2(Number((refundAgg as any[])[0]?.total || 0));
    const returnCharges = round2(Number((returnChargeAgg as any[])[0]?.total || 0));

    return {
      parcels: payable,
      postpaidCount: postpaid.length,
      prepaidCount: prepaid.length,
      prepaidCod: round2(prepaid.reduce((s, p) => s + Number(p.codAmount || 0), 0)),
      grossCod,
      deliveryCharges,
      codFees,
      vat,
      refunds,
      returnCharges,
      netBeforeReturnCharges: computeNetPayable({ grossCod, deliveryCharges, codFees, vat, refunds }),
    };
  }
}

// ---------------------------------------------------------------------------
// Settlement cycle period math (Asia/Dhaka, UTC+6 year round — no DST).
// ---------------------------------------------------------------------------

/** Asia/Dhaka fixed offset from UTC, in milliseconds. */
const DHAKA_OFFSET_MS = 6 * 3600_000;
const DAY_MS = 86_400_000;

/**
 * Previous closed period for a cadence, as Dhaka wall-clock calendar windows:
 *   DAILY   → previous day (Dhaka midnight → midnight)
 *   WEEKLY  → previous Monday 00:00 → Sunday 23:59:59.999 (Dhaka)
 *   MONTHLY → first to last millisecond of the previous calendar month
 * Unknown cadences fall back to MONTHLY.
 */
export function computePreviousSettlementPeriod(
  cycle: string,
  now: Date = new Date(),
): { cycle: string; periodStart: Date; periodEnd: Date } {
  const normalized = ['DAILY', 'WEEKLY', 'MONTHLY'].includes(cycle) ? cycle : 'MONTHLY';
  // "Dhaka now": shifting by +6h lets the UTC getters read wall-clock values.
  const dhakaDayIndex = Math.floor((now.getTime() + DHAKA_OFFSET_MS) / DAY_MS);

  if (normalized === 'DAILY') {
    const periodStart = new Date((dhakaDayIndex - 1) * DAY_MS - DHAKA_OFFSET_MS);
    const periodEnd = new Date(dhakaDayIndex * DAY_MS - DHAKA_OFFSET_MS - 1);
    return { cycle: normalized, periodStart, periodEnd };
  }

  if (normalized === 'WEEKLY') {
    // Weekday of the current Dhaka day (0=Sun..6=Sat); Monday-start weeks.
    const weekday = new Date(dhakaDayIndex * DAY_MS).getUTCDay();
    const daysSinceMonday = (weekday + 6) % 7;
    const thisMonday = dhakaDayIndex - daysSinceMonday;
    const periodStart = new Date((thisMonday - 7) * DAY_MS - DHAKA_OFFSET_MS);
    const periodEnd = new Date(thisMonday * DAY_MS - DHAKA_OFFSET_MS - 1);
    return { cycle: normalized, periodStart, periodEnd };
  }

  // MONTHLY: previous calendar month boundaries.
  const dhakaNow = new Date(now.getTime() + DHAKA_OFFSET_MS);
  const year = dhakaNow.getUTCFullYear();
  const month = dhakaNow.getUTCMonth();
  const periodStart = new Date(Date.UTC(year, month - 1, 1) - DHAKA_OFFSET_MS);
  const periodEnd = new Date(Date.UTC(year, month, 1) - DHAKA_OFFSET_MS - 1);
  return { cycle: normalized, periodStart, periodEnd };
}