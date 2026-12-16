import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/index.js';
import { User, Rider, Parcel, DeliveryAssignment } from '@dbmodels/models/index.js';
import {
  RiderLocation,
  RiderLocationArchive,
  RiderTrackingSession,
} from '@dbmodels/tracking.models.js';
import { hashPassword } from '../../src/core/security/encryption.js';
import { riderTrackingService } from '@modules/tracking/services/rider-tracking.service.js';

let app: Awaited<ReturnType<typeof buildApp>>;

let adminHeaders: Record<string, string>;
let customerHeaders: Record<string, string>;
let rider1Headers: Record<string, string>;
let rider2Headers: Record<string, string>;
let hubAHeaders: Record<string, string>;
let hubBHeaders: Record<string, string>;

let rider1Id: string;
let rider2Id: string;
let staleRiderId: string;
let parcelId: string;
let trackingNumber: string;
let sessionId = '';
let shiftId = '';

const HUB_A = 'hub-tracking-a';
const HUB_B = 'hub-tracking-b';

async function createAccount(options: {
  role: string;
  phone: string;
  fullName: string;
  hubId?: string;
}) {
  const id = crypto.randomUUID();
  await User.create({
    _id: id,
    phone: options.phone,
    passwordHash: await hashPassword('password123'),
    fullName: options.fullName,
    role: options.role,
    hubId: options.hubId,
    isActive: true,
    isVerified: true,
  });
  const login = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { phone: options.phone, password: 'password123' },
  });
  expect(login.statusCode).toBe(200);
  return {
    id,
    headers: { authorization: `Bearer ${login.json().data.accessToken}` },
  };
}

function authHeaders(headers: Record<string, string>) {
  return { ...headers, 'content-type': 'application/json' };
}

beforeAll(async () => {
  app = await buildApp();
  await app.ready();

  adminHeaders = (await createAccount({ role: 'ADMIN', phone: '+8801977000001', fullName: 'Admin Track' })).headers;
  customerHeaders = (await createAccount({ role: 'CUSTOMER', phone: '+8801977000002', fullName: 'Customer Track' })).headers;
  hubAHeaders = (
    await createAccount({ role: 'HUB_MANAGER', phone: '+8801977000003', fullName: 'Hub A Manager', hubId: HUB_A })
  ).headers;
  hubBHeaders = (
    await createAccount({ role: 'HUB_MANAGER', phone: '+8801977000004', fullName: 'Hub B Manager', hubId: HUB_B })
  ).headers;

  const rider1 = await createAccount({ role: 'RIDER', phone: '+8801977000005', fullName: 'Rider One' });
  rider1Headers = rider1.headers;
  const rider1Doc = await Rider.create({
    userId: rider1.id,
    phone: '+8801977000005',
    hubId: HUB_A,
    status: 'OFFLINE',
  });
  rider1Id = String(rider1Doc._id);

  const rider2 = await createAccount({ role: 'RIDER', phone: '+8801977000006', fullName: 'Rider Two' });
  rider2Headers = rider2.headers;
  const rider2Doc = await Rider.create({
    userId: rider2.id,
    phone: '+8801977000006',
    hubId: HUB_B,
    status: 'OFFLINE',
  });
  rider2Id = String(rider2Doc._id);

  // A second rider in HUB_A with an active session whose GPS went stale two
  // hours ago, to verify stale flagging in active-riders listing.
  const staleUser = await createAccount({ role: 'RIDER', phone: '+8801977000007', fullName: 'Stale Rider' });
  const staleRiderDoc = await Rider.create({
    userId: staleUser.id,
    phone: '+8801977000007',
    hubId: HUB_A,
    status: 'ON_DELIVERY',
  });
  staleRiderId = String(staleRiderDoc._id);
  const oldTimestamp = new Date(Date.now() - 2 * 60 * 60 * 1000);
  await RiderTrackingSession.create({
    riderId: staleRiderId,
    shiftId: `shift-stale-${Date.now()}`,
    status: 'ACTIVE',
    startedAt: oldTimestamp,
    lastLocationAt: oldTimestamp,
    lastLocation: {
      latitude: 23.75,
      longitude: 90.38,
      accuracy: 20,
      speed: 0,
      heading: 0,
      timestamp: oldTimestamp,
      shipmentId: null,
    },
  });

  trackingNumber = `CC-TRK-${Date.now()}`;
  const parcel = await Parcel.create({
    trackingNumber,
    userId: (await User.findOne({ phone: '+8801977000002' }).lean())!._id,
    senderName: 'Sender',
    senderPhone: '+8801700000010',
    recipientName: 'Recipient',
    recipientPhone: '+8801700000011',
    recipientAddress: 'House 1, Dhaka',
    recipientCity: 'Dhaka',
    recipientDistrict: 'Dhaka',
    recipientDivision: 'Dhaka',
    weight: 1,
    status: 'OUT_FOR_DELIVERY',
    deliveryAssignedTo: rider1Id,
  });
  parcelId = String(parcel._id);
  await DeliveryAssignment.create({
    parcelId,
    riderId: rider1Id,
    assignedBy: 'test',
    status: 'IN_TRANSIT',
  });
});

afterAll(async () => {
  await app.close();
});

describe('rider live tracking lifecycle + scoping', () => {
  it('starts one idempotent tracking shift for the rider only', async () => {
    const unauthorized = await app.inject({
      method: 'POST',
      url: '/api/v1/rider/tracking/start',
      headers: authHeaders(customerHeaders),
      payload: {},
    });
    expect(unauthorized.statusCode).toBe(403);

    const start = await app.inject({
      method: 'POST',
      url: '/api/v1/rider/tracking/start',
      headers: authHeaders(rider1Headers),
      payload: { deviceInfo: 'integration-test-device' },
    });
    expect(start.statusCode).toBe(201);
    const data = start.json().data;
    expect(data.created).toBe(true);
    expect(data.session.status).toBe('ACTIVE');
    expect(data.rider.id).toBe(rider1Id);
    expect(data.rider.status).toBe('ONLINE');
    sessionId = data.session.id;
    shiftId = data.session.shiftId;
    expect(shiftId).toBeTruthy();

    const again = await app.inject({
      method: 'POST',
      url: '/api/v1/rider/tracking/start',
      headers: authHeaders(rider1Headers),
      payload: {},
    });
    expect(again.statusCode).toBe(200);
    expect(again.json().data.created).toBe(false);
    expect(again.json().data.session.id).toBe(sessionId);
  });

  it('records GPS samples with shipment association, idempotency and duplicate suppression', async () => {
    const sampledAt = new Date().toISOString();
    const first = await app.inject({
      method: 'POST',
      url: '/api/v1/rider/tracking/location',
      headers: authHeaders(rider1Headers),
      payload: {
        latitude: 23.8103,
        longitude: 90.4125,
        accuracy: 12,
        altitude: 8,
        speed: 4.5,
        heading: 90,
        timestamp: sampledAt,
        shipmentId: parcelId,
        sampleId: 'test-sample-dup-1',
      },
    });
    expect(first.statusCode).toBe(200);
    const firstData = first.json().data;
    expect(firstData.accepted).toBe(true);
    expect(firstData.duplicate).toBe(false);
    expect(firstData.shipmentId).toBe(parcelId);
    expect(firstData.trackingNumber).toBe(trackingNumber);
    expect(firstData.location).toMatchObject({
      latitude: 23.8103,
      longitude: 90.4125,
      accuracy: 12,
      speed: 4.5,
      heading: 90,
      source: 'HTTP',
      clientSampleId: 'test-sample-dup-1',
      shipmentId: parcelId,
    });
    expect(firstData.location.location.coordinates).toEqual([90.4125, 23.8103]);

    // Re-sending the same offline sample must not create a second row.
    const duplicate = await app.inject({
      method: 'POST',
      url: '/api/v1/rider/tracking/location',
      headers: authHeaders(rider1Headers),
      payload: {
        latitude: 23.8103,
        longitude: 90.4125,
        accuracy: 12,
        sampleId: 'test-sample-dup-1',
      },
    });
    expect(duplicate.statusCode).toBe(200);
    expect(duplicate.json().data.duplicate).toBe(true);
    expect(duplicate.json().data.location.id).toBe(firstData.location.id);

    // Another rider may not publish a location for rider1's shift.
    const foreignShift = await app.inject({
      method: 'POST',
      url: '/api/v1/rider/tracking/location',
      headers: authHeaders(rider2Headers),
      payload: { latitude: 23.8, longitude: 90.4, shiftId },
    });
    expect(foreignShift.statusCode).toBe(404);

    // A shipment not assigned to the rider is rejected.
    const otherParcel = await Parcel.create({
      trackingNumber: `CC-OTHER-${Date.now()}`,
      senderName: 'Sender',
      senderPhone: '+8801700000020',
      recipientName: 'Recipient',
      recipientPhone: '+8801700000021',
      recipientAddress: 'House 2, Dhaka',
      recipientCity: 'Dhaka',
      recipientDistrict: 'Dhaka',
      recipientDivision: 'Dhaka',
      weight: 1,
    });
    const foreignParcel = await app.inject({
      method: 'POST',
      url: '/api/v1/rider/tracking/location',
      headers: authHeaders(rider1Headers),
      payload: {
        latitude: 23.811,
        longitude: 90.413,
        shipmentId: String(otherParcel._id),
      },
    });
    expect(foreignParcel.statusCode).toBe(403);

    // A later sample without shipmentId inherits the session's active shipment.
    const second = await app.inject({
      method: 'POST',
      url: '/api/v1/rider/tracking/location',
      headers: authHeaders(rider1Headers),
      payload: { latitude: 23.8203, longitude: 90.4125, accuracy: 10, sampleId: 'test-sample-2' },
    });
    expect(second.statusCode).toBe(200);
    expect(second.json().data.duplicate).toBe(false);
    expect(second.json().data.shipmentId).toBe(parcelId);

    const invalid = await app.inject({
      method: 'POST',
      url: '/api/v1/rider/tracking/location',
      headers: authHeaders(rider1Headers),
      payload: { latitude: 123, longitude: 90.4 },
    });
    expect(invalid.statusCode).toBe(422);
  });

  it('pauses samples during a break and resumes cleanly', async () => {
    const pause = await app.inject({
      method: 'POST',
      url: '/api/v1/rider/tracking/break',
      headers: authHeaders(rider1Headers),
      payload: { reason: 'Lunch' },
    });
    expect(pause.statusCode).toBe(200);
    expect(pause.json().data.session.status).toBe('ON_BREAK');
    expect(pause.json().data.rider.status).toBe('ON_BREAK');

    const duringBreak = await app.inject({
      method: 'POST',
      url: '/api/v1/rider/tracking/location',
      headers: authHeaders(rider1Headers),
      payload: { latitude: 23.8303, longitude: 90.4125, sampleId: 'test-sample-break' },
    });
    expect(duringBreak.statusCode).toBe(409);

    const resume = await app.inject({
      method: 'POST',
      url: '/api/v1/rider/tracking/resume',
      headers: authHeaders(rider1Headers),
      payload: {},
    });
    expect(resume.statusCode).toBe(200);
    expect(resume.json().data.session.status).toBe('ACTIVE');
    expect(resume.json().data.rider.status).toBe('ONLINE');

    const afterResume = await app.inject({
      method: 'POST',
      url: '/api/v1/rider/tracking/location',
      headers: authHeaders(rider1Headers),
      payload: { latitude: 23.8403, longitude: 90.4125, accuracy: 9, sampleId: 'test-sample-3' },
    });
    expect(afterResume.statusCode).toBe(200);
    expect(afterResume.json().data.duplicate).toBe(false);
  });

  it('enforces role and ownership policy on latest, history and admin active riders', async () => {
    const latestOwn = await app.inject({
      method: 'GET',
      url: '/api/v1/rider/tracking/latest',
      headers: rider1Headers,
    });
    expect(latestOwn.statusCode).toBe(200);
    expect(latestOwn.json().data).toMatchObject({
      stale: false,
      staleAfterSeconds: expect.any(Number),
      updateIntervalMs: expect.any(Number),
      distanceThresholdM: expect.any(Number),
    });
    expect(latestOwn.json().data.rider.id).toBe(rider1Id);
    expect(latestOwn.json().data.rider.currentLatitude).toBe(23.8403);
    expect(latestOwn.json().data.session.status).toBe('ACTIVE');
    expect(latestOwn.json().data.location.latitude).toBe(23.8403);

    const latestOtherRider = await app.inject({
      method: 'GET',
      url: `/api/v1/rider/tracking/latest?riderId=${rider1Id}`,
      headers: rider2Headers,
    });
    expect(latestOtherRider.statusCode).toBe(403);

    const latestRider2 = await app.inject({
      method: 'GET',
      url: '/api/v1/rider/tracking/latest',
      headers: rider2Headers,
    });
    expect(latestRider2.statusCode).toBe(200);
    expect(latestRider2.json().data.stale).toBe(true);
    expect(latestRider2.json().data.session).toBeNull();
    expect(latestRider2.json().data.location).toBeNull();

    const historyOwn = await app.inject({
      method: 'GET',
      url: '/api/v1/rider/tracking/history?limit=50',
      headers: rider1Headers,
    });
    expect(historyOwn.statusCode).toBe(200);
    expect(historyOwn.json().data.length).toBeGreaterThanOrEqual(3);
    expect(historyOwn.json().meta.total).toBeGreaterThanOrEqual(3);
    expect(historyOwn.json().data[0].latitude).toBe(23.8403);

    const historyOtherRider = await app.inject({
      method: 'GET',
      url: `/api/v1/rider/tracking/history?riderId=${rider1Id}`,
      headers: rider2Headers,
    });
    expect(historyOtherRider.statusCode).toBe(403);

    const customerAdminList = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/tracking/active-riders',
      headers: customerHeaders,
    });
    expect(customerAdminList.statusCode).toBe(403);

    const adminList = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/tracking/active-riders',
      headers: adminHeaders,
    });
    expect(adminList.statusCode).toBe(200);
    const adminBody = adminList.json();
    const ids = adminBody.data.map((item: any) => item.riderId);
    expect(ids).toContain(rider1Id);
    expect(ids).toContain(staleRiderId);
    const activeEntry = adminBody.data.find((item: any) => item.riderId === rider1Id);
    expect(activeEntry).toMatchObject({
      stale: false,
      sessionStatus: 'ACTIVE',
      currentShipmentId: parcelId,
      shipment: { id: parcelId, trackingNumber },
      lastLocation: { latitude: 23.8403, longitude: 90.4125 },
    });
    const staleEntry = adminBody.data.find((item: any) => item.riderId === staleRiderId);
    expect(staleEntry.stale).toBe(true);
    expect(staleEntry.ageSeconds).toBeGreaterThan(120);
    expect(adminBody.summary.stale).toBe(1);
    expect(adminBody.summary.activeSessions).toBe(2);
    expect(adminBody.filters).toMatchObject({ hubId: null, shipmentId: null });

    const filteredByHubA = await app.inject({
      method: 'GET',
      url: `/api/v1/admin/tracking/active-riders?hubId=${HUB_A}`,
      headers: adminHeaders,
    });
    expect(filteredByHubA.statusCode).toBe(200);
    expect(filteredByHubA.json().data.every((item: any) => item.hubId === HUB_A)).toBe(true);
    expect(filteredByHubA.json().data.map((item: any) => item.riderId)).toEqual(
      expect.arrayContaining([rider1Id, staleRiderId]),
    );

    const filteredByHubB = await app.inject({
      method: 'GET',
      url: `/api/v1/admin/tracking/active-riders?hubId=${HUB_B}`,
      headers: adminHeaders,
    });
    expect(filteredByHubB.statusCode).toBe(200);
    expect(filteredByHubB.json().data).toHaveLength(0);

    const filteredByShipment = await app.inject({
      method: 'GET',
      url: `/api/v1/admin/tracking/active-riders?shipmentId=${trackingNumber}`,
      headers: adminHeaders,
    });
    expect(filteredByShipment.statusCode).toBe(200);
    expect(filteredByShipment.json().data.map((item: any) => item.riderId)).toEqual([rider1Id]);

    const filteredByStatus = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/tracking/active-riders?status=ON_BREAK',
      headers: adminHeaders,
    });
    expect(filteredByStatus.statusCode).toBe(200);
    expect(filteredByStatus.json().data).toHaveLength(0);

    const filteredBySearch = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/tracking/active-riders?search=Rider%20One',
      headers: adminHeaders,
    });
    expect(filteredBySearch.statusCode).toBe(200);
    expect(filteredBySearch.json().data.map((item: any) => item.riderId)).toEqual([rider1Id]);

    // Hub managers are pinned to their own hub.
    const hubAList = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/tracking/active-riders',
      headers: hubAHeaders,
    });
    expect(hubAList.statusCode).toBe(200);
    expect(hubAList.json().data.map((item: any) => item.riderId)).toContain(rider1Id);
    expect(hubAList.json().data.map((item: any) => item.riderId)).not.toContain(rider2Id);
    expect(hubAList.json().filters.hubId).toBe(HUB_A);

    const hubBList = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/tracking/active-riders',
      headers: hubBHeaders,
    });
    expect(hubBList.statusCode).toBe(200);
    expect(hubBList.json().data).toHaveLength(0);

    const hubBOtherHub = await app.inject({
      method: 'GET',
      url: `/api/v1/admin/tracking/active-riders?hubId=${HUB_A}`,
      headers: hubBHeaders,
    });
    expect(hubBOtherHub.statusCode).toBe(403);

    const hubBHistory = await app.inject({
      method: 'GET',
      url: `/api/v1/admin/tracking/riders/${rider1Id}/history`,
      headers: hubBHeaders,
    });
    expect(hubBHistory.statusCode).toBe(403);

    const hubAHistory = await app.inject({
      method: 'GET',
      url: `/api/v1/admin/tracking/riders/${rider1Id}/history?limit=10&page=1`,
      headers: hubAHeaders,
    });
    expect(hubAHistory.statusCode).toBe(200);
    expect(hubAHistory.json().data.length).toBeGreaterThan(0);
    expect(hubAHistory.json().meta).toMatchObject({ page: 1, limit: 10 });

    const adminLatestForRider2 = await app.inject({
      method: 'GET',
      url: `/api/v1/rider/tracking/latest?riderId=${rider2Id}`,
      headers: adminHeaders,
    });
    expect(adminLatestForRider2.statusCode).toBe(200);
    expect(adminLatestForRider2.json().data.rider.id).toBe(rider2Id);
  });

  it('lists tracking sessions and returns scoped session routes', async () => {
    const sessions = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/tracking/sessions?status=ACTIVE',
      headers: adminHeaders,
    });
    expect(sessions.statusCode).toBe(200);
    expect(sessions.json().data.some((s: any) => s.id === sessionId)).toBe(true);

    const invalidStatus = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/tracking/sessions?status=NOPE',
      headers: adminHeaders,
    });
    expect(invalidStatus.statusCode).toBe(400);

    const invalidLimit = await app.inject({
      method: 'GET',
      url: '/api/v1/rider/tracking/history?limit=500',
      headers: rider1Headers,
    });
    expect(invalidLimit.statusCode).toBe(422);

    const route = await app.inject({
      method: 'GET',
      url: `/api/v1/admin/tracking/sessions/${sessionId}/route`,
      headers: adminHeaders,
    });
    expect(route.statusCode).toBe(200);
    const routeData = route.json().data;
    expect(routeData.session.id).toBe(sessionId);
    expect(routeData.locations.length).toBeGreaterThanOrEqual(3);
    expect(routeData.route.geometry.type).toBe('LineString');
    expect(routeData.route.geometry.coordinates.length).toBe(routeData.locations.length);

    const hubARoute = await app.inject({
      method: 'GET',
      url: `/api/v1/admin/tracking/sessions/${sessionId}/route`,
      headers: hubAHeaders,
    });
    expect(hubARoute.statusCode).toBe(200);

    const hubBRoute = await app.inject({
      method: 'GET',
      url: `/api/v1/admin/tracking/sessions/${sessionId}/route`,
      headers: hubBHeaders,
    });
    expect(hubBRoute.statusCode).toBe(403);

    const customerSessions = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/tracking/sessions',
      headers: customerHeaders,
    });
    expect(customerSessions.statusCode).toBe(403);
  });

  it('stops the shift idempotently and blocks further location writes', async () => {
    const stop = await app.inject({
      method: 'POST',
      url: '/api/v1/rider/tracking/stop',
      headers: authHeaders(rider1Headers),
      payload: {
        reason: 'End of shift',
        latitude: 23.8503,
        longitude: 90.4125,
        accuracy: 8,
      },
    });
    expect(stop.statusCode).toBe(200);
    expect(stop.json().data.stopped).toBe(true);
    expect(stop.json().data.session.status).toBe('COMPLETED');
    expect(stop.json().data.session.endedAt).toBeTruthy();
    expect(stop.json().data.rider.status).toBe('OFFLINE');

    const stopAgain = await app.inject({
      method: 'POST',
      url: '/api/v1/rider/tracking/stop',
      headers: authHeaders(rider1Headers),
      payload: {},
    });
    expect(stopAgain.statusCode).toBe(200);
    expect(stopAgain.json().data.alreadyStopped).toBe(true);
    expect(stopAgain.json().data.stopped).toBe(false);

    const afterStop = await app.inject({
      method: 'POST',
      url: '/api/v1/rider/tracking/location',
      headers: authHeaders(rider1Headers),
      payload: { latitude: 23.86, longitude: 90.42, sampleId: 'test-sample-after-stop' },
    });
    expect(afterStop.statusCode).toBe(400);

    const breakWithoutSession = await app.inject({
      method: 'POST',
      url: '/api/v1/rider/tracking/break',
      headers: authHeaders(rider1Headers),
      payload: {},
    });
    expect(breakWithoutSession.statusCode).toBe(400);

    const adminListAfterStop = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/tracking/active-riders',
      headers: adminHeaders,
    });
    expect(adminListAfterStop.statusCode).toBe(200);
    const ids = adminListAfterStop.json().data.map((item: any) => item.riderId);
    expect(ids).not.toContain(rider1Id);
    expect(ids).toContain(staleRiderId);

    const sessions = await app.inject({
      method: 'GET',
      url: '/api/v1/rider/tracking/sessions',
      headers: rider1Headers,
    });
    expect(sessions.statusCode).toBe(200);
    expect(sessions.json().data[0]).toMatchObject({
      id: sessionId,
      status: 'COMPLETED',
      endedReason: 'End of shift',
    });
  });

  it('archives expired location rows out of the live collection', async () => {
    const oldTime = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000);
    const expired = await RiderLocation.create({
      riderId: rider1Id,
      shiftId,
      latitude: 23.7,
      longitude: 90.3,
      timestamp: oldTime,
      location: { type: 'Point', coordinates: [90.3, 23.7] },
      createdAt: oldTime,
      expiresAt: new Date(Date.now() - 60 * 60 * 1000),
    });
    const expiredId = String(expired._id);

    const result = await riderTrackingService.archiveAndCleanupExpiredLocations(new Date());
    expect(result.archived).toBeGreaterThanOrEqual(1);
    expect(result.deleted).toBeGreaterThanOrEqual(1);

    expect(await RiderLocation.findById(expiredId).lean()).toBeNull();
    const archived = await RiderLocationArchive.findOne({ riderId: rider1Id, timestamp: oldTime }).lean();
    expect(archived).toBeTruthy();
    expect(archived?.latitude).toBe(23.7);

    // Recent rows remain in the live collection.
    const recentCount = await RiderLocation.countDocuments({ riderId: rider1Id });
    expect(recentCount).toBeGreaterThanOrEqual(3);
  });

  it('moves automatic shipment association to the next active delivery after a parcel completes', async () => {
    const rider3 = await createAccount({
      role: 'RIDER',
      phone: '+8801977000008',
      fullName: 'Rider Three',
      hubId: HUB_A,
    });
    const rider3Doc = await Rider.create({
      userId: rider3.id,
      phone: '+8801977000008',
      hubId: HUB_A,
      status: 'OFFLINE',
    });
    const rider3Id = String(rider3Doc._id);

    const makeParcel = (suffix: string, status: string) =>
      Parcel.create({
        trackingNumber: `CC-ASSOC-${suffix}-${Date.now()}`,
        senderName: 'Sender',
        senderPhone: '+8801700000040',
        recipientName: 'Recipient',
        recipientPhone: '+8801700000041',
        recipientAddress: 'House 4, Dhaka',
        recipientCity: 'Dhaka',
        recipientDistrict: 'Dhaka',
        recipientDivision: 'Dhaka',
        weight: 1,
        status,
        deliveryAssignedTo: rider3Id,
      });

    const parcelA = await makeParcel('A', 'OUT_FOR_DELIVERY');
    const parcelB = await makeParcel('B', 'RIDER_ASSIGNED');
    const assignmentA = await DeliveryAssignment.create({
      parcelId: String(parcelA._id),
      riderId: rider3Id,
      assignedBy: 'test',
      status: 'IN_TRANSIT',
    });
    await DeliveryAssignment.create({
      parcelId: String(parcelB._id),
      riderId: rider3Id,
      assignedBy: 'test',
      status: 'ASSIGNED',
    });
    const headers = authHeaders(rider3.headers);

    const start = await app.inject({
      method: 'POST',
      url: '/api/v1/rider/tracking/start',
      headers,
      payload: {},
    });
    expect(start.statusCode).toBe(201);

    const first = await app.inject({
      method: 'POST',
      url: '/api/v1/rider/tracking/location',
      headers,
      payload: {
        latitude: 23.801,
        longitude: 90.401,
        shipmentId: String(parcelA._id),
        sampleId: 'assoc-sample-1',
      },
    });
    expect(first.statusCode).toBe(200);
    expect(first.json().data.shipmentId).toBe(String(parcelA._id));

    // Complete parcel A; the next sample must attach to parcel B instead.
    await Parcel.updateOne({ _id: parcelA._id }, { $set: { status: 'DELIVERED' } });
    await DeliveryAssignment.updateOne({ _id: assignmentA._id }, { $set: { status: 'DELIVERED' } });

    const second = await app.inject({
      method: 'POST',
      url: '/api/v1/rider/tracking/location',
      headers,
      payload: {
        latitude: 23.802,
        longitude: 90.402,
        sampleId: 'assoc-sample-2',
      },
    });
    expect(second.statusCode).toBe(200);
    expect(second.json().data.shipmentId).toBe(String(parcelB._id));
    expect(second.json().data.session.currentShipmentId).toBe(String(parcelB._id));

    const stop = await app.inject({
      method: 'POST',
      url: '/api/v1/rider/tracking/stop',
      headers,
      payload: { reason: 'Done' },
    });
    expect(stop.statusCode).toBe(200);
    expect(stop.json().data.session.status).toBe('COMPLETED');
  });
});
