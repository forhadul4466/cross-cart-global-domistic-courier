import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { authenticate, authorize, requirePermission } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { SYSTEM_PERMISSIONS } from '@core/constants/index.js';
import { PickupController } from '../controllers/pickup.controller.js';
import { PickupScheduleController } from '../controllers/pickup-schedule.controller.js';
import { PickupService } from '../services/pickup.service.js';
import { sendSuccess } from '@core/utils/response.js';
import { ok, created, paginated, idParam, paginationQuery, str, num, int, bool, deliveryArea } from '@core/utils/swagger.js';

const controller = new PickupController();
const scheduleController = new PickupScheduleController();
const pickupService = new PickupService();

const pickupSchema = {
  type: 'object',
  properties: {
    id: str('Pickup request ID'),
    requestNumber: str('e.g. PU-1712345678901'),
    merchantId: str(),
    source: { type: 'string', enum: ['MERCHANT', 'CUSTOMER'] },
    customerId: str(),
    senderName: str(),
    senderPhone: str(),
    storeId: str('Merchant store ID'),
    storeName: str('Merchant store name'),
    status: { type: 'string', enum: ['PENDING', 'ASSIGNED', 'COMPLETED', 'CANCELLED'] },
    pickupDate: str('ISO date'),
    pickupTimeSlot: str(),
    address: str(),
    city: str(),
    district: str(),
    instructions: str(),
    latitude: num(),
    longitude: num(),
    deliveryArea,
    totalParcels: int(),
    collectedParcels: int(),
    assignedTo: str('Rider ID'),
    completedAt: str(),
    createdAt: str(),
    merchant: { type: 'object', additionalProperties: true },
    rider: { type: 'object', additionalProperties: true },
    parcels: { type: 'array', items: { type: 'object', additionalProperties: true } },
  },
};

const scanResultSchema = {
  type: 'object',
  properties: {
    scanned: bool('Whether the barcode was processed'),
    alreadyPicked: bool('True when the parcel was already scanned'),
    pickupCompleted: bool('True when all parcels have been collected'),
    trackingNumber: str(),
    collected: int(),
    total: int(),
    parcelStatus: str(),
    message: str(),
  },
};

const pickupScheduleSchema = {
  type: 'object',
  properties: {
    id: str(),
    merchantId: str(),
    customerId: str(),
    source: { type: 'string', enum: ['MERCHANT', 'CUSTOMER'] },
    storeId: str(),
    storeName: str(),
    senderName: str(),
    senderPhone: str(),
    address: str(),
    city: str(),
    district: str(),
    latitude: num(),
    longitude: num(),
    deliveryArea,
    instructions: str(),
    frequency: { type: 'string', enum: ['DAILY', 'WEEKLY', 'MONTHLY'] },
    daysOfWeek: { type: 'array', items: int() },
    dayOfMonth: int(),
    pickupTimeSlot: str('09:00-12:00'),
    startDate: str(),
    endDate: str(),
    status: { type: 'string', enum: ['ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED'] },
    lastRunAt: str(),
    nextRunAt: str(),
    runCount: int(),
    notes: str(),
    createdAt: str(),
  },
};

const pickupScheduleBody = {
  type: 'object',
  properties: {
    merchantId: str('Admin only: merchant to schedule for'),
    customerId: str('Admin only: customer to schedule for'),
    storeId: str('Merchant store — uses its address when address is omitted'),
    senderName: str(),
    senderPhone: str(),
    address: str(),
    city: str(),
    district: str(),
    latitude: num(),
    longitude: num(),
    deliveryArea,
    instructions: str(),
    frequency: { type: 'string', enum: ['DAILY', 'WEEKLY', 'MONTHLY'] },
    daysOfWeek: { type: 'array', items: int('0=Sunday … 6=Saturday') },
    dayOfMonth: int('1-28 for monthly schedules'),
    pickupTimeSlot: str('Slot start, e.g. 09:00-12:00'),
    startDate: str('ISO date'),
    endDate: str('ISO date (optional)'),
    notes: str(),
  },
};

export async function pickupRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.post('/', {
    schema: {
      tags: ['Pickups'],
      summary: 'Create pickup request',
      description: 'Merchant requests a pickup; optionally links existing parcels via parcelIds. Only parcels still in CREATED / PICKUP_REQUESTED join the pickup — parcels that already moved on (delivered, returned, cancelled, picked up) are left untouched.',
      body: {
        type: 'object',
        properties: {
          merchantId: str('Merchant ID (defaults to the authenticated merchant)'),
          storeId: str('Merchant store ID — overrides address/city/district with the store address'),
          senderName: str('Contact person at the pickup location'),
          senderPhone: str('Contact phone at the pickup location'),
          parcelIds: { type: 'array', items: str('Parcel ID'), minItems: 1, description: 'Existing parcels to attach to this pickup' },
          totalParcels: int('Expected parcel count'),
          pickupDate: str('Requested pickup date (ISO date)'),
          pickupTimeSlot: str('Preferred time slot'),
          address: str('Pickup address'),
          city: str(),
          district: str(),
          instructions: str(),
          latitude: num('Pickup location latitude (recommended for geo-fencing)'),
          longitude: num('Pickup location longitude (recommended for geo-fencing)'),
          deliveryArea,
        },
      },
      response: created({ pickup: pickupSchema }),
    },
    preHandler: [authorize(
      UserRole.ADMIN, UserRole.MERCHANT, UserRole.MERCHANT_STAFF, UserRole.CUSTOMER,
      UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR,
    )],
  }, controller.create.bind(controller));

  app.get('/', {
    schema: {
      tags: ['Pickups'],
      summary: 'List pickups',
      description: 'Paginated list of pickup requests',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          status: str('Filter by status'),
          date: str('Filter by pickup date (ISO date)'),
          hubId: str('Filter by hub (merchants in the hub district)'),
          search: str('Search request number, city, contact or merchant name/phone'),
        },
      },
      response: paginated(pickupSchema),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.MERCHANT, UserRole.MERCHANT_STAFF, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.RIDER)],
  }, controller.list.bind(controller));

  app.get('/my', {
    schema: {
      tags: ['Pickups'],
      summary: 'My pickups',
      description: 'Paginated list of pickup requests assigned to the authenticated rider',
      query: {
        ...paginationQuery,
        properties: { ...paginationQuery.properties, status: str('Filter by status (PENDING / ASSIGNED / COMPLETED / CANCELLED)') },
      },
      response: paginated(pickupSchema),
    },
    preHandler: [authorize(UserRole.RIDER)],
  }, controller.listMy.bind(controller));

  app.post('/schedules', {
    schema: {
      tags: ['Pickups'],
      summary: 'Create a recurring pickup schedule',
      description:
        'Merchants and customers can schedule daily, weekly or monthly pickups. The scheduler creates a normal pickup request when nextRunAt is due; riders use the existing pickup workflow.',
      body: pickupScheduleBody,
      response: created({ schedule: pickupScheduleSchema }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.MERCHANT, UserRole.MERCHANT_STAFF, UserRole.CUSTOMER)],
  }, scheduleController.create.bind(scheduleController));

  app.get('/schedules', {
    schema: {
      tags: ['Pickups'],
      summary: 'List recurring pickup schedules',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          status: { type: 'string', enum: ['ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED'] },
          frequency: { type: 'string', enum: ['DAILY', 'WEEKLY', 'MONTHLY'] },
          merchantId: str('Admin only'),
          customerId: str('Admin only'),
        },
      },
      response: paginated(pickupScheduleSchema),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.MERCHANT, UserRole.MERCHANT_STAFF, UserRole.CUSTOMER)],
  }, scheduleController.list.bind(scheduleController));

  app.get('/schedules/:id', {
    schema: {
      tags: ['Pickups'],
      summary: 'Get a recurring pickup schedule',
      params: idParam,
      response: ok({ schedule: pickupScheduleSchema }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.MERCHANT, UserRole.MERCHANT_STAFF, UserRole.CUSTOMER)],
  }, scheduleController.get.bind(scheduleController));

  app.put('/schedules/:id', {
    schema: {
      tags: ['Pickups'],
      summary: 'Update a recurring pickup schedule',
      params: idParam,
      body: pickupScheduleBody,
      response: ok({ schedule: pickupScheduleSchema }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.MERCHANT, UserRole.MERCHANT_STAFF, UserRole.CUSTOMER)],
  }, scheduleController.update.bind(scheduleController));

  app.patch('/schedules/:id/status', {
    schema: {
      tags: ['Pickups'],
      summary: 'Pause, resume or cancel a recurring pickup schedule',
      params: idParam,
      body: {
        type: 'object',
        required: ['status'],
        properties: { status: { type: 'string', enum: ['ACTIVE', 'PAUSED', 'CANCELLED'] } },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.MERCHANT, UserRole.MERCHANT_STAFF, UserRole.CUSTOMER)],
  }, scheduleController.setStatus.bind(scheduleController));

  app.get('/:id/live', {
    schema: {
      tags: ['Pickups'],
      summary: 'Live pickup location',
      description: 'Lightweight polling endpoint for the live pickup map: pickup pin, store pin and the assigned rider\'s last known GPS position.',
      params: idParam,
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(
      UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.MERCHANT,
      UserRole.MERCHANT_STAFF, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.RIDER,
    )],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const pickup = await pickupService.getById(id, request.user!);
    sendSuccess(reply, {
      pickupId: id,
      requestNumber: (pickup as any).requestNumber,
      status: (pickup as any).status,
      store: (pickup as any).store,
      location: (pickup as any).location,
      riderLocation: (pickup as any).riderLocation,
      rider: (pickup as any).rider
        ? {
            id: (pickup as any).rider.id,
            name: (pickup as any).rider.fullName ?? (pickup as any).rider.name,
            phone: (pickup as any).rider.phone,
            status: (pickup as any).rider.status,
          }
        : null,
      updatedAt: new Date().toISOString(),
    });
  });

  app.get('/:id', {
    schema: {
      tags: ['Pickups'],
      summary: 'Get pickup',
      description: 'Get a pickup request with merchant, rider and linked parcels',
      params: idParam,
      response: ok({ pickup: pickupSchema }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.MERCHANT, UserRole.MERCHANT_STAFF, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.RIDER)],
  }, controller.getById.bind(controller));

  app.post('/:id/assign', {
    schema: {
      tags: ['Pickups'],
      summary: 'Assign rider',
      description: 'Assign a rider to the pickup request (admin / hub manager)',
      params: idParam,
      body: { type: 'object', required: ['riderId'], properties: { riderId: str('Rider ID') } },
      response: ok({ pickup: pickupSchema }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.RIDER), requirePermission(SYSTEM_PERMISSIONS.PICKUPS_ASSIGN)],
  }, controller.assign.bind(controller));

  app.post('/:id/accept', {
    schema: {
      tags: ['Pickups'],
      summary: 'Accept pickup assignment',
      description: 'The assigned rider accepts the pickup task',
      params: idParam,
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.RIDER)],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const data = await pickupService.acceptTask(id, request.user!);
    sendSuccess(reply, data, 'Pickup accepted');
  });

  app.post('/:id/reject', {
    schema: {
      tags: ['Pickups'],
      summary: 'Reject pickup assignment',
      description: 'The assigned rider rejects the pickup task with a reason. When auto-assignment is enabled the best other rider is tried immediately.',
      params: idParam,
      body: { type: 'object', required: ['reason'], properties: { reason: str('Rejection reason') } },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.RIDER)],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const { reason } = request.body as { reason: string };
    const data = await pickupService.rejectTask(id, request.user!, reason);
    sendSuccess(reply, data, 'Pickup rejected');
  });

  app.post('/:id/attempts', {
    schema: {
      tags: ['Pickups'],
      summary: 'Record pickup attempt',
      description: 'Record a pickup attempt outcome (SUCCESS / FAILED / NO_ANSWER / CLOSED / RESCHEDULED) for the assigned rider or hub staff',
      params: idParam,
      body: {
        type: 'object',
        required: ['result'],
        properties: {
          result: str('Attempt result (SUCCESS / FAILED / NO_ANSWER / CLOSED / RESCHEDULED)'),
          reason: str('Reason (for non-success results)'),
          note: str('Additional notes'),
        },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.RIDER, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const data = await pickupService.recordAttempt(id, request.user!, request.body as any);
    sendSuccess(reply, data, 'Attempt recorded');
  });

  app.post('/:id/reschedule', {
    schema: {
      tags: ['Pickups'],
      summary: 'Reschedule pickup',
      description: 'Reschedule the pickup date and/or time slot (same roles that can schedule pickups)',
      params: idParam,
      body: {
        type: 'object',
        properties: {
          pickupDate: str('New pickup date (ISO date)'),
          pickupTimeSlot: str('New preferred time slot'),
        },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.MERCHANT, UserRole.MERCHANT_STAFF, UserRole.CUSTOMER, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const data = await pickupService.reschedulePickup(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Pickup rescheduled');
  });

  app.post('/:id/auto-assign', {
    schema: {
      tags: ['Pickups'],
      summary: 'Auto-assign best rider',
      description: 'Automatically assign the best available rider to an unassigned pickup (workload + district aware). Returns the assigned rider or null.',
      params: idParam,
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR), requirePermission(SYSTEM_PERMISSIONS.PICKUPS_ASSIGN)],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const data = await pickupService.autoAssignPickup(id, request.user!);
    sendSuccess(reply, data, data ? 'Rider auto-assigned' : 'No available rider found');
  });

  app.post('/:id/scan', {
    schema: {
      tags: ['Pickups'],
      summary: 'Scan pickup barcode',
      description: 'Rider scans each parcel barcode during pickup. Enforces a 1 km geo-fence when the pickup has coordinates. When the scan request carries no latitude/longitude, the rider\'s last known GPS position (PUT /riders/me/location, max 60 min old) is used automatically.',
      params: idParam,
      body: {
        type: 'object',
        required: ['barcode'],
        properties: {
          barcode: str('Parcel tracking number from the label barcode'),
          latitude: num('Rider latitude (optional — falls back to the last known rider position)'),
          longitude: num('Rider longitude (optional — falls back to the last known rider position)'),
          photo: str('Compressed scan photo (data URL or URL)'),
        },
      },
      response: ok(scanResultSchema),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.RIDER)],
  }, controller.scanBarcode.bind(controller));

  app.post('/:id/complete', {
    schema: {
      tags: ['Pickups'],
      summary: 'Complete pickup',
      description: 'Manually complete a pickup, marking all linked parcels as picked up',
      params: idParam,
      body: { type: 'object', properties: { collectedParcels: int('Actual collected parcel count') } },
      response: ok({ pickup: pickupSchema }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.RIDER)],
  }, controller.complete.bind(controller));

  app.post('/:id/cancel', {
    schema: {
      tags: ['Pickups'],
      summary: 'Cancel pickup',
      description: 'Cancel a pickup request',
      params: idParam,
      response: ok(),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.MERCHANT, UserRole.MERCHANT_STAFF, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.cancel.bind(controller));
}
