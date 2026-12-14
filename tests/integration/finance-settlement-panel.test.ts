/**
 * Finance panel regression — "Create Settlement" + "Process Settlements"
 * pages, exercised end-to-end through the real HTTP API exactly the way
 * the panel calls them, as a logged-in FINANCE_MANAGER.
 *
 * Catches contract breakage between the panel and the settlement/finance
 * routes: URL prefixes (the module was once registered singular!), body
 * schemas (extra fields the old raw API accepted), role gates, response
 * codes and the money math along the way. Each create consumes its
 * merchant's deposited parcels (settlements claim them as SETTLED), so
 * every create test gets its own merchant.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../../src/index.js';
import { User, Merchant, MerchantWallet, Parcel } from '@dbmodels/models/index.js';
import { hashPassword } from '../../src/core/security/encryption.js';

let app: Awaited<ReturnType<typeof buildApp>>;
let financeToken: string;
let agentToken: string;

const FINANCE_PHONE = '+8801999300001';
const AGENT_PHONE = '+8801999300002';

const PERIOD_START = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
const PERIOD_END = new Date(Date.now() + 48 * 3600 * 1000).toISOString();

async function createUser(phone: string, role: string) {
  await User.create({
    _id: crypto.randomUUID(),
    phone,
    passwordHash: await hashPassword('password123'),
    fullName: `User ${phone}`,
    role,
    isActive: true,
    isVerified: true,
    emailVerifiedAt: new Date(),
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

/** Seed a merchant with one delivered + DEPOSITED-COD parcel (885 net). */
async function seedMerchantWithParcel(name: string, tracking: string): Promise<string> {
  const merchantId = crypto.randomUUID();
  await Merchant.create({
    _id: merchantId,
    companyName: `${name} Merchant`,
    tradeName: name,
    registrationNumber: `REG-${name}`,
    phone: '+8801999300003',
    city: 'Dhaka', district: 'Dhaka', division: 'Dhaka',
    verificationStatus: 'VERIFIED',
    isActive: true,
  });
  await MerchantWallet.create({ merchantId, balance: 0, pendingBalance: 0 });
  await Parcel.create({
    _id: crypto.randomUUID(),
    trackingNumber: tracking,
    merchantId,
    status: 'DELIVERED',
    senderName: `${name} Merchant`,
    senderPhone: '+8801999300003',
    senderAddress: 'Dhaka',
    recipientName: 'Customer',
    recipientPhone: '+8801711111111',
    recipientAddress: 'House 1, Dhaka',
    recipientCity: 'Dhaka', recipientDistrict: 'Dhaka', recipientDivision: 'Dhaka',
    weight: 1,
    codAmount: 1000,
    codStatus: 'DEPOSITED',
    paymentStatus: 'UNPAID',
    deliveryCharge: 100,
    codFee: 10,
    vatAmount: 5,
    deliveredAt: new Date(),
  });
  return merchantId;
}

let calcMerchantId: string;
let financeCreateMerchantId: string;
let extrasCreateMerchantId: string;
let chainMerchantId: string;
let chain2MerchantId: string;

beforeAll(async () => {
  app = await buildApp();
  await app.ready();

  calcMerchantId = await seedMerchantWithParcel('Calc', 'CCPANELCALC1');
  financeCreateMerchantId = await seedMerchantWithParcel('FinCreate', 'CCPANELFIN1');
  extrasCreateMerchantId = await seedMerchantWithParcel('Extras', 'CCPANELEXT1');
  chainMerchantId = await seedMerchantWithParcel('Chain', 'CCPANELCHAIN1');
  chain2MerchantId = await seedMerchantWithParcel('Chain2', 'CCPANELCHAIN2');

  await createUser(FINANCE_PHONE, 'FINANCE_MANAGER');
  await createUser(AGENT_PHONE, 'FINANCE_AGENT');
  financeToken = await login(FINANCE_PHONE);
  agentToken = await login(AGENT_PHONE);
});

afterAll(async () => {
  await app.close();
});

describe('Finance panel — settlement pages (FINANCE_MANAGER)', () => {
  it('lists settlements (Process Settlements page load)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/finance/settlements?page=1&limit=20',
      headers: { Authorization: `Bearer ${financeToken}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as any;
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.meta).toBeTruthy();
  });

  it('calculates a period (Create Settlement preview)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/settlements/calculate',
      headers: { Authorization: `Bearer ${financeToken}` },
      payload: { merchantId: calcMerchantId, periodStart: PERIOD_START, periodEnd: PERIOD_END },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as any;
    expect(body.success).toBe(true);
    // grossCod 1000 - delivery 100 - codFee 10 - vat 5 = 885
    expect(Number(body.data.netPayable)).toBe(885);
  });

  it('creates via /finance/settlements (panel create button)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/finance/settlements',
      headers: { Authorization: `Bearer ${financeToken}` },
      payload: { merchantId: financeCreateMerchantId, periodStart: PERIOD_START, periodEnd: PERIOD_END },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json() as any;
    expect(Number(body.data.netAmount)).toBe(885);
    expect(Number(body.data.totalCodAmount)).toBe(1000);
    expect(body.data.status).toBe('PENDING');
  });

  it('creates via /settlements with legacy extra fields (old panel body)', async () => {
    // The pre-fix panel sent the full calculate result back in the create
    // body — extra fields must be ignored (server recomputes), not rejected.
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/settlements',
      headers: { Authorization: `Bearer ${financeToken}` },
      payload: {
        merchantId: extrasCreateMerchantId,
        periodStart: PERIOD_START,
        periodEnd: PERIOD_END,
        netAmount: 999999,
        totalParcels: 50,
        totalCodAmount: 999999,
        parcels: [],
      },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json() as any;
    // Server-recomputed — client amounts are ignored entirely.
    expect(Number(body.data.netAmount)).toBe(885);
    expect(Number(body.data.totalParcels)).toBe(1);
  });

  it('processes a settlement one-shot via the finance module (panel Process button)', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/finance/settlements',
      headers: { Authorization: `Bearer ${financeToken}` },
      payload: { merchantId: chainMerchantId, periodStart: PERIOD_START, periodEnd: PERIOD_END },
    });
    expect(created.statusCode).toBe(201);
    const settlementId = (created.json() as any).data.id;

    const approve = await app.inject({
      method: 'POST',
      url: `/api/v1/finance/settlements/${settlementId}/approve`,
      headers: { Authorization: `Bearer ${financeToken}` },
    });
    expect(approve.statusCode).toBe(200);
    expect((approve.json() as any).data.status).toBe('APPROVED');

    // The finance module's process is one-shot: it claims the settlement
    // (APPROVED → PROCESSING) and pays it out (→ COMPLETED, wallet credited)
    // in a single request, reusing the settlement module lifecycle.
    const process = await app.inject({
      method: 'POST',
      url: `/api/v1/finance/settlements/${settlementId}/process`,
      headers: { Authorization: `Bearer ${financeToken}` },
      payload: { paymentMethod: 'BANK_TRANSFER', paymentReference: 'TRX-PANEL-1' },
    });
    expect(process.statusCode).toBe(200);
    expect((process.json() as any).data.status).toBe('COMPLETED');

    // The payable landed in the merchant wallet exactly once.
    const wallet = await MerchantWallet.findOne({ merchantId: chainMerchantId }).lean() as any;
    expect(Number(wallet.balance)).toBe(885);
    expect(Number(wallet.pendingBalance)).toBe(0);
  });

  it('supports the two-step settlement module flow (process → pay)', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/finance/settlements',
      headers: { Authorization: `Bearer ${financeToken}` },
      payload: { merchantId: chain2MerchantId, periodStart: PERIOD_START, periodEnd: PERIOD_END },
    });
    expect(created.statusCode).toBe(201);
    const settlementId = (created.json() as any).data.id;

    const approve = await app.inject({
      method: 'POST',
      url: `/api/v1/finance/settlements/${settlementId}/approve`,
      headers: { Authorization: `Bearer ${financeToken}` },
    });
    expect(approve.statusCode).toBe(200);

    const process = await app.inject({
      method: 'POST',
      url: `/api/v1/settlements/${settlementId}/process`,
      headers: { Authorization: `Bearer ${financeToken}` },
    });
    expect(process.statusCode).toBe(200);
    expect((process.json() as any).data.status).toBe('PROCESSING');

    const pay = await app.inject({
      method: 'POST',
      url: `/api/v1/settlements/${settlementId}/pay`,
      headers: { Authorization: `Bearer ${financeToken}` },
      payload: { paymentMethod: 'BANK_TRANSFER', paymentReference: 'TRX-PANEL-2' },
    });
    expect(pay.statusCode).toBe(200);
    expect((pay.json() as any).data.status).toBe('COMPLETED');
    expect((pay.json() as any).data.paymentReference).toBe('TRX-PANEL-2');

    const wallet = await MerchantWallet.findOne({ merchantId: chain2MerchantId }).lean() as any;
    expect(Number(wallet.balance)).toBe(885);
  });
});

describe('Finance panel — FINANCE_AGENT role boundaries', () => {
  it('lets agents view + calculate but not create (finance route)', async () => {
    const list = await app.inject({
      method: 'GET',
      url: '/api/v1/finance/settlements',
      headers: { Authorization: `Bearer ${agentToken}` },
    });
    expect(list.statusCode).toBe(200);

    const calc = await app.inject({
      method: 'POST',
      url: '/api/v1/settlements/calculate',
      headers: { Authorization: `Bearer ${agentToken}` },
      payload: { merchantId: calcMerchantId, periodStart: PERIOD_START, periodEnd: PERIOD_END },
    });
    expect(calc.statusCode).toBe(200);

    const create = await app.inject({
      method: 'POST',
      url: '/api/v1/finance/settlements',
      headers: { Authorization: `Bearer ${agentToken}` },
      payload: { merchantId: calcMerchantId, periodStart: PERIOD_START, periodEnd: PERIOD_END },
    });
    expect(create.statusCode).toBe(403);
  });
});
