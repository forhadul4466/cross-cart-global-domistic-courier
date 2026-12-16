import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/index.js';
import { User, Parcel, Rider, DeliveryAssignment } from '@dbmodels/models/index.js';
import { AddressLocation } from '@dbmodels/tracking.models.js';
import { hashPassword } from '../../src/core/security/encryption.js';
import { ParcelStatus } from '@core/types/index.js';

const NOMINATIM_SEARCH = [
  {
    place_id: 101,
    lat: '23.8103',
    lon: '90.4125',
    display_name: 'Dhaka, Dhaka District, Dhaka Division, Bangladesh',
    osm_type: 'relation',
    osm_id: 123,
    type: 'city',
    class: 'place',
    importance: 0.9,
    address: {
      city: 'Dhaka',
      county: 'Dhaka District',
      state_district: 'Dhaka District',
      state: 'Dhaka Division',
      postcode: '1000',
      country: 'Bangladesh',
      country_code: 'bd',
    },
  },
];

const NOMINATIM_REVERSE = {
  display_name: 'Banani, Dhaka, Dhaka District, Dhaka Division, Bangladesh',
  osm_type: 'node',
  osm_id: 456,
  address: {
    suburb: 'Banani',
    city: 'Dhaka',
    state_district: 'Dhaka District',
    state: 'Dhaka Division',
    postcode: '1213',
    road: 'Kemal Ataturk Avenue',
    country: 'Bangladesh',
    country_code: 'bd',
  },
};

const OSRM_ROUTE = {
  code: 'Ok',
  routes: [
    {
      distance: 8400,
      duration: 960,
      geometry: { type: 'LineString', coordinates: [[90.4125, 23.8103], [90.42, 23.82]] },
      legs: [
        {
          distance: 8400,
          duration: 960,
          steps: [
            {
              distance: 200,
              duration: 25,
              name: 'Road 1',
              maneuver: { type: 'depart', modifier: 'straight' },
            },
          ],
        },
      ],
    },
  ],
};

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

let app: Awaited<ReturnType<typeof buildApp>>;
let adminHeaders: Record<string, string>;
let customerHeaders: Record<string, string>;
let otherCustomerHeaders: Record<string, string>;
let customerId: string;
let riderId: string;
let parcelId: string;

async function createUserWithLogin(options: { role: string; phone: string; hubId?: string }) {
  const id = crypto.randomUUID();
  await User.create({
    _id: id,
    phone: options.phone,
    passwordHash: await hashPassword('password123'),
    fullName: `Map Test ${options.role}`,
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

beforeAll(async () => {
  app = await buildApp();
  await app.ready();

  const admin = await createUserWithLogin({ role: 'ADMIN', phone: '+8801988000001' });
  adminHeaders = admin.headers;

  const customer = await createUserWithLogin({ role: 'CUSTOMER', phone: '+8801988000002' });
  customerHeaders = customer.headers;
  customerId = customer.id;

  const other = await createUserWithLogin({ role: 'CUSTOMER', phone: '+8801988000003' });
  otherCustomerHeaders = other.headers;

  const riderUser = await createUserWithLogin({ role: 'RIDER', phone: '+8801988000004' });
  const rider = await Rider.create({
    userId: riderUser.id,
    phone: '+8801988000004',
    status: 'ON_DELIVERY',
    currentLatitude: 23.815,
    currentLongitude: 90.415,
    lastLocationUpdate: new Date(),
  });
  riderId = String(rider._id);

  const parcel = await Parcel.create({
    trackingNumber: `CC-MAP-${Date.now()}`,
    userId: customerId,
    senderName: 'Sender',
    senderPhone: '+8801700000001',
    senderAddress: 'Banani, Dhaka',
    senderLatitude: 23.8103,
    senderLongitude: 90.4125,
    recipientName: 'Recipient',
    recipientPhone: '+8801700000002',
    recipientAddress: 'Gulshan, Dhaka',
    recipientCity: 'Dhaka',
    recipientDistrict: 'Dhaka',
    recipientDivision: 'Dhaka',
    recipientLatitude: 23.7806,
    recipientLongitude: 90.4074,
    weight: 1,
    status: ParcelStatus.OUT_FOR_DELIVERY,
    deliveryAssignedTo: riderId,
  });
  parcelId = String(parcel._id);
  await DeliveryAssignment.create({
    parcelId,
    riderId,
    assignedBy: 'test',
    status: 'ASSIGNED',
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await app.close();
});

describe('self-hosted maps API', () => {
  it('exposes public map configuration without secrets', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/maps/config' });
    expect(res.statusCode).toBe(200);
    const data = res.json().data;
    expect(data.mapProvider).toBe('openstreetmap-self-hosted');
    expect(data.endpoints).toMatchObject({
      search: '/api/v1/maps/search',
      reverse: '/api/v1/maps/reverse',
      route: '/api/v1/maps/route',
      parcelRoute: '/api/v1/maps/shipment/:parcelId/route',
    });
    expect(data.tracking).toMatchObject({
      updateIntervalMs: expect.any(Number),
      distanceThresholdM: expect.any(Number),
      staleAfterSeconds: expect.any(Number),
      maxAccuracyMeters: expect.any(Number),
    });
    expect(data).toHaveProperty('styleUrl');
    expect(data).toHaveProperty('tileUrl');
    const serialized = JSON.stringify(data).toLowerCase();
    expect(serialized).not.toContain('servicekey');
    expect(serialized).not.toContain('password');
  });

  it('searches and persists addresses through the Nominatim proxy', async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(jsonResponse(NOMINATIM_SEARCH)));
    vi.stubGlobal('fetch', fetchMock);

    const res = await app.inject({ method: 'GET', url: '/api/v1/maps/search?q=Dhaka&limit=3' });
    expect(res.statusCode).toBe(200);
    const data = res.json().data;
    expect(data).toHaveLength(1);
    expect(data[0]).toMatchObject({
      latitude: 23.8103,
      longitude: 90.4125,
      formattedAddress: 'Dhaka, Dhaka District, Dhaka Division, Bangladesh',
      division: 'Dhaka Division',
      district: 'Dhaka District',
      postalCode: '1000',
      country: 'Bangladesh',
    });

    const url = String((fetchMock.mock.calls[0] as any[])[0]);
    expect(url).toContain('/search?');
    expect(url).toContain('countrycodes=bd');
    expect(url).toContain('q=Dhaka');

    const saved = await AddressLocation.findOne({ latitude: 23.8103, longitude: 90.4125 }).lean();
    expect(saved).toBeTruthy();
    expect(saved?.provider).toBe('nominatim');
  });

  it('supports legacy geocode query alias, reverse geocoding and validation', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(NOMINATIM_SEARCH))
      .mockResolvedValueOnce(jsonResponse(NOMINATIM_REVERSE));
    vi.stubGlobal('fetch', fetchMock);

    const geocodeRes = await app.inject({ method: 'GET', url: '/api/v1/maps/geocode?q=Dhaka' });
    expect(geocodeRes.statusCode).toBe(200);
    expect(geocodeRes.json().data[0].latitude).toBe(23.8103);

    const reverseRes = await app.inject({ method: 'GET', url: '/api/v1/maps/reverse?lat=23.7935&lng=90.4043' });
    expect(reverseRes.statusCode).toBe(200);
    expect(reverseRes.json().data).toMatchObject({
      lat: 23.7935,
      lng: 90.4043,
      formattedAddress: 'Banani, Dhaka, Dhaka District, Dhaka Division, Bangladesh',
      district: 'Dhaka District',
      division: 'Dhaka Division',
      postalCode: '1213',
      road: 'Kemal Ataturk Avenue',
    });

    const invalidRes = await app.inject({ method: 'GET', url: '/api/v1/maps/search?q=a' });
    expect(invalidRes.statusCode).toBe(422);
    const invalidReverse = await app.inject({ method: 'GET', url: '/api/v1/maps/reverse?lat=999&lng=90' });
    expect(invalidReverse.statusCode).toBe(422);
  });

  it('proxies OSRM road routes with alternatives and returns 502 when OSRM fails (no straight-line fallback)', async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(jsonResponse(OSRM_ROUTE)));
    vi.stubGlobal('fetch', fetchMock);

    const unauth = await app.inject({
      method: 'POST',
      url: '/api/v1/maps/route',
      payload: {
        waypoints: [
          { latitude: 23.8103, longitude: 90.4125 },
          { latitude: 23.82, longitude: 90.42 },
        ],
      },
    });
    expect(unauth.statusCode).toBe(401);

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/maps/route',
      headers: adminHeaders,
      payload: {
        waypoints: [
          { latitude: 23.8103, longitude: 90.4125 },
          { latitude: 23.82, longitude: 90.42 },
        ],
        overview: 'full',
        alternatives: true,
        steps: true,
      },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data).toMatchObject({
      distance: 8400,
      duration: 960,
      code: 'Ok',
    });
    expect(res.json().data.geometry.type).toBe('LineString');

    const getRes = await app.inject({
      method: 'GET',
      url: '/api/v1/maps/route?origin=23.8103,90.4125&destination=23.82,90.42&alternatives=true',
      headers: adminHeaders,
    });
    expect(getRes.statusCode).toBe(200);
    expect(getRes.json().data.distance).toBe(8400);

    const etaRes = await app.inject({
      method: 'POST',
      url: '/api/v1/maps/eta',
      headers: adminHeaders,
      payload: {
        origin: { latitude: 23.8103, longitude: 90.4125 },
        destination: { latitude: 23.82, longitude: 90.42 },
      },
    });
    expect(etaRes.statusCode).toBe(200);
    expect(etaRes.json().data.distanceText).toMatch(/km$/);

    const badWaypoints = await app.inject({
      method: 'POST',
      url: '/api/v1/maps/route',
      headers: adminHeaders,
      payload: { waypoints: [{ latitude: 23.81, longitude: 90.41 }] },
    });
    expect(badWaypoints.statusCode).toBe(422);

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ message: 'down' }, 500)));
    const failed = await app.inject({
      method: 'POST',
      url: '/api/v1/maps/route',
      headers: adminHeaders,
      payload: {
        waypoints: [
          { latitude: 23.8103, longitude: 90.4125 },
          { latitude: 23.82, longitude: 90.42 },
        ],
      },
    });
    expect(failed.statusCode).toBe(502);
    expect(failed.json().code).toBe('MAP_UPSTREAM_ERROR');
    expect(failed.json().data).toBeUndefined();
  });

  it('returns parcel pickup/dropoff and rider road routes only to authorized parcel readers', async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(jsonResponse(OSRM_ROUTE)));
    vi.stubGlobal('fetch', fetchMock);

    const unauth = await app.inject({ method: 'GET', url: `/api/v1/maps/shipment/${parcelId}/route` });
    expect(unauth.statusCode).toBe(401);

    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/maps/shipment/${parcelId}/route`,
      headers: customerHeaders,
    });
    expect(res.statusCode).toBe(200);
    const data = res.json().data;
    expect(data.parcelId).toBe(parcelId);
    expect(data.pickup).toMatchObject({ latitude: 23.8103, longitude: 90.4125 });
    expect(data.dropoff).toMatchObject({ latitude: 23.7806, longitude: 90.4074 });
    expect(data.rider).toMatchObject({ latitude: 23.815, longitude: 90.415 });
    expect(data.primaryRoute.distance).toBe(8400);
    expect(data.riderToPickup.distance).toBe(8400);
    expect(data.riderToDelivery.distance).toBe(8400);
    expect(data.routingProvider).toBe('OSRM');
    expect(fetchMock).toHaveBeenCalledTimes(3);

    const otherCustomer = await app.inject({
      method: 'GET',
      url: `/api/v1/maps/shipment/${parcelId}/route`,
      headers: otherCustomerHeaders,
    });
    expect([403, 404]).toContain(otherCustomer.statusCode);
  });

  it('retires the legacy REST rider location endpoint with 410 Gone', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/maps/rider/${riderId}/location`,
      headers: adminHeaders,
      payload: { latitude: 23.8, longitude: 90.4 },
    });
    expect(res.statusCode).toBe(410);
    expect(res.json().code).toBe('ENDPOINT_RETIRED');
  });
});
