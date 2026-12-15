import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../../src/index.js';
import { hashPassword } from '../../src/core/security/encryption.js';
import {
  AuditLog,
  DeliveryAssignment,
  Hub,
  Merchant,
  MerchantWallet,
  Parcel,
  ParcelClaim,
  Rider,
  RiderWallet,
  User,
  Vehicle,
} from '@dbmodels/models/index.js';
import { BackgroundJob, FinancialLedger } from '@dbmodels/enterprise.models.js';

let app: Awaited<ReturnType<typeof buildApp>>;
let adminToken: string;
let branchManagerToken: string;
let branchManagerUserId: string;
let organizationId: string;
let otherOrganizationId: string;
let franchiseId: string;
let branchId: string;
let otherBranchId: string;
let riderId: string;
let merchantId: string;
let memberPhone = '';

const PHONE_ADMIN = '+8801988800001';
const PHONE_BRANCH_MGR = '+8801988800002';

async function createUser(phone: string, role: string, extra: Record<string, any> = {}) {
  const passwordHash = await hashPassword('password123');
  return User.create({
    _id: crypto.randomUUID(),
    phone,
    email: `${phone.replace(/[^0-9]/g, '')}@test.local`,
    passwordHash,
    fullName: `User ${role}`,
    role,
    isActive: true,
    isVerified: true,
    emailVerifiedAt: new Date(),
    ...extra,
  });
}

async function login(phone: string): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/api/v1/auth/login', body: { phone, password: 'password123' } });
  expect(res.statusCode).toBe(200);
  return (res.json() as any).data.accessToken;
}

function auth(token = adminToken) {
  return { Authorization: `Bearer ${token}` };
}

async function makeParcel(overrides: Record<string, any> = {}) {
  const id = overrides._id || crypto.randomUUID();
  const parcel = await Parcel.create({
    _id: id,
    trackingNumber: overrides.trackingNumber || `CC${Date.now()}${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
    senderName: 'Sender',
    senderPhone: '+8801711111111',
    recipientName: 'Recipient',
    recipientPhone: '+8801722222222',
    recipientAddress: 'House 1, Road 1',
    recipientCity: 'Dhaka',
    recipientDistrict: 'Dhaka',
    recipientDivision: 'Dhaka',
    weight: 1,
    status: 'CREATED',
    codAmount: 0,
    ...overrides,
  });
  return parcel.toObject() as any;
}

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
  await createUser(PHONE_ADMIN, 'SUPER_ADMIN');
  const branchManager = await createUser(PHONE_BRANCH_MGR, 'BRANCH_MANAGER');
  branchManagerUserId = String((branchManager as any)._id);
  adminToken = await login(PHONE_ADMIN);
  branchManagerToken = await login(PHONE_BRANCH_MGR);
});

afterAll(async () => {
  await app.close();
});

describe('Enterprise API modules', () => {
  it('runs Organization → Franchise → Branch hierarchy and scope checks', async () => {
    let res = await app.inject({
      method: 'POST',
      url: '/api/v1/organizations',
      headers: auth(),
      payload: { name: 'Cross Cart Network', code: 'CCN' },
    });
    expect(res.statusCode).toBe(201);
    organizationId = (res.json() as any).data.id;

    res = await app.inject({
      method: 'POST',
      url: '/api/v1/organizations',
      headers: auth(),
      payload: { name: 'Other Network', code: 'OTHER' },
    });
    expect(res.statusCode).toBe(201);
    otherOrganizationId = (res.json() as any).data.id;

    res = await app.inject({
      method: 'POST',
      url: '/api/v1/franchises',
      headers: auth(),
      payload: {
        organizationId,
        name: 'Dhaka Central Franchise',
        code: 'DHA-FR',
        ownerName: 'Franchise Owner',
        ownerPhone: '+8801733333333',
        commissionRate: 10,
      },
    });
    expect(res.statusCode).toBe(201);
    franchiseId = (res.json() as any).data.id;
    expect((res.json() as any).data.status).toBe('PENDING');

    res = await app.inject({ method: 'POST', url: `/api/v1/franchises/${franchiseId}/approve`, headers: auth(), payload: {} });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.status).toBe('ACTIVE');

    res = await app.inject({
      method: 'PUT',
      url: `/api/v1/franchises/${franchiseId}/commission`,
      headers: auth(),
      payload: { ratePercent: 12, fixedFee: 5, tiers: [{ from: 0, to: 100000, rate: 12 }] },
    });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.ratePercent).toBe(12);

    res = await app.inject({
      method: 'POST',
      url: '/api/v1/branches',
      headers: auth(),
      payload: {
        organizationId,
        franchiseId,
        name: 'Dhanmondi Branch',
        code: 'DHK-DHAN',
        phone: '+8801744444444',
        district: 'Dhaka',
        division: 'Dhaka',
        workingHours: [{ day: 'SUN', open: '09:00', close: '20:00', closed: false }],
      },
    });
    expect(res.statusCode).toBe(201);
    branchId = (res.json() as any).data.id;

    res = await app.inject({
      method: 'POST',
      url: '/api/v1/branches',
      headers: auth(),
      payload: {
        organizationId: otherOrganizationId,
        name: 'Chattogram Branch',
        code: 'CTG-01',
        district: 'Chattogram',
        division: 'Chattogram',
      },
    });
    expect(res.statusCode).toBe(201);
    otherBranchId = (res.json() as any).data.id;

    res = await app.inject({
      method: 'POST',
      url: `/api/v1/franchises/${franchiseId}/branches`,
      headers: auth(),
      payload: { branchId },
    });
    expect(res.statusCode).toBe(201);

    res = await app.inject({ method: 'GET', url: `/api/v1/franchises/${franchiseId}/branches`, headers: auth() });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.branches).toHaveLength(1);

    res = await app.inject({ method: 'GET', url: `/api/v1/organizations/${organizationId}/structure`, headers: auth() });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.franchises).toHaveLength(1);
    expect((res.json() as any).data.franchises[0].branches).toHaveLength(1);

    res = await app.inject({ method: 'GET', url: `/api/v1/organizations/${organizationId}/financial-summary`, headers: auth() });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.currency).toBe('BDT');

    res = await app.inject({ method: 'GET', url: `/api/v1/branches/${branchId}/working-hours`, headers: auth() });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.workingHours).toHaveLength(1);

    res = await app.inject({
      method: 'PUT',
      url: `/api/v1/branches/${branchId}/working-hours`,
      headers: auth(),
      payload: { workingHours: [{ day: 'MON', open: '10:00', close: '21:00', closed: false }] },
    });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.workingHours[0].open).toBe('10:00');

    // Staff assignment + branch read endpoints
    res = await app.inject({ method: 'POST', url: `/api/v1/branches/${branchId}/staff`, headers: auth(), payload: { userId: branchManagerUserId, designation: 'Manager', role: 'BRANCH_MANAGER' } });
    expect(res.statusCode).toBe(201);
    res = await app.inject({ method: 'GET', url: `/api/v1/branches/${branchId}/staff`, headers: auth() });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.staff).toHaveLength(1);
  });

  it('completes inter-branch transfer workflow with parcels, manifest, and timeline', async () => {
    const parcel = await makeParcel({ status: 'SORTED', originBranchId: branchId, currentBranchId: branchId, franchiseId, organizationId });
    let res = await app.inject({
      method: 'POST',
      url: '/api/v1/transfers',
      headers: auth(),
      payload: { fromType: 'BRANCH', fromId: branchId, toType: 'BRANCH', toId: otherBranchId, parcelIds: [parcel._id], notes: 'Inter-city transfer' },
    });
    expect(res.statusCode).toBe(201);
    const transferId = (res.json() as any).data.id;
    expect((res.json() as any).data.items).toHaveLength(1);

    res = await app.inject({ method: 'POST', url: `/api/v1/transfers/${transferId}/verify`, headers: auth(), payload: {} });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.status).toBe('VERIFIED');

    res = await app.inject({ method: 'POST', url: `/api/v1/transfers/${transferId}/dispatch`, headers: auth(), payload: { driverName: 'Driver A' } });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.status).toBe('IN_TRANSIT');
    const dispatched = await Parcel.findById(parcel._id).lean() as any;
    expect(dispatched.status).toBe('DISPATCHED');

    res = await app.inject({ method: 'GET', url: `/api/v1/transfers/${transferId}/manifest`, headers: auth() });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.totals.parcels).toBe(1);
    expect((res.json() as any).data.items[0].parcel.trackingNumber).toBe(parcel.trackingNumber);

    res = await app.inject({ method: 'POST', url: `/api/v1/transfers/${transferId}/receive`, headers: auth(), payload: {} });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.status).toBe('RECEIVED');
    const received = await Parcel.findById(parcel._id).lean() as any;
    expect(received.status).toBe('ARRIVED_HUB');
    expect(received.currentBranchId).toBe(otherBranchId);

    res = await app.inject({ method: 'GET', url: `/api/v1/transfers/${transferId}/timeline`, headers: auth() });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.timeline.length).toBeGreaterThanOrEqual(4);
  });

  it('creates a franchise settlement, posts immutable ledger entries, and reports performance', async () => {
    const now = new Date();
    await makeParcel({
      status: 'DELIVERED',
      deliveredAt: now,
      codAmount: 1000,
      deliveryCharge: 100,
      franchiseId,
      organizationId,
      originBranchId: branchId,
      currentBranchId: branchId,
    });
    const periodStart = new Date(now.getTime() - 3600 * 1000).toISOString();
    const periodEnd = new Date(now.getTime() + 3600 * 1000).toISOString();

    let res = await app.inject({
      method: 'POST',
      url: `/api/v1/franchises/${franchiseId}/settlements`,
      headers: auth(),
      payload: { periodStart, periodEnd, notes: 'Daily settlement' },
    });
    expect(res.statusCode).toBe(201);
    const settlement = (res.json() as any).data;
    expect(settlement.grossAmount).toBeGreaterThan(0);
    expect(settlement.commissionAmount).toBeGreaterThan(0);
    expect(settlement.netPayable).toBe(settlement.grossAmount - settlement.commissionAmount);

    res = await app.inject({ method: 'POST', url: `/api/v1/franchises/${franchiseId}/settlements/${settlement.id}/approve`, headers: auth(), payload: {} });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.status).toBe('APPROVED');

    const ledgerCount = await FinancialLedger.countDocuments({ franchiseId });
    expect(ledgerCount).toBeGreaterThanOrEqual(2);

    // Ledger is append-only: update/delete hooks must reject mutations.
    await expect(FinancialLedger.updateOne({ franchiseId }, { $set: { amount: 1 } })).rejects.toThrow(/immutable/);
    await expect(FinancialLedger.deleteMany({ franchiseId })).rejects.toThrow(/immutable/);

    res = await app.inject({ method: 'GET', url: `/api/v1/franchises/${franchiseId}/ledger`, headers: auth() });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.length).toBeGreaterThanOrEqual(2);
    expect((res.json() as any).summary.credits).toBeGreaterThan(0);

    res = await app.inject({ method: 'GET', url: `/api/v1/franchises/${franchiseId}/performance`, headers: auth() });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.branches.total).toBe(1);
    expect((res.json() as any).data.parcels.total).toBeGreaterThanOrEqual(1);

    res = await app.inject({ method: 'POST', url: `/api/v1/franchises/${franchiseId}/documents`, headers: auth(), payload: { title: 'Franchise Agreement', type: 'AGREEMENT', url: 'https://example.com/agreement.pdf' } });
    expect(res.statusCode).toBe(201);
    res = await app.inject({ method: 'GET', url: `/api/v1/franchises/${franchiseId}/documents`, headers: auth() });
    expect((res.json() as any).data.documents).toHaveLength(1);
  });

  it('manages custom roles, permission catalog, assignments, and branch scope isolation', async () => {
    let res = await app.inject({ method: 'GET', url: '/api/v1/permissions', headers: auth() });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.permissions.length).toBeGreaterThan(40);

    res = await app.inject({
      method: 'POST',
      url: '/api/v1/roles',
      headers: auth(),
      payload: { name: 'Branch Auditor', code: 'BRANCH_AUDITOR', scope: 'BRANCH', permissions: ['branches:read', 'reports:view'] },
    });
    expect(res.statusCode).toBe(201);
    const customRoleId = (res.json() as any).data.id;

    res = await app.inject({ method: 'POST', url: `/api/v1/roles/${customRoleId}/permissions`, headers: auth(), payload: { permission: 'transfers:read' } });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.permissions).toContain('transfers:read');

    res = await app.inject({
      method: 'POST',
      url: `/api/v1/users/${branchManagerUserId}/roles`,
      headers: auth(),
      payload: { roleCode: 'BRANCH_MANAGER', branchId, organizationId, franchiseId },
    });
    expect(res.statusCode).toBe(201);
    expect((res.json() as any).data.scope).toBe('BRANCH');

    res = await app.inject({ method: 'GET', url: `/api/v1/users/${branchManagerUserId}/roles`, headers: auth() });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.assignments).toHaveLength(1);
    expect((res.json() as any).data.effectivePermissions).toContain('branches:read');

    // Re-login so the JWT carries the new branch scope.
    branchManagerToken = await login(PHONE_BRANCH_MGR);
    res = await app.inject({ method: 'GET', url: `/api/v1/branches/${otherBranchId}`, headers: auth(branchManagerToken) });
    expect(res.statusCode).toBe(403);
    res = await app.inject({ method: 'GET', url: `/api/v1/branches/${branchId}`, headers: auth(branchManagerToken) });
    expect(res.statusCode).toBe(200);
    res = await app.inject({ method: 'GET', url: '/api/v1/branches', headers: auth(branchManagerToken) });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data).toHaveLength(1);

    res = await app.inject({ method: 'DELETE', url: `/api/v1/roles/${(await app.inject({ method: 'GET', url: '/api/v1/roles?search=GLOBAL_ADMIN', headers: auth() })).json().data[0].id}`, headers: auth() });
    expect(res.statusCode).toBe(400);
  });

  it('supports pricing zones, surcharges, and change history', async () => {
    let res = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing/zones',
      headers: auth(),
      payload: { code: 'DHK-METRO', name: 'Dhaka Metro', type: 'DISTRICT', baseRate: 60, perKgRate: 15, coverage: { districts: ['Dhaka'] } },
    });
    expect(res.statusCode).toBe(201);
    const zoneId = (res.json() as any).data.id;
    res = await app.inject({ method: 'PUT', url: `/api/v1/pricing/zones/${zoneId}`, headers: auth(), payload: { baseRate: 70 } });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.baseRate).toBe(70);

    res = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing/surcharges',
      headers: auth(),
      payload: { code: 'FUEL-5', name: 'Fuel surcharge', type: 'FUEL', amountType: 'PERCENT', amount: 5 },
    });
    expect(res.statusCode).toBe(201);

    res = await app.inject({ method: 'GET', url: '/api/v1/pricing/history', headers: auth() });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.length).toBeGreaterThanOrEqual(3);
  });

  it('supports parcel hold/release and delivery proof/attempts', async () => {
    const parcel = await makeParcel({ status: 'SORTED' });
    let res = await app.inject({ method: 'POST', url: `/api/v1/parcels/${parcel._id}/hold`, headers: auth(), payload: { reason: 'Address verification pending' } });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.parcel.status).toBe('ON_HOLD');
    res = await app.inject({ method: 'POST', url: `/api/v1/parcels/${parcel._id}/release`, headers: auth(), payload: { note: 'Verified' } });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.parcel.status).toBe('SORTED');

    const delivered = await makeParcel({ status: 'DELIVERED', deliveredAt: new Date() });
    const riderUser = await createUser('+8801988800009', 'RIDER');
    const rider = await Rider.create({ userId: String((riderUser as any)._id), phone: '+8801988800009', status: 'ONLINE', isActive: true });
    const assignment = await DeliveryAssignment.create({
      parcelId: delivered._id,
      riderId: String((rider as any)._id),
      assignedBy: 'test',
      status: 'DELIVERED',
      deliveredAt: new Date(),
      otpVerified: true,
      signature: 'https://example.com/signature.png',
      deliveryPhoto: 'https://example.com/photo.jpg',
      deliveryLocation: 'Gulshan, Dhaka',
      deliveryLatitude: 23.79,
      deliveryLongitude: 90.41,
    });
    res = await app.inject({ method: 'GET', url: `/api/v1/deliveries/${assignment._id}/proof`, headers: auth() });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.proof.signature).toBe('https://example.com/signature.png');
    res = await app.inject({ method: 'GET', url: `/api/v1/deliveries/${assignment._id}/attempts`, headers: auth() });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.attempts.length).toBeGreaterThanOrEqual(1);
  });

  it('enforces the COD handover → branch confirmation → finance verification → merchant settlement chain', async () => {
    const riderUser = await createUser('+8801988800010', 'RIDER');
    const rider = await Rider.create({ userId: String((riderUser as any)._id), phone: '+8801988800010', status: 'ONLINE', isActive: true });
    riderId = String((rider as any)._id);
    await RiderWallet.create({ riderId, codBalance: 500, codDeposited: 0 });

    merchantId = crypto.randomUUID();
    await Merchant.create({
      _id: merchantId,
      companyName: 'COD Test Merchant',
      tradeName: 'CODTest',
      registrationNumber: `COD-${Date.now()}`,
      phone: '+8801988800011',
      address: 'Gulshan',
      city: 'Dhaka',
      district: 'Dhaka',
      division: 'Dhaka',
      verificationStatus: 'VERIFIED',
      isActive: true,
    });
    await MerchantWallet.create({ merchantId, balance: 0, pendingBalance: 0, totalEarned: 0, totalWithdrawn: 0 });

    const codParcel = await makeParcel({
      status: 'DELIVERED',
      deliveredAt: new Date(),
      merchantId,
      codAmount: 500,
      codCollection: 500,
      codCollectedAt: new Date(),
      codStatus: 'COLLECTED',
      paymentStatus: 'UNPAID',
    });
    await DeliveryAssignment.create({ parcelId: codParcel._id, riderId, assignedBy: 'test', status: 'DELIVERED', deliveredAt: new Date() });

    let res = await app.inject({
      method: 'POST',
      url: `/api/v1/cod/riders/${riderId}/handover`,
      headers: auth(),
      payload: { parcelIds: [codParcel._id], branchId, method: 'CASH', note: 'Daily handover' },
    });
    expect(res.statusCode).toBe(201);
    const handoverId = (res.json() as any).data.id;
    expect((res.json() as any).data.status).toBe('SUBMITTED');

    res = await app.inject({ method: 'POST', url: `/api/v1/cod/handovers/${handoverId}/confirm`, headers: auth(), payload: {} });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.status).toBe('VERIFIED');

    // Finance verification is still missing: settlement must be blocked.
    const periodStart = new Date(Date.now() - 3600 * 1000).toISOString();
    const periodEnd = new Date(Date.now() + 3600 * 1000).toISOString();
    res = await app.inject({
      method: 'POST',
      url: '/api/v1/cod/merchant-settlements',
      headers: auth(),
      payload: { merchantId, periodStart, periodEnd },
    });
    expect(res.statusCode).toBe(400);
    expect(String((res.json() as any).message)).toContain('incomplete');

    // Approve the handover (finance sign-off) via the COD module.
    res = await app.inject({ method: 'POST', url: '/api/v1/cod/approve', headers: auth(), payload: { depositId: handoverId } });
    expect(res.statusCode).toBe(200);

    const today = new Date().toISOString().slice(0, 10);
    res = await app.inject({ method: 'GET', url: `/api/v1/cod/branches/${branchId}/reconciliation?date=${today}`, headers: auth() });
    expect(res.statusCode).toBe(200);
    const reconciliationId = (res.json() as any).data.id;
    expect((res.json() as any).data.totals.approved).toBe(500);

    res = await app.inject({ method: 'POST', url: `/api/v1/cod/reconciliation/${reconciliationId}/verify`, headers: auth(), payload: {} });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.status).toBe('VERIFIED');
    res = await app.inject({ method: 'POST', url: `/api/v1/cod/reconciliation/${reconciliationId}/close`, headers: auth(), payload: {} });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.status).toBe('CLOSED');

    res = await app.inject({ method: 'GET', url: `/api/v1/cod/merchants/${merchantId}/payable?periodStart=${encodeURIComponent(periodStart)}&periodEnd=${encodeURIComponent(periodEnd)}`, headers: auth() });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.settlementReady).toBe(true);

    res = await app.inject({ method: 'POST', url: '/api/v1/cod/merchant-settlements/calculate', headers: auth(), payload: { merchantId, periodStart, periodEnd } });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.codReconciled).toBe(true);

    res = await app.inject({ method: 'POST', url: '/api/v1/cod/merchant-settlements', headers: auth(), payload: { merchantId, periodStart, periodEnd } });
    expect(res.statusCode).toBe(201);
    const settlementId = (res.json() as any).data.id || (res.json() as any).data._id;

    res = await app.inject({ method: 'POST', url: `/api/v1/cod/merchant-settlements/${settlementId}/approve`, headers: auth(), payload: {} });
    expect(res.statusCode).toBe(200);
    res = await app.inject({ method: 'POST', url: `/api/v1/cod/merchant-settlements/${settlementId}/pay`, headers: auth(), payload: { paymentMethod: 'BANK_TRANSFER', paymentReference: 'Payout-001' } });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.status).toBe('COMPLETED');

    res = await app.inject({ method: 'GET', url: '/api/v1/cod/daily-summary', headers: auth() });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.totals.approved).toBeGreaterThanOrEqual(500);
    res = await app.inject({ method: 'GET', url: '/api/v1/cod/deposits', headers: auth() });
    expect(res.statusCode).toBe(200);
  });

  it('supports hub capacity, vehicle trips/fuel/expenses, claims attachments/history', async () => {
    const hub = await Hub.create({
      name: 'Dhaka Hub',
      code: `HUB-${Date.now()}`,
      type: 'NATIONAL_HUB',
      address: 'Tejgaon',
      city: 'Dhaka',
      district: 'Dhaka',
      division: 'Dhaka',
      phone: '+8801755555555',
      capacity: 100,
    });
    const hubId = String((hub as any)._id);
    await makeParcel({ status: 'ARRIVED_HUB', currentHubId: hubId, weight: 2, codAmount: 300 });

    let res = await app.inject({ method: 'GET', url: `/api/v1/hubs/${hubId}/capacity`, headers: auth() });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.capacity).toBe(100);
    expect((res.json() as any).data.currentParcels).toBe(1);
    res = await app.inject({ method: 'POST', url: `/api/v1/hubs/${hubId}/reconciliation`, headers: auth(), payload: { physicalParcels: 1 } });
    expect(res.statusCode).toBe(201);
    expect((res.json() as any).data.status).toBe('VERIFIED');
    res = await app.inject({ method: 'GET', url: `/api/v1/hubs/${hubId}/reconciliation`, headers: auth() });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.systemParcels).toBe(1);

    const vehicle = await Vehicle.create({ registrationNumber: `DHK-${Date.now()}`, type: 'VAN', ownership: 'COMPANY', status: 'ACTIVE', createdBy: 'test' });
    const vehicleId = String((vehicle as any)._id);
    res = await app.inject({ method: 'POST', url: `/api/v1/vehicles/${vehicleId}/trips`, headers: auth(), payload: { origin: 'Dhaka', destination: 'Chattogram', startOdometer: 1000, endOdometer: 1250, endedAt: new Date().toISOString() } });
    expect(res.statusCode).toBe(201);
    expect((res.json() as any).data.distanceKm).toBe(250);
    res = await app.inject({ method: 'POST', url: `/api/v1/vehicles/${vehicleId}/fuel`, headers: auth(), payload: { liters: 30, amount: 3300, odometerKm: 1250 } });
    expect(res.statusCode).toBe(201);
    res = await app.inject({ method: 'POST', url: `/api/v1/vehicles/${vehicleId}/expenses`, headers: auth(), payload: { category: 'TOLL', amount: 400, description: 'Highway toll' } });
    expect(res.statusCode).toBe(201);
    res = await app.inject({ method: 'GET', url: `/api/v1/vehicles/${vehicleId}/expenses`, headers: auth() });
    expect((res.json() as any).summary.total).toBe(400);

    const claimParcel = await makeParcel({ status: 'DELIVERED', deliveredAt: new Date() });
    const claim = await ParcelClaim.create({
      claimNumber: `CLM-${Date.now()}`,
      parcelId: claimParcel._id,
      claimantRole: 'MERCHANT',
      type: 'DAMAGED',
      description: 'Box was crushed',
      createdBy: String((await User.findById((await User.findOne({ phone: PHONE_ADMIN }).lean() as any)._id))?._id || 'admin'),
    });
    const claimId = String((claim as any)._id);
    res = await app.inject({ method: 'POST', url: `/api/v1/claims/${claimId}/attachments`, headers: auth(), payload: { title: 'Damage photo', url: 'https://example.com/damage.jpg' } });
    expect(res.statusCode).toBe(201);
    res = await app.inject({ method: 'GET', url: `/api/v1/claims/${claimId}/attachments`, headers: auth() });
    expect((res.json() as any).data.attachments).toHaveLength(1);
    res = await app.inject({ method: 'GET', url: `/api/v1/claims/${claimId}/history`, headers: auth() });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.history.length).toBeGreaterThanOrEqual(2);
  });

  it('supports employees, payroll approval/payment, and ledger posting', async () => {
    let res = await app.inject({
      method: 'POST',
      url: '/api/v1/employees',
      headers: auth(),
      payload: {
        employeeCode: 'EMP-001',
        fullName: 'Rahim Uddin',
        phone: '+8801766666666',
        designation: 'Branch Officer',
        department: 'Operations',
        organizationId,
        franchiseId,
        branchId,
        salary: 25000,
      },
    });
    expect(res.statusCode).toBe(201);
    const employeeId = (res.json() as any).data.id;

    res = await app.inject({ method: 'POST', url: `/api/v1/employees/${employeeId}/documents`, headers: auth(), payload: { title: 'NID', url: 'https://example.com/nid.pdf' } });
    expect(res.statusCode).toBe(201);
    res = await app.inject({ method: 'POST', url: `/api/v1/employees/${employeeId}/branches`, headers: auth(), payload: { branchId } });
    expect(res.statusCode).toBe(201);
    res = await app.inject({ method: 'GET', url: `/api/v1/employees/${employeeId}/branches`, headers: auth() });
    expect((res.json() as any).data.branchIds).toContain(branchId);

    res = await app.inject({ method: 'POST', url: '/api/v1/payroll', headers: auth(), payload: { employeeId, month: '2026-12', basicSalary: 25000, allowances: 3000, deductions: 1000 } });
    expect(res.statusCode).toBe(201);
    const payrollId = (res.json() as any).data.id;
    expect((res.json() as any).data.netPayable).toBe(27000);
    res = await app.inject({ method: 'POST', url: `/api/v1/payroll/${payrollId}/approve`, headers: auth(), payload: {} });
    expect(res.statusCode).toBe(200);
    res = await app.inject({ method: 'POST', url: `/api/v1/payroll/${payrollId}/pay`, headers: auth(), payload: { paymentMethod: 'BANK_TRANSFER', paymentReference: 'SAL-001' } });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.status).toBe('PAID');
    const payrollLedger = await FinancialLedger.findOne({ referenceType: 'Payroll', referenceId: payrollId }).lean();
    expect(payrollLedger).toBeTruthy();
  });

  it('supports SLA rules/violations, fraud rules/check/investigation, and inventory adjustments', async () => {
    let res = await app.inject({ method: 'POST', url: '/api/v1/sla/rules', headers: auth(), payload: { code: 'SLA-DEL-1', name: 'Delivery within 1 minute', metric: 'DELIVERY_TIME', targetMinutes: 1 } });
    expect(res.statusCode).toBe(201);
    const slaRuleId = (res.json() as any).data.id;
    const lateParcel = await makeParcel({ status: 'DELIVERED', deliveredAt: new Date() });
    await Parcel.collection.updateOne({ _id: lateParcel._id as any }, { $set: { createdAt: new Date(Date.now() - 3600 * 1000) } });
    res = await app.inject({ method: 'GET', url: '/api/v1/sla/violations', headers: auth() });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.length).toBeGreaterThanOrEqual(1);
    res = await app.inject({ method: 'GET', url: '/api/v1/sla/reports', headers: auth() });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.rules[0].ruleId).toBe(slaRuleId);

    res = await app.inject({ method: 'POST', url: '/api/v1/fraud/rules', headers: auth(), payload: { code: 'FRD-COD-1', name: 'High COD', type: 'MAX_COD', threshold: 5000, severity: 'HIGH', conditions: {} } });
    expect(res.statusCode).toBe(201);
    res = await app.inject({ method: 'POST', url: '/api/v1/fraud/check', headers: auth(), payload: { merchantId, codAmount: 8000, weight: 2 } });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.triggeredCount).toBeGreaterThanOrEqual(1);
    const alertId = (res.json() as any).data.alerts[0].id;
    res = await app.inject({ method: 'GET', url: '/api/v1/fraud/alerts', headers: auth() });
    expect((res.json() as any).data.length).toBeGreaterThanOrEqual(1);
    res = await app.inject({ method: 'POST', url: `/api/v1/fraud/${alertId}/investigate`, headers: auth(), payload: { status: 'INVESTIGATING', note: 'Checking merchant history' } });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.status).toBe('INVESTIGATING');

    res = await app.inject({ method: 'POST', url: '/api/v1/inventory', headers: auth(), payload: { sku: 'BOX-SMALL', name: 'Small Parcel Box', category: 'PACKAGING', quantity: 100, reorderLevel: 15, unitCost: 20, hubId: (await Hub.findOne().lean() as any)._id } });
    expect(res.statusCode).toBe(201);
    const itemId = (res.json() as any).data.id;
    res = await app.inject({ method: 'POST', url: '/api/v1/inventory/adjustments', headers: auth(), payload: { itemId, type: 'OUT', quantity: 5, reason: 'Damaged boxes' } });
    expect(res.statusCode).toBe(201);
    expect((res.json() as any).data.item.quantity).toBe(95);
    res = await app.inject({ method: 'POST', url: '/api/v1/inventory/reconciliation', headers: auth(), payload: { counts: [{ itemId, countedQuantity: 94 }], apply: true } });
    expect(res.statusCode).toBe(201);
    expect((res.json() as any).data.status).toBe('DISCREPANCY');
    res = await app.inject({ method: 'GET', url: `/api/v1/inventory/${itemId}`, headers: auth() });
    expect((res.json() as any).data.quantity).toBe(94);
  });

  it('supports developer API keys/webhooks/logs and system security/audit/health/backups/jobs APIs', async () => {
    let res = await app.inject({ method: 'POST', url: '/api/v1/developer/api-keys', headers: auth(), payload: { merchantId, label: 'Integration key', permissions: ['parcels:read'] } });
    expect(res.statusCode).toBe(201);
    const keyId = (res.json() as any).data.id;
    expect((res.json() as any).data.key.startsWith('cc_')).toBe(true);
    res = await app.inject({ method: 'GET', url: `/api/v1/developer/api-keys?merchantId=${merchantId}`, headers: auth() });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data[0].key).toBeUndefined();
    res = await app.inject({ method: 'DELETE', url: `/api/v1/developer/api-keys/${keyId}`, headers: auth() });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.isActive).toBe(false);

    res = await app.inject({ method: 'POST', url: '/api/v1/developer/webhooks', headers: auth(), payload: { merchantId, url: 'https://example.com/hooks/crosscart', events: ['parcel.created', 'parcel.delivered'] } });
    expect(res.statusCode).toBe(201);
    expect((res.json() as any).data.secret.startsWith('whsec_')).toBe(true);
    res = await app.inject({ method: 'GET', url: `/api/v1/developer/webhooks?merchantId=${merchantId}`, headers: auth() });
    expect((res.json() as any).data[0].secret).toBeUndefined();
    res = await app.inject({ method: 'GET', url: `/api/v1/developer/logs?merchantId=${merchantId}`, headers: auth() });
    expect(res.statusCode).toBe(200);

    res = await app.inject({ method: 'GET', url: '/health/live', headers: auth() });
    expect(res.statusCode).toBe(200);
    res = await app.inject({ method: 'GET', url: '/health/ready', headers: auth() });
    expect(res.statusCode).toBe(200);
    res = await app.inject({ method: 'GET', url: '/api/v1/health/live', headers: auth() });
    expect(res.statusCode).toBe(200);

    const log = await AuditLog.create({
      action: 'SETTINGS_UPDATED',
      actorId: branchManagerUserId,
      actorRole: 'BRANCH_MANAGER',
      resourceType: 'settings',
      resourceId: 'test-settings',
      details: JSON.stringify({ key: 'test', secret: 'should-redact' }),
    });
    const logId = String((log as any)._id);
    res = await app.inject({ method: 'GET', url: `/api/v1/audit/${logId}`, headers: auth() });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.details.key).toBe('test');
    res = await app.inject({ method: 'GET', url: '/api/v1/audit/export', headers: auth() });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.body).toContain('SETTINGS_UPDATED');

    res = await app.inject({ method: 'GET', url: '/api/v1/security/events', headers: auth() });
    expect(res.statusCode).toBe(200);
    res = await app.inject({ method: 'GET', url: '/api/v1/security/login-attempts', headers: auth() });
    expect(res.statusCode).toBe(200);
    res = await app.inject({ method: 'POST', url: '/api/v1/security/sessions/revoke-all', headers: auth(), payload: {} });
    expect(res.statusCode).toBe(200);

    res = await app.inject({ method: 'POST', url: '/api/v1/backups', headers: auth(), payload: { type: 'DATABASE', note: 'Manual backup' } });
    expect(res.statusCode).toBe(201);
    res = await app.inject({ method: 'GET', url: '/api/v1/backups', headers: auth() });
    expect((res.json() as any).data.length).toBeGreaterThanOrEqual(1);

    const job = await BackgroundJob.create({ queue: 'settlement', jobName: 'retry-test', status: 'FAILED', lastError: 'boom', createdBy: branchManagerUserId });
    const jobId = String((job as any)._id);
    res = await app.inject({ method: 'GET', url: '/api/v1/jobs', headers: auth() });
    expect(res.statusCode).toBe(200);
    res = await app.inject({ method: 'GET', url: `/api/v1/jobs/${jobId}`, headers: auth() });
    expect(res.statusCode).toBe(200);
    res = await app.inject({ method: 'POST', url: `/api/v1/jobs/${jobId}/retry`, headers: auth(), payload: {} });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.status).toBe('QUEUED');
    res = await app.inject({ method: 'GET', url: '/api/v1/system/queues', headers: auth() });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.queues.settlement).toBeTruthy();
    res = await app.inject({ method: 'GET', url: '/api/v1/system/errors', headers: auth() });
    expect(res.statusCode).toBe(200);
  });
});
