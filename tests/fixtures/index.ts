import { getPrisma } from '@infra/database/prisma.js';
import { UserRole, ParcelStatus } from '@core/types/index.js';
import { hashPassword } from '@core/security/encryption.js';
import { v4 as uuid } from 'uuid';

export async function createTestUser(overrides: Partial<any> = {}) {
  const passwordHash = await hashPassword('testpass123');
  return getPrisma().user.create({
    data: {
      fullName: overrides.fullName || 'Test User',
      phone: overrides.phone || `017${Math.random().toString().slice(2, 12)}`,
      email: overrides.email || `test${uuid().slice(0, 8)}@test.com`,
      passwordHash,
      role: overrides.role || UserRole.CUSTOMER,
      isActive: overrides.isActive ?? true,
      isVerified: overrides.isVerified ?? true,
      merchantId: overrides.merchantId || null,
      hubId: overrides.hubId || null,
    },
  });
}

export async function createTestMerchant(overrides: Partial<any> = {}) {
  return getPrisma().merchant.create({
    data: {
      companyName: overrides.companyName || 'Test Merchant Ltd',
      phone: overrides.phone || `017${Math.random().toString().slice(2, 12)}`,
      city: overrides.city || 'Dhaka',
      district: overrides.district || 'Dhaka',
      division: overrides.division || 'Dhaka',
      verificationStatus: overrides.verificationStatus || 'PENDING',
    },
  });
}

export async function createTestParcel(overrides: Partial<any> = {}) {
  return getPrisma().parcel.create({
    data: {
      trackingNumber: overrides.trackingNumber || `CC${Date.now()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      merchantId: overrides.merchantId,
      senderName: overrides.senderName || 'Sender',
      senderPhone: overrides.senderPhone || '01711111111',
      recipientName: overrides.recipientName || 'Recipient',
      recipientPhone: overrides.recipientPhone || '01722222222',
      recipientAddress: overrides.recipientAddress || 'Test Address',
      recipientCity: overrides.recipientCity || 'Dhaka',
      recipientDistrict: overrides.recipientDistrict || 'Dhaka',
      recipientDivision: overrides.recipientDivision || 'Dhaka',
      weight: overrides.weight || 0.5,
      status: overrides.status || ParcelStatus.CREATED,
    },
  });
}

export async function createTestRider(overrides: Partial<any> = {}) {
  const user = await createTestUser({ role: UserRole.RIDER, ...overrides.user });
  return getPrisma().rider.create({
    data: {
      userId: user.id,
      phone: user.phone,
      vehicleType: overrides.vehicleType || 'BIKE',
      status: overrides.status || 'ONLINE',
    },
  });
}

export async function createTestHub(overrides: Partial<any> = {}) {
  return getPrisma().hub.create({
    data: {
      name: overrides.name || 'Test Hub',
      code: overrides.code || `HUB${Date.now()}`,
      type: overrides.type || 'DELIVERY_STATION',
      address: overrides.address || 'Test Address',
      city: overrides.city || 'Dhaka',
      district: overrides.district || 'Dhaka',
      division: overrides.division || 'Dhaka',
      phone: overrides.phone || '01700000000',
    },
  });
}

export async function cleanupDatabase() {
  const tablenames = await getPrisma().$queryRaw<
    Array<{ tablename: string }>
  >`SELECT tablename FROM pg_tables WHERE schemaname='public'`;

  for (const { tablename } of tablenames) {
    if (tablename !== '_prisma_migrations') {
      try {
        await getPrisma().$executeRawUnsafe(`TRUNCATE TABLE "public"."${tablename}" CASCADE;`);
      } catch {
        // ignore
      }
    }
  }
}
