import {
  Parcel,
  Rider,
  RiderDeposit,
  RiderWallet,
  RiderWalletTransaction,
} from '@dbmodels/models/index.js';

/**
 * Rider cash ledger: what the rider collected, what is still in their hands,
 * what has been handed over and the full deposit/transaction history.
 */
export class RiderCashService {
  async getLedger(riderId: string) {
    const [rider, wallet, parcels, deposits] = await Promise.all([
      Rider.findById(riderId).select('name phone hubId').lean(),
      RiderWallet.findOne({ riderId }).lean(),
      Parcel.find({
        $or: [
          {
            deliveryAssignedTo: riderId,
            codAmount: { $gt: 0 },
            codStatus: { $in: ['COLLECTED', 'DEPOSIT_PENDING', 'DEPOSITED', 'SETTLED'] },
            // Receiver-wallet COD never became rider cash.
            codPaymentMethod: { $ne: 'RECEIVER_WALLET' },
          },
          {
            deliveryChargeCollectedBy: riderId,
            deliveryChargeStatus: { $in: ['COLLECTED', 'DEPOSIT_PENDING', 'DEPOSITED', 'SETTLED'] },
          },
        ],
      })
        .select('trackingNumber recipientName codAmount codCollection codStatus codCollectedAt deliveredAt deliveryChargePaymentMethod deliveryChargeCollection deliveryChargeStatus deliveryChargeCollectedAt')
        .sort({ codCollectedAt: -1, deliveryChargeCollectedAt: -1, deliveredAt: -1 })
        .limit(200)
        .lean(),
      RiderDeposit.find({ riderId })
        .select('depositNumber amount status method hubId parcelIds createdAt verifiedAt approvedAt rejectedAt note')
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
    ]);

    const transactions = wallet
      ? await RiderWalletTransaction.find({ walletId: String((wallet as any)._id) })
          .select('type amount balanceAfter reference description status createdAt')
          .sort({ createdAt: -1 })
          .limit(100)
          .lean()
      : [];

    const rows = (parcels as any[]).map((p) => {
      const codOutstanding = ['COLLECTED', 'DEPOSIT_PENDING'].includes(String(p.codStatus))
        ? Number(p.codCollection || 0)
        : 0;
      const chargeOutstanding = ['COLLECTED', 'DEPOSIT_PENDING'].includes(String(p.deliveryChargeStatus))
        ? Number(p.deliveryChargeCollection || 0)
        : 0;
      const codDeposited = ['DEPOSITED', 'SETTLED'].includes(String(p.codStatus))
        ? Number(p.codCollection || 0)
        : 0;
      const chargeDeposited = ['DEPOSITED', 'SETTLED'].includes(String(p.deliveryChargeStatus))
        ? Number(p.deliveryChargeCollection || 0)
        : 0;
      return {
        id: String(p._id),
        trackingNumber: p.trackingNumber,
        recipientName: p.recipientName,
        codAmount: Number(p.codAmount || 0),
        deliveryChargeAmount: Number(p.deliveryChargeCollection || 0),
        collectedAmount: codOutstanding + chargeOutstanding,
        depositedAmount: codDeposited + chargeDeposited,
        codStatus: p.codStatus,
        deliveryChargeStatus: p.deliveryChargeStatus,
        collectedAt: p.codCollectedAt ?? p.deliveryChargeCollectedAt ?? null,
        deliveredAt: p.deliveredAt ?? null,
      };
    });

    const num = (value: any) => Math.round(Number(value || 0) * 100) / 100;
    const collected = rows.reduce((sum, p) => sum + p.collectedAmount, 0);
    const deposited = rows.reduce((sum, p) => sum + p.depositedAmount, 0);

    const lastHandover = (deposits as any[]).find((d) => ['VERIFIED', 'APPROVED'].includes(d.status));

    return {
      rider: rider ? { id: String((rider as any)._id), name: (rider as any).name, phone: (rider as any).phone, hubId: (rider as any).hubId } : null,
      wallet: {
        balance: num((wallet as any)?.balance),
        codBalance: num((wallet as any)?.codBalance),
        codDeposited: num((wallet as any)?.codDeposited),
        totalEarned: num((wallet as any)?.totalEarned),
        totalWithdrawn: num((wallet as any)?.totalWithdrawn),
      },
      summary: {
        collectedOutstanding: num(collected),
        depositedTotal: num(deposited),
        pendingHandovers: (deposits as any[]).filter((d) => ['SUBMITTED', 'COLLECTED', 'DEPOSIT_PENDING', 'PENDING'].includes(d.status)).length,
        lastHandoverAt: lastHandover?.verifiedAt ?? lastHandover?.createdAt ?? null,
      },
      parcels: rows,
      deposits: (deposits as any[]).map((d) => ({
        id: String(d._id),
        depositNumber: d.depositNumber,
        amount: num(d.amount),
        status: d.status,
        method: d.method ?? null,
        hubId: d.hubId ?? null,
        parcelCount: Array.isArray(d.parcelIds) ? d.parcelIds.length : 0,
        createdAt: d.createdAt,
        verifiedAt: d.verifiedAt ?? null,
        note: d.note ?? null,
      })),
      transactions: (transactions as any[]).map((t) => ({
        id: String(t._id),
        type: t.type,
        amount: num(t.amount),
        balanceAfter: num(t.balanceAfter),
        reference: t.reference ?? null,
        description: t.description ?? null,
        status: t.status,
        createdAt: t.createdAt,
      })),
    };
  }
}

export const riderCashService = new RiderCashService();
