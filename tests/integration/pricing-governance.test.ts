/**
 * Pricing governance integration.
 *
 * Covers the commercial controls around the merchant price list:
 *   a finance manager creates a promotion → a merchant quote and booking apply
 *   the discount and consume one use → a finance agent proposes a new price
 *   list → a finance manager approves it → versions can be restored.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../../src/index.js';
import {
  Merchant,
  MerchantPricing,
  Parcel,
  Promotion,
  PromotionRedemption,
  PricingVersion,
  PricingChangeRequest,
  User,
} from '@dbmodels/models/index.js';
import { hashPassword } from '../../src/core/security/encryption.js';

let app: Awaited<ReturnType<typeof buildApp>>;
let adminToken: string;
let financeToken: string;
let agentToken: string;
let supportToken: string;
let merchantToken: string;
let merchantId: string;
let promotionId: string;
let originalVersionId: string;

const MERCHANT_PHONE = '+8801700000301';
const ADMIN_PHONE = '+8801700000302';
const FINANCE_PHONE = '+8801700000303';
const AGENT_PHONE = '+8801700000304';
const SUPPORT_PHONE = '+8801700000305';

const BOOKING_BODY = {
  senderName: 'Promo Merchant',
  senderPhone: MERCHANT_PHONE,
  senderAddress: 'House 11, Road 7, Gulshan, Dhaka',
  recipientName: 'Jane Doe',
  recipientPhone: '+8801700000101',
  recipientAddress: 'House 21, Road 4, Motijheel, Dhaka',
  recipientCity: 'Dhaka',
  recipientDistrict: 'Dhaka',
  recipientDivision: 'Dhaka',
  recipientPostalCode: '1000',
  weight: 1,
  packageType: 'SMALL_BOX',
  contents: 'Promotion booking test',
  codAmount: 200,
  priority: 'STANDARD',
  paymentMethod: 'COD',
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
  await createUser(ADMIN_PHONE, 'ADMIN');
  await createUser(FINANCE_PHONE, 'FINANCE_MANAGER');
  await createUser(AGENT_PHONE, 'FINANCE_AGENT');
  await createUser(SUPPORT_PHONE, 'SUPPORT_AGENT');

  await Merchant.create({
    _id: merchantId,
    companyName: 'Governance Test Merchant',
    tradeName: 'GovTest',
    registrationNumber: 'GT-001',
    phone: MERCHANT_PHONE,
    address: 'Gulshan',
    city: 'Dhaka',
    district: 'Dhaka',
    division: 'Dhaka',
    verificationStatus: 'VERIFIED',
    isActive: true,
  });

  adminToken = await login(ADMIN_PHONE);
  financeToken = await login(FINANCE_PHONE);
  agentToken = await login(AGENT_PHONE);
  supportToken = await login(SUPPORT_PHONE);
  merchantToken = await login(MERCHANT_PHONE);
});

afterAll(async () => {
  await app.close();
});

describe('pricing governance', () => {
  it('creates and validates a promotion; read-only roles cannot manage it', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing-governance/promotions',
      headers: auth(financeToken),
      payload: {
        code: 'save20',
        name: 'Save 20 on delivery',
        type: 'PERCENTAGE',
        value: 20,
        appliesTo: 'DELIVERY_CHARGE',
        audience: 'ALL',
        maxDiscount: 30,
        perMerchantLimit: 1,
        status: 'ACTIVE',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const promotion = (createRes.json() as any).data;
    promotionId = promotion.id;
    expect(promotion.code).toBe('SAVE20');
    expect(promotion.status).toBe('ACTIVE');

    const supportCreate = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing-governance/promotions',
      headers: auth(supportToken),
      payload: { code: 'NOPE1', name: 'No', type: 'FIXED', value: 10, status: 'ACTIVE' },
    });
    expect(supportCreate.statusCode).toBe(403);

    const validateRes = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing-governance/promotions/validate',
      headers: auth(merchantToken),
      payload: { code: 'SAVE20', audience: 'MERCHANT', merchantId, deliveryCharge: 100, codFee: 10 },
    });
    expect(validateRes.statusCode).toBe(200);
    const evaluation = (validateRes.json() as any).data;
    expect(evaluation.valid).toBe(true);
    expect(evaluation.discountAmount).toBe(20);

    const missing = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing-governance/promotions/validate',
      headers: auth(merchantToken),
      payload: { code: 'MISSING', deliveryCharge: 100 },
    });
    expect((missing.json() as any).data.valid).toBe(false);

    // Validating does not consume a use.
    const stored = await Promotion.findById(promotionId).lean();
    expect(stored!.usageCount).toBe(0);
  });

  it('records a version when an admin writes the manual price list', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: `/api/v1/merchants/${merchantId}/pricing`,
      headers: auth(adminToken),
      payload: [
        { zoneType: 'IN_CITY', weightMin: 0, weightMax: 2, basePrice: 100, codFeePct: 1, priority: 1 },
      ],
    });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data).toHaveLength(1);

    const versionsRes = await app.inject({
      method: 'GET',
      url: `/api/v1/pricing-governance/merchants/${merchantId}/pricing/versions`,
      headers: auth(financeToken),
    });
    expect(versionsRes.statusCode).toBe(200);
    const versions = (versionsRes.json() as any);
    expect(versions.data).toHaveLength(1);
    expect(versions.meta.total).toBe(1);
    expect(versions.data[0].source).toBe('MANUAL');
    originalVersionId = versions.data[0].id;
  });

  it('applies the promotion to a quote and a booking, then enforces the limit', async () => {
    const quoteRes = await app.inject({
      method: 'GET',
      url: `/api/v1/merchants/${merchantId}/pricing/quote?weight=1&codAmount=200&promotionCode=SAVE20`,
      headers: auth(merchantToken),
    });
    expect(quoteRes.statusCode).toBe(200);
    const quote = (quoteRes.json() as any).data;
    expect(quote.discountAmount).toBe(20);
    expect(quote.promotion.code).toBe('SAVE20');

    const bookingRes = await app.inject({
      method: 'POST',
      url: '/api/v1/parcels',
      headers: auth(merchantToken),
      payload: { ...BOOKING_BODY, promotionCode: 'SAVE20' },
    });
    expect(bookingRes.statusCode).toBe(201);
    const parcelId = (bookingRes.json() as any).data.id;
    const parcel = await Parcel.findById(parcelId).lean();
    expect(parcel).toBeTruthy();
    expect(parcel!.promotionCode).toBe('SAVE20');
    expect(parcel!.discountAmount).toBe(20);
    // 100 - 20 delivery + 2 COD fee + 5% VAT on 82 = 86.1
    expect(parcel!.totalCharge).toBe(86.1);

    const redeemed = await Promotion.findById(promotionId).lean();
    expect(redeemed!.usageCount).toBe(1);
    const redemptions = await PromotionRedemption.find({ promotionId }).lean();
    expect(redemptions).toHaveLength(1);
    expect(redemptions[0].parcelId).toBe(parcelId);

    const second = await app.inject({
      method: 'POST',
      url: '/api/v1/parcels',
      headers: auth(merchantToken),
      payload: { ...BOOKING_BODY, promotionCode: 'SAVE20' },
    });
    expect(second.statusCode).toBe(400);
    expect((second.json() as any).message).toMatch(/already been used/i);
  });

  it('lets a finance agent propose a price list and a manager approve it', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing-governance/pricing-changes',
      headers: auth(agentToken),
      payload: {
        merchantId,
        reason: 'Competitor matched rate for urban deliveries',
        rules: [
          { zoneType: 'IN_CITY', weightMin: 0, weightMax: 2, basePrice: 120, codFeePct: 1, priority: 1 },
        ],
      },
    });
    expect(createRes.statusCode).toBe(201);
    const change = (createRes.json() as any).data;
    expect(change.status).toBe('PENDING');

    const approveRes = await app.inject({
      method: 'POST',
      url: `/api/v1/pricing-governance/pricing-changes/${change.id}/approve`,
      headers: auth(financeToken),
      payload: { reviewNote: 'Approved after margin review' },
    });
    expect(approveRes.statusCode).toBe(200);
    const approved = (approveRes.json() as any).data;
    expect(approved.request.status).toBe('APPROVED');
    expect(approved.request.appliedVersionId).toBeTruthy();

    const pricing = await MerchantPricing.find({ merchantId, isActive: true }).lean();
    expect(pricing).toHaveLength(1);
    expect(pricing[0].basePrice).toBe(120);

    const versions = await PricingVersion.find({ merchantId }).sort({ version: 1 }).lean();
    expect(versions).toHaveLength(2);
    expect(versions[1].source).toBe('APPROVAL');
    expect(versions[1].rules[0].basePrice).toBe(120);
  });

  it('blocks self-approval and allows the requester to withdraw', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing-governance/pricing-changes',
      headers: auth(financeToken),
      payload: {
        merchantId,
        reason: 'Temporary peak-season adjustment',
        rules: [
          { zoneType: 'IN_CITY', weightMin: 0, weightMax: 2, basePrice: 150, codFeePct: 1 },
        ],
      },
    });
    expect(createRes.statusCode).toBe(201);
    const changeId = (createRes.json() as any).data.id;

    const selfApprove = await app.inject({
      method: 'POST',
      url: `/api/v1/pricing-governance/pricing-changes/${changeId}/approve`,
      headers: auth(financeToken),
      payload: { reviewNote: 'self' },
    });
    expect(selfApprove.statusCode).toBe(403);

    const withdraw = await app.inject({
      method: 'POST',
      url: `/api/v1/pricing-governance/pricing-changes/${changeId}/withdraw`,
      headers: auth(financeToken),
      payload: { reviewNote: 'Deferred' },
    });
    expect(withdraw.statusCode).toBe(200);
    expect((withdraw.json() as any).data.status).toBe('WITHDRAWN');

    const stored = await PricingChangeRequest.findById(changeId).lean();
    expect(stored!.status).toBe('WITHDRAWN');
  });

  it('restores a previous price-list version', async () => {
    const restoreRes = await app.inject({
      method: 'POST',
      url: `/api/v1/pricing-governance/pricing-versions/${originalVersionId}/restore`,
      headers: auth(adminToken),
    });
    expect(restoreRes.statusCode).toBe(200);
    const restored = (restoreRes.json() as any).data;
    expect(restored.version.source).toBe('RESTORE');
    expect(restored.rules[0].basePrice).toBe(100);

    const pricing = await MerchantPricing.find({ merchantId, isActive: true }).lean();
    expect(pricing).toHaveLength(1);
    expect(pricing[0].basePrice).toBe(100);

    const versions = await PricingVersion.find({ merchantId }).lean();
    expect(versions.some((version: any) => version.source === 'RESTORE')).toBe(true);
  });
});
