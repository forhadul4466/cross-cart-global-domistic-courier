/**
 * Individual locker compartment setup:
 * - admin and support can set A1, A10, ... sizes
 * - admin and support can update locker details/status
 * - occupied compartments cannot be deactivated
 * - availableSlots follows active, free compartments
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../../src/index.js';
import {
  User,
  ParcelLocker,
  LockerCompartment,
} from '@dbmodels/models/index.js';
import { hashPassword } from '../../src/core/security/encryption.js';

let app: Awaited<ReturnType<typeof buildApp>>;
let adminToken: string;
let supportToken: string;
let agentToken: string;
let lockerId: string;

const ADMIN_PHONE = '+8801999820001';
const SUPPORT_PHONE = '+8801999820002';
const AGENT_PHONE = '+8801999820003';
const RUN = Date.now().toString(36).toUpperCase();

async function createUser(phone: string, role: string, fullName: string) {
  await User.create({
    _id: crypto.randomUUID(),
    phone,
    passwordHash: await hashPassword('password123'),
    fullName,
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

async function createLocker(): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/lockers',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {
      code: `LSET${RUN.slice(-5)}`,
      name: 'Compartment Setup Locker',
      address: 'House 5, Road 7, Dhanmondi',
      city: 'Dhaka',
      district: 'Dhaka',
      division: 'Dhaka',
      postalCode: '1205',
      totalSlots: 12,
      lockerFee: 40,
    },
  });
  expect(res.statusCode).toBe(201);
  return (res.json() as any).data.id;
}

beforeAll(async () => {
  app = await buildApp();
  await app.ready();

  await createUser(ADMIN_PHONE, 'ADMIN', 'Compartment Admin');
  await createUser(SUPPORT_PHONE, 'SUPPORT_MANAGER', 'Compartment Support Manager');
  await createUser(AGENT_PHONE, 'SUPPORT_AGENT', 'Compartment Support Agent');

  adminToken = await login(ADMIN_PHONE);
  supportToken = await login(SUPPORT_PHONE);
  agentToken = await login(AGENT_PHONE);
  lockerId = await createLocker();
});

afterAll(async () => {
  await app.close();
});

describe('locker compartment setup', () => {
  it('sets individual sizes from the admin panel', async () => {
    const detailRes = await app.inject({
      method: 'GET',
      url: `/api/v1/lockers/${lockerId}`,
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(detailRes.statusCode).toBe(200);
    const compartments = (detailRes.json() as any).data.compartments;
    const a1 = compartments.find((compartment: any) => compartment.code === 'A1');
    const a10 = compartments.find((compartment: any) => compartment.code === 'A10');
    expect(a1).toBeTruthy();
    expect(a10).toBeTruthy();
    expect(a1.size).toBe('SMALL');
    expect(a10.size).toBe('LARGE');

    const res = await app.inject({
      method: 'PUT',
      url: `/api/v1/lockers/${lockerId}/compartments`,
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        compartments: [
          { id: a1.id, size: 'XLARGE' },
          { id: a10.id, size: 'MEDIUM' },
        ],
      },
    });
    expect(res.statusCode).toBe(200);
    const updated = (res.json() as any).data.compartments;
    expect(updated.find((compartment: any) => compartment.code === 'A1').size).toBe('XLARGE');
    expect(updated.find((compartment: any) => compartment.code === 'A10').size).toBe('MEDIUM');
  });

  it('lets support update locker details and status', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: `/api/v1/lockers/${lockerId}`,
      headers: { Authorization: `Bearer ${supportToken}` },
      body: { name: 'Support Updated Locker', lockerFee: 55 },
    });
    expect(res.statusCode).toBe(200);

    const statusRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/lockers/${lockerId}/status`,
      headers: { Authorization: `Bearer ${supportToken}` },
      body: { status: 'MAINTENANCE' },
    });
    expect(statusRes.statusCode).toBe(200);

    const locker: any = await ParcelLocker.findById(lockerId).lean();
    expect(locker.name).toBe('Support Updated Locker');
    expect(locker.lockerFee).toBe(55);
    expect(locker.status).toBe('MAINTENANCE');

    await app.inject({
      method: 'PATCH',
      url: `/api/v1/lockers/${lockerId}/status`,
      headers: { Authorization: `Bearer ${supportToken}` },
      body: { status: 'AVAILABLE' },
    });
  });

  it('lets a support agent deactivate and reactivate a free compartment', async () => {
    const a2: any = await LockerCompartment.findOne({ lockerId, code: 'A2' }).lean();
    expect(a2).toBeTruthy();

    const off = await app.inject({
      method: 'PUT',
      url: `/api/v1/lockers/${lockerId}/compartments`,
      headers: { Authorization: `Bearer ${agentToken}` },
      body: { compartments: [{ id: String(a2._id), isActive: false }] },
    });
    expect(off.statusCode).toBe(200);
    let detail = (off.json() as any).data;
    expect(detail.compartments.find((compartment: any) => compartment.code === 'A2').isActive).toBe(false);
    expect(detail.availableSlots).toBe(11);

    const on = await app.inject({
      method: 'PUT',
      url: `/api/v1/lockers/${lockerId}/compartments`,
      headers: { Authorization: `Bearer ${agentToken}` },
      body: { compartments: [{ id: String(a2._id), isActive: true }] },
    });
    expect(on.statusCode).toBe(200);
    detail = (on.json() as any).data;
    expect(detail.compartments.find((compartment: any) => compartment.code === 'A2').isActive).toBe(true);
    expect(detail.availableSlots).toBe(12);
  });

  it('refuses to deactivate an occupied compartment', async () => {
    const a3: any = await LockerCompartment.findOne({ lockerId, code: 'A3' }).lean();
    await LockerCompartment.updateOne({ _id: a3._id }, { $set: { status: 'OCCUPIED' } });

    const res = await app.inject({
      method: 'PUT',
      url: `/api/v1/lockers/${lockerId}/compartments`,
      headers: { Authorization: `Bearer ${supportToken}` },
      body: { compartments: [{ id: String(a3._id), isActive: false }] },
    });
    expect(res.statusCode).toBe(400);
    expect(String((res.json() as any).message || '')).toMatch(/cannot be deactivated/i);

    await LockerCompartment.updateOne({ _id: a3._id }, { $set: { status: 'AVAILABLE' } });
  });

  it('rejects compartments from another locker and invalid sizes', async () => {
    const otherRes = await app.inject({
      method: 'POST',
      url: '/api/v1/lockers',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        code: `LOTH${RUN.slice(-5)}`,
        name: 'Other Locker',
        address: 'House 6, Road 8, Dhanmondi',
        city: 'Dhaka',
        district: 'Dhaka',
        division: 'Dhaka',
        totalSlots: 2,
      },
    });
    expect(otherRes.statusCode).toBe(201);
    const otherCompartment: any = await LockerCompartment.findOne({
      lockerId: (otherRes.json() as any).data.id,
    }).lean();

    const foreign = await app.inject({
      method: 'PUT',
      url: `/api/v1/lockers/${lockerId}/compartments`,
      headers: { Authorization: `Bearer ${supportToken}` },
      body: { compartments: [{ id: String(otherCompartment._id), size: 'SMALL' }] },
    });
    expect(foreign.statusCode).toBe(400);

    const a4: any = await LockerCompartment.findOne({ lockerId, code: 'A4' }).lean();
    const invalid = await app.inject({
      method: 'PUT',
      url: `/api/v1/lockers/${lockerId}/compartments`,
      headers: { Authorization: `Bearer ${supportToken}` },
      body: { compartments: [{ id: String(a4._id), size: 'HUGE' }] },
    });
    expect(invalid.statusCode).toBe(400);
  });
});
