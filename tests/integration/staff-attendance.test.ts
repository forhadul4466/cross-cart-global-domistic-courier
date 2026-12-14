/**
 * Staff attendance API — the self-service check-in surface shared by the hub,
 * operations, admin, finance and support panels. Riders keep their own
 * `/riders/me/attendance` routes; customers/merchants must be rejected.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../../src/index.js';
import { Rider, RiderAttendance, User } from '@dbmodels/models/index.js';
import { hashPassword } from '../../src/core/security/encryption.js';

let app: Awaited<ReturnType<typeof buildApp>>;
let adminToken: string;
let hubToken: string;
let financeToken: string;
let supportToken: string;
let merchantToken: string;
let hubUserId: string;
let merchantUserId: string;
let riderUserId: string;
let riderId: string;

const PASSWORD = 'password123';

async function createUser(phone: string, role: string): Promise<string> {
  const id = crypto.randomUUID();
  await User.create({
    _id: id,
    phone,
    passwordHash: await hashPassword(PASSWORD),
    fullName: `Attendance ${role}`,
    role,
    isActive: true,
    isVerified: true,
    emailVerifiedAt: new Date(),
  });
  return id;
}

async function login(phone: string): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    body: { phone, password: PASSWORD },
  });
  expect(res.statusCode).toBe(200);
  return (res.json() as any).data.accessToken;
}

beforeAll(async () => {
  app = await buildApp();
  await app.ready();

  await createUser('+8801777700101', 'ADMIN');
  hubUserId = await createUser('+8801777700102', 'HUB_OPERATOR');
  await createUser('+8801777700103', 'FINANCE_AGENT');
  await createUser('+8801777700104', 'SUPPORT_AGENT');
  merchantUserId = await createUser('+8801777700105', 'MERCHANT');

  riderUserId = await createUser('+8801777700106', 'RIDER');
  riderId = crypto.randomUUID();
  await Rider.create({
    _id: riderId,
    userId: riderUserId,
    phone: '+8801777700106',
    status: 'ONLINE',
  });

  const day = new Date();
  day.setHours(0, 0, 0, 0);
  await RiderAttendance.create({
    _id: crypto.randomUUID(),
    riderId,
    date: day,
    checkIn: new Date(day.getTime() + 9 * 3600000),
    checkOut: new Date(day.getTime() + 17 * 3600000),
    status: 'PRESENT',
  });

  adminToken = await login('+8801777700101');
  hubToken = await login('+8801777700102');
  financeToken = await login('+8801777700103');
  supportToken = await login('+8801777700104');
  merchantToken = await login('+8801777700105');
});

afterAll(async () => {
  await app.close();
});

describe('staff attendance', () => {
  it('lets a hub operator check in, read history/summary, then check out', async () => {
    const checkIn = await app.inject({
      method: 'POST',
      url: '/api/v1/attendance/me/check-in',
      headers: { Authorization: `Bearer ${hubToken}` },
      body: { location: '23.81030,90.41250', notes: 'Morning shift' },
    });
    expect(checkIn.statusCode).toBe(201);
    const record = (checkIn.json() as any).data;
    expect(record.checkIn).toBeTruthy();
    expect(record.status).toBe('PRESENT');
    expect(record.locationCheckIn).toBe('23.81030,90.41250');
    expect(record.notes).toBe('Morning shift');

    const duplicate = await app.inject({
      method: 'POST',
      url: '/api/v1/attendance/me/check-in',
      headers: { Authorization: `Bearer ${hubToken}` },
      body: {},
    });
    expect(duplicate.statusCode).toBe(400);

    const history = await app.inject({
      method: 'GET',
      url: '/api/v1/attendance/me?limit=31',
      headers: { Authorization: `Bearer ${hubToken}` },
    });
    expect(history.statusCode).toBe(200);
    const rows = (history.json() as any).data as any[];
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(record.id);

    const summary = await app.inject({
      method: 'GET',
      url: '/api/v1/attendance/me/summary',
      headers: { Authorization: `Bearer ${hubToken}` },
    });
    expect(summary.statusCode).toBe(200);
    expect((summary.json() as any).data).toMatchObject({
      totalDays: 1,
      presentDays: 1,
      completedDays: 0,
    });

    const checkOut = await app.inject({
      method: 'POST',
      url: '/api/v1/attendance/me/check-out',
      headers: { Authorization: `Bearer ${hubToken}` },
      body: { location: '23.81030,90.41250' },
    });
    expect(checkOut.statusCode).toBe(200);
    const outRecord = (checkOut.json() as any).data;
    expect(outRecord.checkOut).toBeTruthy();
    expect(typeof outRecord.workedMinutes).toBe('number');
  });

  it('authorizes every back-office staff role', async () => {
    for (const token of [adminToken, financeToken, supportToken]) {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/attendance/me',
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(res.statusCode).toBe(200);
    }
  });

  it('shows staff and riders in the admin overview, but never merchants', async () => {
    const headers = { Authorization: `Bearer ${adminToken}` };

    const overview = await app.inject({
      method: 'GET',
      url: '/api/v1/attendance/overview?limit=50',
      headers,
    });
    expect(overview.statusCode).toBe(200);
    const rows = (overview.json() as any).data as any[];
    expect(rows.some((row) => row.userId === hubUserId && row.role === 'HUB_OPERATOR' && row.source === 'STAFF')).toBe(true);
    expect(rows.some((row) => row.riderId === riderId && row.role === 'RIDER' && row.source === 'RIDER')).toBe(true);
    expect(rows.some((row) => row.userId === merchantUserId)).toBe(false);

    const ridersOnly = await app.inject({
      method: 'GET',
      url: '/api/v1/attendance/overview?role=RIDER',
      headers,
    });
    expect(ridersOnly.statusCode).toBe(200);
    const riderRows = (ridersOnly.json() as any).data as any[];
    expect(riderRows.length).toBeGreaterThan(0);
    expect(riderRows.every((row) => row.source === 'RIDER')).toBe(true);

    const staffOnly = await app.inject({
      method: 'GET',
      url: '/api/v1/attendance/overview?role=HUB_OPERATOR',
      headers,
    });
    expect(staffOnly.statusCode).toBe(200);
    const staffRows = (staffOnly.json() as any).data as any[];
    expect(staffRows).toHaveLength(1);
    expect(staffRows[0]).toMatchObject({
      userId: hubUserId,
      fullName: 'Attendance HUB_OPERATOR',
      role: 'HUB_OPERATOR',
      source: 'STAFF',
    });

    const hubUser = await app.inject({
      method: 'GET',
      url: `/api/v1/attendance/users/${hubUserId}`,
      headers,
    });
    expect(hubUser.statusCode).toBe(200);
    expect((hubUser.json() as any).data[0]).toMatchObject({ userId: hubUserId, role: 'HUB_OPERATOR' });

    const riderUser = await app.inject({
      method: 'GET',
      url: `/api/v1/attendance/users/${riderUserId}`,
      headers,
    });
    expect(riderUser.statusCode).toBe(200);
    expect((riderUser.json() as any).data[0]).toMatchObject({ riderId, role: 'RIDER', source: 'RIDER' });

    const riderSummary = await app.inject({
      method: 'GET',
      url: `/api/v1/attendance/users/${riderUserId}/summary`,
      headers,
    });
    expect(riderSummary.statusCode).toBe(200);
    expect((riderSummary.json() as any).data).toMatchObject({ totalDays: 1, presentDays: 1 });

    const merchantUser = await app.inject({
      method: 'GET',
      url: `/api/v1/attendance/users/${merchantUserId}`,
      headers,
    });
    expect(merchantUser.statusCode).toBe(400);

    const merchantOverview = await app.inject({
      method: 'GET',
      url: '/api/v1/attendance/overview',
      headers: { Authorization: `Bearer ${merchantToken}` },
    });
    expect(merchantOverview.statusCode).toBe(403);
  });

  it('rejects merchants', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/attendance/me',
      headers: { Authorization: `Bearer ${merchantToken}` },
    });
    expect(res.statusCode).toBe(403);
  });
});
