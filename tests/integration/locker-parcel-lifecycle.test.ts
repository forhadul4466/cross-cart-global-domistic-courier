/**
 * Full parcel locker lifecycle:
 * create parcel with origin + destination locker -> sender drop code ->
 * pickup rider authorization -> origin collect -> pickup complete ->
 * delivery rider authorization -> destination store -> recipient PIN ->
 * recipient pickup.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../../src/index.js';
import {
  User,
  Rider,
  Parcel,
  ParcelLocker,
  LockerCompartment,
  LockerBooking,
  PickupRequest,
} from '@dbmodels/models/index.js';
import { hashPassword } from '../../src/core/security/encryption.js';
import { lockerBookingService } from '../../src/modules/locker/services/locker-booking.service.js';

let app: Awaited<ReturnType<typeof buildApp>>;
let adminToken: string;
let riderToken: string;
let riderId: string;
let originLockerId: string;
let destinationLockerId: string;
let originDeviceKey: string;
let destinationDeviceKey: string;
let parcelId: string;
let originBookingId: string;
let destinationBookingId: string;
let trackingNumber: string;
let dropCode: string;
let pickupPin: string;

const ADMIN_PHONE = '+8801999900001';
const RIDER_PHONE = '+8801999900002';
const RUN = Date.now().toString(36).toUpperCase();

async function hash() {
  return hashPassword('password123');
}

async function login(phone: string): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/api/v1/auth/login', body: { phone, password: 'password123' } });
  expect(res.statusCode).toBe(200);
  return (res.json() as any).data.accessToken;
}

async function createLocker(code: string, name: string): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/lockers',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {
      code,
      name,
      address: 'House 1, Road 2, Dhanmondi',
      city: 'Dhaka',
      district: 'Dhaka',
      division: 'Dhaka',
      totalSlots: 8,
      lockerFee: 0,
    },
  });
  expect(res.statusCode).toBe(201);
  return (res.json() as any).data.id;
}

async function pairDisplay(lockerId: string): Promise<string> {
  const codeRes = await app.inject({
    method: 'POST',
    url: `/api/v1/lockers/${lockerId}/pairing-code`,
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {},
  });
  expect(codeRes.statusCode).toBe(200);
  const { pairingCode, lockerCode } = (codeRes.json() as any).data;

  const pairRes = await app.inject({
    method: 'POST',
    url: '/api/v1/locker-kiosk/pair',
    body: { code: lockerCode, pairingCode },
  });
  expect(pairRes.statusCode).toBe(200);
  return (pairRes.json() as any).data.deviceKey;
}

async function kiosk(deviceKey: string, url: string, body?: any) {
  return app.inject({
    method: 'POST',
    url: `/api/v1/locker-kiosk${url}`,
    headers: { 'x-locker-key': deviceKey },
    ...(body ? { body } : {}),
  });
}

beforeAll(async () => {
  app = await buildApp();
  await app.ready();

  await User.create({
    _id: crypto.randomUUID(),
    phone: ADMIN_PHONE,
    passwordHash: await hash(),
    fullName: 'Locker Lifecycle Admin',
    role: 'ADMIN',
    isActive: true,
    isVerified: true,
    emailVerifiedAt: new Date(),
  });
  const riderUserId = crypto.randomUUID();
  await User.create({
    _id: riderUserId,
    phone: RIDER_PHONE,
    passwordHash: await hash(),
    fullName: 'Locker Lifecycle Rider',
    role: 'RIDER',
    isActive: true,
    isVerified: true,
    emailVerifiedAt: new Date(),
  });
  const rider = await Rider.create({
    _id: crypto.randomUUID(),
    userId: riderUserId,
    phone: RIDER_PHONE,
    status: 'ONLINE',
    isActive: true,
    isVerified: true,
  });
  riderId = String(rider._id);
  adminToken = await login(ADMIN_PHONE);
  riderToken = await login(RIDER_PHONE);

  originLockerId = await createLocker(`LCO${RUN.slice(-5)}`, 'Lifecycle Origin Locker');
  destinationLockerId = await createLocker(`LCD${RUN.slice(-5)}`, 'Lifecycle Destination Locker');
  originDeviceKey = await pairDisplay(originLockerId);
  destinationDeviceKey = await pairDisplay(destinationLockerId);
});

afterAll(async () => {
  await app.close();
});

describe('parcel locker lifecycle', () => {
  it('creates a parcel with both locker legs and returns the sender drop code', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/parcels',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        senderName: 'Lifecycle Sender',
        senderPhone: '+8801999900003',
        senderAddress: 'House 3, Dhanmondi',
        recipientName: 'Lifecycle Recipient',
        recipientPhone: '+8801711133344',
        recipientAddress: 'House 9, Gulshan',
        recipientCity: 'Dhaka',
        recipientDistrict: 'Dhaka',
        recipientDivision: 'Dhaka',
        weight: 4,
        codAmount: 0,
        paymentMethod: 'COD',
        originLockerId,
        destinationLockerId,
        lockerSize: 'MEDIUM',
        lockerFeePayer: 'RECEIVER',
      },
    });
    expect(res.statusCode).toBe(201);
    const data = (res.json() as any).data;
    parcelId = data.id;
    trackingNumber = data.trackingNumber;
    originBookingId = data.lockerBookings.find((b: any) => b.direction === 'ORIGIN_DROP').id;
    destinationBookingId = data.lockerBookings.find((b: any) => b.direction === 'DESTINATION_PICKUP').id;
    dropCode = data.lockerDropCodes.find((c: any) => c.bookingId === originBookingId).code;

    expect(data.status).toBe('LOCKER_BOOKED');
    expect(data.lockerMode).toBe('BOTH');
    expect(dropCode).toMatch(/^\d{6}$/);
  });

  it('stores the parcel at the origin locker with the sender drop code', async () => {
    const res = await kiosk(originDeviceKey, '/drop-off', { trackingNumber, dropCode });
    expect(res.statusCode).toBe(200);
    const data = (res.json() as any).data;
    expect(data.action).toBe('ORIGIN_STORED');
    expect(data.compartment).toBe('A5');

    const parcel: any = await Parcel.findById(parcelId).lean();
    expect(parcel.status).toBe('AT_ORIGIN_LOCKER');
    expect(parcel.lockerCompartmentCode).toBe('A5');

    const booking: any = await LockerBooking.findById(originBookingId).lean();
    expect(booking.status).toBe('STORED');

    const pickup = await PickupRequest.findOne({ lockerBookingId: originBookingId }).lean();
    expect(pickup).toBeTruthy();
    expect((pickup as any).source).toBe('LOCKER');
    expect((pickup as any).returnToHub).toBe(false);
  });

  it('lets the assigned rider open the origin locker and collect the parcel', async () => {
    const pickup: any = await PickupRequest.findOne({ lockerBookingId: originBookingId }).lean();
    await PickupRequest.updateOne({ _id: pickup._id }, { $set: { assignedTo: riderId, status: 'ASSIGNED' } });
    await Parcel.updateOne({ _id: parcelId }, { $set: { pickupAssignedTo: riderId } });

    const listRes = await app.inject({
      method: 'GET',
      url: `/api/v1/locker-bookings/rider/parcel/${parcelId}`,
      headers: { Authorization: `Bearer ${riderToken}` },
    });
    expect(listRes.statusCode).toBe(200);
    expect((listRes.json() as any).data.bookings.some((b: any) => b.direction === 'ORIGIN_DROP')).toBe(true);

    const authRes = await app.inject({
      method: 'POST',
      url: `/api/v1/locker-bookings/rider/${originBookingId}/authorization`,
      headers: { Authorization: `Bearer ${riderToken}` },
      body: {},
    });
    expect(authRes.statusCode).toBe(200);
    const { code, action } = (authRes.json() as any).data;
    expect(action).toBe('ORIGIN_COLLECT');
    expect(code).toMatch(/^\d{6}$/);

    const accessRes = await kiosk(originDeviceKey, '/courier-access', { code });
    expect(accessRes.statusCode).toBe(200);
    expect((accessRes.json() as any).data.action).toBe('ORIGIN_COLLECTED');

    const booking: any = await LockerBooking.findById(originBookingId).lean();
    expect(booking.status).toBe('COLLECTED');
    const compartment: any = await LockerCompartment.findOne({ lockerId: originLockerId, code: 'A5' }).lean();
    expect(compartment.status).toBe('AVAILABLE');
    expect(compartment.occupiedBy).toBeUndefined();
  });

  it('completes the pickup and stores the parcel at the destination locker', async () => {
    const pickup: any = await PickupRequest.findOne({ lockerBookingId: originBookingId }).lean();
    const scanRes = await app.inject({
      method: 'POST',
      url: `/api/v1/pickups/${pickup._id}/scan`,
      headers: { Authorization: `Bearer ${riderToken}` },
      body: { barcode: trackingNumber, photo: `data:image/jpeg;base64,${Buffer.from('locker-pickup').toString('base64')}` },
    });
    expect(scanRes.statusCode).toBe(200);

    await Parcel.updateOne({ _id: parcelId }, { $set: { deliveryAssignedTo: riderId } });

    const authRes = await app.inject({
      method: 'POST',
      url: `/api/v1/locker-bookings/rider/${destinationBookingId}/authorization`,
      headers: { Authorization: `Bearer ${riderToken}` },
      body: {},
    });
    expect(authRes.statusCode).toBe(200);
    const { code, action } = (authRes.json() as any).data;
    expect(action).toBe('DESTINATION_STORE');

    const storeRes = await kiosk(destinationDeviceKey, '/courier-access', { code });
    expect(storeRes.statusCode).toBe(200);
    const store = (storeRes.json() as any).data;
    expect(store.action).toBe('DESTINATION_STORED');
    expect(store.pickupSent).toBe(true);

    const parcel: any = await Parcel.findById(parcelId).lean();
    expect(parcel.status).toBe('AT_DESTINATION_LOCKER');
    expect(parcel.lockerCode).toMatch(/^\d{6}$/);
    pickupPin = parcel.lockerCode;

    const booking: any = await LockerBooking.findById(destinationBookingId).lean();
    expect(booking.status).toBe('STORED');
    expect(booking.pickupDeadlineAt).toBeTruthy();
  });

  it('opens the destination locker with the recipient PIN and completes the parcel', async () => {
    const res = await kiosk(destinationDeviceKey, '/unlock', { otp: pickupPin });
    expect(res.statusCode).toBe(200);

    const parcel: any = await Parcel.findById(parcelId).lean();
    expect(parcel.status).toBe('DELIVERED');
    expect(parcel.lockerId).toBeUndefined();

    const booking: any = await LockerBooking.findById(destinationBookingId).lean();
    expect(booking.status).toBe('COLLECTED');
    const compartment: any = await LockerCompartment.findOne({ lockerId: destinationLockerId, code: 'A5' }).lean();
    expect(compartment.status).toBe('AVAILABLE');
  });

  it('creates a return-to-hub task after the 3-day destination deadline and releases it to a rider', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/parcels',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        senderName: 'Overdue Sender',
        senderPhone: '+8801999900004',
        senderAddress: 'House 3, Dhanmondi',
        recipientName: 'Overdue Recipient',
        recipientPhone: '+8801711155566',
        recipientAddress: 'House 9, Gulshan',
        recipientCity: 'Dhaka',
        recipientDistrict: 'Dhaka',
        recipientDivision: 'Dhaka',
        weight: 4,
        codAmount: 0,
        paymentMethod: 'COD',
        destinationLockerId,
        lockerSize: 'MEDIUM',
        lockerFeePayer: 'SENDER',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const parcelData = (createRes.json() as any).data;
    const overdueParcelId = parcelData.id;
    const overdueTracking = parcelData.trackingNumber;
    const overdueBookingId = parcelData.lockerBookings[0].id;
    await Parcel.updateOne({ _id: overdueParcelId }, { $set: { deliveryAssignedTo: riderId } });

    const authRes = await app.inject({
      method: 'POST',
      url: `/api/v1/locker-bookings/rider/${overdueBookingId}/authorization`,
      headers: { Authorization: `Bearer ${riderToken}` },
      body: {},
    });
    expect(authRes.statusCode).toBe(200);
    const storeRes = await kiosk(destinationDeviceKey, '/courier-access', { code: (authRes.json() as any).data.code });
    expect(storeRes.statusCode).toBe(200);
    expect((storeRes.json() as any).data.action).toBe('DESTINATION_STORED');

    await LockerBooking.updateOne(
      { _id: overdueBookingId },
      { $set: { pickupDeadlineAt: new Date(Date.now() - 60_000) } },
    );
    const sweep = await lockerBookingService.expireStoredPickups();
    expect(sweep.created).toBe(1);

    const booking: any = await LockerBooking.findById(overdueBookingId).lean();
    expect(booking.returnTaskId).toBeTruthy();
    const returnTask: any = await PickupRequest.findById(booking.returnTaskId).lean();
    expect(returnTask.returnToHub).toBe(true);
    const parcel: any = await Parcel.findById(overdueParcelId).lean();
    expect(parcel.status).toBe('RETURN_REQUESTED');

    await PickupRequest.updateOne({ _id: booking.returnTaskId }, { $set: { assignedTo: riderId, status: 'ASSIGNED' } });
    const returnAuth = await app.inject({
      method: 'POST',
      url: `/api/v1/locker-bookings/rider/${overdueBookingId}/authorization`,
      headers: { Authorization: `Bearer ${riderToken}` },
      body: {},
    });
    expect(returnAuth.statusCode).toBe(200);
    expect((returnAuth.json() as any).data.action).toBe('RETURN_COLLECT');

    const returnRes = await kiosk(destinationDeviceKey, '/courier-access', { code: (returnAuth.json() as any).data.code });
    expect(returnRes.statusCode).toBe(200);
    expect((returnRes.json() as any).data.action).toBe('RETURN_COLLECTED');

    const returnedParcel: any = await Parcel.findById(overdueParcelId).lean();
    expect(returnedParcel.status).toBe('RETURN_IN_TRANSIT');
    const returnedBooking: any = await LockerBooking.findById(overdueBookingId).lean();
    expect(returnedBooking.status).toBe('RETURNED');
    expect(overdueTracking).toBeTruthy();
  });

  it('rejects the used rider code and the used pickup PIN', async () => {
    const riderAgain = await app.inject({
      method: 'POST',
      url: `/api/v1/locker-bookings/rider/${originBookingId}/authorization`,
      headers: { Authorization: `Bearer ${riderToken}` },
      body: {},
    });
    expect([400, 403]).toContain(riderAgain.statusCode);

    const pinAgain = await kiosk(destinationDeviceKey, '/unlock', { otp: pickupPin });
    expect(pinAgain.statusCode).toBe(400);
  });
});
