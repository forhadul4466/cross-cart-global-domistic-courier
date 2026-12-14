/**
 * User management API — the endpoints behind the Users dashboard and the
 * single-user details view: stats, filters (role / status / hub / joined
 * date), safe projections, self-lockout guard, role-escalation guard and the
 * normalized activity timeline (with sensitive values redacted).
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../../src/index.js';
import { User, Hub } from '@dbmodels/models/index.js';
import { hashPassword } from '../../src/core/security/encryption.js';

let app: Awaited<ReturnType<typeof buildApp>>;
let superToken: string;
let adminToken: string;
let adminId: string;
let merchantToken: string;
let targetId: string;
let hubId: string;

const SUPER_PHONE = '+8801999400001';
const ADMIN_PHONE = '+8801999400002';
const MERCHANT_PHONE = '+8801999400003';
const TARGET_PHONE = '+8801999400004';

async function createUser(phone: string, role: string, extra: Record<string, any> = {}) {
  const doc = await User.create({
    _id: crypto.randomUUID(),
    phone,
    passwordHash: await hashPassword('password123'),
    fullName: `Mgmt ${phone}`,
    role,
    isActive: true,
    isVerified: true,
    emailVerifiedAt: new Date(),
    ...extra,
  });
  return String(doc._id);
}

async function login(phone: string): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/api/v1/auth/login', body: { phone, password: 'password123' } });
  expect(res.statusCode).toBe(200);
  return (res.json() as any).data.accessToken;
}

beforeAll(async () => {
  app = await buildApp();
  await app.ready();

  const hub = await Hub.create({
    _id: crypto.randomUUID(), name: 'Mgmt Hub', code: `MGMT-${Date.now()}`, type: 'REGIONAL_HUB',
    address: 'Dhaka', city: 'Dhaka', district: 'Dhaka', division: 'Dhaka', postalCode: '1200',
    phone: '+8801999400099', email: 'mgmt-hub@example.com', capacity: 100, isActive: true,
  } as any);
  hubId = String(hub._id);

  await createUser(SUPER_PHONE, 'SUPER_ADMIN');
  adminId = await createUser(ADMIN_PHONE, 'ADMIN');
  await createUser(MERCHANT_PHONE, 'MERCHANT');
  targetId = await createUser(TARGET_PHONE, 'HUB_OPERATOR', { hubId, isActive: true });

  superToken = await login(SUPER_PHONE);
  adminToken = await login(ADMIN_PHONE);
  merchantToken = await login(MERCHANT_PHONE);
});

afterAll(async () => {
  await app.close();
});

describe('user management — stats and filters', () => {
  it('returns headline counts to admins', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/users/stats', headers: { Authorization: `Bearer ${adminToken}` } });
    expect(res.statusCode).toBe(200);
    const stats = (res.json() as any).data;
    expect(stats.totalUsers).toBeGreaterThanOrEqual(4);
    expect(stats.activeUsers + stats.inactiveUsers).toBe(stats.totalUsers);
    expect(stats.verifiedUsers + stats.unverifiedUsers).toBe(stats.totalUsers);
    expect(stats.byRole.HUB_OPERATOR).toBeGreaterThanOrEqual(1);
  });

  it('denies stats to non-admin roles', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/users/stats', headers: { Authorization: `Bearer ${merchantToken}` } });
    expect(res.statusCode).toBe(403);
  });

  it('filters by role and active status', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/users?role=HUB_OPERATOR&isActive=true',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(res.statusCode).toBe(200);
    const rows = (res.json() as any).data as any[];
    expect(rows.length).toBeGreaterThanOrEqual(1);
    expect(rows.every((r) => r.role === 'HUB_OPERATOR' && r.isActive === true)).toBe(true);
  });

  it('filters by hub and joined-date window', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/users?hubId=${hubId}&createdFrom=${today}&createdTo=${today}`,
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(res.statusCode).toBe(200);
    const rows = (res.json() as any).data as any[];
    expect(rows.map((r) => r.id)).toContain(targetId);
    expect(rows.every((r) => r.hubId === hubId)).toBe(true);
  });

  it('never returns credentials in list rows', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/users?limit=50', headers: { Authorization: `Bearer ${adminToken}` } });
    const body = JSON.stringify(res.json());
    expect(body).not.toContain('passwordHash');
    expect(body).not.toContain('twoFactorSecret');
  });
});

describe('user management — details projection', () => {
  it('returns hub and creator without credential fields', async () => {
    const res = await app.inject({ method: 'GET', url: `/api/v1/users/${targetId}`, headers: { Authorization: `Bearer ${adminToken}` } });
    expect(res.statusCode).toBe(200);
    const user = (res.json() as any).data;
    expect(user.hub.id).toBe(hubId);
    expect(user.hub.name).toBe('Mgmt Hub');
    expect(user.passwordHash).toBeUndefined();
    expect(user.twoFactorSecret).toBeUndefined();
    expect(Array.isArray(user.permissions)).toBe(true);
  });
});

describe('user management — guards', () => {
  it('stops an admin from deactivating their own account', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: `/api/v1/users/${adminId}`,
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { isActive: false },
    });
    expect(res.statusCode).toBe(403);
    expect(String((res.json() as any).message)).toContain('own account');
  });

  it('stops an admin from changing their own role', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/v1/users/${adminId}/role`,
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { role: 'MERCHANT' },
    });
    expect(res.statusCode).toBe(403);
    expect(String((res.json() as any).message)).toContain('own role');
  });

  it('lets a super admin change another account role (audited)', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/v1/users/${targetId}/role`,
      headers: { Authorization: `Bearer ${superToken}` },
      body: { role: 'HUB_MANAGER', hubId },
    });
    expect(res.statusCode).toBe(200);
  });
});

describe('user management — activity timeline', () => {
  it('shows administrative actions on the account with redacted details', async () => {
    // A password reset by the super admin is an administrative action on the target.
    const reset = await app.inject({
      method: 'PUT',
      url: `/api/v1/users/${targetId}`,
      headers: { Authorization: `Bearer ${superToken}` },
      body: { password: 'brand-new-secret-1' },
    });
    expect(reset.statusCode).toBe(200);

    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/users/${targetId}/activity?limit=50`,
      headers: { Authorization: `Bearer ${superToken}` },
    });
    expect(res.statusCode).toBe(200);
    const rows = (res.json() as any).data as any[];
    expect(rows.length).toBeGreaterThan(0);
    const serialized = JSON.stringify(rows);
    expect(serialized).not.toContain('brand-new-secret-1');
    expect(serialized).not.toContain('passwordHash');

    const update = rows.find((r) => r.action === 'USER_UPDATED');
    expect(update).toBeTruthy();
    expect(update.description).toBe('Account details updated');
    expect(update.status).toBe('SUCCESS');
    expect(update.actor.fullName).toBeTruthy();
    expect(update.timestamp).toBeTruthy();
  });
});
