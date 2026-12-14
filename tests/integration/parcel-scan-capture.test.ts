/**
 * Automatic parcel scan photos: the hub camera saves a photo the moment a
 * parcel code is decoded. These tests cover the HTTP contract the hub panel
 * relies on: idempotent saves per scan event, the one-photo-per-parcel-per-hub
 * cooldown, hub scope and parcel location checks, and role gates.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../../src/index.js';
import { User, Parcel, ParcelScanCapture } from '@dbmodels/models/index.js';
import { hashPassword } from '../../src/core/security/encryption.js';

let app: Awaited<ReturnType<typeof buildApp>>;
let adminToken: string;
let customerToken: string;
let hubId: string;
let otherHubId: string;
let parcelId: string;
let parcelTracking: string;
let secondParcelId: string;
let savedEventId: string;

const ADMIN_PHONE = '+8801999600001';
const CUSTOMER_PHONE = '+8801999600002';
const TRACK = `CCCAP${Date.now().toString(36).toUpperCase()}`;
const TRACK2 = `CCCAP2${Date.now().toString(36).toUpperCase()}`;

const photo = `data:image/jpeg;base64,${Buffer.from('jpeg-bytes-for-scan-capture-test').toString('base64')}`;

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
  const res = await app.inject({ method: 'POST', url: '/api/v1/auth/login', body: { phone, password: 'password123' } });
  expect(res.statusCode).toBe(200);
  return (res.json() as any).data.accessToken;
}

async function createHub(code: string): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/hubs',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {
      name: `Capture Hub ${code}`, code, type: 'REGIONAL_HUB', address: 'Airport Road', city: 'Dhaka',
      district: 'Dhaka', division: 'Dhaka', postalCode: '1200', phone: '+8801711000100',
      email: `${code.toLowerCase()}@local.test`, capacity: 100, isActive: true,
    },
  });
  expect(res.statusCode).toBe(201);
  return (res.json() as any).data.id;
}

async function seedParcel(tracking: string, currentHubId: string): Promise<string> {
  const id = crypto.randomUUID();
  await Parcel.create({
    _id: id,
    trackingNumber: tracking,
    merchantId: crypto.randomUUID(),
    status: 'SORTED',
    currentHubId,
    senderName: 'Capture Merchant',
    senderPhone: '+8801999600003',
    senderAddress: 'Dhaka',
    recipientName: 'Customer',
    recipientPhone: '+8801711111111',
    recipientAddress: 'House 1, Dhaka',
    recipientCity: 'Dhaka',
    recipientDistrict: 'Dhaka',
    recipientDivision: 'Dhaka',
    weight: 1,
    codAmount: 0,
    codStatus: 'NONE',
    paymentStatus: 'UNPAID',
    deliveryCharge: 100,
  });
  return id;
}

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
  await createUser(ADMIN_PHONE, 'ADMIN');
  await createUser(CUSTOMER_PHONE, 'CUSTOMER');
  adminToken = await login(ADMIN_PHONE);
  customerToken = await login(CUSTOMER_PHONE);
  hubId = await createHub(`CAP${Date.now().toString(36).slice(-4).toUpperCase()}`);
  otherHubId = await createHub(`OTH${Date.now().toString(36).slice(-4).toUpperCase()}`);
  parcelId = await seedParcel(TRACK, hubId);
  parcelTracking = TRACK;
  secondParcelId = await seedParcel(TRACK2, otherHubId);
});

afterAll(async () => {
  await app.close();
});

const eventId = (tag: string) => `evt-${tag}-${crypto.randomUUID()}`;

describe('POST /hubs/:id/scan-captures', () => {
  it('saves the captured photo against the parcel, hub and scanning user', async () => {
    savedEventId = eventId('first');
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/hubs/${hubId}/scan-captures`,
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { scanEventId: savedEventId, photo, parcelId, trackingNumber: parcelTracking, latitude: 23.8, longitude: 90.4 },
    });
    expect(res.statusCode).toBe(201);
    const capture = (res.json() as any).data;
    expect(capture.parcelId).toBe(parcelId);
    expect(capture.trackingNumber).toBe(parcelTracking);
    expect(capture.hubId).toBe(hubId);
    expect(capture.scanEventId).toBe(savedEventId);
    expect(capture.scannedBy).toBeTruthy();
    expect(capture.scannedAt).toBeTruthy();
    expect(capture.duplicate).toBe(false);
    expect(capture.photoUrl.startsWith('data:image/jpeg;base64,')).toBe(true);
  });

  it('returns the stored capture for a retried scan event instead of creating another', async () => {
    const res = await app.inject({
      method: 'POST', url: `/api/v1/hubs/${hubId}/scan-captures`,
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { scanEventId: savedEventId, photo, parcelId },
    });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.duplicate).toBe(true);
    expect(await ParcelScanCapture.countDocuments({ scanEventId: savedEventId })).toBe(1);
  });

  it('blocks a second photo of the same parcel at the same hub within the cooldown', async () => {
    const res = await app.inject({
      method: 'POST', url: `/api/v1/hubs/${hubId}/scan-captures`,
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { scanEventId: eventId('again'), photo, parcelId },
    });
    expect(res.statusCode).toBe(409);
    expect((res.json() as any).message).toMatch(/already photographed/i);
  });

  it('rejects a parcel that is not at this hub', async () => {
    const res = await app.inject({
      method: 'POST', url: `/api/v1/hubs/${hubId}/scan-captures`,
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { scanEventId: eventId('wrong-hub'), photo, parcelId: secondParcelId },
    });
    expect(res.statusCode).toBe(400);
    expect((res.json() as any).message).toMatch(/not at this hub/i);
    expect(await ParcelScanCapture.countDocuments({ parcelId: secondParcelId })).toBe(0);
  });

  it('rejects a payload that is not an image data URL', async () => {
    const res = await app.inject({
      method: 'POST', url: `/api/v1/hubs/${hubId}/scan-captures`,
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { scanEventId: eventId('bad-photo'), photo: 'data:text/plain;base64,aGVsbG8=', parcelId: secondParcelId },
    });
    expect(res.statusCode).toBe(400);
  });

  it('denies customers', async () => {
    const res = await app.inject({
      method: 'POST', url: `/api/v1/hubs/${hubId}/scan-captures`,
      headers: { Authorization: `Bearer ${customerToken}` },
      body: { scanEventId: eventId('customer'), photo, parcelId },
    });
    expect(res.statusCode).toBe(403);
  });
});

describe('scan photo lookups', () => {
  it('lists the latest capture per requested parcel at the hub', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/hubs/${hubId}/scan-captures?parcelIds=${parcelId}`,
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(res.statusCode).toBe(200);
    const rows = (res.json() as any).data as any[];
    expect(rows.length).toBeGreaterThanOrEqual(1);
    expect(rows.every((r) => r.parcelId === parcelId)).toBe(true);
  });

  it('returns scan photos on the parcel for staff', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/parcels/${parcelId}/scan-captures`,
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(res.statusCode).toBe(200);
    const rows = (res.json() as any).data as any[];
    expect(rows.length).toBeGreaterThanOrEqual(1);
    expect(rows[0].trackingNumber).toBe(parcelTracking);
  });

  it('hides parcel scan photos from customers', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/parcels/${parcelId}/scan-captures`,
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    expect(res.statusCode).toBe(403);
  });
});
