/**
 * Merchant contracts, credit control and CRM integration.
 *
 * Covers the commercial path end to end with the real Fastify app and an
 * in-memory MongoDB:
 *   finance creates a rate card → contract activates → rate card syncs into
 *   merchant pricing → merchant books on CREDIT → exposure reduces available
 *   credit → hold and limit denial → support logs CRM history.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../../src/index.js';
import {
  CrmActivity,
  Merchant,
  MerchantContract,
  MerchantPricing,
  Parcel,
  RateCard,
  User,
} from '@dbmodels/models/index.js';
import { hashPassword } from '../../src/core/security/encryption.js';

let app: Awaited<ReturnType<typeof buildApp>>;
let financeToken: string;
let merchantToken: string;
let supportToken: string;
let merchantId: string;
let contractId: string;
let rateCardId: string;

const MERCHANT_PHONE = '+8801700000201';
const FINANCE_PHONE = '+8801700000202';
const SUPPORT_PHONE = '+8801700000203';

const BOOKING_BODY = {
  senderName: 'Credit Merchant',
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
  contents: 'Credit booking test',
  codAmount: 0,
  priority: 'STANDARD',
  paymentMethod: 'CREDIT',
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

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

beforeAll(async () => {
  app = await buildApp();
  await app.ready();

  merchantId = crypto.randomUUID();
  await createUser(MERCHANT_PHONE, 'MERCHANT', { merchantId });
  await createUser(FINANCE_PHONE, 'FINANCE_MANAGER');
  await createUser(SUPPORT_PHONE, 'SUPPORT_AGENT');

  await Merchant.create({
    _id: merchantId,
    companyName: 'Credit Test Merchant',
    tradeName: 'CreditTest',
    registrationNumber: 'CT-001',
    phone: MERCHANT_PHONE,
    address: 'Gulshan',
    city: 'Dhaka',
    district: 'Dhaka',
    division: 'Dhaka',
    verificationStatus: 'VERIFIED',
    isActive: true,
  });

  financeToken = await login(FINANCE_PHONE);
  merchantToken = await login(MERCHANT_PHONE);
  supportToken = await login(SUPPORT_PHONE);
});

afterAll(async () => {
  await app.close();
});

describe('merchant contracts and credit', () => {
  it('creates a rate card and an active contract, syncing pricing', async () => {
    const cardRes = await app.inject({
      method: 'POST',
      url: '/api/v1/contracts/rate-cards',
      headers: auth(financeToken),
      payload: {
        name: 'Dhaka urban 2026',
        status: 'ACTIVE',
        discountPct: 10,
        rules: [
          { zoneType: 'IN_CITY', weightMin: 0, weightMax: 2, basePrice: 100, codFeePct: 1 },
        ],
      },
    });
    expect(cardRes.statusCode).toBe(201);
    rateCardId = (cardRes.json() as any).data.id;

    const contractRes = await app.inject({
      method: 'POST',
      url: '/api/v1/contracts',
      headers: auth(financeToken),
      payload: {
        merchantId,
        title: 'Annual e-commerce agreement',
        status: 'ACTIVE',
        endDate: new Date(Date.now() + 365 * 86_400_000).toISOString(),
        paymentTerms: 'NET_30',
        billingCycle: 'MONTHLY',
        creditLimit: 1000,
        rateCardId,
      },
    });
    expect(contractRes.statusCode).toBe(201);
    const contractBody = (contractRes.json() as any).data;
    contractId = contractBody.contract.id;
    expect(contractBody.contract.contractNumber).toMatch(/^CTR-/);
    expect(contractBody.credit.creditLimit).toBe(1000);
    expect(contractBody.credit.paymentTerms).toBe('NET_30');

    // Rate card rules are discounted and mirrored into MerchantPricing.
    const pricing = await MerchantPricing.find({ merchantId }).lean();
    expect(pricing).toHaveLength(1);
    expect(pricing[0].zoneType).toBe('IN_CITY');
    expect(pricing[0].basePrice).toBe(90);
  });

  it('reports the merchant credit position', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/contracts/me/credit',
      headers: auth(merchantToken),
    });
    expect(res.statusCode).toBe(200);
    const data = (res.json() as any).data;
    expect(data.creditLimit).toBe(1000);
    expect(data.available).toBe(1000);
    expect(data.status).not.toBe('PREPAID');
  });

  it('books a parcel on credit and counts it as unbilled exposure', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/parcels',
      headers: auth(merchantToken),
      payload: BOOKING_BODY,
    });
    expect(res.statusCode).toBe(201);
    const parcelId = (res.json() as any).data.id;

    const parcel = await Parcel.findById(parcelId).lean();
    expect(parcel).toBeTruthy();
    expect(parcel!.paymentMethod).toBe('CREDIT');
    expect(parcel!.deliveryChargePaymentMethod).toBe('CREDIT');
    expect(parcel!.deliveryChargeStatus).toBe('PENDING_INVOICE');
    expect(parcel!.paymentStatus).toBe('UNPAID');
    expect(parcel!.creditContractId).toBe(contractId);

    const creditRes = await app.inject({
      method: 'GET',
      url: `/api/v1/contracts/merchants/${merchantId}/credit`,
      headers: auth(financeToken),
    });
    expect(creditRes.statusCode).toBe(200);
    const credit = (creditRes.json() as any).data;
    expect(credit.unbilledCredit).toBeGreaterThan(0);
    expect(credit.exposure).toBeGreaterThan(0);
    expect(credit.available).toBeLessThan(1000);
  });

  it('rejects a credit booking that would exceed the limit', async () => {
    // Shrink the limit so the next booking cannot fit.
    const updateRes = await app.inject({
      method: 'PUT',
      url: `/api/v1/contracts/${contractId}`,
      headers: auth(financeToken),
      payload: { creditLimit: 1 },
    });
    expect(updateRes.statusCode).toBe(200);

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/parcels',
      headers: auth(merchantToken),
      payload: BOOKING_BODY,
    });
    expect(res.statusCode).toBe(400);
    expect((res.json() as any).message).toMatch(/credit/i);
  });

  it('blocks credit bookings while the account is on hold', async () => {
    await app.inject({
      method: 'PUT',
      url: `/api/v1/contracts/${contractId}`,
      headers: auth(financeToken),
      payload: { creditLimit: 5000 },
    });

    const holdRes = await app.inject({
      method: 'PUT',
      url: `/api/v1/contracts/merchants/${merchantId}/credit-hold`,
      headers: auth(financeToken),
      payload: { hold: true, reason: 'Overdue invoices' },
    });
    expect(holdRes.statusCode).toBe(200);
    expect((holdRes.json() as any).data.onHold).toBe(true);

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/parcels',
      headers: auth(merchantToken),
      payload: BOOKING_BODY,
    });
    expect(res.statusCode).toBe(400);
    expect((res.json() as any).message).toMatch(/overdue invoices/i);

    const clearRes = await app.inject({
      method: 'PUT',
      url: `/api/v1/contracts/merchants/${merchantId}/credit-hold`,
      headers: auth(financeToken),
      payload: { hold: false },
    });
    expect(clearRes.statusCode).toBe(200);
    expect((clearRes.json() as any).data.onHold).toBe(false);
  });

  it('logs and lists CRM activity', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: `/api/v1/contracts/merchants/${merchantId}/crm`,
      headers: auth(supportToken),
      payload: {
        type: 'CALL',
        subject: 'Quarterly review',
        body: 'Discussed volume and invoice cycle.',
        outcome: 'Renewal agreed',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const activityId = (createRes.json() as any).data.id;

    const listRes = await app.inject({
      method: 'GET',
      url: `/api/v1/contracts/merchants/${merchantId}/crm`,
      headers: auth(supportToken),
    });
    expect(listRes.statusCode).toBe(200);
    const rows = (listRes.json() as any).data;
    expect(rows.some((row: any) => row.id === activityId)).toBe(true);
    expect(await CrmActivity.countDocuments({ merchantId })).toBe(1);
  });

  it('returns aggregate contract and credit statistics', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/contracts/stats',
      headers: auth(financeToken),
    });
    expect(res.statusCode).toBe(200);
    const stats = (res.json() as any).data;
    expect(stats.totalContracts).toBeGreaterThanOrEqual(1);
    expect(stats.activeContracts).toBeGreaterThanOrEqual(1);
    expect(stats.totalCreditLimit).toBeGreaterThanOrEqual(5000);
  });

  it('keeps contract and rate-card writes away from support', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/contracts',
      headers: auth(supportToken),
      payload: { merchantId, title: 'Unauthorized' },
    });
    expect(res.statusCode).toBe(403);

    const cardRes = await app.inject({
      method: 'GET',
      url: '/api/v1/contracts/rate-cards',
      headers: auth(supportToken),
    });
    expect(cardRes.statusCode).toBe(403);
  });

  it('re-syncs the tariff when an attached rate card changes', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: `/api/v1/contracts/rate-cards/${rateCardId}`,
      headers: auth(financeToken),
      payload: { discountPct: 25 },
    });
    expect(res.statusCode).toBe(200);

    const pricing = await MerchantPricing.find({ merchantId, source: 'RATE_CARD' }).lean();
    expect(pricing).toHaveLength(1);
    expect(pricing[0].basePrice).toBe(75);
  });

  it('removes the rate-card tariff and credit terms when the contract is terminated', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/v1/contracts/${contractId}/status`,
      headers: auth(financeToken),
      payload: { status: 'TERMINATED', reason: 'Merchant moved to prepaid' },
    });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.contract.status).toBe('TERMINATED');

    // Contract-sourced pricing is gone; no stale merchant tariff is left.
    expect(await MerchantPricing.countDocuments({ merchantId, source: 'RATE_CARD' })).toBe(0);

    const creditRes = await app.inject({
      method: 'GET',
      url: `/api/v1/contracts/me/credit`,
      headers: auth(merchantToken),
    });
    expect(creditRes.statusCode).toBe(200);
    expect((creditRes.json() as any).data.status).toBe('PREPAID');

    const bookingRes = await app.inject({
      method: 'POST',
      url: '/api/v1/parcels',
      headers: auth(merchantToken),
      payload: BOOKING_BODY,
    });
    expect(bookingRes.statusCode).toBe(400);
    expect((bookingRes.json() as any).message).toMatch(/no active merchant contract/i);
  });
});
