import { Settlement, SettlementParcel, Parcel, MerchantWallet, MerchantWalletTransaction, Refund, Merchant, Rider, RiderDeposit, RiderWallet, RiderWalletTransaction, DeliveryAssignment, Invoice, CommissionRule, User, Expense, ReconciliationEntry, SettlementPayment, SettlementDispute, PayoutBatch, Payment } from '@dbmodels/models/index.js';
import { auditService } from '@core/audit/audit.service.js';
import { AuditAction, AuthUser, ParcelStatus, SettlementStatus, UserRole } from '@core/types/index.js';
import { NotFoundError, BadRequestError, ForbiddenError, ConflictError } from '@core/errors/index.js';
import { escapeRegex, parsePagination } from '@core/utils/helpers.js';
import { walletService, WALLET_TXN_TYPES } from '@modules/wallet/services/wallet.service.js';
import { SettlementService } from '@modules/settlement/services/settlement.service.js';
import { CodService } from '@modules/cod/services/cod.service.js';
import { sendEmail, buildEmailHtml } from '@infra/mail/email.js';
import mongoose from 'mongoose';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Settlement + COD lifecycles are shared with the dedicated modules. */
const settlementService = new SettlementService();
const codService = new CodService();

function drawTextLine(
  page: any,
  content: string,
  x: number,
  y: number,
  font: any,
  size: number,
  color: any = rgb(0.07, 0.07, 0.07),
): void {
  page.drawText(content, { x, y, font, size, color });
}

function textWidth(text: string, font: any, size: number): number {
  return font.widthOfTextAtSize(text, size);
}

export class FinanceService {
  async createSettlement(data: { merchantId: string; periodStart: string; periodEnd: string; paymentMethod?: string; paymentReference?: string }, actor: AuthUser) {
    // Totals are never trusted from the request: the settlement module
    // re-loads the payable parcels server-side and recomputes every amount
    // (deposited COD only, charges from postpaid parcels only, refunds and
    // return charges deducted) before creating the record.
    return settlementService.createSettlementFromPeriod(data, actor);
  }

  async approveSettlement(id: string, actor: AuthUser) {
    return settlementService.approve(id, actor);
  }

  async processSettlement(id: string, data: { paymentMethod: string; paymentReference?: string }, actor: AuthUser): Promise<any> {
    const existing = await Settlement.findById(id).select('disputeHold status notes').lean();
    if (!existing) throw new NotFoundError('Settlement not found');
    if ((existing as any).disputeHold) {
      throw new BadRequestError('Settlement is on dispute hold; resolve the dispute before paying');
    }
    // Settlements reserved by a payout batch are already PROCESSING: they must
    // be completed through the batch payout flow, not the one-shot process
    // endpoint, or the same payable could be paid twice.
    if (String((existing as any).status) === 'PROCESSING') {
      throw new BadRequestError('Settlement is in processing (reserved by a payout batch); complete it through the batch payout flow');
    }
    // Reuse the settlement module lifecycle so the wallet is credited exactly
    // once and all deductions baked into `netAmount` are honoured. The claim
    // in settlementService.process() also carries the disputeHold guard.
    await settlementService.process(id, actor);
    return settlementService.markPaid(id, actor, {
      paymentMethod: data.paymentMethod,
      paymentReference: data.paymentReference,
    });
  }

  async listSettlements(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (query.merchantId) filter.merchantId = query.merchantId;
    if (query.status) filter.status = { $in: String(query.status).split(',') };

    const [data, total] = await Promise.all([
      Settlement.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      Settlement.countDocuments(filter),
    ]);

    const merchantIds = [...new Set(data.map((d: any) => d.merchantId))];
    const merchants = await Merchant.find({ _id: { $in: merchantIds } }).select('companyName phone').lean();
    const merchantMap: Record<string, any> = {};
    for (const m of merchants) merchantMap[(m as any)._id] = m;

    return {
      data: data.map((d: any) => ({
        ...d,
        id: d._id,
        merchant: merchantMap[d.merchantId] ? { id: (merchantMap[d.merchantId] as any)._id, companyName: (merchantMap[d.merchantId] as any).companyName, phone: (merchantMap[d.merchantId] as any).phone } : null,
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async getSettlementById(id: string) {
    const settlement = await Settlement.findById(id).lean();
    if (!settlement) throw new NotFoundError('Settlement not found');

    const [merchant, settlementParcels, payments] = await Promise.all([
      Merchant.findById((settlement as any).merchantId).select('companyName').lean(),
      SettlementParcel.find({ settlementId: id }).populate('parcelId', 'trackingNumber recipientName codAmount status deliveredAt').lean(),
      SettlementPayment.find({ settlementId: id }).sort({ paidAt: -1 }).lean(),
    ]);

    const paidAmount = round2(
      payments.reduce((sum: number, payment: any) => sum + Number(payment.amount || 0), 0),
    );
    const netAmount = Number((settlement as any).netAmount || 0);

    return {
      ...settlement,
      id: (settlement as any)._id,
      merchant: merchant ? { id: (merchant as any)._id, companyName: (merchant as any).companyName } : null,
      settlementParcels: settlementParcels.map((sp: any) => ({
        ...sp,
        id: sp._id,
        parcel: sp.parcelId ? { ...sp.parcelId, id: (sp.parcelId as any)._id } : null,
      })),
      payments: payments.map((payment: any) => ({ ...payment, id: payment._id })),
      paidAmount,
      remainingAmount: round2(Math.max(0, netAmount - paidAmount)),
    };
  }

  async paySettlementPartial(
    id: string,
    data: { amount: number; paymentMethod: string; paymentReference?: string; note?: string },
    actor: AuthUser,
  ) {
    const amount = round2(Number(data.amount));
    if (!Number.isFinite(amount) || amount <= 0) throw new BadRequestError('Payment amount must be greater than 0');

    const session = await mongoose.startSession();
    try {
      session.startTransaction();
      const settlement = await Settlement.findById(id).session(session).lean();
      if (!settlement) throw new NotFoundError('Settlement not found');
      if ((settlement as any).disputeHold) throw new BadRequestError('Settlement is on dispute hold');
      const status = String((settlement as any).status);
      // Batch-reserved settlements must be completed through the batch payout
      // flow — paying them partially here would double-pay the same payable.
      if (status === 'PROCESSING') {
        throw new BadRequestError('Settlement is reserved by a payout batch; complete it through the batch payout flow');
      }
      if (!['APPROVED', 'PARTIALLY_PAID'].includes(status)) {
        throw new BadRequestError(`Only approved or partially paid settlements can receive payments (current: ${status})`);
      }

      const previousPayments = await SettlementPayment.find({ settlementId: id }).session(session).select('amount reference').lean();
      if (data.paymentReference && previousPayments.some((payment: any) => payment.reference === data.paymentReference)) {
        throw new BadRequestError('This payment reference was already recorded');
      }
      const alreadyPaid = round2(previousPayments.reduce((sum: number, payment: any) => sum + Number(payment.amount || 0), 0));
      const netAmount = Number((settlement as any).netAmount || 0);
      const remaining = round2(Math.max(0, netAmount - alreadyPaid));
      if (amount > remaining + 0.01) {
        throw new BadRequestError(`Payment exceeds the remaining balance of ৳${remaining.toLocaleString('en-BD')}`);
      }

      const payment = await SettlementPayment.create([{
        settlementId: id,
        merchantId: (settlement as any).merchantId,
        amount,
        method: data.paymentMethod || 'BANK_TRANSFER',
        reference: data.paymentReference,
        note: data.note,
        paidBy: actor.id,
        paidAt: new Date(),
      }], { session });

      const newPaid = round2(alreadyPaid + amount);
      const newRemaining = round2(Math.max(0, netAmount - newPaid));
      const completed = newRemaining <= 0.01;
      await Settlement.findByIdAndUpdate(
        id,
        {
          $set: {
            paidAmount: newPaid,
            remainingAmount: newRemaining,
            status: completed ? 'COMPLETED' : 'PARTIALLY_PAID',
            ...(completed ? { processedBy: actor.id, processedAt: new Date(), paymentMethod: data.paymentMethod, paymentReference: data.paymentReference } : {}),
          },
        },
        { session },
      );

      const wallet = await MerchantWallet.findOneAndUpdate(
        { merchantId: (settlement as any).merchantId },
        {
          $inc: { balance: amount, pendingBalance: -amount, totalSettled: amount },
          $set: { lastTransactionAt: new Date() },
        },
        { session, upsert: true, returnDocument: 'after' },
      ).lean();

      await MerchantWalletTransaction.create([{
        walletId: (wallet as any)._id,
        type: 'SETTLEMENT_PARTIAL',
        amount,
        balanceAfter: Number((wallet as any).balance || 0),
        reference: data.paymentReference || String((payment[0] as any)._id),
        description: `Partial settlement ${(settlement as any).settlementNumber} (${completed ? 'final' : 'part'})`,
        status: 'COMPLETED',
      }], { session });

      await session.commitTransaction();

      await auditService.record({
        action: AuditAction.PAYOUT_PROCESSED,
        actorId: actor.id,
        actorRole: actor.role,
        resourceType: 'settlement',
        resourceId: id,
        details: { amount, paidAmount: newPaid, remainingAmount: newRemaining, completed, reference: data.paymentReference ?? null },
      });

      return {
        settlement: await this.getSettlementById(id),
        payment: { ...(payment[0] as any).toObject(), id: (payment[0] as any)._id },
        completed,
      };
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      await session.endSession();
    }
  }

  async listSettlementDisputes(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (query.status) filter.status = query.status;
    if (query.settlementId) filter.settlementId = query.settlementId;
    const [data, total] = await Promise.all([
      SettlementDispute.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      SettlementDispute.countDocuments(filter),
    ]);
    const settlementIds = [...new Set(data.map((dispute: any) => dispute.settlementId))];
    const settlements = await Settlement.find({ _id: { $in: settlementIds } }).select('settlementNumber netAmount merchantId').lean();
    const settlementMap: Record<string, any> = {};
    for (const settlement of settlements as any[]) settlementMap[settlement._id] = settlement;
    return {
      data: data.map((dispute: any) => ({
        ...dispute,
        id: dispute._id,
        settlement: settlementMap[dispute.settlementId] ?? null,
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async createSettlementDispute(
    settlementId: string,
    data: { amount: number; reason: string; description?: string; evidenceUrls?: string[] },
    actor: AuthUser,
  ) {
    const settlement = await Settlement.findById(settlementId).lean();
    if (!settlement) throw new NotFoundError('Settlement not found');
    if (!data.reason || !data.reason.trim()) throw new BadRequestError('Dispute reason is required');
    const amount = round2(Number(data.amount || (settlement as any).netAmount || 0));
    if (!Number.isFinite(amount) || amount <= 0) throw new BadRequestError('Dispute amount must be greater than 0');
    const doc = await SettlementDispute.create({
      disputeNumber: `DSP-${Date.now()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
      settlementId,
      merchantId: (settlement as any).merchantId,
      amount,
      reason: data.reason.trim(),
      description: data.description,
      evidenceUrls: data.evidenceUrls ?? [],
      status: 'OPEN',
      createdBy: actor.id,
    });
    await Settlement.findByIdAndUpdate(settlementId, { $set: { disputeHold: true } });
    await auditService.record({
      action: AuditAction.SETTINGS_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'settlement_dispute',
      resourceId: String((doc as any)._id),
      details: { settlementId, amount, reason: data.reason },
    });
    return { ...(doc as any).toObject(), id: (doc as any)._id };
  }

  async resolveSettlementDispute(
    id: string,
    data: { status: 'UNDER_REVIEW' | 'RESOLVED' | 'REJECTED'; resolutionNote: string },
    actor: AuthUser,
  ) {
    if (!['UNDER_REVIEW', 'RESOLVED', 'REJECTED'].includes(data.status)) {
      throw new BadRequestError('Invalid dispute status');
    }
    if (['RESOLVED', 'REJECTED'].includes(data.status) && !data.resolutionNote?.trim()) {
      throw new BadRequestError('A resolution note is required');
    }
    const dispute = (await SettlementDispute.findByIdAndUpdate(
      id,
      {
        $set: {
          status: data.status,
          resolutionNote: data.resolutionNote,
          ...(data.status === 'RESOLVED' || data.status === 'REJECTED'
            ? { resolvedBy: actor.id, resolvedAt: new Date() }
            : {}),
        },
      },
      { returnDocument: 'after' },
    ).lean()) as any;
    if (!dispute) throw new NotFoundError('Dispute not found');

    if (data.status === 'RESOLVED' || data.status === 'REJECTED') {
      const openCount = await SettlementDispute.countDocuments({
        settlementId: dispute.settlementId,
        status: { $in: ['OPEN', 'UNDER_REVIEW'] },
      });
      if (openCount === 0) {
        await Settlement.findByIdAndUpdate(dispute.settlementId, { $set: { disputeHold: false } });
      }
    }

    await auditService.record({
      action: AuditAction.SETTINGS_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'settlement_dispute',
      resourceId: id,
      details: { status: data.status, note: data.resolutionNote },
    });
    return { ...dispute, id: dispute._id };
  }

  async generatePayoutBatch(settlementIds: string[], actor: AuthUser) {
    const ids = [...new Set(settlementIds || [])];
    if (ids.length === 0) throw new BadRequestError('Select at least one settlement');
    const settlements = await Settlement.find({ _id: { $in: ids }, status: 'APPROVED' }).lean();
    if (settlements.length === 0) throw new BadRequestError('No approved settlements found for this batch');
    const merchantIds = [...new Set(settlements.map((settlement: any) => settlement.merchantId))];
    const merchants = await Merchant.find({ _id: { $in: merchantIds } })
      .select('companyName email phone preferredPayoutMethod bankName bankAccountHolder bankAccountNo bankBranch bankRoutingNo bKashNumber nagadNumber')
      .lean();
    const merchantMap: Record<string, any> = {};
    for (const merchant of merchants as any[]) merchantMap[merchant._id] = merchant;

    const batchNumber = `PAY-${Date.now()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
    const rows = settlements.map((settlement: any) => {
      const merchant = merchantMap[settlement.merchantId] || {};
      return {
        settlementId: String(settlement._id),
        settlementNumber: settlement.settlementNumber,
        merchantId: String(settlement.merchantId),
        merchantName: merchant.companyName || '',
        amount: round2(Number(settlement.netAmount || 0)),
        method: merchant.preferredPayoutMethod || 'BANK_TRANSFER',
        bankName: merchant.bankName || '',
        accountHolder: merchant.bankAccountHolder || merchant.companyName || '',
        accountNumber: merchant.bankAccountNo || merchant.bKashNumber || merchant.nagadNumber || '',
        branch: merchant.bankBranch || '',
        routingNumber: merchant.bankRoutingNo || '',
      };
    });
    const totalAmount = round2(rows.reduce((sum, row) => sum + row.amount, 0));

    // Reserve the settlements atomically so they can no longer be paid through
    // the one-shot process / pay-partial endpoints while the batch is in
    // flight. Settlement has no payoutBatchId field, so the batch is stamped
    // into `notes` (a persisted field) alongside the PROCESSING status.
    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      const claim = await Settlement.updateMany(
        { _id: { $in: ids }, status: 'APPROVED' },
        { $set: { status: 'PROCESSING', notes: `Payout batch ${batchNumber}` } },
        { session },
      );
      if (claim.modifiedCount !== settlements.length) {
        throw new ConflictError('Some settlements changed status while generating the batch; refresh and retry');
      }

      const [batch] = await PayoutBatch.create([{
        batchNumber,
        settlementIds: rows.map((row) => row.settlementId),
        totalAmount,
        count: rows.length,
        status: 'GENERATED',
        generatedBy: actor.id,
        generatedAt: new Date(),
        fileName: `${batchNumber}.csv`,
      }], { session });

      await session.commitTransaction();

      await auditService.record({
        action: AuditAction.PAYOUT_PROCESSED,
        actorId: actor.id,
        actorRole: actor.role,
        resourceType: 'payout_batch',
        resourceId: String((batch as any)._id),
        details: { batchNumber, count: rows.length, totalAmount },
      });

      const header = ['Settlement', 'Merchant', 'Amount', 'Method', 'Bank', 'Account holder', 'Account number', 'Branch', 'Routing'];
      const csv = [header, ...rows.map((row) => [
        row.settlementNumber,
        row.merchantName,
        row.amount,
        row.method,
        row.bankName,
        row.accountHolder,
        row.accountNumber,
        row.branch,
        row.routingNumber,
      ])].map((cells) => cells.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');

      return {
        batch: { ...(batch as any).toObject(), id: (batch as any)._id, batchNumber, totalAmount, count: rows.length },
        rows,
        csv,
      };
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      await session.endSession();
    }
  }

  async listPayoutBatches(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (query.status) filter.status = query.status;
    const [data, total] = await Promise.all([
      PayoutBatch.find(filter).skip(skip).limit(limit).sort({ generatedAt: -1 }).lean(),
      PayoutBatch.countDocuments(filter),
    ]);
    return {
      data: (data as any[]).map((batch) => ({ ...batch, id: batch._id })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async getWalletTransactions(merchantId: string, query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { wallet: merchantId };
    if (query.type) filter.type = query.type;

    const [data, total] = await Promise.all([
      MerchantWalletTransaction.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      MerchantWalletTransaction.countDocuments(filter),
    ]);

    return {
      data: data.map((d: any) => ({ ...d, id: d._id })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async listWalletTransactions(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (query.type) filter.type = query.type;
    if (query.status) filter.status = query.status;
    if (query.fromDate || query.toDate) {
      filter.createdAt = {};
      if (query.fromDate) filter.createdAt.$gte = new Date(query.fromDate);
      if (query.toDate) filter.createdAt.$lte = new Date(query.toDate);
    }
    if (query.merchantId) {
      const walletIds = await MerchantWallet.find({ merchantId: query.merchantId }).distinct('_id');
      filter.walletId = { $in: walletIds.length > 0 ? walletIds : ['__none__'] };
    }

    const [data, total] = await Promise.all([
      MerchantWalletTransaction.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      MerchantWalletTransaction.countDocuments(filter),
    ]);

    const walletIds = [...new Set(data.map((d: any) => d.walletId))];
    const wallets = await MerchantWallet.find({ _id: { $in: walletIds } }).select('merchantId').lean();
    const walletMap: Record<string, any> = {};
    for (const w of wallets) walletMap[(w as any)._id] = w;
    const merchantIds = [...new Set(Object.values(walletMap).map((w: any) => w.merchantId))];
    const merchants = await Merchant.find({ _id: { $in: merchantIds } }).select('companyName').lean();
    const merchantMap: Record<string, any> = {};
    for (const m of merchants) merchantMap[(m as any)._id] = m;

    return {
      data: data.map((d: any) => {
        const wallet = walletMap[d.walletId];
        const merchant = wallet ? merchantMap[wallet.merchantId] : null;
        return {
          ...d,
          id: d._id,
          merchant: merchant ? { id: (merchant as any)._id, companyName: (merchant as any).companyName } : null,
        };
      }),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async listRefunds(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (query.status) filter.status = query.status;
    if (query.merchantId) filter.merchantId = query.merchantId;
    if (query.fromDate) filter.createdAt = { $gte: new Date(query.fromDate) };
    if (query.toDate) filter.createdAt = { ...filter.createdAt, $lte: new Date(query.toDate) };

    const [data, total] = await Promise.all([
      Refund.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      Refund.countDocuments(filter),
    ]);

    const parcelIds = [...new Set(data.map((d: any) => d.parcelId))];
    const merchantIds = [...new Set(data.map((d: any) => d.merchantId))];
    const [parcels, merchants] = await Promise.all([
      Parcel.find({ _id: { $in: parcelIds } }).select('trackingNumber recipientName').lean(),
      Merchant.find({ _id: { $in: merchantIds } }).select('companyName').lean(),
    ]);
    const parcelMap: Record<string, any> = {};
    for (const p of parcels) parcelMap[(p as any)._id] = p;
    const merchantMap: Record<string, any> = {};
    for (const m of merchants) merchantMap[(m as any)._id] = m;

    return {
      data: data.map((d: any) => ({
        ...d,
        id: d._id,
        parcel: parcelMap[d.parcelId] ? { id: (parcelMap[d.parcelId] as any)._id, trackingNumber: (parcelMap[d.parcelId] as any).trackingNumber, recipientName: (parcelMap[d.parcelId] as any).recipientName } : null,
        merchant: merchantMap[d.merchantId] ? { id: (merchantMap[d.merchantId] as any)._id, companyName: (merchantMap[d.merchantId] as any).companyName } : null,
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async createRefund(data: { parcelId: string; amount: number; reason: string }, actor: AuthUser) {
    const amount = round2(Number(data.amount));
    if (!amount || amount <= 0) throw new BadRequestError('Refund amount must be greater than 0');
    if (!data.reason || !String(data.reason).trim()) throw new BadRequestError('Refund reason is required');

    const parcel = await Parcel.findById(data.parcelId).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');

    // Merchants may only request a refund against their own parcel.
    if (actor.merchantId && String((parcel as any).merchantId) !== String(actor.merchantId)) {
      throw new BadRequestError('Cannot refund a parcel that does not belong to you');
    }

    // A fully refunded parcel can never be refunded again.
    if (String((parcel as any).paymentStatus) === 'REFUNDED') {
      throw new BadRequestError('Parcel is already fully refunded');
    }

    // Prevent duplicate open refunds for the same parcel.
    const existing = await Refund.findOne({
      parcelId: data.parcelId,
      status: { $in: ['PENDING', 'APPROVED', 'PROCESSING'] },
    }).lean();
    if (existing) {
      throw new BadRequestError('An open refund already exists for this parcel');
    }

    // Refunds are bounded by the parcel's charge: everything already refunded
    // (lifetime COMPLETED refunds) is subtracted first, so successive refunds
    // can never exceed what the merchant was originally charged.
    const totalCharge = round2(Number((parcel as any).totalCharge || 0));
    const refundedAgg = await Refund.aggregate([
      { $match: { parcelId: (parcel as any)._id, status: 'COMPLETED' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]);
    const alreadyRefunded = round2(Number((refundedAgg as any[])[0]?.total || 0));
    const refundable = round2(totalCharge - alreadyRefunded);
    if (amount > refundable) {
      throw new BadRequestError(
        refundable <= 0
          ? 'This parcel has already been refunded up to its full charge'
          : `Refund exceeds the remaining refundable charge of ৳${refundable.toLocaleString('en-BD')}`,
      );
    }

    const doc = await Refund.create({
      parcelId: data.parcelId,
      merchantId: (parcel as any).merchantId,
      amount,
      reason: data.reason,
      status: 'PENDING',
      requestedBy: actor.id,
    });

    await auditService.record({
      action: AuditAction.REFUND_CREATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'refund',
      resourceId: String((doc as any)._id),
      details: { parcelId: data.parcelId, amount },
    });

    const r = (doc as any).toObject();
    return { ...r, id: r._id };
  }

  private async notifyRefund(refund: any, subject: string, intro: string): Promise<void> {
    const merchant = await Merchant.findById(refund?.merchantId).select('companyName email').lean();
    if (!merchant?.email) return;
    await sendEmail({
      to: (merchant as any).email,
      subject,
      html: buildEmailHtml(subject, `<p>${intro}</p><p><strong>Refund amount:</strong> ৳${Number(refund?.amount || 0).toLocaleString('en-BD')}</p>`),
    }).catch(() => undefined);
  }

  async approveRefund(id: string, actor: AuthUser) {
    const refund = await Refund.findById(id).lean();
    if (!refund) throw new NotFoundError('Refund not found');
    if ((refund as any).status === 'COMPLETED') return { ...refund, id, idempotent: true };
    if ((refund as any).status !== 'PENDING') {
      throw new BadRequestError(`Refund cannot be approved from status ${(refund as any).status}`);
    }

    const updated = await Refund.findOneAndUpdate(
      { _id: id, status: 'PENDING' },
      { $set: { status: 'APPROVED', approvedBy: actor.id } },
      { new: true },
    ).lean();
    if (!updated) throw new BadRequestError('Refund status changed concurrently. Refresh and retry.');

    await auditService.record({
      action: AuditAction.REFUND_APPROVED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'refund',
      resourceId: id,
      details: { amount: (updated as any).amount, parcelId: (updated as any).parcelId },
    });
    await this.notifyRefund(updated, 'Refund approved', 'Your refund has been approved and is being processed.');

    return { ...updated, id };
  }

  async rejectRefund(id: string, data: { note?: string }, actor: AuthUser) {
    const refund = await Refund.findById(id).lean();
    if (!refund) throw new NotFoundError('Refund not found');
    if ((refund as any).status === 'COMPLETED') {
      throw new BadRequestError('A completed refund cannot be rejected');
    }
    if ((refund as any).status === 'REJECTED') return { ...refund, id, idempotent: true };

    const updated = await Refund.findOneAndUpdate(
      { _id: id, status: { $in: ['PENDING', 'APPROVED'] } },
      { $set: { status: 'REJECTED', processedAt: new Date(), notes: data?.note } },
      { new: true },
    ).lean();
    if (!updated) throw new BadRequestError('Refund cannot be rejected in its current status');

    await auditService.record({
      action: AuditAction.REFUND_REJECTED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'refund',
      resourceId: id,
      details: { amount: (updated as any).amount, note: data?.note },
    });

    return { ...updated, id };
  }

  /**
   * Pay out an approved refund. Wallet payments are credited straight back;
   * everything else is booked against the merchant wallet as the refund
   * destination of record. The refund row is claimed atomically so a retried
   * request cannot credit twice.
   */
  async processRefund(id: string, actor: AuthUser) {
    const refund = await Refund.findById(id).lean();
    if (!refund) throw new NotFoundError('Refund not found');
    if ((refund as any).status === 'COMPLETED') return { ...refund, id, idempotent: true };
    if ((refund as any).status !== 'APPROVED') {
      throw new BadRequestError('Only an approved refund can be processed');
    }

    const amount = round2(Number((refund as any).amount || 0));
    if (amount <= 0) throw new BadRequestError('Refund amount must be greater than 0');

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      const claimed = await Refund.findOneAndUpdate(
        { _id: id, status: 'APPROVED' },
        { $set: { status: 'PROCESSING' } },
        { session, new: true },
      ).lean();
      if (!claimed) throw new BadRequestError('Refund status changed concurrently. Refresh and retry.');

      const parcel = await Parcel.findById((refund as any).parcelId).session(session).lean();
      if (!parcel) throw new NotFoundError('Parcel not found');

      // A parcel already marked REFUNDED must never be credited again — the
      // create-side cap plus this guard close the re-openable refund hole.
      if (String((parcel as any).paymentStatus) === 'REFUNDED') {
        throw new BadRequestError('Parcel is already fully refunded');
      }

      let target: 'CUSTOMER_WALLET' | 'MERCHANT_WALLET' = 'MERCHANT_WALLET';

      if ((parcel as any).userId && (parcel as any).paymentMethod === 'WALLET') {
        await walletService.credit(
          String((parcel as any).userId),
          amount,
          WALLET_TXN_TYPES.REFUND,
          {
            referenceType: 'REFUND',
            referenceId: id,
            description: `Refund for parcel ${(parcel as any).trackingNumber}`,
            createdBy: actor.id,
          },
          session,
        );
        target = 'CUSTOMER_WALLET';

        // The wallet payment has been reversed inside this transaction: mark
        // the parcel refunded so no further refund can be opened against it.
        await Parcel.findByIdAndUpdate((parcel as any)._id, {
          $set: { paymentStatus: 'REFUNDED', refundedAt: new Date() },
        }, { session });
      } else {
        const wallet = await MerchantWallet.findOne({ merchantId: (refund as any).merchantId }).session(session);
        if (!wallet) throw new NotFoundError('Merchant wallet not found');

        const balanceAfter = round2(Number((wallet as any).balance || 0) + amount);
        await MerchantWallet.updateOne(
          { _id: (wallet as any)._id },
          { $inc: { balance: amount }, $set: { lastTransactionAt: new Date() } },
          { session },
        );
        await MerchantWalletTransaction.create([{
          walletId: (wallet as any)._id,
          type: 'REFUND',
          amount,
          balanceAfter,
          reference: id,
          description: `Refund for parcel ${(parcel as any).trackingNumber}: ${(refund as any).reason}`,
          status: 'COMPLETED',
        }], { session });
      }

      // Only mark the parcel fully refunded when the full charge is returned.
      const charge = round2(Number((parcel as any).totalCharge || 0));
      if (charge > 0 && amount >= charge) {
        await Parcel.findByIdAndUpdate((parcel as any)._id, {
          $set: { paymentStatus: 'REFUNDED', refundedAt: new Date() },
        }, { session });
      }

      await Refund.findByIdAndUpdate(id, {
        $set: { status: 'COMPLETED', processedAt: new Date() },
      }, { session });

      await session.commitTransaction();

      await auditService.record({
        action: AuditAction.REFUND_PROCESSED,
        actorId: actor.id,
        actorRole: actor.role,
        resourceType: 'refund',
        resourceId: id,
        details: { amount, target, parcelId: String((parcel as any)._id) },
      });
      await this.notifyRefund(refund, 'Refund processed', 'Your refund has been processed and credited.');

      return {
        id,
        status: 'COMPLETED',
        amount,
        target,
        parcelId: String((parcel as any)._id),
        processedAt: new Date(),
      };
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      // Release the claim so a transient failure can be retried.
      await Refund.updateOne({ _id: id, status: 'PROCESSING' }, { $set: { status: 'APPROVED' } }).catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }
  }

  async getRefundById(id: string) {
    const doc = await Refund.findById(id).lean();
    if (!doc) throw new NotFoundError('Refund not found');

    const parcel = await Parcel.findById((doc as any).parcelId).select('trackingNumber recipientName recipientPhone codAmount').lean();
    const merchant = await Merchant.findById((doc as any).merchantId).select('companyName').lean();

    return {
      ...doc,
      id: (doc as any)._id,
      parcel: parcel ? { id: (parcel as any)._id, trackingNumber: (parcel as any).trackingNumber, recipientName: (parcel as any).recipientName, recipientPhone: (parcel as any).recipientPhone } : null,
      merchant: merchant ? { id: (merchant as any)._id, companyName: (merchant as any).companyName } : null,
    };
  }

  async getRevenueReport(query: Record<string, any>) {
    const filter: Record<string, any> = {};
    if (query.fromDate) filter.createdAt = { $gte: new Date(query.fromDate) };
    if (query.toDate) filter.createdAt = { ...filter.createdAt, $lte: new Date(query.toDate) };

    const settlements = await Settlement.find({ ...filter, status: SettlementStatus.COMPLETED }).lean();

    const totalRevenue = settlements.reduce((s, stl: any) => s + stl.netAmount, 0);
    const totalParcels = settlements.reduce((s, stl: any) => s + stl.totalParcels, 0);
    const totalDeliveryCharges = settlements.reduce((s, stl: any) => s + stl.totalDeliveryCharge, 0);

    return { totalRevenue, totalParcels, totalDeliveryCharges, settlementCount: settlements.length };
  }

  async getCODSummary(query: Record<string, any>) {
    const filter: Record<string, any> = { codAmount: { $gt: 0 } };
    if (query.fromDate) filter.createdAt = { $gte: new Date(query.fromDate) };
    if (query.toDate) filter.createdAt = { ...filter.createdAt, $lte: new Date(query.toDate) };

    const parcels = await Parcel.find(filter).select('codAmount codCollection codStatus codCollectedAt createdAt updatedAt').lean() as any[];

    const totalCod = parcels.reduce((s, p) => s + p.codAmount, 0);
    const totalCollected = parcels.reduce((s, p) => s + (p.codCollection || 0), 0);
    const totalPending = totalCod - totalCollected;

    const now = Date.now();
    const bucketOf = (p: any) => {
      if (!['COLLECTED', 'DEPOSIT_PENDING'].includes(String(p.codStatus))) return null;
      const since = new Date(p.codCollectedAt || p.updatedAt || p.createdAt || now).getTime();
      const days = Math.floor((now - since) / 86_400_000);
      if (days < 4) return '0-3';
      if (days < 8) return '4-7';
      if (days < 15) return '8-14';
      return '15+';
    };
    const agingMap: Record<string, { count: number; amount: number }> = {
      '0-3': { count: 0, amount: 0 },
      '4-7': { count: 0, amount: 0 },
      '8-14': { count: 0, amount: 0 },
      '15+': { count: 0, amount: 0 },
    };
    for (const p of parcels) {
      const bucket = bucketOf(p);
      if (!bucket) continue;
      agingMap[bucket].count += 1;
      agingMap[bucket].amount += Number(p.codCollection || p.codAmount || 0);
    }

    return {
      totalCod,
      totalCollected,
      totalPending,
      parcelCount: parcels.length,
      aging: Object.entries(agingMap).map(([label, value]) => ({ label, ...value })),
    };
  }

  async createRiderDeposit(data: { riderId?: string; amount?: number; note?: string; method?: string; parcelIds?: string[] }, actor: AuthUser) {
    let riderId = data.riderId ? String(data.riderId) : '';

    if (actor.role === UserRole.RIDER) {
      const own = await Rider.findOne({ userId: actor.id }).lean();
      if (!own) throw new NotFoundError('Rider profile not found');
      if (riderId && riderId !== String((own as any)._id)) {
        throw new ForbiddenError('Riders can only deposit their own COD');
      }
      riderId = String((own as any)._id);
    }
    if (!riderId) throw new BadRequestError('riderId is required');

    const rider = await Rider.findById(riderId).lean();
    if (!rider) throw new NotFoundError('Rider not found');

    if (!Array.isArray(data.parcelIds) || data.parcelIds.length === 0) {
      throw new BadRequestError('parcelIds is required: a deposit must reference collected parcels');
    }

    // Amount is optional when the parcel list is supplied: the COD collection
    // ledger is authoritative and the COD service re-validates the total.
    const parcels = await Parcel.find({ _id: { $in: data.parcelIds }, codStatus: 'COLLECTED' })
      .select('codCollection')
      .lean() as any[];
    const parcelTotal = round2(parcels.reduce((s, p) => s + Number(p.codCollection || 0), 0));
    const amount = Number(data.amount) > 0 ? Number(data.amount) : parcelTotal;

    return codService.deposit({
      riderId,
      amount,
      parcelIds: data.parcelIds,
      method: data.method || 'CASH',
      hubId: (rider as any).hubId ? String((rider as any).hubId) : undefined,
      note: data.note,
    }, actor);
  }

  async listRiderDeposits(query: Record<string, any>, actor: AuthUser) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};

    if (actor.role === 'RIDER') {
      const rider = await Rider.findOne({ userId: actor.id }).lean();
      if (!rider) throw new NotFoundError('Rider profile not found');
      filter.riderId = (rider as any)._id;
    } else if ([UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role)) {
      // Hub staff only reconcile cash for riders attached to their own hub.
      const riderIds = await Rider.find({ hubId: actor.hubId ?? '__none__' }).distinct('_id');
      const allowed = riderIds.map(String);
      if (query.riderId && allowed.includes(String(query.riderId))) filter.riderId = query.riderId;
      else filter.riderId = { $in: riderIds };
    } else {
      if (query.riderId) filter.riderId = query.riderId;
    }
    if (query.status) filter.status = query.status;

    const [data, total] = await Promise.all([
      RiderDeposit.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      RiderDeposit.countDocuments(filter),
    ]);

    const riderIds = [...new Set(data.map((d: any) => d.riderId))];
    const riders = await Rider.find({ _id: { $in: riderIds } })
      .populate('userId', 'fullName phone')
      .lean();
    const riderMap: Record<string, any> = {};
    for (const r of riders) {
      const riderUser = (r as any).userId;
      riderMap[(r as any)._id] = {
        ...r,
        name: (riderUser && typeof riderUser === 'object' ? riderUser.fullName : null) || (r as any).name || null,
      };
    }

    return {
      data: data.map((d: any) => ({
        ...d,
        id: d._id,
        rider: riderMap[d.riderId]
          ? { id: (riderMap[d.riderId] as any)._id, name: (riderMap[d.riderId] as any).name, phone: (riderMap[d.riderId] as any).phone }
          : null,
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async getRiderDepositById(id: string, actor?: AuthUser) {
    const deposit = await RiderDeposit.findById(id).lean();
    if (!deposit) throw new NotFoundError('Deposit not found');

    // Riders may only read their own handovers.
    if (actor?.role === UserRole.RIDER) {
      const own = await Rider.findOne({ userId: actor.id }).lean();
      if (!own || String((deposit as any).riderId) !== String((own as any)._id)) {
        throw new ForbiddenError('Access denied to this deposit');
      }
    }
    return { ...deposit, id: (deposit as any)._id };
  }

  async approveRiderDeposit(id: string, actor: AuthUser) {
    const deposit = await RiderDeposit.findById(id).lean();
    if (!deposit) throw new NotFoundError('Deposit not found');
    const status = String((deposit as any).status);

    // Legacy rows were created before the cash-handover workflow and carry no
    // rider-wallet liability, so they cannot be safely approved here.
    if (status === 'PENDING') {
      throw new BadRequestError('This legacy deposit has no cash-handover record; have the rider submit it through the COD deposit flow');
    }
    if (status === 'SUBMITTED') {
      await codService.verify({ depositId: id }, actor);
    } else if (status !== 'VERIFIED') {
      throw new BadRequestError(`Only submitted or verified deposits can be approved (current: ${status})`);
    }

    return codService.approve({ depositId: id }, actor);
  }

  async rejectRiderDeposit(id: string, data: { note?: string }, actor: AuthUser) {
    const deposit = await RiderDeposit.findById(id).lean();
    if (!deposit) throw new NotFoundError('Deposit not found');
    const status = String((deposit as any).status);

    if (status === 'PENDING') {
      // Legacy row: nothing has moved yet, so a plain status change is enough.
      const updated = await RiderDeposit.findByIdAndUpdate(id, {
        $set: { status: 'REJECTED', rejectedBy: actor.id, rejectedAt: new Date(), note: data.note },
      }, { returnDocument: 'after' }).lean();
      return { ...updated, id: (updated as any)._id };
    }

    return codService.reject({ depositId: id, note: data.note }, actor);
  }

  /**
   * Adopt a legacy PENDING deposit into the cash-handover workflow.
   *
   * Rows created before the COD workflow existed carry no wallet liability
   * and never moved the parcel cod status. This performs that transfer in one
   * transaction — parcels COLLECTED → DEPOSIT_PENDING, rider wallet
   * codBalance → codDeposited — and moves the row to SUBMITTED so the normal
   * hub-verify / finance-approve path takes over.
   */
  async adoptLegacyRiderDeposit(id: string, actor: AuthUser) {
    const deposit = await RiderDeposit.findById(id).lean();
    if (!deposit) throw new NotFoundError('Deposit not found');
    if (String((deposit as any).status) !== 'PENDING') {
      throw new BadRequestError('Only legacy PENDING deposits can be adopted into the cash-handover workflow');
    }

    const riderId = String((deposit as any).riderId);
    const parcelIds: string[] = (deposit as any).parcelIds || [];
    if (parcelIds.length === 0) {
      throw new BadRequestError('This legacy deposit has no parcels linked; reject it and have the rider submit a new deposit');
    }
    const amount = Number((deposit as any).amount || 0);
    if (!(amount > 0)) {
      throw new BadRequestError('Legacy deposit amount is invalid; reject it and have the rider submit a new deposit');
    }

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      const parcels = await Parcel.find({ _id: { $in: parcelIds } }).session(session)
        .select('trackingNumber codAmount codCollection codStatus').lean() as any[];
      if (parcels.length !== parcelIds.length) throw new NotFoundError('Some parcels were not found');

      let parcelTotal = 0;
      for (const p of parcels) {
        if (String(p.codStatus || '') !== 'COLLECTED') {
          throw new BadRequestError(
            `Parcel ${p.trackingNumber || p._id} is not awaiting deposit (current: ${p.codStatus || 'unset'})`,
          );
        }
        parcelTotal += Number(p.codCollection || p.codAmount || 0);
      }
      if (Math.abs(parcelTotal - amount) > 0.01) {
        throw new BadRequestError(
          `Legacy deposit amount (৳${amount}) does not match the collected COD total (৳${parcelTotal})`,
        );
      }

      await Parcel.updateMany(
        { _id: { $in: parcelIds }, codStatus: 'COLLECTED' },
        { $set: { codStatus: 'DEPOSIT_PENDING' } },
        { session },
      );

      const wallet = await RiderWallet.findOneAndUpdate(
        { riderId },
        { $inc: { codBalance: -amount, codDeposited: amount }, $set: { lastTransactionAt: new Date() } },
        { session, returnDocument: 'after', upsert: true },
      ).lean();

      // The rider's ledger must stay non-negative: if these parcels were
      // delivered before wallet tracking existed the liability is unknown —
      // reject the legacy row and use the manual exception flow instead.
      if (Number((wallet as any).codBalance || 0) < 0) {
        throw new BadRequestError(
          'Rider wallet would go negative — these parcels predate wallet tracking. Reject this row and handle the cash manually.',
        );
      }

      await RiderWalletTransaction.create([{
        walletId: (wallet as any)._id,
        type: 'COD_DEPOSITED',
        amount,
        balanceAfter: Number((wallet as any).codBalance || 0),
        reference: id,
        description: 'Legacy deposit adopted into the cash-handover workflow',
        status: 'COMPLETED',
      }], { session });

      const updated = await RiderDeposit.findByIdAndUpdate(id, {
        $set: {
          status: 'SUBMITTED',
          depositedBy: actor.id,
          adoptedAt: new Date(),
          note: [(deposit as any).note, 'Adopted from legacy PENDING row'].filter(Boolean).join(' · '),
        },
      }, { session, returnDocument: 'after' }).lean();

      await session.commitTransaction();

      await auditService.record({
        action: AuditAction.LEGACY_DEPOSIT_ADOPTED,
        actorId: actor.id,
        actorRole: actor.role,
        resourceType: 'rider_deposit',
        resourceId: id,
        details: { legacyAdopted: true, parcels: parcelIds.length, amount },
      });

      return { ...(updated as any), id: (updated as any)._id };
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }
  }

  async getRiderCodSummary(riderId: string, actor?: AuthUser) {
    let targetRiderId = riderId;

    // Riders may only ever see their own COD position.
    if (actor?.role === UserRole.RIDER) {
      const own = await Rider.findOne({ userId: actor.id }).lean();
      if (!own) throw new NotFoundError('Rider profile not found');
      if (riderId && String(riderId) !== String((own as any)._id)) {
        throw new ForbiddenError('Riders can only view their own COD summary');
      }
      targetRiderId = String((own as any)._id);
    }

    const rider = await Rider.findById(targetRiderId).lean();
    if (!rider) throw new NotFoundError('Rider not found');

    const assignments = await DeliveryAssignment.find({
      riderId: targetRiderId,
      status: 'DELIVERED',
    }).select('parcelId').lean();

    const parcelIds = assignments.map((a: any) => a.parcelId);
    const deliveredParcels = await Parcel.find({
      _id: { $in: parcelIds },
      status: ParcelStatus.DELIVERED,
      codAmount: { $gt: 0 },
    }).select('trackingNumber codAmount codCollection codStatus deliveredAt').lean() as any[];

    const deposits = await RiderDeposit.find({ riderId: targetRiderId }).sort({ createdAt: -1 }).lean() as any[];

    const collectedOf = (p: any) => Number(p.codCollection || p.codAmount || 0);
    const totalCodCollected = round2(deliveredParcels.reduce((s, p) => s + collectedOf(p), 0));
    const totalDeposited = round2(
      deliveredParcels
        .filter((p) => ['DEPOSITED', 'SETTLED'].includes(String(p.codStatus)))
        .reduce((s, p) => s + collectedOf(p), 0),
    );
    const inHandover = round2(
      deliveredParcels
        .filter((p) => p.codStatus === 'DEPOSIT_PENDING')
        .reduce((s, p) => s + collectedOf(p), 0),
    );
    const outstanding = round2(
      deliveredParcels
        .filter((p) => !['DEPOSITED', 'SETTLED', 'DEPOSIT_PENDING'].includes(String(p.codStatus)))
        .reduce((s, p) => s + collectedOf(p), 0),
    );

    const pendingParcels = deliveredParcels.filter(
      (p) => !['DEPOSITED', 'SETTLED', 'DEPOSIT_PENDING'].includes(String(p.codStatus)),
    );

    return {
      rider: { id: (rider as any)._id, name: (rider as any).name, phone: (rider as any).phone },
      totalCodCollected,
      totalDeposited,
      inHandover,
      outstanding,
      pendingParcels: pendingParcels.map((p) => ({
        id: (p as any)._id,
        trackingNumber: p.trackingNumber,
        codAmount: p.codAmount,
        codCollection: p.codCollection,
        deliveredAt: p.deliveredAt,
      })),
      deposits: deposits.map((d) => ({
        id: (d as any)._id,
        depositNumber: d.depositNumber,
        amount: d.amount,
        status: d.status,
        method: d.method,
        note: d.note,
        parcelCount: (d.parcelIds || []).length,
        createdAt: d.createdAt,
        approvedAt: d.approvedAt,
      })),
    };
  }

  async generateInvoice(data: { merchantId: string; periodStart: string; periodEnd: string; type?: string }, actor: AuthUser) {
    const merchant = await Merchant.findById(data.merchantId).lean();
    if (!merchant) throw new NotFoundError('Merchant not found');

    const periodStart = new Date(data.periodStart);
    const periodEnd = new Date(data.periodEnd);
    if (Number.isNaN(periodStart.getTime()) || Number.isNaN(periodEnd.getTime())) {
      throw new BadRequestError('periodStart and periodEnd are required');
    }

    const parcels = await Parcel.find({
      merchantId: data.merchantId,
      status: ParcelStatus.DELIVERED,
      deliveredAt: { $gte: periodStart, $lte: periodEnd },
    }).select('totalCharge deliveryCharge codFee vatAmount paymentStatus').lean() as any[];

    // Wallet-first prepaid parcels (paymentStatus 'PAID') were charged at
    // booking — billing them again here would double-charge the merchant, so
    // only postpaid parcels are billable.
    const billable = parcels.filter((p: any) => String(p.paymentStatus || '') !== 'PAID');

    if (billable.length === 0) throw new BadRequestError('No billable parcels in this period');

    const totalCharge = billable.reduce((s, p) => s + (p.totalCharge || 0), 0);
    const totalDeliveryCharge = billable.reduce((s, p) => s + (p.deliveryCharge || 0), 0);
    const totalCodFee = billable.reduce((s, p) => s + (p.codFee || 0), 0);
    const totalVat = billable.reduce((s, p) => s + (p.vatAmount || 0), 0);

    const doc = await Invoice.create({
      invoiceNumber: `INV-${Date.now()}-${Math.random().toString(36).substr(2, 4).toUpperCase()}`,
      merchantId: data.merchantId,
      type: data.type || 'MONTHLY',
      periodStart,
      periodEnd,
      totalAmount: Math.round(totalCharge * 100) / 100,
      status: 'PENDING',
      dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    const invoice = (doc as any).toObject();
    return {
      ...invoice,
      id: invoice._id,
      merchant: { id: (merchant as any)._id, companyName: (merchant as any).companyName, phone: (merchant as any).phone, address: (merchant as any).address },
      // Creation-time preview only (NOT persisted — the Invoice schema has no
      // summary subdocument): renders always read the persisted fields.
      summary: {
        totalParcels: billable.length,
        totalDeliveryCharge: Math.round(totalDeliveryCharge * 100) / 100,
        totalCodFee: Math.round(totalCodFee * 100) / 100,
        totalVat: Math.round(totalVat * 100) / 100,
      },
    };
  }

  async getInvoiceById(id: string) {
    const invoice = await Invoice.findById(id).lean();
    if (!invoice) throw new NotFoundError('Invoice not found');

    const merchant = await Merchant.findById((invoice as any).merchantId).lean();
    return {
      ...invoice,
      id: (invoice as any)._id,
      merchant: merchant ? { id: (merchant as any)._id, companyName: (merchant as any).companyName, tradeName: (merchant as any).tradeName, phone: (merchant as any).phone, email: (merchant as any).email, address: (merchant as any).address, district: (merchant as any).district } : null,
    };
  }

  async getInvoiceHtml(id: string): Promise<string> {
    const invoice = await this.getInvoiceById(id) as any;

    const fmt = (n: number) => (Number(n) || 0).toFixed(2);
    const period = `${new Date(invoice.periodStart).toLocaleDateString('en-GB')} to ${new Date(invoice.periodEnd).toLocaleDateString('en-GB')}`;

    // NOTE: the Invoice schema persists no per-charge breakdown (only
    // totalAmount), so the HTML renders the persisted total as one
    // consolidated line. Never re-aggregate live parcels here — the parcel
    // data may have changed since the invoice was issued, and re-reading it
    // would silently re-bill prepaid parcels.
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Invoice ${invoice.invoiceNumber}</title>
<style>
  body { font-family: Arial, sans-serif; color: #111; margin: 40px; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #111; padding-bottom: 16px; }
  .company { font-size: 20px; font-weight: bold; }
  .muted { color: #555; font-size: 12px; }
  .meta { margin: 24px 0; font-size: 13px; }
  .meta div { margin: 2px 0; }
  table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 13px; }
  th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
  th { background: #f5f5f5; }
  .totals { margin-top: 16px; margin-left: auto; width: 300px; font-size: 13px; }
  .totals div { display: flex; justify-content: space-between; padding: 4px 0; }
  .grand { font-weight: bold; border-top: 2px solid #111; margin-top: 6px; padding-top: 8px; }
  .footer { margin-top: 40px; font-size: 11px; color: #777; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="company">Cross Cart Bangladesh</div>
      <div class="muted">Enterprise Courier &amp; Logistics</div>
      <div class="muted">support@crosscart.com</div>
    </div>
    <div>
      <div class="company">INVOICE</div>
      <div class="muted">${invoice.invoiceNumber}</div>
      <div class="muted">${invoice.type} Invoice</div>
    </div>
  </div>

  <div class="meta">
    <div><strong>Bill To:</strong> ${invoice.merchant?.companyName || ''}</div>
    <div>${invoice.merchant?.address || ''}${invoice.merchant?.district ? ', ' + invoice.merchant.district : ''}</div>
    <div>Phone: ${invoice.merchant?.phone || ''}</div>
    <div style="margin-top:10px;"><strong>Period:</strong> ${period}</div>
    <div><strong>Due Date:</strong> ${new Date(invoice.dueDate || Date.now()).toLocaleDateString('en-GB')}</div>
    <div><strong>Status:</strong> ${invoice.status}</div>
  </div>

  <table>
    <thead>
      <tr><th>Description</th><th style="text-align:right;">Amount (BDT)</th></tr>
    </thead>
    <tbody>
      <tr><td>Delivery, COD service fee &amp; VAT (postpaid parcels)</td><td style="text-align:right;">${fmt(invoice.totalAmount)}</td></tr>
    </tbody>
  </table>

  <div class="totals">
    <div class="grand"><span>Total Due</span><span>BDT ${fmt(invoice.totalAmount)}</span></div>
  </div>

  <div class="footer">
    Thank you for doing business with Cross Cart Bangladesh. Payment due within 7 days of the invoice date.<br>
    For questions about this invoice, contact finance@crosscart.com.
  </div>
</body>
</html>`;
  }

  async getInvoicePdf(id: string): Promise<Buffer> {
    const invoice = await this.getInvoiceById(id) as any;

    // Render ONLY from persisted invoice values — the Invoice schema stores
    // no per-charge breakdown, so the single consolidated line item carries
    // the persisted totalAmount. Never re-read live parcels at render time:
    // the data may have changed since issuing, and re-aggregating would
    // silently re-bill prepaid parcels.
    const fmt = (n: number) => (Number(n) || 0).toFixed(2);

    const pdf = await PDFDocument.create();
    const page = pdf.addPage([595.28, 841.89]); // A4
    const helv = await pdf.embedFont(StandardFonts.Helvetica);
    const helvBold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const pageWidth = 595.28;
    const marginX = 50;
    const dark = rgb(0.07, 0.07, 0.07);
    const muted = rgb(0.35, 0.35, 0.35);
    const brand = rgb(0.05, 0.25, 0.45);

    let y = 790;

    // Header
    drawTextLine(page, 'CROSS CART', marginX, y, helvBold, 22, brand);
    drawTextLine(page, 'Enterprise Courier & Logistics', marginX, y - 16, helv, 10, muted);
    y -= 40;
    page.drawLine({ start: { x: marginX, y }, end: { x: pageWidth - marginX, y }, thickness: 2, color: dark });
    y -= 26;
    drawTextLine(page, 'INVOICE', marginX, y, helvBold, 16, dark);
    drawTextLine(page, 'Amount in BDT', pageWidth - marginX - textWidth('Amount in BDT', helv, 10), y, helv, 10, muted);

    // Invoice meta (invoice number bold)
    y -= 24;
    drawTextLine(page, `Invoice: ${invoice.invoiceNumber}`, marginX, y, helvBold, 12, dark);
    y -= 16;
    drawTextLine(page, `Status: ${invoice.status}`, marginX, y, helv, 10, muted);
    y -= 14;
    drawTextLine(page, `Type: ${invoice.type}`, marginX, y, helv, 10, muted);
    y -= 14;
    drawTextLine(page, `Issue Date: ${new Date(invoice.createdAt || Date.now()).toLocaleDateString('en-GB')}`, marginX, y, helv, 10, muted);
    y -= 14;
    drawTextLine(page, `Period: ${new Date(invoice.periodStart).toLocaleDateString('en-GB')} to ${new Date(invoice.periodEnd).toLocaleDateString('en-GB')}`, marginX, y, helv, 10, muted);

    // Bill-to
    y -= 30;
    drawTextLine(page, 'Bill To:', marginX, y, helvBold, 12, dark);
    y -= 16;
    const merchant = invoice.merchant || null;
    drawTextLine(page, merchant?.companyName || `Merchant ID: ${invoice.merchantId}`, marginX, y, helv, 11, dark);
    if (merchant?.address || merchant?.district) {
      y -= 14;
      drawTextLine(page, `${merchant.address || ''}${merchant.district ? ', ' + merchant.district : ''}`, marginX, y, helv, 10, muted);
    }
    if (merchant?.phone) {
      y -= 14;
      drawTextLine(page, `Phone: ${merchant.phone}`, marginX, y, helv, 10, muted);
    }
    if (merchant?.tradeName || merchant?.registrationNumber) {
      y -= 14;
      drawTextLine(page, `Merchant Code: ${merchant.tradeName || merchant.registrationNumber}`, marginX, y, helv, 10, muted);
    }

    // Description lines
    y -= 40;
    page.drawLine({ start: { x: marginX, y }, end: { x: pageWidth - marginX, y }, thickness: 1, color: rgb(0.85, 0.85, 0.85) });
    y -= 18;
    drawTextLine(page, 'Description', marginX, y, helvBold, 11, dark);
    drawTextLine(page, 'Amount (BDT)', pageWidth - marginX - textWidth('Amount (BDT)', helvBold, 11), y, helvBold, 11, dark);
    y -= 18;

    const lineItems: Array<[string, number]> = [
      ['Delivery, COD service fee & VAT (postpaid parcels)', Number(invoice.totalAmount) || 0],
    ];

    for (const [label, amount] of lineItems) {
      drawTextLine(page, label, marginX, y, helv, 11, dark);
      drawTextLine(page, fmt(amount), pageWidth - marginX - textWidth(fmt(amount), helv, 11), y, helv, 11, dark);
      y -= 18;
    }

    page.drawLine({ start: { x: marginX, y }, end: { x: pageWidth - marginX, y }, thickness: 1, color: rgb(0.85, 0.85, 0.85) });

    // TOTAL — bold and double-spaced
    y -= 36;
    drawTextLine(page, 'TOTAL', marginX, y, helvBold, 14, dark);
    const totalStr = `BDT ${fmt(invoice.totalAmount)}`;
    drawTextLine(page, totalStr, pageWidth - marginX - textWidth(totalStr, helvBold, 14), y, helvBold, 14, dark);

    // Footer
    drawTextLine(page, 'Thank you for choosing Cross Cart BD', marginX, 55, helv, 10, muted);
    drawTextLine(page, `Invoice ${invoice.invoiceNumber} - Cross Cart Bangladesh`, marginX, 42, helv, 8, muted);

    const bytes = await pdf.save();
    return Buffer.from(bytes);
  }

  async listCommissionRules(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (query.type) filter.type = query.type;
    if (query.isActive !== undefined && query.isActive !== '') filter.isActive = query.isActive === 'true';

    const [data, total] = await Promise.all([
      CommissionRule.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      CommissionRule.countDocuments(filter),
    ]);

    return {
      data: data.map((r: any) => ({ ...r, id: r._id })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async createCommissionRule(data: { name: string; type: string; rate: number; scope?: string; minAmount?: number; maxAmount?: number }, actor: AuthUser) {
    if (!data.name || !data.type || !data.rate) throw new BadRequestError('name, type and rate are required');
    const doc = await CommissionRule.create({
      name: data.name,
      type: data.type as 'DELIVERY_FEE' | 'COD_FEE' | 'RIDER_COMMISSION' | 'VALUE_ADDED',
      rate: data.rate,
      scope: (data.scope || 'ALL') as 'ALL' | 'PREMIUM' | 'BULK' | 'STANDARD',
      minAmount: data.minAmount || 0,
      maxAmount: data.maxAmount,
      isActive: true,
    });
    const r = (doc as any).toObject();
    return { ...r, id: r._id };
  }

  async updateCommissionRule(id: string, data: { name?: string; type?: string; rate?: number; scope?: string; minAmount?: number; maxAmount?: number; isActive?: boolean }) {
    const rule = await CommissionRule.findById(id).lean();
    if (!rule) throw new NotFoundError('Commission rule not found');
    const updated = await CommissionRule.findByIdAndUpdate(id, { $set: data }, { returnDocument: 'after' }).lean();
    return { ...updated, id: (updated as any)._id };
  }

  async toggleCommissionRule(id: string) {
    const rule = await CommissionRule.findById(id).lean();
    if (!rule) throw new NotFoundError('Commission rule not found');
    const updated = await CommissionRule.findByIdAndUpdate(id, { $set: { isActive: !(rule as any).isActive } }, { returnDocument: 'after' }).lean();
    return { ...updated, id: (updated as any)._id };
  }

  async getMerchantCommissionReport(query: Record<string, any>) {
    const filter: Record<string, any> = { status: ParcelStatus.DELIVERED };
    if (query.fromDate || query.toDate) filter.deliveredAt = {};
    if (query.fromDate) filter.deliveredAt.$gte = new Date(query.fromDate);
    if (query.toDate) filter.deliveredAt.$lte = new Date(query.toDate);

    const parcels = await Parcel.find(filter).select('merchantId codAmount deliveryCharge deliveredAt').lean() as any[];
    if (parcels.length === 0) return { summary: { totalRevenue: 0, totalCommission: 0, totalNet: 0, totalDeliveries: 0 }, merchants: [], total: 0, page: 1, limit: 10, totalPages: 0, hasNext: false, hasPrev: false };

    const rule = await CommissionRule.findOne({ type: 'DELIVERY_FEE', scope: 'ALL', isActive: true }).lean();
    const defaultRate = rule ? (rule as any).rate : 15;

    const grouped: Record<string, { count: number; revenue: number }> = {};
    for (const p of parcels) {
      const key = String(p.merchantId);
      if (!grouped[key]) grouped[key] = { count: 0, revenue: 0 };
      grouped[key].count += 1;
      grouped[key].revenue += (p.codAmount || 0) + (p.deliveryCharge || 0);
    }

    const merchantIds = Object.keys(grouped);
    const [merchants, completedSettlements] = await Promise.all([
      Merchant.find({ _id: { $in: merchantIds } }).select('companyName phone').lean(),
      Settlement.find({ merchantId: { $in: merchantIds }, status: SettlementStatus.COMPLETED }).select('merchantId').lean(),
    ]);
    const merchantMap: Record<string, any> = {};
    for (const m of merchants) merchantMap[(m as any)._id] = m;
    const settledMerchants = new Set(completedSettlements.map((s: any) => String(s.merchantId)));

    const rows = merchantIds.map((merchantId) => {
      const g = grouped[merchantId];
      const commissionAmount = (g.revenue * defaultRate) / 100;
      return {
        merchant: merchantMap[merchantId] ? { id: (merchantMap[merchantId] as any)._id, companyName: (merchantMap[merchantId] as any).companyName, phone: (merchantMap[merchantId] as any).phone } : { id: merchantId, companyName: 'Unknown', phone: '' },
        totalDeliveries: g.count,
        totalRevenue: Math.round(g.revenue * 100) / 100,
        commissionRate: defaultRate,
        commissionAmount: Math.round(commissionAmount * 100) / 100,
        netEarnings: Math.round((g.revenue - commissionAmount) * 100) / 100,
        status: settledMerchants.has(merchantId) ? 'PAID' : 'PENDING',
      };
    });

    return {
      summary: {
        totalDeliveries: parcels.length,
        totalRevenue: Math.round(rows.reduce((s, r) => s + r.totalRevenue, 0) * 100) / 100,
        totalCommission: Math.round(rows.reduce((s, r) => s + r.commissionAmount, 0) * 100) / 100,
        totalNet: Math.round(rows.reduce((s, r) => s + r.netEarnings, 0) * 100) / 100,
      },
      merchants: rows,
      total: rows.length,
      page: 1,
      limit: rows.length,
      totalPages: 1,
      hasNext: false,
      hasPrev: false,
    };
  }

  async getRiderCommissionReport(query: Record<string, any>) {
    const assignmentFilter: Record<string, any> = { status: 'DELIVERED' };
    if (query.fromDate || query.toDate) assignmentFilter.deliveredAt = {};
    if (query.fromDate) assignmentFilter.deliveredAt.$gte = new Date(query.fromDate);
    if (query.toDate) assignmentFilter.deliveredAt.$lte = new Date(query.toDate);

    const assignments = await DeliveryAssignment.find(assignmentFilter).select('riderId parcelId deliveredAt').lean() as any[];
    if (assignments.length === 0) return { summary: { totalDeliveries: 0, totalEarnings: 0, totalCommission: 0, totalNet: 0 }, riders: [], total: 0, page: 1, limit: 10, totalPages: 0, hasNext: false, hasPrev: false };

    const parcelIds = assignments.map((a: any) => a.parcelId);
    const parcels = await Parcel.find({ _id: { $in: parcelIds } }).select('deliveryCharge').lean() as any[];
    const chargeMap: Record<string, number> = {};
    for (const p of parcels) chargeMap[String((p as any)._id)] = p.deliveryCharge || 0;

    const rule = await CommissionRule.findOne({ type: 'RIDER_COMMISSION', scope: 'ALL', isActive: true }).lean();
    const defaultRate = rule ? (rule as any).rate : 25;

    const grouped: Record<string, { count: number; earnings: number }> = {};
    for (const a of assignments) {
      const key = String(a.riderId);
      if (!grouped[key]) grouped[key] = { count: 0, earnings: 0 };
      grouped[key].count += 1;
      grouped[key].earnings += chargeMap[String(a.parcelId)] || 0;
    }

    const riderIds = Object.keys(grouped);
    const riders = await Rider.find({ _id: { $in: riderIds } }).select('userId phone').lean();
    const riderMap: Record<string, any> = {};
    for (const r of riders) riderMap[(r as any)._id] = r;
    const userMap: Record<string, any> = {};
    const userIds = [...new Set(riders.map((r: any) => r.userId).filter(Boolean))];
    if (userIds.length > 0) {
      const users = await User.find({ _id: { $in: userIds } }).select('fullName').lean();
      for (const u of users) userMap[(u as any)._id] = u;
    }

    const rows = riderIds.map((riderId) => {
      const g = grouped[riderId];
      const commissionAmount = (g.earnings * defaultRate) / 100;
      const rider = riderMap[riderId];
      const user = rider ? userMap[rider.userId] : null;
      return {
        rider: rider ? { id: (rider as any)._id, name: user ? (user as any).fullName : undefined, phone: rider.phone } : { id: riderId, name: 'Unknown', phone: '' },
        totalDeliveries: g.count,
        totalEarnings: Math.round(g.earnings * 100) / 100,
        commissionRate: defaultRate,
        commissionAmount: Math.round(commissionAmount * 100) / 100,
        tips: 0,
        netPayable: Math.round((g.earnings - commissionAmount) * 100) / 100,
        status: 'PENDING',
      };
    });

    return {
      summary: {
        totalDeliveries: assignments.length,
        totalEarnings: Math.round(rows.reduce((s, r) => s + r.totalEarnings, 0) * 100) / 100,
        totalCommission: Math.round(rows.reduce((s, r) => s + r.commissionAmount, 0) * 100) / 100,
        totalNet: Math.round(rows.reduce((s, r) => s + r.netPayable, 0) * 100) / 100,
      },
      riders: rows,
      total: rows.length,
      page: 1,
      limit: rows.length,
      totalPages: 1,
      hasNext: false,
      hasPrev: false,
    };
  }

  async listInvoices(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (query.merchantId) filter.merchantId = query.merchantId;
    if (query.status) filter.status = query.status;

    // The finance panel has a search box: match invoice numbers and the
    // merchant's company name so the search is never a silent no-op.
    if (query.search && String(query.search).trim()) {
      const term = String(query.search).trim();
      const merchantIdsByName = await Merchant.find({
        companyName: { $regex: escapeRegex(term), $options: 'i' },
      }).distinct('_id');
      filter.$or = [
        { invoiceNumber: { $regex: escapeRegex(term), $options: 'i' } },
        { merchantId: { $in: merchantIdsByName.length > 0 ? merchantIdsByName : ['__none__'] } },
      ];
    }

    const [data, total] = await Promise.all([
      Invoice.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      Invoice.countDocuments(filter),
    ]);

    const merchantIds = [...new Set(data.map((d: any) => d.merchantId))];
    const merchants = await Merchant.find({ _id: { $in: merchantIds } }).select('companyName phone').lean();
    const merchantMap: Record<string, any> = {};
    for (const m of merchants) merchantMap[(m as any)._id] = m;

    return {
      data: data.map((d: any) => ({
        ...d,
        id: d._id,
        merchant: merchantMap[d.merchantId] ? { id: (merchantMap[d.merchantId] as any)._id, companyName: (merchantMap[d.merchantId] as any).companyName, phone: (merchantMap[d.merchantId] as any).phone } : null,
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async getGatewayReport(query: Record<string, any>) {
    const filter: Record<string, any> = { status: 'COMPLETED' };
    if (query.fromDate || query.toDate) filter.createdAt = {};
    if (query.fromDate) filter.createdAt.$gte = new Date(query.fromDate);
    if (query.toDate) filter.createdAt.$lte = new Date(query.toDate);
    const payments = await Payment.find(filter)
      .select('paymentNumber amount gatewayFee netAmount method gateway gatewayTransactionId completedAt createdAt')
      .lean() as any[];
    const byMethod: Record<string, { count: number; gross: number; fees: number; net: number }> = {};
    for (const payment of payments) {
      const key = payment.method || 'OTHER';
      if (!byMethod[key]) byMethod[key] = { count: 0, gross: 0, fees: 0, net: 0 };
      byMethod[key].count += 1;
      byMethod[key].gross += Number(payment.amount || 0);
      byMethod[key].fees += Number(payment.gatewayFee || 0);
      byMethod[key].net += Number(payment.netAmount ?? payment.amount ?? 0);
    }
    const rows = Object.entries(byMethod).map(([method, value]) => ({
      method,
      count: value.count,
      gross: round2(value.gross),
      fees: round2(value.fees),
      net: round2(value.net),
    }));
    return {
      summary: {
        count: payments.length,
        gross: round2(rows.reduce((sum, row) => sum + row.gross, 0)),
        fees: round2(rows.reduce((sum, row) => sum + row.fees, 0)),
        net: round2(rows.reduce((sum, row) => sum + row.net, 0)),
      },
      byMethod: rows,
      payments: payments.map((payment) => ({ ...payment, id: payment._id })),
    };
  }

  async getFinancialReport(query: Record<string, any>) {
    const filter: Record<string, any> = { status: SettlementStatus.COMPLETED };
    if (query.fromDate || query.toDate) filter.createdAt = {};
    if (query.fromDate) filter.createdAt.$gte = new Date(query.fromDate);
    if (query.toDate) filter.createdAt.$lte = new Date(query.toDate);

    const expenseFilter: Record<string, any> = { status: 'APPROVED' };
    if (query.fromDate || query.toDate) expenseFilter.expenseDate = {};
    if (query.fromDate) expenseFilter.expenseDate.$gte = new Date(query.fromDate);
    if (query.toDate) expenseFilter.expenseDate.$lte = new Date(query.toDate);

    const [settlements, expenses] = await Promise.all([
      Settlement.find(filter).select('netAmount totalVat totalCodAmount totalDeliveryCharge createdAt').lean() as any,
      Expense.find(expenseFilter).select('category amount expenseDate').lean() as any,
    ]);

    const monthlyMap: Record<string, { revenue: number; expenses: number; profit: number }> = {};
    const expenseMap: Record<string, number> = {};
    let totalRevenue = 0;
    let totalVat = 0;
    let totalExpenses = 0;

    for (const s of settlements as any[]) {
      const d = new Date(s.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const revenue = s.netAmount || 0;
      totalRevenue += revenue;
      totalVat += s.totalVat || 0;
      if (!monthlyMap[key]) monthlyMap[key] = { revenue: 0, expenses: 0, profit: 0 };
      monthlyMap[key].revenue += revenue;
    }

    for (const expense of expenses as any[]) {
      const d = new Date(expense.expenseDate);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const amount = Number(expense.amount || 0);
      totalExpenses += amount;
      expenseMap[expense.category] = (expenseMap[expense.category] || 0) + amount;
      if (!monthlyMap[key]) monthlyMap[key] = { revenue: 0, expenses: 0, profit: 0 };
      monthlyMap[key].expenses += amount;
    }

    for (const key of Object.keys(monthlyMap)) {
      monthlyMap[key].profit = monthlyMap[key].revenue - monthlyMap[key].expenses;
    }

    const monthly = Object.keys(monthlyMap).sort().map((key) => {
      const m = monthlyMap[key];
      const [y, mo] = key.split('-');
      const name = new Date(Number(y), Number(mo) - 1, 1).toLocaleString('en-GB', { month: 'short', year: 'numeric' });
      return {
        name,
        revenue: Math.round(m.revenue * 100) / 100,
        expenses: Math.round(m.expenses * 100) / 100,
        profit: Math.round(m.profit * 100) / 100,
      };
    });

    return {
      summary: {
        totalRevenue: Math.round(totalRevenue * 100) / 100,
        totalExpenses: Math.round(totalExpenses * 100) / 100,
        totalVat: Math.round(totalVat * 100) / 100,
        netProfit: Math.round((totalRevenue - totalExpenses) * 100) / 100,
        margin: totalRevenue > 0 ? Math.round(((totalRevenue - totalExpenses) / totalRevenue) * 100) : 0,
      },
      monthly,
      expenseBreakdown: Object.entries(expenseMap).map(([category, amount]) => ({
        category,
        amount: Math.round(amount * 100) / 100,
      })),
      settlementCount: settlements.length,
    };
  }

  async getTaxReport(query: Record<string, any>) {
    const filter: Record<string, any> = { status: SettlementStatus.COMPLETED };
    if (query.fromDate || query.toDate) filter.processedAt = {};
    if (query.fromDate) filter.processedAt.$gte = new Date(query.fromDate);
    if (query.toDate) filter.processedAt.$lte = new Date(query.toDate);

    const settlements = await Settlement.find(filter).select('merchantId totalCodAmount totalDeliveryCharge totalVat netAmount processedAt').lean() as any[];
    const merchantIds = [...new Set(settlements.map((s: any) => s.merchantId))];
    const merchants = await Merchant.find({ _id: { $in: merchantIds } }).select('companyName').lean();
    const merchantMap: Record<string, any> = {};
    for (const m of merchants) merchantMap[(m as any)._id] = m;

    const records = settlements.map((s: any) => {
      const grossRevenue = (s.totalCodAmount || 0) + (s.totalDeliveryCharge || 0);
      const taxAmount = s.totalVat || 0;
      const taxRate = grossRevenue > 0 ? Math.round((taxAmount / grossRevenue) * 100) : 0;
      const merchant = merchantMap[s.merchantId];
      return {
        entityName: merchant ? merchant.companyName : 'Unknown',
        entityType: 'Merchant',
        grossRevenue: Math.round(grossRevenue * 100) / 100,
        taxableAmount: Math.round(grossRevenue * 100) / 100,
        taxRate,
        taxAmount: Math.round(taxAmount * 100) / 100,
        status: 'FILED',
        filedDate: s.processedAt,
        settlementId: s._id,
      };
    });

    const totalTax = records.reduce((s, r) => s + r.taxAmount, 0);
    records.push({
      entityName: 'Cross Cart Ltd',
      entityType: 'Company',
      grossRevenue: records.reduce((s, r) => s + r.taxableAmount, 0),
      taxableAmount: records.reduce((s, r) => s + r.taxableAmount, 0),
      taxRate: totalTax > 0 && records.length > 0 ? 15 : 0,
      taxAmount: Math.round(totalTax * 100) / 100,
      status: 'FILED',
      filedDate: settlements.length > 0 ? settlements[0].processedAt : null,
      settlementId: null,
    });

    return {
      summary: {
        totalTaxFiled: Math.round(totalTax * 100) / 100,
        pendingFiling: 0,
        activePeriod: query.fromDate && query.toDate ? `${query.fromDate.slice(0, 10)} to ${query.toDate.slice(0, 10)}` : 'All time',
        dueDate: null,
      },
      records,
    };
  }

  // ===== Invoice lifecycle =====
  private async sendInvoiceMail(
    invoice: any,
    merchant: any,
    subject: string,
    intro: string,
  ): Promise<{ sent: boolean; reason?: string }> {
    if (!merchant?.email) return { sent: false, reason: 'Merchant has no email address' };
    const html = buildEmailHtml(
      subject,
      `<p>${intro}</p>
       <p><strong>Invoice:</strong> ${invoice.invoiceNumber}<br/>
       <strong>Amount:</strong> ৳${Number(invoice.totalAmount || 0).toLocaleString('en-BD')}<br/>
       <strong>Due date:</strong> ${invoice.dueDate ? new Date(invoice.dueDate).toLocaleDateString('en-GB') : '—'}</p>
       <p>Please open the finance portal to view or download the PDF.</p>`,
    );
    return sendEmail({ to: merchant.email, subject, html });
  }

  async updateInvoiceStatus(
    id: string,
    data: { status: 'SENT' | 'PAID' | 'OVERDUE' | 'CANCELLED'; note?: string },
    actor: AuthUser,
  ) {
    const invoice = await Invoice.findById(id).lean();
    if (!invoice) throw new NotFoundError('Invoice not found');
    const current = String((invoice as any).status);
    const next = data.status;
    if (current === next) return { ...(invoice as any), id };
    if (current === 'PAID' || current === 'CANCELLED') {
      throw new BadRequestError(`Invoice is already ${current}`);
    }
    if (next === 'PAID' && !['PENDING', 'SENT', 'OVERDUE'].includes(current)) {
      throw new BadRequestError(`Invoice cannot be paid from status ${current}`);
    }
    const set: Record<string, any> = { status: next };
    if (data.note) set.notes = data.note;
    if (next === 'SENT') set.sentAt = new Date();
    if (next === 'PAID') set.paidAt = new Date();
    if (next === 'CANCELLED') set.cancelledAt = new Date();

    const updated = await Invoice.findByIdAndUpdate(id, { $set: set }, { returnDocument: 'after' }).lean();
    await auditService.record({
      action: AuditAction.SETTINGS_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'invoice',
      resourceId: id,
      details: { from: current, to: next, note: data.note ?? null },
    });
    return { ...(updated as any), id };
  }

  async sendInvoice(id: string, actor: AuthUser) {
    const invoice = await Invoice.findById(id).lean();
    if (!invoice) throw new NotFoundError('Invoice not found');
    const status = String((invoice as any).status);
    if (status === 'PAID' || status === 'CANCELLED') {
      throw new BadRequestError(`Cannot send a ${status.toLowerCase()} invoice`);
    }
    const merchant = await Merchant.findById((invoice as any).merchantId).lean();
    if (!merchant) throw new NotFoundError('Merchant not found');
    const result = await this.sendInvoiceMail(
      invoice as any,
      merchant as any,
      `Invoice ${(invoice as any).invoiceNumber}`,
      `Dear ${(merchant as any).companyName || 'Merchant'}, your invoice is ready.`,
    );
    if (!result.sent) throw new BadRequestError(result.reason || 'Email could not be sent');
    const updated = await Invoice.findByIdAndUpdate(
      id,
      { $set: { status: 'SENT', sentAt: (invoice as any).sentAt ?? new Date() } },
      { returnDocument: 'after' },
    ).lean();
    await auditService.record({
      action: AuditAction.SETTINGS_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'invoice',
      resourceId: id,
      details: { action: 'send', to: (merchant as any).email },
    });
    return { ...(updated as any), id };
  }

  async remindInvoice(id: string, actor: AuthUser) {
    const invoice = await Invoice.findById(id).lean();
    if (!invoice) throw new NotFoundError('Invoice not found');
    if (!['PENDING', 'SENT', 'OVERDUE'].includes(String((invoice as any).status))) {
      throw new BadRequestError('Only unpaid invoices can be reminded');
    }
    const merchant = await Merchant.findById((invoice as any).merchantId).lean();
    if (!merchant) throw new NotFoundError('Merchant not found');
    const result = await this.sendInvoiceMail(
      invoice as any,
      merchant as any,
      `Payment reminder: invoice ${(invoice as any).invoiceNumber}`,
      `Dear ${(merchant as any).companyName || 'Merchant'}, this invoice is still unpaid.`,
    );
    if (!result.sent) throw new BadRequestError(result.reason || 'Email could not be sent');
    const updated = await Invoice.findByIdAndUpdate(
      id,
      { $inc: { reminderCount: 1 }, $set: { lastReminderAt: new Date() } },
      { returnDocument: 'after' },
    ).lean();
    await auditService.record({
      action: AuditAction.SETTINGS_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'invoice',
      resourceId: id,
      details: { action: 'reminder', to: (merchant as any).email },
    });
    return { ...(updated as any), id };
  }

  async markOverdueInvoices(actor: AuthUser) {
    const result = await Invoice.updateMany(
      { status: { $in: ['PENDING', 'SENT'] }, dueDate: { $lt: new Date() } },
      { $set: { status: 'OVERDUE' } },
    );
    if (result.modifiedCount > 0) {
      await auditService.record({
        action: AuditAction.SETTINGS_UPDATED,
        actorId: actor.id,
        actorRole: actor.role,
        resourceType: 'invoice',
        resourceId: 'bulk',
        details: { action: 'mark-overdue', count: result.modifiedCount },
      });
    }
    return { updated: result.modifiedCount };
  }

  async bulkGenerateInvoices(
    data: { merchantIds: string[]; periodStart: string; periodEnd: string; type?: string },
    actor: AuthUser,
  ) {
    const results: Array<{ merchantId: string; success: boolean; invoice?: any; error?: string }> = [];
    for (const merchantId of [...new Set(data.merchantIds || [])]) {
      try {
        const invoice = await this.generateInvoice(
          { merchantId, periodStart: data.periodStart, periodEnd: data.periodEnd, type: data.type },
          actor,
        );
        results.push({ merchantId, success: true, invoice });
      } catch (error: any) {
        results.push({ merchantId, success: false, error: error?.message || 'Failed' });
      }
    }
    return {
      created: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
    };
  }

  // ===== Expenses / true P&L =====
  async createExpense(data: {
    category: string;
    amount: number;
    expenseDate: string;
    paymentMethod?: string;
    reference?: string;
    note?: string;
  }, actor: AuthUser) {
    const amount = round2(Number(data.amount));
    if (!Number.isFinite(amount) || amount <= 0) throw new BadRequestError('Expense amount must be greater than 0');
    if (!data.category) throw new BadRequestError('Expense category is required');
    const doc = await Expense.create({
      expenseNumber: `EXP-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      category: data.category,
      amount,
      expenseDate: data.expenseDate ? new Date(data.expenseDate) : new Date(),
      paymentMethod: data.paymentMethod,
      reference: data.reference,
      note: data.note,
      status: 'PENDING',
      createdBy: actor.id,
    });
    await auditService.record({
      action: AuditAction.SETTINGS_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'expense',
      resourceId: String((doc as any)._id),
      details: { category: data.category, amount },
    });
    return { ...(doc as any).toObject(), id: (doc as any)._id };
  }

  async listExpenses(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (query.category) filter.category = query.category;
    if (query.status) filter.status = query.status;
    if (query.fromDate || query.toDate) {
      filter.expenseDate = {};
      if (query.fromDate) filter.expenseDate.$gte = new Date(query.fromDate);
      if (query.toDate) filter.expenseDate.$lte = new Date(query.toDate);
    }
    if (query.search) {
      const term = escapeRegex(String(query.search));
      filter.$or = [
        { expenseNumber: { $regex: term, $options: 'i' } },
        { reference: { $regex: term, $options: 'i' } },
        { note: { $regex: term, $options: 'i' } },
      ];
    }
    const [data, total, summary] = await Promise.all([
      Expense.find(filter).skip(skip).limit(limit).sort({ expenseDate: -1, createdAt: -1 }).lean(),
      Expense.countDocuments(filter),
      Expense.aggregate([
        { $match: { ...filter, status: 'APPROVED' } },
        { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
      ]),
    ]);
    return {
      data: data.map((expense: any) => ({ ...expense, id: expense._id })),
      summary: { approvedAmount: Number((summary as any[])[0]?.total || 0), approvedCount: Number((summary as any[])[0]?.count || 0) },
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async reviewExpense(id: string, decision: 'APPROVED' | 'REJECTED', note: string | undefined, actor: AuthUser) {
    const expense = await Expense.findById(id).lean();
    if (!expense) throw new NotFoundError('Expense not found');
    if ((expense as any).status !== 'PENDING') throw new BadRequestError('Only pending expenses can be reviewed');
    const set: Record<string, any> = { status: decision };
    if (decision === 'APPROVED') {
      set.approvedBy = actor.id;
      set.approvedAt = new Date();
    } else {
      set.rejectedBy = actor.id;
      set.rejectedAt = new Date();
      set.rejectionNote = note;
    }
    const updated = await Expense.findByIdAndUpdate(id, { $set: set }, { returnDocument: 'after' }).lean();
    await auditService.record({
      action: AuditAction.SETTINGS_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'expense',
      resourceId: id,
      details: { decision, amount: (expense as any).amount, note: note ?? null },
    });
    return { ...(updated as any), id };
  }

  // ===== Bank / gateway reconciliation =====
  private async findReconciliationMatch(entry: { direction: string; amount: number; reference: string }) {
    const amount = round2(Number(entry.amount));
    if (entry.direction === 'CREDIT') {
      const settlement = await Settlement.findOne({
        status: SettlementStatus.COMPLETED,
        paymentReference: entry.reference,
      }).select('_id settlementNumber netAmount').lean();
      if (settlement) return { matchedType: 'SETTLEMENT' as const, matchedId: String((settlement as any)._id) };
      const payment = await Payment.findOne({
        status: 'COMPLETED',
        $or: [{ gatewayTransactionId: entry.reference }, { reference: entry.reference }],
      }).select('_id paymentNumber').lean();
      if (payment) return { matchedType: 'PAYMENT' as const, matchedId: String((payment as any)._id) };
    } else {
      const refund = await Refund.findOne({
        status: { $in: ['COMPLETED', 'PROCESSING'] },
        amount,
        notes: entry.reference,
      }).select('_id').lean();
      if (refund) return { matchedType: 'REFUND' as const, matchedId: String((refund as any)._id) };
    }
    return null;
  }

  async importReconciliation(
    rows: Array<{
      source: string;
      direction: string;
      transactionDate: string;
      amount: number;
      reference: string;
      description?: string;
    }>,
    actor: AuthUser,
  ) {
    if (!Array.isArray(rows) || rows.length === 0) throw new BadRequestError('No reconciliation rows supplied');
    if (rows.length > 5000) throw new BadRequestError('Too many rows (max 5000 per import)');
    const importBatch = `REC-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const results: any[] = [];

    for (const row of rows) {
      const amount = round2(Number(row.amount));
      if (!Number.isFinite(amount) || amount <= 0 || !row.reference) continue;
      const match = await this.findReconciliationMatch({ direction: row.direction, amount, reference: row.reference });
      const doc = await ReconciliationEntry.create({
        source: (['BANK', 'BKASH', 'NAGAD', 'GATEWAY', 'OTHER'].includes(row.source) ? row.source : 'OTHER') as any,
        direction: row.direction === 'DEBIT' ? 'DEBIT' : 'CREDIT',
        transactionDate: row.transactionDate ? new Date(row.transactionDate) : new Date(),
        amount,
        reference: row.reference,
        description: row.description,
        status: match ? 'MATCHED' : 'UNMATCHED',
        matchedType: match?.matchedType,
        matchedId: match?.matchedId,
        matchedAt: match ? new Date() : undefined,
        matchedBy: match ? actor.id : undefined,
        importBatch,
        importedBy: actor.id,
      });
      results.push({ ...(doc as any).toObject(), id: (doc as any)._id });
    }

    return {
      importBatch,
      imported: results.length,
      matched: results.filter((r) => r.status === 'MATCHED').length,
      unmatched: results.filter((r) => r.status === 'UNMATCHED').length,
      results,
    };
  }

  async listReconciliation(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (query.status) filter.status = query.status;
    if (query.source) filter.source = query.source;
    if (query.importBatch) filter.importBatch = query.importBatch;
    const [data, total, summary] = await Promise.all([
      ReconciliationEntry.find(filter).skip(skip).limit(limit).sort({ transactionDate: -1, createdAt: -1 }).lean(),
      ReconciliationEntry.countDocuments(filter),
      ReconciliationEntry.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 }, amount: { $sum: '$amount' } } },
      ]),
    ]);
    const byStatus: Record<string, { count: number; amount: number }> = {};
    for (const row of summary as any[]) byStatus[row._id] = { count: row.count, amount: round2(row.amount) };
    return {
      data: (data as any[]).map((entry) => ({ ...entry, id: entry._id })),
      summary: byStatus,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async matchReconciliation(id: string, data: { type: 'SETTLEMENT' | 'PAYMENT' | 'REFUND'; targetId: string }, actor: AuthUser) {
    const entry = await ReconciliationEntry.findById(id).lean();
    if (!entry) throw new NotFoundError('Reconciliation entry not found');
    if ((entry as any).status !== 'UNMATCHED') throw new BadRequestError('Only unmatched entries can be matched');
    const exists = data.type === 'SETTLEMENT'
      ? await Settlement.findById(data.targetId).lean()
      : data.type === 'PAYMENT'
        ? await Payment.findById(data.targetId).lean()
        : await Refund.findById(data.targetId).lean();
    if (!exists) throw new NotFoundError(`${data.type} not found`);
    const updated = await ReconciliationEntry.findByIdAndUpdate(
      id,
      { $set: { status: 'MATCHED', matchedType: data.type, matchedId: data.targetId, matchedAt: new Date(), matchedBy: actor.id } },
      { returnDocument: 'after' },
    ).lean();
    await auditService.record({
      action: AuditAction.SETTINGS_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'reconciliation',
      resourceId: id,
      details: { type: data.type, targetId: data.targetId },
    });
    return { ...(updated as any), id };
  }

  async ignoreReconciliation(id: string, reason: string, actor: AuthUser) {
    if (!reason || !reason.trim()) throw new BadRequestError('Ignore reason is required');
    const updated = await ReconciliationEntry.findOneAndUpdate(
      { _id: id, status: 'UNMATCHED' },
      { $set: { status: 'IGNORED', ignoreReason: reason.trim(), matchedBy: actor.id, matchedAt: new Date() } },
      { returnDocument: 'after' },
    ).lean();
    if (!updated) throw new BadRequestError('Entry not found or already matched');
    return { ...(updated as any), id };
  }
}
