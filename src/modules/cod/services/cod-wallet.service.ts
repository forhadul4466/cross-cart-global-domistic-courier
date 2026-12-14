import type mongoose from 'mongoose';
import {
  CustomerWallet,
  MerchantWallet,
  MerchantWalletTransaction,
  User,
} from '@dbmodels/models/index.js';
import { walletService } from '@modules/wallet/services/wallet.service.js';
import { findReceiverUserId } from '@modules/parcel/services/receiver-lookup.js';
import { UserRole } from '@core/types/index.js';

const round2 = (n: number) => Math.round(n * 100) / 100;

export type ReceiverWalletSettlement = {
  settled: boolean;
  recipientUserId?: string;
  codAmount?: number;
  fields?: Record<string, any>;
  reason?: string;
};

/**
 * Try to settle a COD parcel from the receiver's wallet at delivery.
 *
 * A receiver with a linked account and enough balance pays automatically:
 *   - customer receiver  → customer wallet debit
 *   - merchant receiver  → merchant wallet debit
 * The COD amount is credited to the sender account (customer wallet or the
 * merchant wallet for merchant-booked parcels). The parcel is stamped SETTLED
 * so the rider COD/cash flow can never collect the same money twice.
 */
export class CodWalletService {
  async settleFromReceiverWallet(
    parcel: Record<string, any>,
    session: mongoose.ClientSession,
  ): Promise<ReceiverWalletSettlement> {
    const codAmount = round2(Number(parcel.codAmount || 0));
    if (codAmount <= 0) return { settled: false, reason: 'NO_COD' };

    const currentStatus = String(parcel.codStatus || '').toUpperCase();
    if (['COLLECTED', 'DEPOSIT_PENDING', 'DEPOSITED', 'SETTLED'].includes(currentStatus)) {
      return { settled: false, reason: 'ALREADY_COLLECTED' };
    }

    const recipientUserId = parcel.recipientUserId
      || await findReceiverUserId(parcel.recipientPhone, session);
    if (!recipientUserId) return { settled: false, reason: 'NO_RECEIVER_ACCOUNT' };

    // Self-transfer would only move money between the same wallet.
    if (String(parcel.userId || '') === String(recipientUserId)) {
      return { settled: false, reason: 'SELF_RECEIVER' };
    }
    if (!parcel.userId && !parcel.merchantId) {
      return { settled: false, reason: 'NO_SENDER_ACCOUNT' };
    }

    const receiver = await User.findById(recipientUserId)
      .select('_id role merchantId')
      .session(session)
      .lean() as any;
    const receiverMerchantId = receiver?.merchantId
      && [UserRole.MERCHANT, UserRole.MERCHANT_STAFF].includes(receiver.role)
      ? String(receiver.merchantId)
      : null;

    const now = new Date();
    let debited = false;

    if (receiverMerchantId) {
      const wallet = await MerchantWallet.findOneAndUpdate(
        { merchantId: receiverMerchantId, balance: { $gte: codAmount } },
        { $inc: { balance: -codAmount }, $set: { lastTransactionAt: now } },
        { new: true, session },
      ).lean();
      if (wallet) {
        await MerchantWalletTransaction.create([{
          walletId: (wallet as any)._id,
          type: 'COD_PAYMENT',
          amount: -codAmount,
          balanceAfter: Number((wallet as any).balance || 0),
          reference: String(parcel._id),
          description: `COD paid from merchant wallet for ${parcel.trackingNumber || parcel._id}`,
          status: 'COMPLETED',
        }], { session });
        debited = true;
      }
    }

    if (!debited) {
      const wallet = await CustomerWallet.findOne({
        userId: recipientUserId,
        status: 'ACTIVE',
      }).session(session).lean();
      if (!wallet || Number((wallet as any).balance || 0) < codAmount) {
        return { settled: false, reason: 'INSUFFICIENT_RECEIVER_BALANCE' };
      }
      try {
        await walletService.debit(recipientUserId, codAmount, 'COD_PAYMENT', {
          referenceType: 'PARCEL',
          referenceId: String(parcel._id),
          description: `COD paid from receiver wallet for ${parcel.trackingNumber || parcel._id}`,
        }, session);
        debited = true;
      } catch {
        return { settled: false, reason: 'RECEIVER_DEBIT_FAILED' };
      }
    }

    if (!debited) return { settled: false, reason: 'RECEIVER_DEBIT_FAILED' };

    if (parcel.merchantId) {
      const merchantWallet = await MerchantWallet.findOneAndUpdate(
        { merchantId: String(parcel.merchantId) },
        {
          $inc: { balance: codAmount, totalCodCollected: codAmount },
          $set: { lastTransactionAt: now },
        },
        { upsert: true, new: true, session },
      ).lean();
      if (!merchantWallet) throw new Error('Could not credit merchant wallet');
      await MerchantWalletTransaction.create([{
        walletId: (merchantWallet as any)._id,
        type: 'COD_RECEIVED',
        amount: codAmount,
        balanceAfter: Number((merchantWallet as any).balance || 0),
        reference: String(parcel._id),
        description: `COD received from receiver wallet for ${parcel.trackingNumber || parcel._id}`,
        status: 'COMPLETED',
      }], { session });
    } else if (parcel.userId) {
      await walletService.credit(String(parcel.userId), codAmount, 'COD_RECEIVED', {
        referenceType: 'PARCEL',
        referenceId: String(parcel._id),
        description: `COD received from receiver for ${parcel.trackingNumber || parcel._id}`,
      }, session);
    }

    return {
      settled: true,
      recipientUserId,
      codAmount,
      fields: {
        recipientUserId,
        codPaymentMethod: 'RECEIVER_WALLET',
        codCollection: codAmount,
        codCollectedAt: now,
        codStatus: 'SETTLED',
        codSettledAt: now,
      },
    };
  }
}

export const codWalletService = new CodWalletService();
