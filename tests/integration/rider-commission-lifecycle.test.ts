/**
 * Rider commission lifecycle integration.
 *
 *   weight-bracket rule created by staff
 *   → parcel booking snapshots the commission (PENDING)
 *   → hub receive locks it (CONFIRMED)
 *   → support fixes/overrides the amount with a reason
 *   → once EARNED (paid out) the override window is closed for good.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../../src/index.js';
import { User, Merchant, MerchantWallet, Parcel } from '@dbmodels/models/index.js';
import { hashPassword } from '../../src/core/security/encryption.js';
import { riderCommissionService } from '../../src/modules/settlement/services/rider-commission.service.js';

let app: Awaited<ReturnType<typeof buildApp>>;
let adminToken: string;
let supportToken: string;
let financeToken: string;
let merchantToken: string;
let merchantId: string;

const ADMIN_PHONE = '+8801999200001';
const SUPPORT_PHONE = '+8801999200002';
const FINANCE_PHONE = '+8801999200003';
const MERCHANT_PHONE = '+8801999200004';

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
  await createUser(ADMIN_PHONE, 'ADMIN');
  await createUser(SUPPORT_PHONE, 'SUPPORT_AGENT');
  await createUser(FINANCE_PHONE, 'FINANCE_MANAGER');
  await createUser(MERCHANT_PHONE, 'MERCHANT', { merchantId });

  await Merchant.create({
    _id: merchantId,
    companyName: 'Commission Merchant',
    tradeName: 'CommissionMerchant',
    registrationNumber: 'CM-001',
    phone: MERCHANT_PHONE,
    address: 'Gulshan',
    city: 'Dhaka',
    district: 'Dhaka',
    division: 'Dhaka',
    verificationStatus: 'VERIFIED',
    isActive: true,
  });
  // Funded wallet for the wallet-first booking policy.
  await MerchantWallet.create({ merchantId, balance: 10000 });

  adminToken = await login(ADMIN_PHONE);
  supportToken = await login(SUPPORT_PHONE);
  financeToken = await login(FINANCE_PHONE);
  merchantToken = await login(MERCHANT_PHONE);
});

afterAll(async () => {
  await app.close();
});

async function bookParcel(weight = 2): Promise<any> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/parcels',
    headers: { Authorization: `Bearer ${merchantToken}` },
    payload: {
      senderName: 'Commission Merchant',
      senderPhone: MERCHANT_PHONE,
      senderAddress: 'House 10, Gulshan, Dhaka',
      recipientName: 'John Doe',
      recipientPhone: '+8801700000100',
      recipientAddress: 'House 20, Motijheel, Dhaka',
      recipientCity: 'Dhaka',
      recipientDistrict: 'Dhaka',
      recipientDivision: 'Dhaka',
      recipientPostalCode: '1000',
      weight,
      packageType: 'SMALL_BOX',
      contents: 'Commission test parcel',
      codAmount: 500,
      priority: 'STANDARD',
    },
  });
  expect(res.statusCode).toBe(201);
  return (res.json() as any).data;
}

describe('rider commission lifecycle', () => {
  it('lets staff create weight-bracket rules', async () => {
    const pickup = await app.inject({
      method: 'POST',
      url: '/api/v1/finance/rider-commission/rules',
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: { name: 'Pickup 0-3 kg', taskType: 'PICKUP', weightMin: 0, weightMax: 3, baseAmount: 15 },
    });
    expect(pickup.statusCode).toBe(201);

    const delivery = await app.inject({
      method: 'POST',
      url: '/api/v1/finance/rider-commission/rules',
      headers: { Authorization: `Bearer ${supportToken}` },
      payload: {
        name: 'Delivery 0-3 kg', taskType: 'DELIVERY', weightMin: 0, weightMax: 3,
        baseAmount: 30, codCommissionPct: 1,
      },
    });
    // Support AGENTS can fix per-parcel commissions but not create rules.
    expect(delivery.statusCode).toBe(403);

    const deliveryOk = await app.inject({
      method: 'POST',
      url: '/api/v1/finance/rider-commission/rules',
      headers: { Authorization: `Bearer ${financeToken}` },
      payload: {
        name: 'Delivery 0-3 kg', taskType: 'DELIVERY', weightMin: 0, weightMax: 3,
        baseAmount: 30, codCommissionPct: 1,
      },
    });
    expect(deliveryOk.statusCode).toBe(201);

    // Overlapping brackets are rejected so the snapshot is deterministic.
    const overlap = await app.inject({
      method: 'POST',
      url: '/api/v1/finance/rider-commission/rules',
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: { name: 'Delivery 1-2 kg', taskType: 'DELIVERY', weightMin: 1, weightMax: 2, baseAmount: 33 },
    });
    expect(overlap.statusCode).toBe(400);
    expect(String((overlap.json() as any).message)).toContain('already covers this weight range');
  });

  it('snapshots the commission at booking time by parcel weight', async () => {
    const parcel = await bookParcel(2);

    expect(Number(parcel.riderPickupCommission)).toBe(15);
    expect(Number(parcel.riderDeliveryCommission)).toBe(30);
    expect(Number(parcel.riderCodCommissionPct)).toBe(1);
    expect(parcel.riderCommissionStatus).toBe('PENDING');
  });

  it('locks the commission when the parcel is received at a hub', async () => {
    const parcel = await bookParcel(2);
    const before = await Parcel.findById(parcel.id).lean() as any;
    expect(before.riderCommissionStatus).toBe('PENDING');

    await riderCommissionService.confirmManyOnHubReceive([String(parcel.id)]);

    const after = await Parcel.findById(parcel.id).lean() as any;
    expect(after.riderCommissionStatus).toBe('CONFIRMED');

    // Idempotent: a second hub scan of the same parcel is a no-op.
    await riderCommissionService.confirmManyOnHubReceive([String(parcel.id)]);
    const still = await Parcel.findById(parcel.id).lean() as any;
    expect(still.riderCommissionStatus).toBe('CONFIRMED');
  });

  it('lets admin / super admin / support fix the commission with a reason', async () => {
    const parcel = await bookParcel(2);

    // The parcel can be looked up by tracking number too.
    const view = await app.inject({
      method: 'GET',
      url: `/api/v1/finance/rider-commission/parcels/${parcel.trackingNumber}`,
      headers: { Authorization: `Bearer ${supportToken}` },
    });
    expect(view.statusCode).toBe(200);
    expect(Number((view.json() as any).data.deliveryCommission)).toBe(30);

    const override = await app.inject({
      method: 'PUT',
      url: `/api/v1/finance/rider-commission/parcels/${parcel.id}`,
      headers: { Authorization: `Bearer ${supportToken}` },
      payload: { amount: 45, reason: 'Very heavy parcel, rider negotiated a higher rate' },
    });
    expect(override.statusCode).toBe(200);
    const body = (override.json() as any).data;
    expect(body.amount).toBe(45);
    expect(body.previousAmount).toBe(30);
    expect(body.commissionStatus).toBe('CONFIRMED');

    // The fixed amount now lives on the parcel.
    const parcelDoc = await Parcel.findById(parcel.id).lean() as any;
    expect(Number(parcelDoc.riderDeliveryCommission)).toBe(45);
    expect(parcelDoc.riderCommissionOverride.reason).toContain('negotiated');
  });

  it('blocks the override once the commission is paid out (EARNED)', async () => {
    const parcel = await bookParcel(2);
    await riderCommissionService.confirmManyOnHubReceive([String(parcel.id)]);
    await Parcel.findByIdAndUpdate(parcel.id, { $set: { riderCommissionStatus: 'EARNED' } });

    const override = await app.inject({
      method: 'PUT',
      url: `/api/v1/finance/rider-commission/parcels/${parcel.id}`,
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: { amount: 99, reason: 'attempt after payout' },
    });
    expect(override.statusCode).toBe(400);
    expect(String((override.json() as any).message)).toContain('already paid');
  });
});
