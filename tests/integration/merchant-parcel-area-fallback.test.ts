/**
 * Regression test for merchant parcel creation when the configured address
 * hierarchy is only partially seeded.
 *
 * Production currently has areas/thanas/upazilas but the districts and
 * divisions collections were reseeded with a new id set, so every upazila
 * points at a district id that no longer exists. Before the fix the address
 * index silently dropped every area (so the manual picker was empty and
 * booking threw "Area not found") and the parcel service overwrote the
 * merchant-entered district/division names with `undefined`, failing the
 * required parcel fields.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../../src/index.js';
import { User, Merchant, MerchantStore, MerchantWallet } from '@dbmodels/models/index.js';
import { Upazila, Thana, Area } from '@dbmodels/models/address.js';
import { hashPassword } from '../../src/core/security/encryption.js';

let app: Awaited<ReturnType<typeof buildApp>>;
let token: string;
let areaId: string;
let thanaId: string;
let upazilaId: string;
let walletMerchantId: string;

const PHONE = '+8801999000222';

beforeAll(async () => {
  app = await buildApp();
  await app.ready();

  const passwordHash = await hashPassword('password123');
  const merchantId = crypto.randomUUID();

  await Merchant.create({
    _id: merchantId,
    companyName: 'Fallback Merchant',
    tradeName: 'Fallback',
    registrationNumber: 'FALLBACK-001',
    phone: PHONE,
    address: 'Banani',
    city: 'Dhaka',
    district: 'Dhaka',
    division: 'Dhaka',
    verificationStatus: 'VERIFIED',
    isActive: true,
  });

  await User.create({
    _id: crypto.randomUUID(),
    phone: PHONE,
    passwordHash,
    fullName: 'Fallback Merchant User',
    role: 'MERCHANT',
    merchantId,
    isActive: true,
    isVerified: true,
  });

  // Deliberately no District/Division rows: the upazila references an id that
  // does not exist, exactly like the production database.
  const upazila = await Upazila.create({
    districtId: crypto.randomUUID(),
    name: 'Gulshan',
    nameBn: 'গুলশান',
    code: 'FB-U',
  });
  const thana = await Thana.create({
    upazilaId: upazila._id,
    name: 'Gulshan',
    nameBn: 'গুলশান',
    code: 'FB-T',
  });
  const area = await Area.create({
    thanaId: thana._id,
    name: 'Banani',
    nameBn: 'বনানী',
    code: 'FB-A',
    postalCodes: ['1213'],
    isActive: true,
  });

  areaId = String(area._id);
  thanaId = String(thana._id);
  upazilaId = String(upazila._id);

  await MerchantStore.create({
    merchantId,
    name: 'Fallback Store',
    contactName: 'Fallback',
    phone: PHONE,
    address: 'House 1, Road 1, Banani',
    city: 'Dhaka',
    district: 'Dhaka',
    division: 'Dhaka',
    postalCode: '1213',
    isDefault: true,
    isActive: true,
  });

  // Wallet-first booking policy: the delivery charge is debited from the
  // merchant wallet at booking time, so the merchant needs a funded wallet.
  await MerchantWallet.create({ merchantId, balance: 1000 });
  walletMerchantId = merchantId;

  const login = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    body: { phone: PHONE, password: 'password123' },
  });
  token = login.json().data.accessToken;
});

afterAll(async () => {
  await app.close();
});

describe('parcel booking with an incomplete address hierarchy', () => {
  it('keeps areas available in the picker', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/address/areas?search=banani&isActive=true&deliveryAvailable=true&limit=10',
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data.length).toBeGreaterThan(0);
    expect(body.data[0].areaId).toBe(areaId);
  });

  it('creates the parcel and keeps the supplied district/division names', async () => {
    const stores = await app.inject({
      method: 'GET',
      url: '/api/v1/merchants/me/stores',
      headers: { Authorization: `Bearer ${token}` },
    });
    const store = stores.json().data[0];

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/parcels',
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        storeId: store.id,
        senderName: store.contactName,
        senderPhone: store.phone,
        senderAddress: store.address,
        recipientName: 'Test Recipient',
        recipientPhone: '01712345678',
        recipientAddress: 'House 5, Road 2, Banani, Dhaka 1213',
        recipientCity: 'Gulshan',
        // What the portal sends when the hierarchy has no district/division rows.
        recipientDistrict: 'Gulshan',
        recipientDivision: 'Gulshan',
        recipientPostalCode: '1213',
        recipientAreaId: areaId,
        recipientThanaId: thanaId,
        recipientUpazilaId: upazilaId,
        recipientThana: 'Gulshan',
        recipientUpazila: 'Gulshan',
        recipientArea: 'Banani',
        packageType: 'SMALL_BOX',
        weight: 0.5,
        codAmount: 0,
        priority: 'STANDARD',
        paymentMethod: 'COD',
        deliveryNote: '',
      },
    });

    expect(res.statusCode).toBe(201);
    const parcel = res.json().data;
    expect(parcel.recipientAreaId).toBe(areaId);
    expect(parcel.recipientDistrict).toBeTruthy();
    expect(parcel.recipientDivision).toBeTruthy();
    expect(parcel.status).toBe('PICKUP_REQUESTED');

    // Explicit COD choice is respected: the booking is postpaid (charges are
    // netted from the collected COD at settlement) and the merchant wallet
    // is never touched at booking time.
    expect(parcel.paymentMethod).toBe('COD');
    expect(parcel.paymentStatus).toBe('UNPAID');
    expect(Number(parcel.totalCharge)).toBeGreaterThan(0);

    const wallet = await MerchantWallet.findOne({ merchantId: walletMerchantId }).lean() as any;
    expect(Number(wallet.balance)).toBe(1000);
    expect(Number(wallet.totalCharges)).toBe(0);
  });
});
