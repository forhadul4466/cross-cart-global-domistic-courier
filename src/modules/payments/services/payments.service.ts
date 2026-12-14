import { Payment, MerchantWallet, MerchantWalletTransaction, Merchant, User } from '@dbmodels/models/index.js';
import { AuthUser, UserRole } from '@core/types/index.js';
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '@core/errors/index.js';
import { parsePagination } from '@core/utils/helpers.js';
import { eventBus } from '@infra/event-bus/event-bus.js';
import { outboxService } from '@infra/outbox/outbox.service.js';
import { logger } from '@infra/logger/logger.js';
import { walletService, WALLET_TXN_TYPES } from '@modules/wallet/services/wallet.service.js';
import { lockerBookingService } from '@modules/locker/services/locker-booking.service.js';
import { NotificationService } from '@modules/notification/services/notification.service.js';
import { config } from '@config/index.js';
import mongoose from 'mongoose';
import {
  CLAIMED_TRANSACTION_STATUSES,
  OPEN_PAYMENT_STATUSES,
  PAYMENT_STATUS,
  assertSandboxPayments,
  isManualMethod,
  manualOnlyError,
  manualPaymentResponse,
  normalizePaymentProof,
  toPaymentView,
  type PaymentLike,
  type PaymentProofInput,
} from '../manual-payment.js';

const round2 = (n: number) => Math.round(n * 100) / 100;

const GATEWAYS: Record<string, string> = {
  BKASH: 'bkash',
  NAGAD: 'nagad',
  CARD: 'card',
  BANK: 'bank',
  // Interoperable Bangla QR / sandbox provider. The live provider can reuse
  // this gateway key and send signed webhooks to /payments/webhooks/bangla-qr.
  BANGLA_QR: 'bangla-qr',
  'BANGLA-QR': 'bangla-qr',
};

// Money-moving operations (confirm / approve / reject) are staff-only. A
// merchant or customer can never mark their own payment as paid.
const PAYMENT_STAFF_ROLES: string[] = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.FINANCE_MANAGER,
  UserRole.FINANCE_AGENT,
];

function isPaymentStaff(actor: AuthUser): boolean {
  return PAYMENT_STAFF_ROLES.includes(actor.role);
}

/** Stored and compared upper-cased so a duplicate cannot hide behind letter case. */
const normalizeTransactionId = (value: string): string => value.trim().toUpperCase();

interface PaymentRow extends PaymentLike {
  _id: string;
  paymentNumber: string;
  merchantId?: string;
  userId?: string;
  amount: number;
  method: string;
  purpose: string;
  status: string;
  gatewayFee?: number;
  gatewayTransactionId?: string;
  completedAt?: Date;
}

const notificationService = new NotificationService();

/**
 * Manual payments: the payer pays outside the system and submits proof; staff
 * approve (credits once, atomically) or reject with a reason.
 */
export class PaymentsService {
  async initiate(data: { merchantId?: string; amount: number; method: string; purpose?: string; reference?: string }, actor: AuthUser) {
    const amount = Number(data.amount);
    if (!amount || amount <= 0) throw new BadRequestError('Amount must be greater than 0');

    const isCustomer = actor.role === UserRole.CUSTOMER;
    let merchantId: string | undefined = data.merchantId || actor.merchantId;

    if (isCustomer) {
      if (data.purpose && data.purpose !== 'CUSTOMER_WALLET_TOPUP') {
        throw new ForbiddenError('Customers can only top up their own wallet');
      }
      // Customer top-ups are owned by the authenticated customer, never by a
      // merchant. Approval credits this userId.
      merchantId = undefined;
    } else {
      if (actor.merchantId && merchantId !== actor.merchantId) {
        throw new ForbiddenError('You can only initiate payments for your own merchant account');
      }
      if (!merchantId) throw new BadRequestError('merchantId is required');
    }

    const method = String(data.method || 'BKASH').toUpperCase();
    if (!isManualMethod(method)) throw new BadRequestError(`Unsupported payment method: ${data.method}`);

    if (merchantId) {
      const merchant = await Merchant.findById(merchantId).lean();
      if (!merchant) throw new NotFoundError('Merchant not found');
    }

    const doc = await Payment.create({
      paymentNumber: `PAY-${Date.now()}-${Math.random().toString(36).substr(2, 5).toUpperCase()}`,
      merchantId,
      userId: isCustomer ? actor.id : undefined,
      amount,
      method,
      purpose: isCustomer ? 'CUSTOMER_WALLET_TOPUP' : (data.purpose || 'WALLET_TOPUP'),
      reference: data.reference,
      status: PAYMENT_STATUS.PENDING,
      createdBy: actor.id,
    });

    return manualPaymentResponse(doc.toObject());
  }

  /** Dev-only completion (PAYMENT_SANDBOX=true). Real payments go through approve. */
  async execute(id: string, data: { transactionId?: string; gatewayFee?: number }, actor: AuthUser) {
    assertSandboxPayments();
    if (!isPaymentStaff(actor)) {
      throw new ForbiddenError('Only staff can execute a payment');
    }

    const payment = await Payment.findById(id).lean();
    if (!payment) throw new NotFoundError('Payment not found');

    return this.completePayment(payment, data.transactionId || `SANDBOX-${Date.now()}`, actor, data.gatewayFee);
  }

  /**
   * Customer self-completion of their OWN pending top-up. Dev-only (see
   * execute): ownership and open status are enforced, and completion runs
   * through the same atomic path as approval.
   */
  async executeOwn(id: string, data: { transactionId?: string }, actor: AuthUser) {
    assertSandboxPayments();
    if (actor.role !== UserRole.CUSTOMER) {
      throw new ForbiddenError('Only the payment owner can complete it here');
    }

    const payment = await Payment.findOne({ _id: id, userId: actor.id }).lean();
    if (!payment) throw new NotFoundError('Payment not found');
    if (payment.purpose !== 'CUSTOMER_WALLET_TOPUP') {
      throw new ForbiddenError('This payment must be completed by support');
    }
    if (payment.status !== PAYMENT_STATUS.PENDING) {
      throw new BadRequestError('Only a pending payment can be completed');
    }

    return this.completePayment(payment, data.transactionId || `SANDBOX-${Date.now()}`, actor, undefined);
  }

  /**
   * Complete a locker-fee payment from the public sandbox payment page. Only
   * available while LOCKER_PAYMENT_SANDBOX=true; otherwise the payer submits proof.
   */
  async payLockerFeeSandbox(id: string, data: { transactionId?: string }) {
    if (!config.locker.paymentSandbox) {
      throw manualOnlyError('Sandbox locker payments are disabled');
    }
    const payment = await Payment.findOne({ _id: id, purpose: 'LOCKER_FEE' }).lean();
    if (!payment) throw new NotFoundError('Locker payment not found');
    if (payment.status === PAYMENT_STATUS.COMPLETED) {
      return {
        id: payment._id,
        paymentNumber: payment.paymentNumber,
        amount: payment.amount,
        method: payment.method,
        status: PAYMENT_STATUS.COMPLETED,
        gatewayTransactionId: payment.gatewayTransactionId,
        idempotent: true,
        message: 'Payment already completed',
      };
    }
    if (!OPEN_PAYMENT_STATUSES.includes(payment.status)) {
      throw new BadRequestError(`Payment cannot be completed from status ${payment.status}`);
    }
    return this.completePayment(payment, data.transactionId || `SANDBOX-${Date.now()}`, null);
  }

  /**
   * Payer submits proof of a manual payment (owner only). Moves the payment to
   * AWAITING_VERIFICATION for finance; nothing is credited here.
   */
  async submitProof(id: string, data: PaymentProofInput, actor: AuthUser) {
    const payment = await Payment.findById(id).lean();
    if (!payment) throw new NotFoundError('Payment not found');

    const ownsAsMerchant = !!actor.merchantId && String(payment.merchantId || '') === String(actor.merchantId);
    const ownsAsCustomer = !!payment.userId && String(payment.userId) === String(actor.id);
    if (!ownsAsMerchant && !ownsAsCustomer) {
      throw new ForbiddenError('Only the payment owner can submit proof');
    }

    return this.applyProof(payment, data, actor.id);
  }

  /** Hosted locker payment page. The unguessable payment id is the link token. */
  async submitLockerProof(id: string, data: PaymentProofInput) {
    const payment = await Payment.findOne({ _id: id, purpose: 'LOCKER_FEE' }).lean();
    if (!payment) throw new NotFoundError('Locker payment not found');

    return this.applyProof(payment, data, null);
  }

  /**
   * Manual approval by staff. Completes the payment and credits the wallet
   * exactly once. Without gatewayTransactionId, the payer's proof transaction
   * id is recorded.
   */
  async approve(id: string, data: { gatewayTransactionId?: string; transactionId?: string; note?: string; gatewayFee?: number }, actor: AuthUser) {
    if (!isPaymentStaff(actor)) {
      throw new ForbiddenError('Only staff can approve a payment');
    }

    const payment = await Payment.findById(id).lean();
    if (!payment) throw new NotFoundError('Payment not found');

    const requested = String(data.gatewayTransactionId || data.transactionId || '').trim();
    const gatewayTransactionId = requested
      ? normalizeTransactionId(requested)
      : payment.proof?.transactionId || `MANUAL-${payment.paymentNumber}`;

    await this.assertTransactionAvailable(gatewayTransactionId, payment._id);

    if (data.note !== undefined) {
      await Payment.findByIdAndUpdate(payment._id, { $set: { note: data.note } });
    }

    return this.completePayment(payment, gatewayTransactionId, actor, data.gatewayFee);
  }

  /** Manual rejection by staff. Requires a reason, which the payer sees in-app. */
  async reject(id: string, data: { reason?: string }, actor: AuthUser) {
    if (!isPaymentStaff(actor)) {
      throw new ForbiddenError('Only staff can reject a payment');
    }

    const reason = String(data.reason ?? '').trim();
    if (!reason) throw new ValidationError({ reason: ['A rejection reason is required'] });
    if (reason.length > 500) throw new ValidationError({ reason: ['Reason must be 500 characters or fewer'] });

    // Claim atomically so an approval cannot race a rejection. PROCESSING is
    // excluded: that payment is already being credited.
    const now = new Date();
    const payment = await Payment.findOneAndUpdate(
      { _id: id, status: { $in: OPEN_PAYMENT_STATUSES } },
      { $set: { status: PAYMENT_STATUS.REJECTED, rejectionReason: reason, processedBy: actor.id, processedAt: now } },
      { new: true },
    ).lean();
    if (!payment) {
      const existing = await Payment.findById(id).lean();
      if (!existing) throw new NotFoundError('Payment not found');
      throw new BadRequestError(`Payment cannot be rejected from status ${existing.status}`);
    }

    await this.notifyPayer(payment, {
      type: 'payment.rejected',
      title: 'Payment rejected',
      body: `Payment ${payment.paymentNumber} for ৳${payment.amount} was rejected: ${reason}`,
    });

    eventBus.publish({
      eventName: 'payment.rejected',
      aggregateId: payment._id,
      aggregateType: 'payment',
      payload: {
        merchantId: payment.merchantId,
        userId: payment.userId,
        amount: payment.amount,
        method: payment.method,
        reason,
        rejectedBy: actor.id,
      },
      occurredAt: now,
    });

    return {
      id: payment._id,
      paymentNumber: payment.paymentNumber,
      amount: payment.amount,
      method: payment.method,
      status: PAYMENT_STATUS.REJECTED,
      rejectionReason: reason,
      payment: toPaymentView(payment),
      message: 'Payment rejected',
    };
  }

  async webhook(gateway: string, data: any) {
    const gatewayName = String(gateway || '').toUpperCase();
    if (!GATEWAYS[gatewayName]) throw new BadRequestError(`Unsupported gateway: ${gateway}`);

    const payment = data.paymentId
      ? await Payment.findById(data.paymentId).lean()
      : await Payment.findOne({
          paymentNumber: String(data.payment_number || data.paymentNumber || ''),
        }).lean();
    if (!payment) throw new NotFoundError('Payment not found');

    const status = String(data.status || 'COMPLETED').toUpperCase();
    if (status === 'COMPLETED' || status === 'SUCCESS' || data.statusCode === '0000') {
      if (OPEN_PAYMENT_STATUSES.includes(payment.status)) {
        await this.completePayment(payment, data.transactionId || data.paymentID, null);
      }
      return { received: true, status: 'COMPLETED' };
    }

    // Only flip payments that have not already settled.
    if (OPEN_PAYMENT_STATUSES.includes(payment.status)) {
      await Payment.findByIdAndUpdate(payment._id, {
        $set: { status: PAYMENT_STATUS.FAILED },
      });
    }
    return { received: true, status: PAYMENT_STATUS.FAILED };
  }

  private async applyProof(payment: PaymentRow, input: PaymentProofInput, submittedBy: string | null) {
    if (!OPEN_PAYMENT_STATUSES.includes(payment.status)) {
      throw new BadRequestError(`Proof can only be submitted for a pending payment (current status: ${payment.status})`);
    }

    const proof = normalizePaymentProof(input, payment.amount);
    await this.assertTransactionAvailable(proof.transactionId, payment._id);

    const updated = await Payment.findOneAndUpdate(
      { _id: payment._id, status: { $in: OPEN_PAYMENT_STATUSES } },
      {
        $set: {
          status: PAYMENT_STATUS.AWAITING_VERIFICATION,
          proof: {
            transactionId: proof.transactionId,
            senderNumber: proof.senderNumber,
            amount: proof.amount,
            note: proof.note,
            submittedAt: new Date(),
            submittedBy: submittedBy ?? undefined,
          },
        },
      },
      { new: true },
    ).lean();
    if (!updated) {
      throw new ConflictError('The payment changed while submitting proof. Reload it and try again.');
    }

    return { payment: toPaymentView(updated) };
  }

  /** Rejects a transaction id already held by another completed or awaiting payment. */
  private async assertTransactionAvailable(transactionId: string, paymentId: string): Promise<void> {
    const clash = await Payment.findOne({
      _id: { $ne: paymentId },
      status: { $in: CLAIMED_TRANSACTION_STATUSES },
      $or: [{ 'proof.transactionId': transactionId }, { gatewayTransactionId: transactionId }],
    }).select('_id').lean();
    if (clash) {
      throw new AppError('This transaction ID is already recorded on another payment', 409, 'DUPLICATE_TRANSACTION');
    }
  }

  /** In-app notice to the payer: the customer, or the merchant's users. */
  private async notifyPayer(payment: PaymentRow, message: { type: string; title: string; body: string }): Promise<void> {
    try {
      let userIds: string[] = [];
      if (payment.userId) {
        userIds = [String(payment.userId)];
      } else if (payment.merchantId) {
        const users = await User.find({
          merchantId: String(payment.merchantId),
          role: { $in: [UserRole.MERCHANT, UserRole.MERCHANT_STAFF] },
          isActive: true,
        }).select('_id').lean();
        userIds = users.map((u) => String(u._id));
      }
      if (userIds.length === 0) return;

      await notificationService.sendBulk({
        userIds,
        type: message.type,
        title: message.title,
        body: message.body,
        data: { paymentId: payment._id, paymentNumber: payment.paymentNumber },
      });
    } catch (error) {
      logger.warn({ paymentId: payment._id, error: (error as Error).message }, 'Payment notification failed');
    }
  }

  private async completePayment(payment: PaymentRow, gatewayTransactionId: string, actor: AuthUser | null, gatewayFee = 0) {
    const fee = round2(Math.max(0, Number(gatewayFee || payment.gatewayFee || 0)));
    const paymentId = payment._id;
    // Atomically claim the payment. Only the caller that flips an open payment
    // to PROCESSING may credit the wallet, so a retried call, a gateway webhook
    // and a manual approval cannot double-credit.
    const claimed = await Payment.findOneAndUpdate(
      { _id: paymentId, status: { $in: OPEN_PAYMENT_STATUSES } },
      {
        $set: {
          status: PAYMENT_STATUS.PROCESSING,
          gatewayTransactionId,
          gatewayFee: fee,
          netAmount: round2(Math.max(0, Number(payment.amount || 0) - fee)),
          processedBy: actor?.id,
          processedAt: new Date(),
        },
      },
      { new: true },
    ).lean();

    if (!claimed) {
      const current = await Payment.findById(paymentId).lean();
      if (!current) throw new NotFoundError('Payment not found');
      if (current.status === PAYMENT_STATUS.COMPLETED) {
        // Idempotent replay: report the already-completed payment without
        // touching the wallet again.
        return {
          id: current._id,
          paymentNumber: current.paymentNumber,
          amount: current.amount,
          method: current.method,
          status: PAYMENT_STATUS.COMPLETED,
          gatewayTransactionId: current.gatewayTransactionId,
          idempotent: true,
          message: 'Payment already completed',
        };
      }
      throw new BadRequestError(`Payment cannot be completed from status ${current.status}`);
    }

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      let walletBalance = 0;
      if (claimed.purpose === 'LOCKER_FEE') {
        // No customer/merchant wallet is credited: the fee is collected by the
        // locker operator. The booking and parcel fee state must settle in the
        // same transaction as the payment.
        await lockerBookingService.markFeePaid(claimed, gatewayTransactionId, session);
      } else if (claimed.purpose === 'CUSTOMER_WALLET_TOPUP') {
        if (!claimed.userId) throw new BadRequestError('Customer top-up payment missing userId');
        walletBalance = await walletService.credit(
          claimed.userId,
          claimed.amount,
          WALLET_TXN_TYPES.TOPUP,
          {
            referenceType: 'PAYMENT',
            referenceId: claimed.paymentNumber,
            description: `Wallet top-up via ${claimed.method}`,
          },
          session,
        );
      } else if (claimed.purpose === 'WALLET_TOPUP') {
        const wallet = await MerchantWallet.findOne({ merchantId: claimed.merchantId }).session(session);
        if (!wallet) throw new NotFoundError('Merchant wallet not found');

        await MerchantWallet.findOneAndUpdate(
          { merchantId: claimed.merchantId },
          {
            $inc: { balance: claimed.amount },
            $set: { lastTransactionAt: new Date() },
          },
          { session },
        );

        const updatedWallet = await MerchantWallet.findOne({ merchantId: claimed.merchantId }).session(session).lean();
        walletBalance = updatedWallet?.balance ?? 0;

        await MerchantWalletTransaction.create([{
          walletId: wallet._id,
          type: 'TOPUP',
          amount: claimed.amount,
          balanceAfter: walletBalance,
          reference: claimed.paymentNumber,
          description: `Wallet top-up via ${claimed.method}`,
          status: 'COMPLETED',
        }], { session });
      }

      await Payment.findByIdAndUpdate(claimed._id, {
        $set: { status: PAYMENT_STATUS.COMPLETED, completedAt: new Date() },
      }, { session });

      await session.commitTransaction();

      eventBus.publish({
        eventName: 'payment.completed',
        aggregateId: claimed._id,
        aggregateType: 'payment',
        payload: { merchantId: claimed.merchantId, amount: claimed.amount, method: claimed.method },
        occurredAt: new Date(),
      });
      if (claimed.purpose === 'LOCKER_FEE') {
        await outboxService.flush(20);
      }

      return {
        id: claimed._id,
        paymentNumber: claimed.paymentNumber,
        amount: claimed.amount,
        method: claimed.method,
        status: PAYMENT_STATUS.COMPLETED,
        gatewayTransactionId,
        walletBalance: claimed.purpose === 'WALLET_TOPUP' || claimed.purpose === 'CUSTOMER_WALLET_TOPUP' ? walletBalance : undefined,
        message: 'Payment completed',
      };
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      // Release the claim so a transient failure can be retried. A payment
      // that already carries proof goes back to awaiting verification.
      await Payment.updateOne(
        { _id: paymentId, status: PAYMENT_STATUS.PROCESSING },
        {
          $set: { status: claimed.proof?.transactionId ? PAYMENT_STATUS.AWAITING_VERIFICATION : PAYMENT_STATUS.PENDING },
          $unset: { processedAt: 1 },
        },
      ).catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }
  }

  async list(query: Record<string, any>, actor: AuthUser) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (isPaymentStaff(actor)) {
      if (query.merchantId) filter.merchantId = query.merchantId;
    } else if (actor.merchantId) {
      // Merchants only ever see their own payments.
      filter.merchantId = actor.merchantId;
    } else {
      filter.userId = actor.id;
    }
    if (query.status) {
      const statuses = String(query.status)
        .split(',')
        .map((value) => value.trim().toUpperCase())
        .filter(Boolean);
      if (statuses.length === 1) filter.status = statuses[0];
      if (statuses.length > 1) filter.status = { $in: statuses };
    }
    if (query.method) filter.method = query.method;

    const [data, total, summary] = await Promise.all([
      Payment.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      Payment.countDocuments(filter),
      Payment.aggregate([
        { $match: filter },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            completed: { $sum: { $cond: [{ $eq: ['$status', PAYMENT_STATUS.COMPLETED] }, 1, 0] } },
            pending: { $sum: { $cond: [{ $eq: ['$status', PAYMENT_STATUS.PENDING] }, 1, 0] } },
            awaitingVerification: { $sum: { $cond: [{ $eq: ['$status', PAYMENT_STATUS.AWAITING_VERIFICATION] }, 1, 0] } },
            rejected: { $sum: { $cond: [{ $eq: ['$status', PAYMENT_STATUS.REJECTED] }, 1, 0] } },
            failed: { $sum: { $cond: [{ $eq: ['$status', PAYMENT_STATUS.FAILED] }, 1, 0] } },
            refunded: { $sum: { $cond: [{ $eq: ['$status', PAYMENT_STATUS.REFUNDED] }, 1, 0] } },
            totalAmount: { $sum: '$amount' },
          },
        },
      ]),
    ]);

    const agg = summary[0] || {
      total: 0,
      completed: 0,
      pending: 0,
      awaitingVerification: 0,
      rejected: 0,
      failed: 0,
      refunded: 0,
      totalAmount: 0,
    };

    return {
      data: data.map((d) => toPaymentView(d)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
      summary: {
        total: agg.total,
        completed: agg.completed,
        pending: agg.pending,
        awaitingVerification: agg.awaitingVerification,
        rejected: agg.rejected,
        failed: agg.failed,
        refunded: agg.refunded,
        totalAmount: agg.totalAmount,
      },
    };
  }

  async getById(id: string, actor: AuthUser) {
    const payment = await Payment.findById(id).lean();
    if (!payment) throw new NotFoundError('Payment not found');

    if (!isPaymentStaff(actor)) {
      const ownsAsMerchant = !!actor.merchantId && payment.merchantId === actor.merchantId;
      const ownsAsCustomer = !!payment.userId && payment.userId === actor.id;
      if (!ownsAsMerchant && !ownsAsCustomer) {
        throw new ForbiddenError('Access denied to this payment');
      }
    }

    return toPaymentView(payment);
  }
}
