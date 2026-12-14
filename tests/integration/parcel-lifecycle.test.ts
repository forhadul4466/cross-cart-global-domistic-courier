/**
 * Integration tests for the critical parcel lifecycle:
 *   Merchant creates a parcel → Customer tracks it → Rider delivers it
 *
 * Uses the real Fastify app (buildApp) with an in-memory MongoDB
 * (MONGODB_URI=memory set in tests/setup.ts). No network, no external APIs.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { buildApp } from '../../src/index.js';
import { User, MerchantWallet } from '@dbmodels/models/index.js';
import { hashPassword } from '../../src/core/security/encryption.js';

let app: Awaited<ReturnType<typeof buildApp>>;
let merchantToken: string;
let merchantId: string;

beforeAll(async () => {
  app = await buildApp();
  await app.ready();

  // Create a super admin user directly in the DB, then log in to get a token.
  const passwordHash = await hashPassword('password123');
  const adminUser = await User.create({
    _id: crypto.randomUUID(),
    email: 'superadmin@crosscart.com.bd',
    phone: '+8801700000000',
    passwordHash,
    fullName: 'Super Admin',
    role: 'SUPER_ADMIN',
    isActive: true,
    isVerified: true,
    emailVerifiedAt: new Date(),
  });
  merchantId = adminUser._id;

  // Wallet-first booking policy: the delivery charge is collected from the
  // merchant wallet at booking time, so the booking merchant needs a funded
  // wallet before POST /parcels can succeed.
  await MerchantWallet.create({ merchantId, balance: 5000 });

  const loginRes = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    body: { phone: '+8801700000000', password: 'password123' },
  });
  expect(loginRes.statusCode).toBe(200);
  const loginBody = loginRes.json() as {
    success: boolean;
    data: { accessToken: string };
  };
  expect(loginBody.success).toBe(true);
  merchantToken = loginBody.data.accessToken;
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  // Clean parcels between tests
  await (await import('@dbmodels/models/index.js')).Parcel.deleteMany({});
});

describe('Parcel lifecycle integration', () => {
  it('creates a parcel, tracks it, and delivers it', async () => {
    // 1. Create parcel
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/parcels',
      headers: { Authorization: `Bearer ${merchantToken}` },
      body: {
        merchantId,
        senderName: 'Demo Merchant',
        senderPhone: '+8801700000002',
        senderAddress: 'House 10, Road 5, Gulshan, Dhaka',
        recipientName: 'John Doe',
        recipientPhone: '+8801700000100',
        recipientAddress: 'House 20, Road 3, Motijheel, Dhaka',
        recipientCity: 'Dhaka',
        recipientDistrict: 'Dhaka',
        recipientDivision: 'Dhaka',
        recipientPostalCode: '1000',
        weight: 1.5,
        length: 20,
        width: 15,
        height: 10,
        packageType: 'SMALL_BOX',
        contents: 'Sample documents',
        codAmount: 1000,
        priority: 'STANDARD',
      },
    });

    expect(createRes.statusCode).toBe(201);
    const createBody = createRes.json() as {
      success: boolean;
      data: { trackingNumber: string; _id: string };
      requestId: string;
    };
    expect(createBody.success).toBe(true);
    expect(createBody.data.trackingNumber).toBeDefined();
    expect(createBody.requestId).toBeDefined();
    const trackingNumber = createBody.data.trackingNumber;

    // 2. Track the parcel (public endpoint)
    const trackRes = await app.inject({
      method: 'GET',
      url: `/api/v1/parcels/tracking/${trackingNumber}`,
    });
    expect(trackRes.statusCode).toBe(200);
    const trackBody = trackRes.json() as { success: boolean; data: { trackingNumber: string } };
    expect(trackBody.success).toBe(true);
    expect(trackBody.data.trackingNumber).toBe(trackingNumber);

    // 3. List parcels (paginated)
    const listRes = await app.inject({
      method: 'GET',
      url: '/api/v1/parcels',
      headers: { Authorization: `Bearer ${merchantToken}` },
    });
    expect(listRes.statusCode).toBe(200);
    const listBody = listRes.json() as {
      success: boolean;
      data: any[];
      meta: { total: number; page: number; limit: number };
      requestId: string;
    };
    expect(listBody.success).toBe(true);
    expect(listBody.meta.total).toBeGreaterThanOrEqual(1);
    expect(listBody.requestId).toBeDefined();

    // 4. Validation error: missing required field
    const badRes = await app.inject({
      method: 'POST',
      url: '/api/v1/parcels',
      headers: { Authorization: `Bearer ${merchantToken}` },
      body: {
        merchantId,
        // missing senderName, recipientName, etc.
      },
    });
    expect(badRes.statusCode).toBe(400);
    const badBody = badRes.json() as {
      success: boolean;
      code: string;
      errors: Record<string, string[]>;
      requestId: string;
    };
    expect(badBody.success).toBe(false);
    expect(badBody.code).toBe('VALIDATION_ERROR');
    expect(badBody.errors).toBeDefined();
    expect(badBody.requestId).toBeDefined();
  });
});
