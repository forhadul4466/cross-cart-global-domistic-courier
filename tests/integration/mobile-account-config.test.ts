/**
 * Mobile bootstrap + self-service account closure. The mobile apps call
 * `GET /app/config` before login and `DELETE /auth/account` from the profile
 * screen; both must work without exposing private settings or retaining PII.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../../src/index.js';
import {
  CustomerAddress,
  Merchant,
  MerchantStaff,
  MerchantStore,
  Notification,
  Rider,
  SystemConfig,
  UploadedFile,
  User,
} from '@dbmodels/models/index.js';
import { hashPassword } from '../../src/core/security/encryption.js';

let app: Awaited<ReturnType<typeof buildApp>>;
let userId: string;
let phone: string;
let riderUserId: string;
let riderId: string;
let merchantUserId: string;
let merchantId: string;
let staffUserId: string;

beforeAll(async () => {
  app = await buildApp();
  await app.ready();

  phone = '+8801999600001';
  const user = await User.create({
    _id: crypto.randomUUID(),
    phone,
    email: 'delete-me@example.com',
    passwordHash: await hashPassword('password123'),
    fullName: 'Delete Me',
    role: 'CUSTOMER',
    isActive: true,
    isVerified: true,
  });
  userId = String(user._id);

  await CustomerAddress.create({
    userId,
    fullName: 'Delete Me',
    phone,
    address: '1 Test Road',
    city: 'Dhaka',
    district: 'Dhaka',
    division: 'Dhaka',
  });
  await UploadedFile.create({
    ownerId: userId,
    purpose: 'AVATAR',
    url: 'https://example.com/avatar.jpg',
    publicId: 'avatar_delete_test.jpg',
    storage: 'LOCAL',
    resourceType: 'image',
    mimeType: 'image/jpeg',
    size: 10,
    checksum: 'delete-test-checksum',
    status: 'ACTIVE',
  });

  riderUserId = crypto.randomUUID();
  await User.create({
    _id: riderUserId,
    phone: '+8801999600002',
    passwordHash: await hashPassword('password123'),
    fullName: 'Rider Delete',
    role: 'RIDER',
    isActive: true,
    isVerified: true,
  });
  const rider = await Rider.create({
    userId: riderUserId,
    phone: '+8801999600002',
    nidNumber: 'NID-DELETE-1',
    drivingLicense: 'DL-DELETE-1',
    profilePhoto: 'https://example.com/rider.jpg',
    bankAccountNo: '1234567890',
    isActive: true,
  });
  riderId = String(rider._id);

  merchantId = crypto.randomUUID();
  merchantUserId = crypto.randomUUID();
  await User.create({
    _id: merchantUserId,
    phone: '+8801999600003',
    passwordHash: await hashPassword('password123'),
    fullName: 'Merchant Delete',
    role: 'MERCHANT',
    merchantId,
    isActive: true,
    isVerified: true,
  });
  await Merchant.create({
    _id: merchantId,
    companyName: 'Delete Me Traders',
    registrationNumber: 'REG-DELETE-1',
    phone: '+8801999600003',
    email: 'merchant-delete@example.com',
    address: '12 Test Road',
    city: 'Dhaka',
    district: 'Dhaka',
    division: 'Dhaka',
    isActive: true,
  });
  await MerchantStore.create({
    merchantId,
    name: 'Delete Me Store',
    contactName: 'Delete Me',
    phone: '+8801999600003',
    address: '12 Test Road',
    city: 'Dhaka',
    district: 'Dhaka',
    division: 'Dhaka',
    isActive: true,
    isDefault: true,
  });

  staffUserId = crypto.randomUUID();
  await User.create({
    _id: staffUserId,
    phone: '+8801999600004',
    passwordHash: await hashPassword('password123'),
    fullName: 'Merchant Staff Delete',
    role: 'MERCHANT_STAFF',
    merchantId,
    isActive: true,
    isVerified: true,
  });
  await MerchantStaff.create({
    merchantId,
    userId: staffUserId,
    role: 'MANAGER',
    permissions: ['parcels:read'],
    isActive: true,
  });
});

afterAll(async () => {
  await app.close();
});

describe('GET /app/config', () => {
  it('returns public mobile bootstrap values without authentication', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/app/config' });
    expect(res.statusCode).toBe(200);

    const data = (res.json() as any).data;
    expect(data.minVersion).toBeTruthy();
    expect(data.latestVersion).toBeTruthy();
    expect(typeof data.forceUpdate).toBe('boolean');
    expect(typeof data.maintenance).toBe('boolean');
    expect(data.supportPhone).toBeTruthy();
    expect(data.supportEmail).toContain('@');
    expect(typeof data.features).toBe('object');
  });

  it('uses public system settings and ignores private ones', async () => {
    const settings: Array<[string, string, boolean]> = [
      ['minAppVersion', '2.5.0', true],
      ['maintenanceMode', 'true', true],
      ['supportPhone', '+8801700000000', true],
      ['internalSecret', 'must-not-leak', false],
    ];
    await Promise.all(
      settings.map(([key, value, isPublic]) =>
        SystemConfig.updateOne({ key }, { $set: { value, isPublic } }, { upsert: true }),
      ),
    );

    try {
      const res = await app.inject({ method: 'GET', url: '/api/v1/app/config' });
      expect(res.statusCode).toBe(200);

      const data = (res.json() as any).data;
      expect(data.minVersion).toBe('2.5.0');
      expect(data.maintenance).toBe(true);
      expect(data.supportPhone).toBe('+8801700000000');
      expect(JSON.stringify(data)).not.toContain('must-not-leak');
    } finally {
      await SystemConfig.deleteMany({
        key: { $in: ['minAppVersion', 'maintenanceMode', 'supportPhone', 'internalSecret'] },
      });
    }
  });
});

describe('PUT /auth/me', () => {
  const editPhone = '+8801999600099';
  const newPhone = '+8801999600100';
  let editUserId: string;

  beforeAll(async () => {
    editUserId = crypto.randomUUID();
    await User.create({
      _id: editUserId,
      phone: editPhone,
      email: 'profile-edit@example.com',
      passwordHash: await hashPassword('password123'),
      fullName: 'Profile Before',
      role: 'ADMIN',
      isActive: true,
      isVerified: true,
    });
  });

  afterAll(async () => {
    await User.deleteOne({ _id: editUserId });
  });

  async function loginToken(): Promise<string> {
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      body: { phone: editPhone, password: 'password123' },
    });
    expect(login.statusCode).toBe(200);
    return (login.json() as any).data.accessToken as string;
  }

  it('updates the authenticated user and cannot take another phone', async () => {
    const token = await loginToken();
    const res = await app.inject({
      method: 'PUT',
      url: '/api/v1/auth/me',
      headers: { Authorization: `Bearer ${token}` },
      body: {
        fullName: 'Profile After',
        email: 'profile-after@example.com',
        phone: newPhone,
        address: '42 Test Road',
        city: 'Dhaka',
        district: 'Dhaka',
        division: 'Dhaka',
        postalCode: '1207',
      },
    });
    expect(res.statusCode).toBe(200);
    const data = (res.json() as any).data;
    expect(data.fullName).toBe('Profile After');
    expect(data.phone).toBe(newPhone);
    expect(data.address).toBe('42 Test Road');

    const conflict = await app.inject({
      method: 'PUT',
      url: '/api/v1/auth/me',
      headers: { Authorization: `Bearer ${token}` },
      body: { phone: '+8801999600001' },
    });
    expect(conflict.statusCode).toBe(400);
  });

  it('changes the password only with the current one', async () => {
    const token = (await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      body: { phone: newPhone, password: 'password123' },
    })).json().data.accessToken as string;

    const wrong = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/password/change',
      headers: { Authorization: `Bearer ${token}` },
      body: { currentPassword: 'wrong-password', newPassword: 'newpassword123' },
    });
    expect(wrong.statusCode).toBe(400);

    const changed = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/password/change',
      headers: { Authorization: `Bearer ${token}` },
      body: { currentPassword: 'password123', newPassword: 'newpassword123' },
    });
    expect(changed.statusCode).toBe(200);

    const oldLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      body: { phone: newPhone, password: 'password123' },
    });
    expect(oldLogin.statusCode).toBe(401);

    const newLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      body: { phone: newPhone, password: 'newpassword123' },
    });
    expect(newLogin.statusCode).toBe(200);
  });
});

describe('DELETE /auth/account', () => {
  it('requires authentication', async () => {
    const res = await app.inject({ method: 'DELETE', url: '/api/v1/auth/account' });
    expect(res.statusCode).toBe(401);
  });

  it('revokes access and anonymizes the user', async () => {
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      body: { phone, password: 'password123' },
    });
    expect(login.statusCode).toBe(200);
    const token = (login.json() as any).data.accessToken as string;

    const deleted = await app.inject({
      method: 'DELETE',
      url: '/api/v1/auth/account',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(deleted.statusCode).toBe(200);

    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(me.statusCode).toBe(401);

    const relogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      body: { phone, password: 'password123' },
    });
    expect(relogin.statusCode).toBe(401);

    const user = (await User.findById(userId).lean()) as any;
    expect(user.isActive).toBe(false);
    expect(user.deletedAt).toBeTruthy();
    expect(user.phone).toBe(`deleted-${userId}`);
    expect(user.passwordHash).toBeUndefined();
    expect(user.email).toBeUndefined();
    expect(user.twoFactorEnabled).toBe(false);

    expect(await CustomerAddress.countDocuments({ userId })).toBe(0);
    expect(await Notification.countDocuments({ userId })).toBe(0);
    const upload = (await UploadedFile.findOne({ ownerId: userId }).lean()) as any;
    expect(upload.status).toBe('DELETED');
  });
});

describe('account closure scrubs attached profiles', () => {
  async function tokenFor(loginPhone: string): Promise<string> {
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      body: { phone: loginPhone, password: 'password123' },
    });
    expect(login.statusCode).toBe(200);
    return (login.json() as any).data.accessToken as string;
  }

  it('scrubs rider KYC and payout details', async () => {
    const token = await tokenFor('+8801999600002');
    const deleted = await app.inject({
      method: 'DELETE',
      url: '/api/v1/auth/account',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(deleted.statusCode).toBe(200);

    const rider = (await Rider.findById(riderId).lean()) as any;
    expect(rider.isActive).toBe(false);
    expect(rider.deletedAt).toBeTruthy();
    expect(rider.phone).toBe(`deleted-${riderUserId}`);
    expect(rider.nidNumber).toBeUndefined();
    expect(rider.drivingLicense).toBeUndefined();
    expect(rider.profilePhoto).toBeUndefined();
    expect(rider.bankAccountNo).toBeUndefined();
  });

  it('deactivates a merchant staff membership without scrubbing the merchant', async () => {
    const token = await tokenFor('+8801999600004');
    const deleted = await app.inject({
      method: 'DELETE',
      url: '/api/v1/auth/account',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(deleted.statusCode).toBe(200);

    const membership = (await MerchantStaff.findOne({ userId: staffUserId }).lean()) as any;
    expect(membership.isActive).toBe(false);
    expect(membership.permissions).toEqual([]);

    const merchant = (await Merchant.findById(merchantId).lean()) as any;
    expect(merchant.companyName).toBe('Delete Me Traders');
    expect(merchant.phone).toBe('+8801999600003');
    expect(merchant.deletedAt).toBeUndefined();
  });

  it('scrubs merchant business details and stores', async () => {
    const token = await tokenFor('+8801999600003');
    const deleted = await app.inject({
      method: 'DELETE',
      url: '/api/v1/auth/account',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(deleted.statusCode).toBe(200);

    const merchant = (await Merchant.findById(merchantId).lean()) as any;
    expect(merchant.isActive).toBe(false);
    expect(merchant.companyName).toBe('Deleted merchant');
    expect(merchant.phone).toBe(`deleted-${merchantUserId}`);
    expect(merchant.registrationNumber).toBe(`deleted-${merchantId}`);
    expect(merchant.email).toBeUndefined();
    expect(merchant.address).toBeUndefined();

    const store = (await MerchantStore.findOne({ merchantId }).lean()) as any;
    expect(store.isActive).toBe(false);
    expect(store.name).toBe('Deleted store');
    expect(store.address).toBe('N/A');
    expect(store.contactName).toBeUndefined();
  });
});

describe('notification deep links', () => {
  it('adds screen and id for a parcel notification', async () => {
    const doc = await Notification.create({
      userId,
      type: 'parcel.delivered',
      title: 'Parcel delivered',
      body: 'Your parcel was delivered.',
      data: { parcelId: 'parcel-123', trackingNumber: 'CC-1001' },
      channel: 'parcel.delivered',
      status: 'PENDING',
    });
    expect((doc as any).data.screen).toBe('parcel');
    expect((doc as any).data.id).toBe('parcel-123');
  });
});
