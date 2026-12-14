import mongoose from 'mongoose';
import { Merchant, MerchantWallet, MerchantWalletTransaction } from '@dbmodels/models/index.js';
import { AuthUser, AuditAction } from '@core/types/index.js';
import { BadRequestError, NotFoundError } from '@core/errors/index.js';
import { auditService } from '@core/audit/audit.service.js';
import { parsePagination, escapeRegex } from '@core/utils/helpers.js';
import { logger } from '@infra/logger/logger.js';

/**
 * Merchant wallet operations for the finance panel.
 *
 * The wallet is the merchant's prepaid balance with the company. With the
 * wallet-first booking policy every delivery charge is debited from it in
 * real time, so finance must be able to:
 *   - inspect any merchant wallet (and the full ledger),
 *   - top it up after a bKash / bank transfer,
 *   - post manual corrections with a mandatory audited reason.
 *
 * Every mutation writes a ledger row in the same atomic update and is
 * audited, mirroring the customer wallet guarantees.
 */

export const MERCHANT_WALLET_TXN_TYPES = {
  TOPUP: 'TOPUP',
  PAYMENT_DEDUCT: 'PAYMENT_DEDUCT',
  REFUND: 'REFUND',
  RETURN_CREDIT: 'RETURN_CREDIT',
  SETTLEMENT_PAYOUT: 'SETTLEMENT_PAYOUT',
  ADMIN_ADJUST: 'ADMIN_ADJUST',
  ADMIN_DEDUCT: 'ADMIN_DEDUCT',
} as const;

const round2 = (n: number) => Math.round(n * 100) / 100;

const MERCHANT_SUMMARY_FIELDS = 'companyName tradeName email phone verificationStatus isActive';

export class MerchantWalletService {
  /** Get or lazily create the wallet document for a merchant. */
  async getOrCreateWallet(merchantId: string, session?: mongoose.ClientSession) {
    const options = { upsert: true, new: true, ...(session ? { session } : {}) };
    return MerchantWallet.findOneAndUpdate(
      { merchantId },
      { $setOnInsert: { merchantId } },
      options,
    ).lean();
  }

  /** Paginated wallet list with merchant search (company / phone / email / id). */
  async listWallets(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};

    if (query.search) {
      const term = escapeRegex(String(query.search));
      const merchants = await Merchant.find({
        $or: [
          { companyName: { $regex: term, $options: 'i' } },
          { tradeName: { $regex: term, $options: 'i' } },
          { phone: { $regex: term, $options: 'i' } },
          { email: { $regex: term, $options: 'i' } },
        ],
      })
        .select('_id')
        .lean();
      filter.merchantId = { $in: (merchants as any[]).map((m) => String(m._id)) };
    }
    if (query.merchantId) filter.merchantId = String(query.merchantId);
    if (query.minBalance) filter.balance = { ...(filter.balance || {}), $gte: Number(query.minBalance) };
    if (query.maxBalance) filter.balance = { ...(filter.balance || {}), $lte: Number(query.maxBalance) };

    const [rows, total] = await Promise.all([
      MerchantWallet.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit).lean(),
      MerchantWallet.countDocuments(filter),
    ]);

    const merchantMap = await this.merchantMap(rows.map((r: any) => r.merchantId));

    return {
      data: rows.map((r: any) => ({ ...r, id: r._id, merchant: merchantMap[String(r.merchantId)] || null })),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNext: page * limit < total,
        hasPrev: page > 1,
      },
    };
  }

  /** Wallet summary + merchant info for the finance detail view. */
  async getWallet(merchantId: string) {
    const [merchant, wallet] = await Promise.all([
      Merchant.findById(merchantId).select(MERCHANT_SUMMARY_FIELDS).lean(),
      MerchantWallet.findOne({ merchantId }).lean(),
    ]);
    if (!merchant) throw new NotFoundError('Merchant not found');

    const w: any = wallet;
    return {
      merchantId,
      merchant: { ...((merchant as any) || {}), id: (merchant as any)?._id },
      hasWallet: !!wallet,
      balance: round2(Number(w?.balance || 0)),
      pendingBalance: round2(Number(w?.pendingBalance || 0)),
      totalCodCollected: round2(Number(w?.totalCodCollected || 0)),
      totalSettled: round2(Number(w?.totalSettled || 0)),
      totalCharges: round2(Number(w?.totalCharges || 0)),
      lastTransactionAt: w?.lastTransactionAt || null,
    };
  }

  /**
   * Credit the wallet after an offline payment (bKash / bank transfer).
   * Atomic; writes the ledger row in the same transaction.
   */
  async topUp(
    merchantId: string,
    data: { amount: number; method?: string; reference?: string; note?: string },
    actor: AuthUser,
  ) {
    const amount = round2(Math.abs(Number(data.amount)));
    if (!amount || amount <= 0) throw new BadRequestError('Amount must be greater than 0');
    if (!(await Merchant.exists({ _id: merchantId }))) {
      throw new NotFoundError('Merchant not found');
    }

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      const wallet = (await this.getOrCreateWallet(merchantId, session)) as any;
      const updated = await MerchantWallet.findOneAndUpdate(
        { _id: wallet._id },
        {
          $inc: { balance: amount },
          $set: { lastTransactionAt: new Date() },
        },
        { returnDocument: 'after', session },
      ).lean();

      await MerchantWalletTransaction.create([{
        walletId: wallet._id,
        type: MERCHANT_WALLET_TXN_TYPES.TOPUP,
        amount,
        balanceAfter: (updated as any).balance,
        reference: data.reference || data.method || 'MANUAL',
        description: data.note || `Wallet top-up via ${data.method || 'manual transfer'}`,
        status: 'COMPLETED',
      }], { session });

      await session.commitTransaction();

      await auditService.record({
        action: AuditAction.PAYMENT_PROCESSED,
        actorId: actor.id,
        actorRole: actor.role,
        resourceType: 'merchant_wallet',
        resourceId: String(wallet._id),
        details: { merchantId, amount, method: data.method, reference: data.reference },
      });
      logger.info({ merchantId, actorId: actor.id, amount }, 'Merchant wallet top-up processed');

      return {
        merchantId,
        amount,
        balanceAfter: round2(Number((updated as any).balance)),
        method: data.method || 'MANUAL',
        reference: data.reference || null,
      };
    } catch (error) {
      await session.abortTransaction();
      throw error;
    } finally {
      session.endSession();
    }
  }

  /**
   * Manual correction with a mandatory reason: ADMIN_ADJUST credits,
   * ADMIN_DEDUCT debits (guarded against overdraft).
   */
  async adjust(
    merchantId: string,
    data: { amount: number; type: 'ADMIN_ADJUST' | 'ADMIN_DEDUCT'; reason: string },
    actor: AuthUser,
  ) {
    const value = round2(Math.abs(Number(data.amount)));
    if (!value || value <= 0) throw new BadRequestError('Amount must be greater than 0');
    if (!data.reason || String(data.reason).trim().length < 3) {
      throw new BadRequestError('A reason is required for wallet adjustments');
    }
    const isDebit = data.type === MERCHANT_WALLET_TXN_TYPES.ADMIN_DEDUCT;
    if (!(await Merchant.exists({ _id: merchantId }))) {
      throw new NotFoundError('Merchant not found');
    }

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      const wallet = (await this.getOrCreateWallet(merchantId, session)) as any;
      const update = isDebit
        ? { $inc: { balance: -value }, $set: { lastTransactionAt: new Date() } }
        : { $inc: { balance: value }, $set: { lastTransactionAt: new Date() } };

      const updated = await MerchantWallet.findOneAndUpdate(
        isDebit ? { _id: wallet._id, balance: { $gte: value } } : { _id: wallet._id },
        update,
        { returnDocument: 'after', session },
      ).lean();

      if (!updated) {
        throw new BadRequestError(
          `Insufficient wallet balance for the deduction (available ৳${round2(Number(wallet.balance || 0))})`,
        );
      }

      await MerchantWalletTransaction.create([{
        walletId: wallet._id,
        type: isDebit ? MERCHANT_WALLET_TXN_TYPES.ADMIN_DEDUCT : MERCHANT_WALLET_TXN_TYPES.ADMIN_ADJUST,
        amount: isDebit ? -value : value,
        balanceAfter: (updated as any).balance,
        reference: actor.id,
        description: String(data.reason).trim(),
        status: 'COMPLETED',
      }], { session });

      await session.commitTransaction();

      await auditService.record({
        action: AuditAction.WALLET_ADJUSTED,
        actorId: actor.id,
        actorRole: actor.role,
        resourceType: 'merchant_wallet',
        resourceId: String(wallet._id),
        details: { merchantId, amount: isDebit ? -value : value, type: data.type, reason: data.reason },
      });
      logger.info({ merchantId, actorId: actor.id, amount: value, type: data.type }, 'Merchant wallet adjusted');

      return {
        merchantId,
        type: data.type,
        amount: isDebit ? -value : value,
        balanceAfter: round2(Number((updated as any).balance)),
        reason: String(data.reason).trim(),
      };
    } catch (error) {
      await session.abortTransaction();
      throw error;
    } finally {
      session.endSession();
    }
  }

  /** Batch-load merchant summaries for staff views. */
  private async merchantMap(merchantIds: Array<string | undefined>) {
    const ids = [...new Set(merchantIds.filter(Boolean) as string[])];
    if (!ids.length) return {};
    const merchants = await Merchant.find({ _id: { $in: ids } }).select(MERCHANT_SUMMARY_FIELDS).lean();
    const map: Record<string, any> = {};
    for (const m of merchants as any[]) map[String(m._id)] = { ...m, id: m._id };
    return map;
  }
}

export const merchantWalletService = new MerchantWalletService();
