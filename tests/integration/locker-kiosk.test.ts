/**
 * Smart-locker display (kiosk) contract:
 * - admin generates a one-time pairing code + staff PIN
 * - the display exchanges it for a device key (shown once)
 * - customers unlock with the parcel pickup PIN, never with the AWB
 * - staff can drop off a non-COD parcel and see the activity trail
 * - maintenance blocks new drop-offs but never blocks a pickup
 * - admin can revoke a display without touching parcels
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../../src/index.js';
import {
  User,
  Parcel,
  ParcelLocker,
  LockerCompartment,
  LockerAccessLog,
  TrackingEvent,
} from '@dbmodels/models/index.js';
import { hashPassword } from '../../src/core/security/encryption.js';

let app: Awaited<ReturnType<typeof buildApp>>;
let adminToken: string;
let lockerId: string;
let lockerCode: string;
let deviceKey: string;
let staffPin: string;
let pairingCode: string;

const ADMIN_PHONE = '+8801999700001';
const RUN = Date.now().toString(36).toUpperCase();

async function createAdmin() {
  await User.create({
    _id: crypto.randomUUID(),
    phone: ADMIN_PHONE,
    passwordHash: await hashPassword('password123'),
    fullName: 'Locker Admin',
    role: 'ADMIN',
    isActive: true,
    isVerified: true,
    emailVerifiedAt: new Date(),
  });
}

async function login(): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/api/v1/auth/login', body: { phone: ADMIN_PHONE, password: 'password123' } });
  expect(res.statusCode).toBe(200);
  return (res.json() as any).data.accessToken;
}

async function seedParcel(tracking: string, overrides: Record<string, any> = {}): Promise<string> {
  const id = crypto.randomUUID();
  await Parcel.create({
    _id: id,
    trackingNumber: tracking,
    merchantId: crypto.randomUUID(),
    status: 'ARRIVED_DESTINATION_HUB',
    senderName: 'Locker Merchant',
    senderPhone: '+8801999700002',
    senderAddress: 'Dhaka',
    recipientName: 'Locker Customer',
    recipientPhone: '+8801711122233',
    recipientAddress: 'House 1, Road 2',
    recipientCity: 'Dhaka',
    recipientDistrict: 'Dhaka',
    recipientDivision: 'Dhaka',
    weight: 1,
    codAmount: 0,
    codStatus: 'NONE',
    paymentStatus: 'UNPAID',
    deliveryCharge: 100,
    ...overrides,
  });
  return id;
}

async function kiosk(method: 'GET' | 'POST', url: string, body?: any) {
  return app.inject({
    method,
    url: `/api/v1/locker-kiosk${url}`,
    headers: { 'x-locker-key': deviceKey },
    ...(body ? { body } : {}),
  });
}

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
  await createAdmin();
  adminToken = await login();

  lockerCode = `LKR${RUN.slice(-6)}`;
  const createRes = await app.inject({
    method: 'POST',
    url: '/api/v1/lockers',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {
      code: lockerCode,
      name: 'Test Smart Locker',
      address: 'House 1, Road 2, Dhanmondi',
      city: 'Dhaka',
      district: 'Dhaka',
      division: 'Dhaka',
      postalCode: '1205',
      totalSlots: 6,
    },
  });
  expect(createRes.statusCode).toBe(201);
  lockerId = (createRes.json() as any).data.id;
});

afterAll(async () => {
  await app.close();
});

describe('smart locker display pairing', () => {
  it('creates a one-time pairing code and staff PIN for admins', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/lockers/${lockerId}/pairing-code`,
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {},
    });
    expect(res.statusCode).toBe(200);
    const data = (res.json() as any).data;
    pairingCode = data.pairingCode;
    staffPin = data.staffPin;
    expect(data.lockerCode).toBe(lockerCode);
    expect(pairingCode).toMatch(/^\d{6}$/);
    expect(staffPin).toMatch(/^\d{6}$/);
    expect(new Date(data.expiresAt).getTime()).toBeGreaterThan(Date.now());
  });

  it('rejects an invalid pairing code', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/locker-kiosk/pair',
      body: { code: lockerCode, pairingCode: '000000' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('exchanges the pairing code for a device key', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/locker-kiosk/pair',
      body: { code: lockerCode, pairingCode },
    });
    expect(res.statusCode).toBe(200);
    const data = (res.json() as any).data;
    deviceKey = data.deviceKey;
    expect(deviceKey.startsWith('lk_')).toBe(true);
    expect(data.lockerId).toBe(lockerId);
  });

  it('does not allow the same pairing code twice', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/locker-kiosk/pair',
      body: { code: lockerCode, pairingCode },
    });
    expect(res.statusCode).toBe(400);
  });

  it('serves the locker grid only to the paired device', async () => {
    const unauthorized = await app.inject({ method: 'GET', url: '/api/v1/locker-kiosk/me' });
    expect(unauthorized.statusCode).toBe(401);

    const res = await kiosk('GET', '/me');
    expect(res.statusCode).toBe(200);
    const data = (res.json() as any).data;
    expect(data.locker.code).toBe(lockerCode);
    expect(data.compartments).toHaveLength(6);
    expect(data.stats).toEqual({ total: 6, occupied: 0, available: 6 });
  });
});

describe('staff drop-off and customer pickup', () => {
  let parcelId: string;
  let pickupCode: string;

  it('requires the staff PIN to store a parcel', async () => {
    parcelId = await seedParcel(`CCLOCK${RUN}`);
    const res = await kiosk('POST', '/assign', { staffPin: '123456', trackingNumber: `CCLOCK${RUN}` });
    expect(res.statusCode).toBe(401);
    const untouched: any = await Parcel.findById(parcelId).lean();
    expect(untouched.lockerId).toBeFalsy();
    expect(untouched.lockerCode).toBeFalsy();
  });

  it('stores a non-COD parcel and issues a pickup PIN', async () => {
    const res = await kiosk('POST', '/assign', { staffPin, trackingNumber: `CCLOCK${RUN}` });
    expect(res.statusCode).toBe(200);
    const data = (res.json() as any).data;
    pickupCode = data.code;
    expect(data.compartment).toBe('A1');
    expect(pickupCode).toMatch(/^\d{6}$/);

    const parcel: any = await Parcel.findById(parcelId).lean();
    expect(parcel.lockerId).toBe(lockerId);
    expect(parcel.lockerCode).toBe(pickupCode);
    expect(parcel.lockerCompartmentCode).toBe('A1');
    expect(parcel.status).toBe('OUT_FOR_DELIVERY');

    const compartment: any = await LockerCompartment.findOne({ lockerId, code: 'A1' }).lean();
    expect(compartment.status).toBe('OCCUPIED');
    expect(compartment.occupiedBy).toBe(parcelId);

    expect(await TrackingEvent.countDocuments({ parcelId })).toBeGreaterThan(0);

    const info = await kiosk('GET', '/me');
    expect((info.json() as any).data.stats).toEqual({ total: 6, occupied: 1, available: 5 });
  });

  it('rejects a wrong pickup PIN and records the failed attempt', async () => {
    const res = await kiosk('POST', '/unlock', { otp: '000000' });
    expect(res.statusCode).toBe(400);
    expect(await LockerAccessLog.countDocuments({ lockerId, status: 'FAILED' })).toBeGreaterThan(0);
  });

  it('does not unlock with the public tracking number', async () => {
    const res = await kiosk('POST', '/unlock', { otp: `CCLOCK${RUN}` });
    expect(res.statusCode).toBe(400);
  });

  it('unlocks with the pickup PIN and marks the parcel delivered', async () => {
    const res = await kiosk('POST', '/unlock', { otp: pickupCode });
    expect(res.statusCode).toBe(200);
    const data = (res.json() as any).data;
    expect(data.unlocked).toBe(true);
    expect(data.compartment).toBe('A1');
    expect(data.trackingNumber).toBe(`CCLOCK${RUN}`);

    const parcel: any = await Parcel.findById(parcelId).lean();
    expect(parcel.status).toBe('DELIVERED');
    expect(parcel.lockerId).toBeUndefined();
    expect(parcel.lockerCode).toBeUndefined();

    const compartment: any = await LockerCompartment.findOne({ lockerId, code: 'A1' }).lean();
    expect(compartment.status).toBe('AVAILABLE');
    expect(compartment.occupiedBy).toBeUndefined();

    expect(await LockerAccessLog.countDocuments({ lockerId, status: 'SUCCESS' })).toBeGreaterThan(0);
    const delivered = await TrackingEvent.findOne({ parcelId, status: 'DELIVERED' }).lean();
    expect(delivered).toBeTruthy();

    const info = await kiosk('GET', '/me');
    expect((info.json() as any).data.stats).toEqual({ total: 6, occupied: 0, available: 6 });
  });

  it('cannot reuse a used pickup PIN', async () => {
    const res = await kiosk('POST', '/unlock', { otp: pickupCode });
    expect(res.statusCode).toBe(400);
  });

  it('still allows pickup while the locker is under maintenance', async () => {
    const tracking = `CCLOCKM${RUN}`;
    const maintenanceParcelId = await seedParcel(tracking);
    await kiosk('POST', '/maintenance', { staffPin, status: 'MAINTENANCE' });

    const blocked = await kiosk('POST', '/assign', { staffPin, trackingNumber: tracking });
    expect(blocked.statusCode).toBe(400);

    await kiosk('POST', '/maintenance', { staffPin, status: 'AVAILABLE' });
    const stored = await kiosk('POST', '/assign', { staffPin, trackingNumber: tracking });
    expect(stored.statusCode).toBe(200);
    const code = (stored.json() as any).data.code;

    await kiosk('POST', '/maintenance', { staffPin, status: 'MAINTENANCE' });
    const pickup = await kiosk('POST', '/unlock', { otp: code });
    expect(pickup.statusCode).toBe(200);
    expect((await Parcel.findById(maintenanceParcelId).lean() as any).status).toBe('DELIVERED');

    await kiosk('POST', '/maintenance', { staffPin, status: 'AVAILABLE' });
  });
});

describe('locker safety rules', () => {
  it('rejects COD parcels at the display', async () => {
    const tracking = `CCLOCKCOD${RUN}`;
    await seedParcel(tracking, { codAmount: 500, codStatus: 'PENDING' });
    const res = await kiosk('POST', '/assign', { staffPin, trackingNumber: tracking });
    expect(res.statusCode).toBe(400);
    expect(String((res.json() as any).message || '')).toMatch(/COD/i);
  });

  it('shows the staff activity trail only with the staff PIN', async () => {
    const denied = await kiosk('POST', '/access-logs', { staffPin: '000000' });
    expect(denied.statusCode).toBe(401);

    const res = await kiosk('POST', '/access-logs', { staffPin, limit: 20 });
    expect(res.statusCode).toBe(200);
    const logs = (res.json() as any).data.logs;
    expect(Array.isArray(logs)).toBe(true);
    expect(logs.length).toBeGreaterThan(0);
    expect(logs[0]).not.toHaveProperty('otpUsed');
  });

  it('lets an admin revoke the display', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: `/api/v1/lockers/${lockerId}/kiosk`,
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(res.statusCode).toBe(200);

    const me = await kiosk('GET', '/me');
    expect(me.statusCode).toBe(401);

    const locker: any = await ParcelLocker.findById(lockerId).select('+kioskKeyHash +kioskStaffPinHash').lean();
    expect(locker.kioskKeyHash).toBeUndefined();
    expect(locker.kioskStaffPinHash).toBeUndefined();
    expect(locker.kioskKeyIssuedAt).toBeUndefined();
  });
});
