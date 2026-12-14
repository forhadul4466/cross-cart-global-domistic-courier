/**
 * Locker fee sandbox payment:
 * - parcel create returns a Bangla QR payment link
 * - the public payment page exposes only sanitized fee/locker data
 * - the sandbox page can complete the payment
 * - a signed Bangla QR webhook completes the same payment path
 * - completion marks every locker leg and the parcel paid
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../../src/index.js';
import { config } from '../../src/config/index.js';
import { computePaymentSignature } from '../../src/modules/payments/payment-signature.js';
import { lockerBookingService } from '../../src/modules/locker/services/locker-booking.service.js';
import {
  User,
  Parcel,
  ParcelLocker,
  LockerBooking,
  Payment,
} from '@dbmodels/models/index.js';
import { hashPassword } from '../../src/core/security/encryption.js';

let app: Awaited<ReturnType<typeof buildApp>>;
let adminToken: string;
let lockerId: string;

const ADMIN_PHONE = '+8801999810001';
const RUN = Date.now().toString(36).toUpperCase();

async function login(): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    body: { phone: ADMIN_PHONE, password: 'password123' },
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
      code: `LPAY${RUN.slice(-5)}`,
      name: 'Sandbox Payment Locker',
      address: 'House 1, Road 1, Dhanmondi',
      city: 'Dhaka',
      district: 'Dhaka',
      division: 'Dhaka',
      postalCode: '1205',
      totalSlots: 8,
      lockerFee: 75,
    },
  });
  expect(res.statusCode).toBe(201);
  return (res.json() as any).data.id;
}

function parcelBody(destinationLockerId: string) {
  return {
    senderName: 'Payment Sender',
    senderPhone: '+8801999810002',
    senderAddress: 'Dhanmondi, Dhaka',
    recipientName: 'Payment Recipient',
    recipientPhone: '+8801711188888',
    recipientAddress: 'House 9, Road 10, Gulshan',
    recipientCity: 'Dhaka',
    recipientDistrict: 'Dhaka',
    recipientDivision: 'Dhaka',
    weight: 4,
    codAmount: 0,
    paymentMethod: 'COD',
    destinationLockerId,
    lockerSize: 'MEDIUM',
    lockerFeePayer: 'SENDER',
  };
}

async function createParcel(extra: Record<string, any> = {}) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/parcels',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: { ...parcelBody(lockerId), ...extra },
  });
  expect(res.statusCode).toBe(201);
  return (res.json() as any).data;
}

beforeAll(async () => {
  app = await buildApp();
  await app.ready();

  await User.create({
    _id: crypto.randomUUID(),
    phone: ADMIN_PHONE,
    passwordHash: await hashPassword('password123'),
    fullName: 'Locker Payment Admin',
    role: 'ADMIN',
    isActive: true,
    isVerified: true,
    emailVerifiedAt: new Date(),
  });
  adminToken = await login();
  lockerId = await createLocker();
});

afterAll(async () => {
  await app.close();
});

describe('locker fee sandbox payment', () => {
  it('creates a pending Bangla QR payment with the locker booking', async () => {
    const parcel = await createParcel();
    const payment = parcel.lockerPayment;

    expect(parcel.lockerFeeAmount).toBe(75);
    expect(parcel.lockerFeeStatus).toBe('PENDING');
    expect(payment).toBeTruthy();
    expect(payment.status).toBe('PENDING');
    expect(payment.method).toBe('BANGLA_QR');
    expect(payment.purpose).toBe('LOCKER_FEE');
    expect(payment.amount).toBe(75);
    expect(payment.payer).toBe('SENDER');
    expect(payment.sandboxMode).toBe(true);
    expect(payment.paymentUrl).toContain(payment.id);
    expect(payment.qrCode).toMatch(/^data:image\/png;base64,/);

    const stored: any = await Parcel.findById(parcel.id).lean();
    expect(stored.lockerFeePaymentId).toBe(payment.id);
    const booking: any = await LockerBooking.findById(parcel.lockerBookings[0].id).lean();
    expect(booking.paymentId).toBe(payment.id);
  });

  it('serves a sanitized public payment page and completes it in sandbox mode', async () => {
    const parcel = await createParcel();
    const paymentId = parcel.lockerPayment.id;

    const pageRes = await app.inject({
      method: 'GET',
      url: `/api/v1/locker-payments/${paymentId}`,
    });
    expect(pageRes.statusCode).toBe(200);
    const page = (pageRes.json() as any).data;
    expect(page.status).toBe('PENDING');
    expect(page.amount).toBe(75);
    expect(page.paymentUrl).toContain(paymentId);
    expect(page.qrCode).toMatch(/^data:image\/png;base64,/);
    expect(page.bookings).toHaveLength(1);
    expect(page.bookings[0].direction).toBe('DESTINATION_PICKUP');
    expect(page.bookings[0].locker.name).toBe('Sandbox Payment Locker');
    expect(page).not.toHaveProperty('recipientPhone');
    expect(page).not.toHaveProperty('senderPhone');

    const payRes = await app.inject({
      method: 'POST',
      url: `/api/v1/locker-payments/${paymentId}/sandbox-pay`,
      body: {},
    });
    expect(payRes.statusCode).toBe(200);
    const paid = (payRes.json() as any).data;
    expect(paid.payment.status).toBe('COMPLETED');
    expect(paid.locker.status).toBe('COMPLETED');
    expect(paid.locker.lockerFeeStatus).toBe('PAID');

    const payment: any = await Payment.findById(paymentId).lean();
    expect(payment.status).toBe('COMPLETED');
    expect(payment.gatewayTransactionId).toMatch(/^SANDBOX-/);
    const booking: any = await LockerBooking.findById(parcel.lockerBookings[0].id).lean();
    expect(booking.paymentStatus).toBe('PAID');
    const stored: any = await Parcel.findById(parcel.id).lean();
    expect(stored.lockerFeeStatus).toBe('PAID');

    // Replaying the sandbox pay action must not double-settle anything.
    const replay = await app.inject({
      method: 'POST',
      url: `/api/v1/locker-payments/${paymentId}/sandbox-pay`,
      body: {},
    });
    expect(replay.statusCode).toBe(200);
    expect((replay.json() as any).data.payment.idempotent).toBe(true);
  });

  it('completes a locker payment from a signed Bangla QR webhook', async () => {
    const parcel = await createParcel();
    const paymentId = parcel.lockerPayment.id;
    const body = JSON.stringify({
      paymentId,
      status: 'COMPLETED',
      transactionId: 'BQR-WEBHOOK-001',
    });
    const signature = computePaymentSignature(body, config.payment.webhookSecret);

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/webhooks/bangla-qr',
      headers: {
        'content-type': 'application/json',
        'x-signature': signature,
      },
      payload: body,
    });
    expect(res.statusCode).toBe(200);
    expect((res.json() as any).data.status).toBe('COMPLETED');

    const payment: any = await Payment.findById(paymentId).lean();
    expect(payment.status).toBe('COMPLETED');
    expect(payment.gatewayTransactionId).toBe('BQR-WEBHOOK-001');
    const booking: any = await LockerBooking.findById(parcel.lockerBookings[0].id).lean();
    expect(booking.paymentStatus).toBe('PAID');
    const stored: any = await Parcel.findById(parcel.id).lean();
    expect(stored.lockerFeeStatus).toBe('PAID');
  });

  it('refunds a completed sandbox payment when the parcel is cancelled', async () => {
    const parcel = await createParcel();
    const paymentId = parcel.lockerPayment.id;

    const payRes = await app.inject({
      method: 'POST',
      url: `/api/v1/locker-payments/${paymentId}/sandbox-pay`,
      body: {},
    });
    expect(payRes.statusCode).toBe(200);

    const cancelRes = await app.inject({
      method: 'POST',
      url: `/api/v1/parcels/${parcel.id}/cancel`,
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { reason: 'Payment refund test' },
    });
    expect(cancelRes.statusCode).toBe(200);

    const payment: any = await Payment.findById(paymentId).lean();
    expect(payment.status).toBe('REFUNDED');
    expect(payment.refundedAt).toBeTruthy();
    const booking: any = await LockerBooking.findById(parcel.lockerBookings[0].id).lean();
    expect(booking.paymentStatus).toBe('REFUNDED');
    const stored: any = await Parcel.findById(parcel.id).lean();
    expect(stored.lockerFeeStatus).toBe('REFUNDED');
  });

  it('blocks sender drop-off until a sender-pay fee is paid when dummy mode is off', async () => {
    const parcel = await createParcel({ destinationLockerId: undefined, originLockerId: lockerId });
    const paymentId = parcel.lockerPayment.id;
    const dropCode = parcel.lockerDropCodes[0].code;

    (config.locker as any).paymentDummyMode = false;
    try {
      await expect(
        lockerBookingService.kioskDropOff(lockerId, {
          trackingNumber: parcel.trackingNumber,
          dropCode,
        }),
      ).rejects.toThrow(/fee is not paid/i);

      const payRes = await app.inject({
        method: 'POST',
        url: `/api/v1/locker-payments/${paymentId}/sandbox-pay`,
        body: {},
      });
      expect(payRes.statusCode).toBe(200);

      const dropped = await lockerBookingService.kioskDropOff(lockerId, {
        trackingNumber: parcel.trackingNumber,
        dropCode,
      });
      expect(dropped.action).toBe('ORIGIN_STORED');
    } finally {
      (config.locker as any).paymentDummyMode = true;
    }
  });

  it('keeps the locker fee dummy mode non-blocking by default', () => {
    expect(config.locker.paymentDummyMode).toBe(true);
    expect(config.locker.paymentSandbox).toBe(true);
  });

  it('has no leftover reserved compartment capacity issues', async () => {
    const locker: any = await ParcelLocker.findById(lockerId).lean();
    expect(locker.reservedSlots).toBeGreaterThanOrEqual(0);
    expect(locker.availableSlots).toBeGreaterThanOrEqual(0);
  });
});
