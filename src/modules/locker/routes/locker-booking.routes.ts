import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { ok, paginated, idParam, paginationQuery, params, str, num } from '@core/utils/swagger.js';
import { LockerBookingController } from '../controllers/locker-booking.controller.js';

const controller = new LockerBookingController();

const bookingSchema = {
  type: 'object',
  additionalProperties: true,
  properties: {
    id: str(),
    bookingNumber: str(),
    parcelId: str(),
    lockerId: str(),
    direction: { type: 'string', enum: ['ORIGIN_DROP', 'DESTINATION_PICKUP'] },
    payer: { type: 'string', enum: ['SENDER', 'RECEIVER'] },
    feeAmount: num(),
    paymentStatus: { type: 'string', enum: ['NOT_REQUIRED', 'PENDING', 'PAID', 'REFUNDED', 'FAILED'] },
    size: { type: 'string', enum: ['SMALL', 'MEDIUM', 'LARGE', 'XLARGE'] },
    compartmentCode: str(),
    status: { type: 'string', enum: ['RESERVED', 'AWAITING_DROP', 'STORED', 'COLLECTED', 'CANCELLED', 'EXPIRED', 'RETURNED'] },
    holdExpiresAt: str(),
    storedAt: str(),
    collectedAt: str(),
    createdAt: str(),
    locker: { type: 'object', additionalProperties: true },
    parcel: { type: 'object', additionalProperties: true },
  },
};

export async function lockerBookingRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.get('/available', {
    schema: {
      tags: ['Locker Bookings'],
      summary: 'Available lockers for parcel booking',
      description: 'Customer/merchant locker search. Returns only active lockers with at least one free compartment of the requested size.',
      query: {
        ...paginationQuery,
        properties: {
          district: str(),
          city: str(),
          areaId: str(),
          size: { type: 'string', enum: ['SMALL', 'MEDIUM', 'LARGE', 'XLARGE'] },
        },
      },
      response: ok({ data: { type: 'array', items: { type: 'object', additionalProperties: true } } }),
    },
    preHandler: [authorize(
      UserRole.CUSTOMER,
      UserRole.MERCHANT,
      UserRole.MERCHANT_STAFF,
      UserRole.ADMIN,
      UserRole.HUB_MANAGER,
      UserRole.HUB_OPERATOR,
    )],
  }, controller.available.bind(controller));

  app.get('/admin/all', {
    schema: {
      tags: ['Locker Bookings'],
      summary: 'All locker bookings (staff)',
      description: 'Paginated locker bookings with parcel and locker summaries.',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          status: str(),
          direction: str(),
          lockerId: str(),
          merchantId: str(),
          parcelId: str(),
        },
      },
      response: paginated(bookingSchema),
    },
    preHandler: [authorize(
      UserRole.ADMIN,
      UserRole.HUB_MANAGER,
      UserRole.HUB_OPERATOR,
      UserRole.SUPPORT_MANAGER,
      UserRole.SUPPORT_AGENT,
      UserRole.FINANCE_MANAGER,
      UserRole.FINANCE_AGENT,
    )],
  }, controller.list.bind(controller));

  app.post('/admin/expire', {
    schema: {
      tags: ['Locker Bookings'],
      summary: 'Release expired locker reservations',
      description: 'Releases every RESERVED/AWAITING_DROP booking whose hold window has elapsed (3-day origin / 7-day destination) and creates return-to-hub tasks for overdue destination lockers.',
      response: ok({ expired: num(), overdueCreated: num() }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.expire.bind(controller));

  app.get('/', {
    schema: {
      tags: ['Locker Bookings'],
      summary: 'My locker bookings',
      description: 'Customer/merchant own bookings; staff see all bookings.',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          status: str(),
          direction: str(),
          lockerId: str(),
          parcelId: str(),
        },
      },
      response: paginated(bookingSchema),
    },
  }, controller.list.bind(controller));

  app.get('/rider/parcel/:parcelId', {
    schema: {
      tags: ['Locker Bookings'],
      summary: 'Rider active locker legs for a parcel',
      description: 'Origin collection and destination store cards for the assigned rider.',
      params: params({ parcelId: str() }, ['parcelId']),
      response: ok({ bookings: { type: 'array', items: bookingSchema }, parcel: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(UserRole.RIDER)],
  }, controller.riderParcelBookings.bind(controller));

  app.post('/rider/:id/authorization', {
    schema: {
      tags: ['Locker Bookings'],
      summary: 'Generate a rider locker authorization code',
      description: 'Creates a one-time 15-minute code the rider enters on the locker display.',
      params: idParam,
      response: ok({
        code: str(),
        expiresAt: str(),
        action: str(),
        booking: { type: 'object', additionalProperties: true },
      }),
    },
    preHandler: [authorize(UserRole.RIDER)],
  }, controller.riderAuthorization.bind(controller));

  app.get('/:id', {
    schema: {
      tags: ['Locker Bookings'],
      summary: 'Get locker booking',
      params: idParam,
      response: ok(bookingSchema),
    },
  }, controller.getById.bind(controller));

  app.post('/:id/cancel', {
    schema: {
      tags: ['Locker Bookings'],
      summary: 'Cancel a reserved locker booking',
      description: 'Releases the reserved compartment. Only RESERVED/AWAITING_DROP bookings can be cancelled here.',
      params: idParam,
      body: { type: 'object', properties: { reason: str() } },
      response: ok({ id: str(), status: str() }),
    },
  }, controller.cancel.bind(controller));
}

export default lockerBookingRoutes;
