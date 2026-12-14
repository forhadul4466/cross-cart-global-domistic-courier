import mongoose from 'mongoose';
import {
  CustomerWallet,
  CustomerWalletTransaction,
  Parcel,
  Payment,
  User,
} from '@dbmodels/models/index.js';
import { AuthUser } from '@core/types/index.js';
import { AuditAction } from '@core/types/index.js';
import { auditService } from '@core/audit/audit.service.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '@core/errors/index.js';
import { parsePagination, escapeRegex } from '@core/utils/helpers.js';
import { logger } from '@infra/logger/logger.js';
import { PAYMENT_STATUS, isManualMethod, manualPaymentResponse } from '@modules/payments/manual-payment.js';

export const WALLET_TXN_TYPES = {
  TOPUP: 'TOPUP',
  PAYMENT_DEDUCT: 'PAYMENT_DEDUCT',
  REFUND: 'REFUND',
  BONUS: 'BONUS',
  ADMIN_ADJUST: 'ADMIN_ADJUST',
  ADMIN_DEDUCT: 'ADMIN_DEDUCT',
  COD_PAYMENT: 'COD_PAYMENT',
  COD_RECEIVED: 'COD_RECEIVED',
} as const;

function mapDoc(doc: any) {
  return { ...doc, id: doc._id };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export class WalletService {
  /** Get or lazily create the wallet for a customer. */
  async getOrCreateWallet(userId: string) {
    let wallet = await CustomerWallet.findOne({ userId }).lean();
    if (!wallet) {
      await CustomerWallet.findOneAndUpdate(
        { userId },
        { $setOnInsert: { userId, balance: 0, bonusBalance: 0, status: 'ACTIVE' } },
        { upsert: true },
      ).lean();
      wallet = await CustomerWallet.findOne({ userId }).lean();
    }
    return mapDoc(wallet);
  }

  /** Balance + lifetime summary for the authenticated customer. */
  async getSummary(userId: string) {
    const wallet = await this.getOrCreateWallet(userId);
    return {
      id: wallet.id,
      userId: wallet.userId,
      balance: wallet.balance ?? 0,
      bonusBalance: wallet.bonusBalance ?? 0,
      totalTopUp: wallet.totalTopUp ?? 0,
      totalSpent: wallet.totalSpent ?? 0,
      totalRefunded: wallet.totalRefunded ?? 0,
      status: wallet.status ?? 'ACTIVE',
      lastTransactionAt: wallet.lastTransactionAt ?? null,
    };
  }

  /** Paginated transaction ledger for the authenticated customer. */
  async getTransactions(userId: string, query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { userId };
    if (query.type) filter.type = String(query.type);

    const [rows, total] = await Promise.all([
      CustomerWalletTransaction.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      CustomerWalletTransaction.countDocuments(filter),
    ]);

    return {
      data: rows.map(mapDoc),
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

  /**
   * Atomic credit. Returns the updated balance.
   * Runs inside an optional session so callers can bundle it with other writes.
   */
  async credit(
    userId: string,
    amount: number,
    type: string,
    ref: { referenceType?: string; referenceId?: string; description?: string; createdBy?: string } = {},
    session?: mongoose.ClientSession,
  ): Promise<number> {
    const value = round2(Math.abs(amount));
    if (value <= 0) throw new BadRequestError('Amount must be greater than 0');

    const wallet = await this.getOrCreateWallet(userId);

    const updated = await CustomerWallet.findOneAndUpdate(
      { _id: wallet.id, status: 'ACTIVE' },
      {
        $inc: {
          balance: value,
          ...(type === WALLET_TXN_TYPES.TOPUP ? { totalTopUp: value } : {}),
          ...(type === WALLET_TXN_TYPES.REFUND ? { totalRefunded: value } : {}),
        },
        $set: { lastTransactionAt: new Date() },
      },
      { returnDocument: 'after', ...(session ? { session } : {}) },
    ).lean();

    if (!updated) throw new BadRequestError('Wallet is blocked');

    await CustomerWalletTransaction.create(
      {
        walletId: wallet.id,
        userId,
        type,
        amount: value,
        balanceAfter: (updated as any).balance,
        referenceType: ref.referenceType,
        referenceId: ref.referenceId,
        description: ref.description,
        status: 'COMPLETED',
        createdBy: ref.createdBy,
      } as any,
      session ? { session } : undefined,
    );

    return (updated as any).balance;
  }

  /**
   * Atomic debit with balance guard. Throws INSUFFICIENT_BALANCE when short.
   * Returns the updated balance.
   */
  async debit(
    userId: string,
    amount: number,
    type: string,
    ref: { referenceType?: string; referenceId?: string; description?: string; createdBy?: string } = {},
    session?: mongoose.ClientSession,
  ): Promise<number> {
    const value = round2(Math.abs(amount));
    if (value <= 0) throw new BadRequestError('Amount must be greater than 0');

    const wallet = await this.getOrCreateWallet(userId);

    // Guard + decrement atomically so concurrent payments cannot overdraw.
    const updated = await CustomerWallet.findOneAndUpdate(
      { _id: wallet.id, status: 'ACTIVE', balance: { $gte: value } },
      {
        $inc: {
          balance: -value,
          totalSpent: [WALLET_TXN_TYPES.PAYMENT_DEDUCT, WALLET_TXN_TYPES.COD_PAYMENT].includes(type as any)
            ? value
            : 0,
        },
        $set: { lastTransactionAt: new Date() },
      },
      { returnDocument: 'after', ...(session ? { session } : {}) },
    ).lean();

    if (!updated) {
      const current = await CustomerWallet.findOne({ _id: wallet.id }).lean();
      if (current && (current as any).status !== 'ACTIVE') throw new BadRequestError('Wallet is blocked');
      throw new BadRequestError('Insufficient wallet balance');
    }

    await CustomerWalletTransaction.create(
      {
        walletId: wallet.id,
        userId,
        type,
        amount: -value,
        balanceAfter: (updated as any).balance,
        referenceType: ref.referenceType,
        referenceId: ref.referenceId,
        description: ref.description,
        status: 'COMPLETED',
        createdBy: ref.createdBy,
      } as any,
      session ? { session } : undefined,
    );

    return (updated as any).balance;
  }

  /**
   * Start a customer wallet top-up. The customer pays outside the system and
   * submits proof (POST /payments/:id/proof); finance approval credits the wallet.
   */
  async initiateTopUp(userId: string, data: { amount: number; method: string }) {
    const amount = round2(Number(data.amount));
    if (!amount || amount <= 0) throw new BadRequestError('Amount must be greater than 0');
    if (amount < 10) throw new BadRequestError('Minimum top-up is ৳10');

    const wallet = await this.getOrCreateWallet(userId);
    if (wallet.status !== 'ACTIVE') throw new BadRequestError('Wallet is blocked');

    const method = String(data.method || 'BKASH').toUpperCase();
    if (!isManualMethod(method)) throw new BadRequestError(`Unsupported payment method: ${data.method}`);

    const doc = await Payment.create({
      paymentNumber: `CW-${Date.now()}-${Math.random().toString(36).substr(2, 5).toUpperCase()}`,
      userId,
      amount,
      method,
      purpose: 'CUSTOMER_WALLET_TOPUP',
      status: PAYMENT_STATUS.PENDING,
      createdBy: userId,
    });

    return manualPaymentResponse(doc.toObject());
  }

  /** Pay a customer-owned parcel's charge from the wallet. */
  async payForParcel(userId: string, parcelId: string) {
    const parcel = await Parcel.findOne({ _id: parcelId, userId }).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');

    const p = parcel as any;
    if (p.paymentStatus === 'PAID') {
      throw new BadRequestError('Parcel is already paid');
    }
    const amount = round2(Number(p.totalCharge) || 0);
    if (amount <= 0) throw new BadRequestError('Parcel has no payable charge');

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      // Atomically claim the payment state first. This closes the
      // check-then-debit race: a concurrent call sees PAID and cannot debit a
      // second time. If the debit fails the whole transaction (including this
      // claim) rolls back.
      const claimed = await Parcel.findOneAndUpdate(
        { _id: parcelId, userId, paymentStatus: { $ne: 'PAID' } },
        { $set: { paymentMethod: 'WALLET', paymentStatus: 'PAID', paidAt: new Date() } },
        { session, returnDocument: 'after' },
      ).lean();
      if (!claimed) throw new BadRequestError('Parcel is already paid');

      const payable = round2(Number((claimed as any).totalCharge) || 0);
      if (payable <= 0) throw new BadRequestError('Parcel has no payable charge');

      const balanceAfter = await this.debit(
        userId,
        payable,
        WALLET_TXN_TYPES.PAYMENT_DEDUCT,
        {
          referenceType: 'PARCEL',
          referenceId: parcelId,
          description: `Payment for parcel ${(claimed as any).trackingNumber}`,
        },
        session,
      );

      await session.commitTransaction();

      return {
        parcelId,
        trackingNumber: (claimed as any).trackingNumber,
        amountPaid: payable,
        walletBalance: balanceAfter,
        paymentMethod: 'WALLET',
        paymentStatus: 'PAID',
      };
    } catch (error) {
      await session.abortTransaction();
      throw error;
    } finally {
      session.endSession();
    }
  }

  /** Refund a wallet-paid parcel back to the customer wallet (admin/finance). */
  async refundForParcel(
    parcelId: string,
    actor: AuthUser,
    reason?: string,
  ) {
    const parcel = await Parcel.findById(parcelId).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');

    const p = parcel as any;
    if (!p.userId) throw new BadRequestError('Parcel has no customer owner to refund');
    if (p.paymentMethod !== 'WALLET' || p.paymentStatus !== 'PAID') {
      throw new BadRequestError('Parcel was not paid from a customer wallet');
    }

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      // Claim the refund state atomically before crediting. Concurrent calls
      // can no longer double-credit the wallet.
      const claimed = await Parcel.findOneAndUpdate(
        { _id: parcelId, userId: p.userId, paymentMethod: 'WALLET', paymentStatus: 'PAID' },
        { $set: { paymentStatus: 'REFUNDED', refundedAt: new Date() } },
        { session, returnDocument: 'after' },
      ).lean();
      if (!claimed) throw new BadRequestError('Parcel was already refunded');

      const amount = round2(Number((claimed as any).totalCharge) || 0);
      if (amount <= 0) throw new BadRequestError('Parcel has no refundable charge');

      const balanceAfter = await this.credit(
        String((claimed as any).userId),
        amount,
        WALLET_TXN_TYPES.REFUND,
        {
          referenceType: 'PARCEL',
          referenceId: parcelId,
          description: reason || `Refund for parcel ${(claimed as any).trackingNumber}`,
          createdBy: actor.id,
        },
        session,
      );

      await session.commitTransaction();
      logger.info({ parcelId, actorId: actor.id, amount }, 'Customer wallet refund processed');

      return {
        parcelId,
        trackingNumber: (claimed as any).trackingNumber,
        amount,
        walletBalance: balanceAfter,
      };
    } catch (error) {
      await session.abortTransaction();
      throw error;
    } finally {
      session.endSession();
    }
  }

  /** Admin/finance manual adjustment (bonus credit or debit with reason). */
  async adminAdjust(
    userId: string,
    data: { amount: number; type: string; reason: string },
    actor: AuthUser,
  ) {
    const user = await User.findById(userId).lean();
    if (!user) throw new NotFoundError('User not found');

    const value = round2(Math.abs(Number(data.amount)));
    if (!value) throw new BadRequestError('Amount must be greater than 0');
    // Same bar as the merchant wallet adjust: privileged money moves need a
    // meaningful, auditable reason.
    const reason = String(data.reason || '').trim();
    if (reason.length < 3) throw new BadRequestError('A reason is required for wallet adjustments');

    const isDebit = data.type === 'ADMIN_DEDUCT';

    // Wallet mutation + ledger row in ONE transaction: debit/credit write the
    // guarded $inc wallet update and the ledger entry with the same session.
    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      const ref = {
        referenceType: 'ADMIN',
        referenceId: actor.id,
        description: reason,
        createdBy: actor.id,
      };
      const balanceAfter = isDebit
        ? await this.debit(userId, value, WALLET_TXN_TYPES.ADMIN_DEDUCT, ref, session)
        : await this.credit(userId, value, data.type as any, ref, session);

      await session.commitTransaction();

      await auditService.record({
        action: AuditAction.WALLET_ADJUSTED,
        actorId: actor.id,
        actorRole: actor.role,
        resourceType: 'customer_wallet',
        resourceId: userId,
        details: { amount: isDebit ? -value : value, type: data.type, reason },
      });

      logger.info({ userId, actorId: actor.id, amount: value, type: data.type }, 'Customer wallet adjusted by admin');

      return { userId, type: data.type, amount: isDebit ? -value : value, walletBalance: balanceAfter, reason };
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }
  }

  // ---------------- Admin / support views ----------------

  /** Public-safe subset of a user record for staff wallet views. */
  private readonly USER_SUMMARY_FIELDS =
    'fullName email phone role isActive isVerified avatarUrl twoFactorEnabled lastLoginAt createdAt';

  /** Batch-load user summaries for a set of ids → `{ [userId]: user }`. */
  private async userMap(userIds: Array<string | undefined>): Promise<Record<string, any>> {
    const ids = [...new Set(userIds.filter(Boolean) as string[])];
    if (!ids.length) return {};

    const users = await User.find({ _id: { $in: ids } })
      .select(this.USER_SUMMARY_FIELDS)
      .lean();

    const map: Record<string, any> = {};
    for (const u of users as any[]) map[String(u._id)] = mapDoc(u);
    return map;
  }

  /** Any-staff view of one customer's wallet (admin/finance/support). */
  async adminGetWallet(userId: string) {
    const [summary, rawUser] = await Promise.all([
      this.getSummary(userId),
      User.findById(userId).select(this.USER_SUMMARY_FIELDS).lean(),
    ]);

    const user = rawUser
      ? {
          ...mapDoc(rawUser),
          // Handy derived flags for the popup (never expose secrets/hashes).
          isOnline: !!(rawUser as any).lastLoginAt && Date.now() - new Date((rawUser as any).lastLoginAt).getTime() < 15 * 60 * 1000,
          memberForDays: Math.max(0, Math.floor((Date.now() - new Date((rawUser as any).createdAt || Date.now()).getTime()) / 86400000)),
        }
      : null;

    return { ...summary, user };
  }

  /** Paginated ledger across all customers (admin/finance/support). */
  async adminListTransactions(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (query.userId) filter.userId = String(query.userId);
    if (query.type) filter.type = String(query.type);

    const [rows, total] = await Promise.all([
      CustomerWalletTransaction.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      CustomerWalletTransaction.countDocuments(filter),
    ]);

    // Enrich each row with the customer so staff never have to read a raw id.
    const users = await this.userMap(rows.map((r: any) => r.userId));

    return {
      data: rows.map((r: any) => ({ ...mapDoc(r), user: users[String(r.userId)] || null })),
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

  /** Paginated list of customer wallets (admin/finance/support). */
  async adminListWallets(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (query.status) filter.status = String(query.status);
    if (query.search) {
      // Searching by name/phone/email needs a user lookup first.
      const matches = await User.find({
        $or: [
          { fullName: { $regex: escapeRegex(String(query.search)), $options: 'i' } },
          { phone: { $regex: escapeRegex(String(query.search)), $options: 'i' } },
          { email: { $regex: escapeRegex(String(query.search)), $options: 'i' } },
        ],
      })
        .select('_id')
        .lean();
      filter.userId = { $in: (matches as any[]).map((m) => String(m._id)) };
    }

    const [rows, total] = await Promise.all([
      CustomerWallet.find(filter).sort({ balance: -1 }).skip(skip).limit(limit).lean(),
      CustomerWallet.countDocuments(filter),
    ]);

    // Enrich each wallet with its customer (name, phone, email, status).
    const users = await this.userMap(rows.map((r: any) => r.userId));

    return {
      data: rows.map((r: any) => ({ ...mapDoc(r), user: users[String(r.userId)] || null })),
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
}

export const walletService = new WalletService();
