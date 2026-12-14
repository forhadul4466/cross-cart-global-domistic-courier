/**
 * Wallet-first booking lifecycle + finance merchant-wallet management.
 *
 * Verifies the exact money path the platform relies on:
 *   1. A booking FAILS when the merchant wallet cannot cover the charge.
 *   2. Finance tops up the merchant wallet (audited, atomic).
 *   3. The same booking now succeeds and debits the wallet in the same
 *      transaction (paymentStatus PAID, wallet balance drops).
 *   4. Finance manual adjust works with a mandatory reason; an overdraw
 *      attempt is rejected.
 *   5. Support staff can READ wallet summaries but cannot move money.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../../src/index.js';
import { User, Merchant, MerchantWallet } from '@dbmodels/models/index.js';
import { hashPassword } from '../../src/core/security/encryption.js';

let app: Awaited<ReturnType<typeof buildApp>>;
let financeToken: string;
let supportToken: string;
let merchantToken: string;
let merchantId: string;

const FINANCE_PHONE = '+8801999100010';
const SUPPORT_PHONE = '+8801999100011';
const MERCHANT_PHONE = '+8801999100012';

const BOOKING_BODY = {
  senderName: 'Wallet Merchant',
  senderPhone: MERCHANT_PHONE,
  senderAddress: 'House 10, Road 5, Gulshan, Dhaka',
  recipientName: 'John Doe',
  recipientPhone: '+8801700000100',
  recipientAddress: 'House 20, Road 3, Motijheel, Dhaka',
  recipientCity: 'Dhaka',
  recipientDistrict: 'Dhaka',
  recipientDivision: 'Dhaka',
  recipientPostalCode: '1000',
  weight: 1.5,
  packageType: 'SMALL_BOX',
  contents: 'Wallet-first test parcel',
  codAmount: 1000,
  priority: 'STANDARD',
};

async function createUser(phone: string, role: string, extra: Record<string, any> = {}) {
  await User.create({
    _id: crypto.randomUUID(),
    phone,
    passwordHash: await hashPassword('password123'),
    fullName: `User ${phone}`,
    role,
    isActive: true,
    isVerified: true,
    emailVerifiedAt: new Date(),
    ...extra,
  });
}

async function login(phone: string): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    body: { phone, password: 'password123' },
  });
  expect(res.statusCode).toBe(200);
  return (res.json() as any).data.accessToken;
}

beforeAll(async () => {
  app = await buildApp();
  await app.ready();

  merchantId = crypto.randomUUID();
  await createUser(FINANCE_PHONE, 'FINANCE_MANAGER');
  await createUser(SUPPORT_PHONE, 'SUPPORT_AGENT');
  await createUser(MERCHANT_PHONE, 'MERCHANT', { merchantId });

  await Merchant.create({
    _id: merchantId,
    companyName: 'Wallet Test Merchant',
    tradeName: 'WalletTest',
    registrationNumber: 'WT-001',
    phone: MERCHANT_PHONE,
    address: 'Gulshan',
    city: 'Dhaka',
    district: 'Dhaka',
    division: 'Dhaka',
    verificationStatus: 'VERIFIED',
    isActive: true,
  });

  financeToken = await login(FINANCE_PHONE);
  supportToken = await login(SUPPORT_PHONE);
  merchantToken = await login(MERCHANT_PHONE);
});

afterAll(async () => {
  await app.close();
});

describe('wallet-first booking + finance wallet management', () => {
  it('blocks the booking when the merchant wallet has no funds', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/parcels',
      headers: { Authorization: `Bearer ${merchantToken}` },
      payload: BOOKING_BODY,
    });

    expect(res.statusCode).toBe(400);
    const body = res.json() as any;
    expect(String(body.message)).toContain('Insufficient merchant wallet balance');

    // The failed booking rolled back completely: no parcel AND no wallet —
    // the lazily-created wallet document was part of the aborted transaction.
    const wallet = await MerchantWallet.findOne({ merchantId }).lean() as any;
    expect(wallet).toBeNull();
  });

  it('lets finance top up the merchant wallet', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/finance/wallets/${merchantId}/top-up`,
      headers: { Authorization: `Bearer ${financeToken}` },
      payload: { amount: 5000, method: 'BKASH', reference: 'TRX-WT-001' },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as any;
    expect(Number(body.data.balanceAfter)).toBe(5000);
    expect(body.message).toContain('topped up');
  });

  it('lets support read wallet summaries but not move money', async () => {
    const read = await app.inject({
      method: 'GET',
      url: `/api/v1/finance/wallets/summary/${merchantId}`,
      headers: { Authorization: `Bearer ${supportToken}` },
    });
    expect(read.statusCode).toBe(200);
    expect(Number((read.json() as any).data.balance)).toBe(5000);

    const write = await app.inject({
      method: 'POST',
      url: `/api/v1/finance/wallets/${merchantId}/top-up`,
      headers: { Authorization: `Bearer ${supportToken}` },
      payload: { amount: 100 },
    });
    expect(write.statusCode).toBe(403);
  });

  it('books successfully and debits the wallet in the same transaction', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/parcels',
      headers: { Authorization: `Bearer ${merchantToken}` },
      payload: BOOKING_BODY,
    });

    expect(res.statusCode).toBe(201);
    const parcel = (res.json() as any).data;

    // Wallet-first: the charge is collected at booking.
    expect(parcel.paymentMethod).toBe('WALLET');
    expect(parcel.paymentStatus).toBe('PAID');
    expect(Number(parcel.totalCharge)).toBeGreaterThan(0);
    expect(parcel.pricingSource).toBeTruthy();

    const wallet = await MerchantWallet.findOne({ merchantId }).lean() as any;
    expect(Number(wallet.balance)).toBe(5000 - Number(parcel.totalCharge));
    expect(Number(wallet.totalCharges)).toBe(Number(parcel.totalCharge));
  });

  it('supports audited manual adjustments and rejects an overdraw', async () => {
    const before = (await MerchantWallet.findOne({ merchantId }).lean() as any).balance;

    const credit = await app.inject({
      method: 'POST',
      url: `/api/v1/finance/wallets/${merchantId}/adjust`,
      headers: { Authorization: `Bearer ${financeToken}` },
      payload: { amount: 50, type: 'ADMIN_ADJUST', reason: 'Goodwill credit for damaged box' },
    });
    expect(credit.statusCode).toBe(200);
    expect(Number((credit.json() as any).data.balanceAfter)).toBe(Number(before) + 50);

    const overdraw = await app.inject({
      method: 'POST',
      url: `/api/v1/finance/wallets/${merchantId}/adjust`,
      headers: { Authorization: `Bearer ${financeToken}` },
      payload: { amount: 1_000_000, type: 'ADMIN_DEDUCT', reason: 'Attempted overdraw' },
    });
    expect(overdraw.statusCode).toBe(400);
    expect(String((overdraw.json() as any).message)).toContain('Insufficient wallet balance');

    const noReason = await app.inject({
      method: 'POST',
      url: `/api/v1/finance/wallets/${merchantId}/adjust`,
      headers: { Authorization: `Bearer ${financeToken}` },
      payload: { amount: 10, type: 'ADMIN_ADJUST' },
    });
    expect(noReason.statusCode).toBe(400);
  });

  it('lists merchant wallets for finance with search', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/finance/wallets?search=Wallet Test',
      headers: { Authorization: `Bearer ${financeToken}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as any;
    expect(body.meta.total).toBeGreaterThanOrEqual(1);
    expect(body.data[0].merchant.companyName).toBe('Wallet Test Merchant');
  });
});
