import { FastifyInstance } from 'fastify';
import { ok, str, int, bool, query } from '@core/utils/swagger.js';
import { LockerService } from '../services/locker.service.js';
import { LockerBookingService } from '../services/locker-booking.service.js';
import { authenticateLockerKiosk } from '../middleware/kiosk-auth.js';

const service = new LockerService();
const bookingService = new LockerBookingService();
const lockerIdOf = (request: any): string => String(request.lockerId || request.locker?._id || '');

const lockerSummary = {
  type: 'object',
  properties: {
    id: str(),
    code: str(),
    name: str(),
    address: str(),
    city: str(),
    district: str(),
    division: str(),
    postalCode: str(),
    status: str(),
    totalSlots: int(),
    availableSlots: int(),
    occupiedSlots: int(),
    temperature: str(),
    isActive: bool(),
    lastPingAt: str(),
  },
};

const compartmentSummary = {
  type: 'object',
  properties: {
    id: str(),
    code: str(),
    size: str(),
    status: str(),
    isActive: bool(),
  },
};

/**
 * Public smart-locker display API. Pairing is the only unauthenticated
 * endpoint; every other request must carry the paired device key.
 */
export async function lockerKioskRoutes(app: FastifyInstance): Promise<void> {
  app.post('/pair', {
    config: { rateLimit: { max: 10, timeWindow: 60_000 } },
    schema: {
      tags: ['Locker Kiosk'],
      summary: 'Pair a smart-locker display',
      description: 'Exchange a one-time admin pairing code for a long-lived display key. The key is stored only on the display.',
      body: {
        type: 'object',
        required: ['code', 'pairingCode'],
        properties: {
          code: str('Locker code, e.g. LKR-DHK-001'),
          pairingCode: str('One-time pairing code generated in Admin → Lockers'),
        },
      },
      response: ok({
        lockerId: str(),
        lockerCode: str(),
        lockerName: str(),
        deviceKey: str('Store this on the display. It is shown once.'),
      }),
    },
  }, async (request, reply) => {
    const data = await service.pairKiosk(request.body as any);
    reply.send({ success: true, data, message: 'Locker display paired' });
  });

  app.get('/me', {
    preHandler: [authenticateLockerKiosk],
    schema: {
      tags: ['Locker Kiosk'],
      summary: 'Locker display state',
      description: 'Locker details, compartment grid, occupancy and server time for the paired display.',
      response: ok({
        locker: lockerSummary,
        compartments: { type: 'array', items: compartmentSummary },
        stats: { type: 'object', additionalProperties: true },
        serverTime: str(),
      }),
    },
  }, async (request, reply) => {
    const data = await service.getKioskInfo(lockerIdOf(request));
    reply.send({ success: true, data });
  });

  app.post('/heartbeat', {
    preHandler: [authenticateLockerKiosk],
    schema: {
      tags: ['Locker Kiosk'],
      summary: 'Display heartbeat',
      description: 'Keeps the locker lastPingAt fresh for the admin panel.',
      response: ok({ ok: bool(), status: str(), serverTime: str() }),
    },
  }, async (request, reply) => {
    const data = await service.kioskHeartbeat(lockerIdOf(request));
    reply.send({ success: true, data });
  });

  app.get('/fee-payment', {
    preHandler: [authenticateLockerKiosk],
    schema: {
      tags: ['Locker Kiosk'],
      summary: 'Locker fee lookup for the display',
      description: 'Find a parcel\'s locker fee by tracking number. Returns the amount, status and hosted payment link so the display can show a QR/pay button before drop-off.',
      query: query({ trackingNumber: str('Parcel tracking number') }),
      response: ok({ type: 'object', additionalProperties: true }),
    },
  }, async (request, reply) => {
    const { trackingNumber } = request.query as { trackingNumber?: string };
    const data = await bookingService.getFeePaymentForTracking(String(trackingNumber || ''));
    reply.send({ success: true, data });
  });

  app.post('/unlock', {
    preHandler: [authenticateLockerKiosk],
    config: { rateLimit: { max: 20, timeWindow: 60_000 } },
    schema: {
      tags: ['Locker Kiosk'],
      summary: 'Unlock a compartment for pickup',
      description: 'Requires the parcel pickup PIN (locker access code or delivery OTP) or its QR payload. Staff override is not allowed on the kiosk.',
      body: {
        type: 'object',
        properties: {
          otp: str('6-digit pickup PIN'),
          qr: str('QR payload (same access code)'),
        },
      },
      response: ok({
        unlocked: bool(),
        compartment: str(),
        parcelId: str(),
        trackingNumber: str(),
      }),
    },
  }, async (request, reply) => {
    const data = await service.kioskUnlock(lockerIdOf(request), request.body as any);
    reply.send({ success: true, data, message: 'Compartment unlocked' });
  });

  app.post('/drop-off', {
    preHandler: [authenticateLockerKiosk],
    config: { rateLimit: { max: 20, timeWindow: 60_000 } },
    schema: {
      tags: ['Locker Kiosk'],
      summary: 'Sender drop-off at the origin locker',
      description: 'Validates the one-time drop code issued with the parcel locker booking and stores the parcel.',
      body: {
        type: 'object',
        required: ['trackingNumber', 'dropCode'],
        properties: {
          trackingNumber: str(),
          dropCode: str('6-digit drop code from the sender'),
        },
      },
      response: ok({
        action: str(),
        locker: str(),
        lockerCode: str(),
        compartment: str(),
        trackingNumber: str(),
      }),
    },
  }, async (request, reply) => {
    const data = await bookingService.kioskDropOff(lockerIdOf(request), request.body as any);
    reply.send({ success: true, data, message: 'Parcel dropped at origin locker' });
  });

  app.post('/courier-access', {
    preHandler: [authenticateLockerKiosk],
    config: { rateLimit: { max: 30, timeWindow: 60_000 } },
    schema: {
      tags: ['Locker Kiosk'],
      summary: 'Rider opens the locker with a one-time authorization code',
      description: 'Origin: releases the compartment for pickup. Destination: stores the parcel, generates the recipient PIN and sends it to the receiver and sender. Overdue destination: releases the parcel for return to the hub.',
      body: {
        type: 'object',
        required: ['code'],
        properties: { code: str('6-digit code generated in the rider panel') },
      },
      response: ok({
        action: str(),
        compartment: str(),
        trackingNumber: str(),
        pickupSent: bool(),
      }),
    },
  }, async (request, reply) => {
    const data = await bookingService.courierAccess(lockerIdOf(request), String((request.body as any)?.code || ''));
    reply.send({ success: true, data, message: 'Locker accessed' });
  });

  app.post('/assign', {
    preHandler: [authenticateLockerKiosk],
    config: { rateLimit: { max: 20, timeWindow: 60_000 } },
    schema: {
      tags: ['Locker Kiosk'],
      summary: 'Staff drop-off at the display',
      description: 'Stores a non-COD parcel in a free compartment. Requires the 6-digit staff PIN generated with the pairing code.',
      body: {
        type: 'object',
        required: ['staffPin', 'trackingNumber'],
        properties: {
          staffPin: str('6-digit staff PIN'),
          trackingNumber: str(),
          size: str('Preferred compartment size'),
        },
      },
      response: ok({
        compartment: str(),
        locker: str(),
        code: str('Pickup code to give the recipient'),
        parcelId: str(),
        trackingNumber: str(),
      }),
    },
  }, async (request, reply) => {
    const data = await service.kioskAssign(lockerIdOf(request), request.body as any);
    reply.send({ success: true, data, message: 'Parcel stored in locker' });
  });

  app.post('/access-logs', {
    preHandler: [authenticateLockerKiosk],
    schema: {
      tags: ['Locker Kiosk'],
      summary: 'Recent locker access trail (staff)',
      description: 'Requires the locker staff PIN.',
      body: {
        type: 'object',
        required: ['staffPin'],
        properties: {
          staffPin: str(),
          limit: int(),
        },
      },
      response: ok({ logs: { type: 'array', items: { type: 'object', additionalProperties: true } } }),
    },
  }, async (request, reply) => {
    const data = await service.kioskAccessLogs(lockerIdOf(request), request.body as any);
    reply.send({ success: true, data });
  });

  app.post('/maintenance', {
    preHandler: [authenticateLockerKiosk],
    schema: {
      tags: ['Locker Kiosk'],
      summary: 'Set locker maintenance status from the display',
      description: 'Requires the locker staff PIN. Only AVAILABLE and MAINTENANCE are accepted.',
      body: {
        type: 'object',
        required: ['staffPin', 'status'],
        properties: { staffPin: str(), status: str() },
      },
      response: ok({ status: str() }),
    },
  }, async (request, reply) => {
    const data = await service.kioskSetMaintenance(lockerIdOf(request), request.body as any);
    reply.send({ success: true, data, message: 'Locker status updated' });
  });

  app.post('/unpair', {
    preHandler: [authenticateLockerKiosk],
    schema: {
      tags: ['Locker Kiosk'],
      summary: 'Unpair this display',
      description: 'Requires the locker staff PIN. The display must be paired again before it can be used.',
      body: {
        type: 'object',
        required: ['staffPin'],
        properties: { staffPin: str() },
      },
      response: ok({ paired: bool() }),
    },
  }, async (request, reply) => {
    const data = await service.kioskUnpair(lockerIdOf(request), request.body as any);
    reply.send({ success: true, data, message: 'Locker display unpaired' });
  });
}

export default lockerKioskRoutes;
