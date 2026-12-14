/**
 * Unit tests for receiver-wallet COD settlement.
 *
 * The service must never mark COD settled without a successful debit, must
 * credit the correct sender wallet and must expose the parcel fields that stop
 * the rider cash ledger from collecting the same money again.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const userFindById = vi.fn();
const customerWalletFindOne = vi.fn();
const merchantWalletFindOneAndUpdate = vi.fn();
const merchantTxnCreate = vi.fn();
const debit = vi.fn();
const credit = vi.fn();

function queryChain(result: any) {
  const q: any = {};
  q.select = () => q;
  q.session = () => q;
  q.lean = () => Promise.resolve(result);
  return q;
}

vi.mock('@dbmodels/models/index.js', () => ({
  User: { findById: (...args: any[]) => userFindById(...args) },
  CustomerWallet: { findOne: (...args: any[]) => customerWalletFindOne(...args) },
  MerchantWallet: { findOneAndUpdate: (...args: any[]) => merchantWalletFindOneAndUpdate(...args) },
  MerchantWalletTransaction: { create: (...args: any[]) => merchantTxnCreate(...args) },
}));

vi.mock('@modules/wallet/services/wallet.service.js', () => ({
  walletService: {
    debit: (...args: any[]) => debit(...args),
    credit: (...args: any[]) => credit(...args),
  },
}));

vi.mock('@modules/parcel/services/receiver-lookup.js', () => ({
  findReceiverUserId: vi.fn(),
}));

import { CodWalletService } from '../../../src/modules/cod/services/cod-wallet.service';

const session = {} as any;

const PARCEL = {
  _id: 'p1',
  trackingNumber: 'CC-100',
  userId: 'sender1',
  recipientUserId: 'receiver1',
  recipientPhone: '01711111111',
  codAmount: 500,
  codStatus: null,
};

describe('CodWalletService', () => {
  let service: CodWalletService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new CodWalletService();
    userFindById.mockReturnValue(queryChain({ _id: 'receiver1', role: 'CUSTOMER' }));
    customerWalletFindOne.mockReturnValue(queryChain({ _id: 'cw1', userId: 'receiver1', balance: 1000, status: 'ACTIVE' }));
    debit.mockResolvedValue(500);
    credit.mockResolvedValue(500);
    merchantWalletFindOneAndUpdate.mockReturnValue(queryChain({ _id: 'mw1', balance: 500 }));
    merchantTxnCreate.mockResolvedValue({});
  });

  it('does nothing when the parcel has no COD', async () => {
    const result = await service.settleFromReceiverWallet({ ...PARCEL, codAmount: 0 }, session);
    expect(result).toEqual({ settled: false, reason: 'NO_COD' });
    expect(debit).not.toHaveBeenCalled();
  });

  it('never settles COD that is already in the rider cash ledger', async () => {
    const result = await service.settleFromReceiverWallet({ ...PARCEL, codStatus: 'COLLECTED' }, session);
    expect(result).toEqual({ settled: false, reason: 'ALREADY_COLLECTED' });
    expect(debit).not.toHaveBeenCalled();
  });

  it('debits the receiver and credits the customer sender atomically', async () => {
    const result = await service.settleFromReceiverWallet(PARCEL, session);

    expect(result.settled).toBe(true);
    expect(debit).toHaveBeenCalledWith(
      'receiver1',
      500,
      'COD_PAYMENT',
      expect.objectContaining({ referenceId: 'p1' }),
      session,
    );
    expect(credit).toHaveBeenCalledWith(
      'sender1',
      500,
      'COD_RECEIVED',
      expect.objectContaining({ referenceId: 'p1' }),
      session,
    );
    expect(result.fields).toMatchObject({
      codStatus: 'SETTLED',
      codPaymentMethod: 'RECEIVER_WALLET',
      codCollection: 500,
    });
  });

  it('falls back to cash when the receiver balance is too low', async () => {
    customerWalletFindOne.mockReturnValue(queryChain({ _id: 'cw1', balance: 100, status: 'ACTIVE' }));
    const result = await service.settleFromReceiverWallet(PARCEL, session);
    expect(result).toEqual({ settled: false, reason: 'INSUFFICIENT_RECEIVER_BALANCE' });
    expect(debit).not.toHaveBeenCalled();
    expect(credit).not.toHaveBeenCalled();
  });

  it('credits the merchant wallet when the sender is a merchant', async () => {
    credit.mockClear();
    const result = await service.settleFromReceiverWallet(
      { ...PARCEL, userId: undefined, merchantId: 'm1' },
      session,
    );
    expect(result.settled).toBe(true);
    expect(credit).not.toHaveBeenCalled();
    expect(merchantWalletFindOneAndUpdate).toHaveBeenCalledWith(
      { merchantId: 'm1' },
      expect.objectContaining({ $inc: { balance: 500, totalCodCollected: 500 } }),
      expect.objectContaining({ upsert: true }),
    );
  });

  it('debits a merchant receiver wallet when the receiver is a merchant account', async () => {
    userFindById.mockReturnValue(queryChain({ _id: 'receiver1', role: 'MERCHANT', merchantId: 'm-receiver' }));
    const result = await service.settleFromReceiverWallet(PARCEL, session);
    expect(result.settled).toBe(true);
    expect(debit).not.toHaveBeenCalled();
    expect(merchantWalletFindOneAndUpdate).toHaveBeenCalledWith(
      { merchantId: 'm-receiver', balance: { $gte: 500 } },
      expect.objectContaining({ $inc: { balance: -500 } }),
      expect.objectContaining({ session }),
    );
  });
});
