/**
 * Unit Tests for the Customer Wallet Service
 *
 * Covers the atomic credit/debit ledger, the overdraft guard, top-up
 * validation and the summary shape.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---- Mock mongoose models + logger ----
const walletFindOne = vi.fn();
const walletFindOneAndUpdate = vi.fn();
const txnCreate = vi.fn();
const paymentCreate = vi.fn();
const userFindById = vi.fn();
const userFind = vi.fn();
const walletFind = vi.fn();
const walletCount = vi.fn();
const txnFind = vi.fn();
const txnCount = vi.fn();

/** Chainable query stub: .sort().skip().limit().lean() / .select().lean() */
function queryChain(result: any) {
  const q: any = {};
  q.sort = () => q;
  q.skip = () => q;
  q.limit = () => q;
  q.select = () => q;
  q.lean = () => Promise.resolve(result);
  return q;
}

vi.mock('@dbmodels/models/index.js', () => ({
  CustomerWallet: {
    findOne: (...a: any[]) => walletFindOne(...a),
    findOneAndUpdate: (...a: any[]) => walletFindOneAndUpdate(...a),
    find: (...a: any[]) => walletFind(...a),
    countDocuments: (...a: any[]) => walletCount(...a),
  },
  CustomerWalletTransaction: {
    create: (...a: any[]) => txnCreate(...a),
    find: (...a: any[]) => txnFind(...a),
    countDocuments: (...a: any[]) => txnCount(...a),
  },
  Payment: { create: (...a: any[]) => paymentCreate(...a) },
  User: {
    findById: (...a: any[]) => userFindById(...a),
    find: (...a: any[]) => userFind(...a),
  },
  Parcel: { findOne: vi.fn() },
}));

vi.mock('@infra/logger/logger.js', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));

import { WalletService, WALLET_TXN_TYPES } from '../../../src/modules/wallet/services/wallet.service';

/** Chainable stub supporting both `.lean()` and `.select().lean()`. */
const lean = (value: any) => {
  const q: any = { lean: () => Promise.resolve(value) };
  q.select = () => q;
  return q;
};

const ACTIVE_WALLET = { _id: 'w1', userId: 'u1', balance: 100, bonusBalance: 0, status: 'ACTIVE' };

describe('WalletService', () => {
  let service: WalletService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new WalletService();
    // Default: wallet exists and is active; upsert no-ops.
    walletFindOne.mockReturnValue(lean(ACTIVE_WALLET));
    walletFindOneAndUpdate.mockReturnValue(lean({ _id: 'w1', balance: 150 }));
    txnCreate.mockResolvedValue({});
    paymentCreate.mockResolvedValue({});
    userFindById.mockReturnValue(lean({ _id: 'u1', fullName: 'Cust', role: 'CUSTOMER' }));
    walletFind.mockReturnValue(queryChain([]));
    walletCount.mockResolvedValue(0);
    txnFind.mockReturnValue(queryChain([]));
    txnCount.mockResolvedValue(0);
    userFind.mockReturnValue(queryChain([]));
  });

  describe('getSummary', () => {
    it('returns the existing wallet with lifetime totals', async () => {
      walletFindOne.mockReturnValue(
        lean({ _id: 'w1', userId: 'u1', balance: 250, bonusBalance: 10, totalTopUp: 400, totalSpent: 150, status: 'ACTIVE' }),
      );

      const summary = await service.getSummary('u1');
      expect(summary.balance).toBe(250);
      expect(summary.totalTopUp).toBe(400);
      expect(summary.totalSpent).toBe(150);
      expect(summary.status).toBe('ACTIVE');
    });

    it('lazily creates a zero wallet when none exists', async () => {
      // First findOne: nothing; upsert; then a refresh returns the fresh wallet.
      walletFindOne
        .mockReturnValueOnce(lean(null))
        .mockReturnValueOnce(lean({ _id: 'w1', userId: 'u1', balance: 0, bonusBalance: 0, status: 'ACTIVE' }));
      walletFindOneAndUpdate.mockReturnValue(lean({}));

      const summary = await service.getSummary('u1');
      expect(summary.balance).toBe(0);
      expect(walletFindOneAndUpdate).toHaveBeenCalledWith(
        { userId: 'u1' },
        expect.objectContaining({ $setOnInsert: expect.objectContaining({ userId: 'u1', balance: 0 }) }),
        { upsert: true },
      );
    });
  });

  describe('credit', () => {
    it('increments the balance and writes a ledger entry', async () => {
      const balance = await service.credit('u1', 50, WALLET_TXN_TYPES.TOPUP, { referenceType: 'PAYMENT' });

      expect(balance).toBe(150);
      expect(walletFindOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ _id: 'w1', status: 'ACTIVE' }),
        expect.objectContaining({
          $inc: expect.objectContaining({ balance: 50, totalTopUp: 50 }),
        }),
        expect.anything(),
      );
      expect(txnCreate).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 50, balanceAfter: 150, type: 'TOPUP' }),
        undefined,
      );
    });

    it('rejects a non-positive amount', async () => {
      await expect(service.credit('u1', 0, WALLET_TXN_TYPES.TOPUP)).rejects.toThrow(/greater than 0/i);
    });

    it('rejects when the wallet is blocked', async () => {
      walletFindOneAndUpdate.mockReturnValue(lean(null)); // $set guard fails for BLOCKED

      await expect(service.credit('u1', 10, WALLET_TXN_TYPES.TOPUP)).rejects.toThrow(/blocked/i);
    });
  });

  describe('debit', () => {
    it('decrements the balance and records a negative ledger amount', async () => {
      walletFindOneAndUpdate.mockReturnValue(lean({ _id: 'w1', balance: 20 }));

      const balance = await service.debit('u1', 80, WALLET_TXN_TYPES.PAYMENT_DEDUCT, {
        referenceType: 'PARCEL',
        referenceId: 'p1',
      });

      expect(balance).toBe(20);
      expect(txnCreate).toHaveBeenCalledWith(
        expect.objectContaining({ amount: -80, balanceAfter: 20, type: 'PAYMENT_DEDUCT' }),
        undefined,
      );
    });

    it('throws INSUFFICIENT_BALANCE when the atomic guard fails', async () => {
      // Guard query fails → service re-reads the wallet to explain why.
      walletFindOneAndUpdate.mockReturnValue(lean(null));
      walletFindOne
        .mockReturnValueOnce(lean({ _id: 'w1', userId: 'u1', balance: 20, status: 'ACTIVE' })) // getOrCreateWallet
        .mockReturnValueOnce(lean({ _id: 'w1', balance: 20, status: 'ACTIVE' })); // re-read for error

      await expect(service.debit('u1', 100, WALLET_TXN_TYPES.PAYMENT_DEDUCT)).rejects.toThrow(/insufficient/i);
    });

    it('throws BLOCKED (not insufficient) when the wallet is blocked', async () => {
      walletFindOneAndUpdate.mockReturnValue(lean(null));
      walletFindOne
        .mockReturnValueOnce(lean({ _id: 'w1', userId: 'u1', balance: 500, status: 'BLOCKED' }))
        .mockReturnValueOnce(lean({ _id: 'w1', balance: 500, status: 'BLOCKED' }));

      await expect(service.debit('u1', 10, WALLET_TXN_TYPES.PAYMENT_DEDUCT)).rejects.toThrow(/blocked/i);
    });

    it('rejects a zero amount', async () => {
      await expect(service.debit('u1', 0, WALLET_TXN_TYPES.PAYMENT_DEDUCT)).rejects.toThrow(/greater than 0/i);
    });
  });

  describe('initiateTopUp', () => {
    it('creates a PENDING CUSTOMER_WALLET_TOPUP payment with manual instructions', async () => {
      paymentCreate.mockResolvedValue({
        toObject: () => ({
          _id: 'pay1', paymentNumber: 'CW-1-ABC', amount: 500,
          method: 'BKASH', purpose: 'CUSTOMER_WALLET_TOPUP', status: 'PENDING',
        }),
      });

      const result = await service.initiateTopUp('u1', { amount: 500, method: 'BKASH' });

      expect(paymentCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'u1',
          amount: 500,
          purpose: 'CUSTOMER_WALLET_TOPUP',
          status: 'PENDING',
        }),
      );
      expect(result.payment.paymentNumber).toMatch(/^CW-/);
      expect(result.gateway.manual).toBe(true);
      expect(result.gateway.sandboxMode).toBe(false);
    });

    it('enforces the ৳10 minimum', async () => {
      await expect(service.initiateTopUp('u1', { amount: 5, method: 'BKASH' })).rejects.toThrow(/Minimum top-up/i);
    });

    it('rejects top-ups for a blocked wallet', async () => {
      walletFindOne.mockReturnValue(lean({ _id: 'w1', userId: 'u1', balance: 0, status: 'BLOCKED' }));

      await expect(service.initiateTopUp('u1', { amount: 100, method: 'BKASH' })).rejects.toThrow(/blocked/i);
    });
  });

  describe('adminAdjust', () => {
    it('validates the user exists before adjusting', async () => {
      userFindById.mockReturnValue(lean(null));

      await expect(
        service.adminAdjust('missing-user', { amount: 10, type: 'BONUS', reason: 'promo' }, { id: 'staff1', role: 'ADMIN' } as any),
      ).rejects.toThrow(/not found/i);
    });

    it('rejects a zero amount', async () => {
      await expect(
        service.adminAdjust('u1', { amount: 0, type: 'BONUS', reason: 'promo' }, { id: 'staff1', role: 'ADMIN' } as any),
      ).rejects.toThrow(/greater than 0/i);
    });
  });

  describe('WALLET_TXN_TYPES', () => {
    it('exposes the supported transaction types', () => {
      expect(Object.values(WALLET_TXN_TYPES).sort()).toEqual(
        ['ADMIN_ADJUST', 'ADMIN_DEDUCT', 'BONUS', 'COD_PAYMENT', 'COD_RECEIVED', 'PAYMENT_DEDUCT', 'REFUND', 'TOPUP'].sort(),
      );
    });
  });

  describe('admin views (full customer info)', () => {
    const CUSTOMERS = [
      { _id: 'u1', fullName: 'Rahim Uddin', phone: '01711111111', email: 'rahim@example.com', role: 'CUSTOMER', isActive: true, isVerified: true },
      { _id: 'u2', fullName: 'Karim Mia', phone: '01822222222', email: 'karim@example.com', role: 'CUSTOMER', isActive: true, isVerified: false },
    ];

    it('adminListWallets enriches each wallet row with its customer', async () => {
      walletFind.mockReturnValue(queryChain([
        { _id: 'w1', userId: 'u1', balance: 250, status: 'ACTIVE' },
        { _id: 'w2', userId: 'u2', balance: 40, status: 'ACTIVE' },
      ]));
      walletCount.mockResolvedValue(2);
      userFind.mockReturnValue(queryChain(CUSTOMERS));

      const result = await service.adminListWallets({ page: 1, limit: 20 });

      expect(result.data).toHaveLength(2);
      expect(result.data[0].user.fullName).toBe('Rahim Uddin');
      expect(result.data[0].user.phone).toBe('01711111111');
      expect(result.data[1].user.email).toBe('karim@example.com');
      expect(result.data[0].userId).toBe('u1'); // raw id still present
    });

    it('adminListWallets falls back to null user when the account is gone', async () => {
      walletFind.mockReturnValue(queryChain([{ _id: 'w1', userId: 'ghost', balance: 10, status: 'ACTIVE' }]));
      walletCount.mockResolvedValue(1);
      userFind.mockReturnValue(queryChain([]));

      const result = await service.adminListWallets({ page: 1, limit: 20 });
      expect(result.data[0].user).toBeNull();
    });

    it('adminListWallets search resolves name/phone/email to user ids', async () => {
      userFind.mockReturnValue(queryChain([{ _id: 'u9' }]));
      walletFind.mockReturnValue(queryChain([]));
      walletCount.mockResolvedValue(0);

      const result = await service.adminListWallets({ page: 1, limit: 20, search: 'rahim' });

      // The user lookup must search name/phone/email (regex, case-insensitive).
      expect(userFind).toHaveBeenCalledWith(
        expect.objectContaining({
          $or: expect.arrayContaining([
            expect.objectContaining({ fullName: expect.objectContaining({ $options: 'i' }) }),
            expect.objectContaining({ phone: expect.objectContaining({ $options: 'i' }) }),
            expect.objectContaining({ email: expect.objectContaining({ $options: 'i' }) }),
          ]),
        }),
      );
      // The wallet query then filters by the matched ids.
      expect(walletFind).toHaveBeenCalledWith(expect.objectContaining({ userId: { $in: ['u9'] } }));
      expect(result.meta.total).toBe(0);
    });

    it('adminListTransactions enriches rows with the customer', async () => {
      txnFind.mockReturnValue(queryChain([
        { _id: 't1', userId: 'u1', type: 'TOPUP', amount: 500, balanceAfter: 500 },
        { _id: 't2', userId: 'u2', type: 'PAYMENT_DEDUCT', amount: -120, balanceAfter: 380 },
      ]));
      txnCount.mockResolvedValue(2);
      userFind.mockReturnValue(queryChain(CUSTOMERS));

      const result = await service.adminListTransactions({ page: 1, limit: 20 });

      expect(result.data[0].user.fullName).toBe('Rahim Uddin');
      expect(result.data[1].user.fullName).toBe('Karim Mia');
      expect(result.data[0].amount).toBe(500);
      expect(result.data[1].amount).toBe(-120);
    });

    it('adminGetWallet returns full safe customer fields for the popup', async () => {
      const now = new Date();
      const created = new Date(Date.now() - 40 * 86400000);
      userFindById.mockReturnValue(lean({
        _id: 'u1', fullName: 'Rahim Uddin', phone: '01711111111', email: 'rahim@example.com',
        role: 'CUSTOMER', isActive: true, isVerified: true, twoFactorEnabled: false,
        lastLoginAt: now, createdAt: created,
      }));

      const detail = await service.adminGetWallet('u1');

      expect(detail.user.fullName).toBe('Rahim Uddin');
      expect(detail.user.email).toBe('rahim@example.com');
      expect(detail.user.isVerified).toBe(true);
      expect(detail.user.memberForDays).toBe(40);
      expect(detail.user.isOnline).toBe(true);
      expect(detail.user.passwordHash).toBeUndefined(); // never leaks secrets
      expect(detail.user.twoFactorSecret).toBeUndefined();
      expect(detail.balance).toBe(100); // ACTIVE_WALLET default
    });
  });
});
