import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { hubBookingService } from '../services/hub-booking.service.js';
import { sendSuccess, sendCreated, sendPaginated } from '@core/utils/response.js';
import { ValidationError } from '@core/errors/index.js';
import { ok, created, paginated, idParam, paginationQuery, str, num, int, bool } from '@core/utils/swagger.js';
import { z } from 'zod';

const createBookingSchema = z.object({
  hubId: z.string().min(1),
  slotDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'slotDate must be YYYY-MM-DD'),
  slotTime: z.string().regex(/^\d{2}:\d{2}$/, 'slotTime must be HH:mm'),
  lockerSize: z.enum(['SMALL', 'MEDIUM', 'LARGE']).default('MEDIUM'),
  parcelCount: z.number().int().min(1).max(50).default(1),
  paymentMethod: z.enum(['WALLET', 'CASH', 'ONLINE']).default('WALLET'),
  notes: z.string().max(500).optional(),
});

const quoteSchemaZod = z.object({
  hubId: z.string().min(1),
  lockerSize: z.enum(['SMALL', 'MEDIUM', 'LARGE']).optional(),
  parcelCount: z.number().int().min(1).optional(),
});

// Staff who may list/complete any booking.
const BOOKING_STAFF = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.HUB_MANAGER,
  UserRole.HUB_OPERATOR,
  UserRole.SUPPORT_MANAGER,
  UserRole.SUPPORT_AGENT,
];

const bookingSchema = {
  type: 'object',
  properties: {
    id: str('Booking ID'),
    bookingNumber: str(),
    userId: str(),
    hubId: str(),
    slotDate: str('YYYY-MM-DD'),
    slotTime: str('HH:mm'),
    lockerSize: { type: 'string', enum: ['SMALL', 'MEDIUM', 'LARGE'] },
    parcelCount: int(),
    basePrice: num(),
    bookingFee: num(),
    totalCharge: num(),
    paymentMethod: { type: 'string', enum: ['WALLET', 'CASH', 'ONLINE'] },
    status: { type: 'string', enum: ['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED'] },
    paidViaWallet: bool(),
    createdAt: str(),
  },
};

export async function hubBookingRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.get('/quote', {
    schema: {
      tags: ['Hub Bookings'],
      summary: 'Quote a hub booking',
      description: 'Price a hub drop-off slot / locker from the HUB_BOOKING pricing rules',
      query: {
        type: 'object',
        required: ['hubId'],
        properties: {
          hubId: str(),
          lockerSize: { type: 'string', enum: ['SMALL', 'MEDIUM', 'LARGE'] },
          parcelCount: int(),
        },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
  }, async (request, reply) => {
    const parsed = quoteSchemaZod.safeParse(request.query);
    if (!parsed.success) throw new ValidationError(parsed.error.flatten().fieldErrors as any);
    sendSuccess(reply, await hubBookingService.quote(parsed.data));
  });

  app.post('/', {
    schema: {
      tags: ['Hub Bookings'],
      summary: 'Book a hub slot',
      description: 'Reserve a drop-off slot (and optionally a locker) at a hub. WALLET payments are debited instantly.',
      body: {
        type: 'object',
        required: ['hubId', 'slotDate', 'slotTime'],
        properties: {
          hubId: str(),
          slotDate: str('YYYY-MM-DD'),
          slotTime: str('HH:mm'),
          lockerSize: { type: 'string', enum: ['SMALL', 'MEDIUM', 'LARGE'] },
          parcelCount: int(),
          paymentMethod: { type: 'string', enum: ['WALLET', 'CASH', 'ONLINE'] },
          notes: str(),
        },
      },
      response: created(bookingSchema),
    },
  }, async (request, reply) => {
    const parsed = createBookingSchema.safeParse(request.body);
    if (!parsed.success) throw new ValidationError(parsed.error.flatten().fieldErrors as any);
    const booking = await hubBookingService.create(request.user!.id, parsed.data);
    sendCreated(reply, booking, 'Booking created');
  });

  app.get('/', {
    schema: {
      tags: ['Hub Bookings'],
      summary: 'My bookings',
      description: 'List the authenticated customer hub bookings',
      query: {
        ...paginationQuery,
        properties: { ...paginationQuery.properties, status: str('Filter by status') },
      },
      response: paginated(bookingSchema),
    },
  }, async (request, reply) => {
    const result = await hubBookingService.listMine(request.user!.id, request.query as any);
    sendPaginated(reply, result.data, result.meta);
  });

  app.post('/:id/cancel', {
    schema: {
      tags: ['Hub Bookings'],
      summary: 'Cancel my booking',
      description: 'Cancel an own booking; wallet payments are refunded automatically',
      params: idParam,
      response: ok({ type: 'object', additionalProperties: true }),
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    sendSuccess(reply, await hubBookingService.cancel(request.user!.id, id), 'Booking cancelled');
  });

  // ---------------- Staff ----------------

  app.get('/admin/all', {
    schema: {
      tags: ['Hub Bookings'],
      summary: 'All bookings (staff)',
      description: 'Paginated list of every hub booking (admin / support). Hub managers and operators only see their own hub\'s bookings.',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          hubId: str(),
          userId: str(),
          status: str('Filter by status'),
        },
      },
      response: paginated(bookingSchema),
    },
    preHandler: [authorize(...BOOKING_STAFF)],
  }, async (request, reply) => {
    const result = await hubBookingService.listAll(request.query as any, request.user!);
    sendPaginated(reply, result.data, result.meta);
  });

  app.post('/admin/:id/complete', {
    schema: {
      tags: ['Hub Bookings'],
      summary: 'Complete booking (staff)',
      description: 'Mark a booking completed when the customer arrives and drops off',
      params: idParam,
      response: ok(bookingSchema),
    },
    preHandler: [authorize(...BOOKING_STAFF)],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    sendSuccess(reply, await hubBookingService.complete(id, request.user!), 'Booking completed');
  });
}
