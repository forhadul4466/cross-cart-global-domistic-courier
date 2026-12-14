/**
 * Parcel-level locker booking foundation:
 * - customer/merchant picks origin + destination lockers at parcel create
 * - the system reserves the first free compartment of the chosen size
 * - locker fees are summarised on the parcel
 * - cancelling a reservation releases the compartment and recalculates fees
 * - availability only lists lockers with a free compartment of that size
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../../src/index.js';
import {
  User,
  Parcel,
  ParcelLocker,
  LockerCompartment,
  LockerBooking,
} from '@dbmodels/models/index.js';
import { hashPassword } from '../../src/core/security/encryption.js';

let app: Awaited<ReturnType<typeof buildApp>>;
let adminToken: string;
let originLockerId: string;
let destinationLockerId: string;
let originLockerCode: string;
let destinationLockerCode: string;
let parcelId: string;
let originBookingId: string;
let destinationBookingId: string;

const ADMIN_PHONE = '+8801999800001';
const CUSTOMER_PHONE = '+8801999800003';
const RUN = Date.now().toString(36).toUpperCase();

async function createAdmin() {
  await User.create({
    _id: crypto.randomUUID(),
    phone: ADMIN_PHONE,
    passwordHash: await hashPassword('password123'),
    fullName: 'Locker Booking Admin',
    role: 'ADMIN',
    isActive: true,
    isVerified: true,
    emailVerifiedAt: new Date(),
  });
}

async function login(phone = ADMIN_PHONE): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/api/v1/auth/login', body: { phone, password: 'password123' } });
  expect(res.statusCode).toBe(200);
  return (res.json() as any).data.accessToken;
}

async function createCustomer() {
  await User.create({
    _id: crypto.randomUUID(),
    phone: CUSTOMER_PHONE,
    passwordHash: await hashPassword('password123'),
    fullName: 'Locker Customer User',
    role: 'CUSTOMER',
    isActive: true,
    isVerified: true,
    emailVerifiedAt: new Date(),
  });
}

async function createLocker(code: string, name: string, lockerFee = 50): Promise<string> {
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
      postalCode: '1205',
      totalSlots: 8,
      lockerFee,
    },
  });
  expect(res.statusCode).toBe(201);
  return (res.json() as any).data.id;
}

function parcelBody(extra: Record<string, any> = {}) {
  return {
    senderName: 'Locker Merchant',
    senderPhone: '+8801999800002',
    senderAddress: 'Dhaka',
    recipientName: 'Locker Recipient',
    recipientPhone: '+8801711122233',
    recipientAddress: 'House 9, Road 10',
    recipientCity: 'Dhaka',
    recipientDistrict: 'Dhaka',
    recipientDivision: 'Dhaka',
    weight: 4,
    codAmount: 0,
    paymentMethod: 'COD',
    ...extra,
  };
}

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
  await createAdmin();
  await createCustomer();
  adminToken = await login();

  originLockerCode = `LOR${RUN.slice(-5)}`;
  destinationLockerCode = `LDS${RUN.slice(-5)}`;
  originLockerId = await createLocker(originLockerCode, 'Origin Smart Locker', 50);
  destinationLockerId = await createLocker(destinationLockerCode, 'Destination Smart Locker', 50);
});

afterAll(async () => {
  await app.close();
});

describe('locker booking at parcel create', () => {
  it('reserves one compartment per leg and calculates the fee', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/parcels',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: parcelBody({
        originLockerId,
        destinationLockerId,
        lockerSize: 'MEDIUM',
        lockerFeePayer: 'RECEIVER',
      }),
    });
    expect(res.statusCode).toBe(201);
    const data = (res.json() as any).data;
    parcelId = data.id;
    originBookingId = data.lockerBookings.find((b: any) => b.direction === 'ORIGIN_DROP')?.id;
    destinationBookingId = data.lockerBookings.find((b: any) => b.direction === 'DESTINATION_PICKUP')?.id;

    expect(data.status).toBe('LOCKER_BOOKED');
    expect(data.lockerMode).toBe('BOTH');
    expect(data.lockerFeeAmount).toBe(100);
    expect(data.lockerFeePayer).toBe('RECEIVER');
    expect(data.lockerFeeStatus).toBe('PENDING');
    expect(data.lockerDropCodes).toHaveLength(1);
    expect(data.lockerDropCodes[0].direction).toBe('ORIGIN_DROP');
    expect(data.lockerDropCodes[0].code).toMatch(/^\d{6}$/);
    expect(originBookingId).toBeTruthy();
    expect(destinationBookingId).toBeTruthy();

    const parcel: any = await Parcel.findById(parcelId).lean();
    expect(parcel.originLockerId).toBe(originLockerId);
    expect(parcel.destinationLockerId).toBe(destinationLockerId);
    expect(parcel.originLockerBookingId).toBe(originBookingId);
    expect(parcel.destinationLockerBookingId).toBe(destinationBookingId);

    const originComp: any = await LockerCompartment.findOne({ lockerId: originLockerId, status: 'RESERVED' }).lean();
    const destinationComp: any = await LockerCompartment.findOne({ lockerId: destinationLockerId, status: 'RESERVED' }).lean();
    expect(originComp.code).toBe('A5');
    expect(destinationComp.code).toBe('A5');
    expect(originComp.reservedBy).toBe(originBookingId);

    const originLocker: any = await ParcelLocker.findById(originLockerId).lean();
    expect(originLocker.reservedSlots).toBe(1);
    expect(originLocker.availableSlots).toBe(7);
  });

  it('lists only lockers with a free compartment of the requested size', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/locker-bookings/available?district=Dhaka&size=MEDIUM',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(res.statusCode).toBe(200);
    const data = (res.json() as any).data;
    const origin = data.find((l: any) => l.id === originLockerId);
    const destination = data.find((l: any) => l.id === destinationLockerId);
    expect(origin.availableBySize.MEDIUM).toBe(3);
    expect(destination.availableBySize.MEDIUM).toBe(3);
    expect(origin.lockerFee).toBe(50);
  });

  it('rejects a second booking that cannot fit the chosen size', async () => {
    const body = parcelBody({
      originLockerId,
      lockerSize: 'SMALL',
      lockerFeePayer: 'SENDER',
    });
    // exhaust the four SMALL compartments
    for (let i = 0; i < 4; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/parcels',
        headers: { Authorization: `Bearer ${adminToken}` },
        body,
      });
      expect(res.statusCode).toBe(201);
    }
    const overflow = await app.inject({
      method: 'POST',
      url: '/api/v1/parcels',
      headers: { Authorization: `Bearer ${adminToken}` },
      body,
    });
    expect(overflow.statusCode).toBe(400);
    expect(String((overflow.json() as any).message || '')).toMatch(/compartment/i);
  });

  it('releases the compartment and recalculates the fee when a booking is cancelled', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/locker-bookings/${originBookingId}/cancel`,
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { reason: 'Sender changed plan' },
    });
    expect(res.statusCode).toBe(200);

    const booking: any = await LockerBooking.findById(originBookingId).lean();
    expect(booking.status).toBe('CANCELLED');

    // A5 is free again (the small test bookings above use A1-A4)
    const a5: any = await LockerCompartment.findOne({ lockerId: originLockerId, code: 'A5' }).lean();
    expect(a5.status).toBe('AVAILABLE');
    expect(a5.reservedBy).toBeUndefined();

    const parcel: any = await Parcel.findById(parcelId).lean();
    expect(parcel.lockerMode).toBe('DESTINATION_ONLY');
    expect(parcel.lockerFeeAmount).toBe(50);

    const locker: any = await ParcelLocker.findById(originLockerId).lean();
    expect(locker.reservedSlots).toBe(4); // four small test bookings remain reserved
  });

  it('does not expose credential hashes in the booking response', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/locker-bookings/${destinationBookingId}`,
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(res.statusCode).toBe(200);
    const data = (res.json() as any).data;
    expect(data).not.toHaveProperty('dropCodeHash');
    expect(data).not.toHaveProperty('pickupCodeHash');
    expect(data).not.toHaveProperty('authCodeHash');
  });

  it('supports a destination locker booking from the customer portal route', async () => {
    const customerToken = await login(CUSTOMER_PHONE);
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/parcels',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: {
        senderName: 'Customer Sender',
        senderPhone: CUSTOMER_PHONE,
        senderAddress: 'House 4, Dhanmondi',
        recipientName: 'Customer Recipient',
        recipientPhone: '+8801711199999',
        recipientAddress: 'House 8, Gulshan',
        recipientCity: 'Dhaka',
        recipientDistrict: 'Dhaka',
        recipientDivision: 'Dhaka',
        weight: 3,
        codAmount: 0,
        paymentMethod: 'COD',
        destinationLockerId,
        lockerSize: 'MEDIUM',
        lockerFeePayer: 'RECEIVER',
      },
    });
    expect(res.statusCode).toBe(201);
    const data = (res.json() as any).data;
    expect(data.lockerMode).toBe('DESTINATION_ONLY');
    expect(data.lockerFeeAmount).toBe(50);
    expect(data.lockerFeePayer).toBe('RECEIVER');
    expect(data.lockerBookings).toHaveLength(1);
    expect(data.lockerBookings[0].direction).toBe('DESTINATION_PICKUP');
    expect(data.lockerDropCodes).toEqual([]);
    expect(data.status).toBe('PICKUP_REQUESTED');
  });

  it('releases every reserved leg when the parcel is cancelled', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/parcels/${parcelId}/cancel`,
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(res.statusCode).toBe(200);

    const destinationBooking: any = await LockerBooking.findById(destinationBookingId).lean();
    expect(destinationBooking.status).toBe('CANCELLED');

    const compartment: any = await LockerCompartment.findOne({ lockerId: destinationLockerId, code: 'A5' }).lean();
    expect(compartment.status).toBe('AVAILABLE');
    expect(compartment.reservedBy).toBeUndefined();

    const locker: any = await ParcelLocker.findById(destinationLockerId).lean();
    // The customer-portal booking from the previous test still holds A6.
    expect(locker.reservedSlots).toBe(1);
    expect(locker.availableSlots).toBe(7);
    const a6: any = await LockerCompartment.findOne({ lockerId: destinationLockerId, code: 'A6' }).lean();
    expect(a6.status).toBe('RESERVED');
  });
});
