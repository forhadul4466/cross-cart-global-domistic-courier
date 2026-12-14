import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { LockerController } from '../controllers/locker.controller.js';
import { ok, created, paginated, idParam, paginationQuery, str, num, int, bool, params, deliveryArea } from '@core/utils/swagger.js';

const controller = new LockerController();

const lockerSchema = {
  type: 'object',
  properties: {
    id: str('Locker ID'),
    code: str(),
    name: str(),
    address: str(),
    city: str(),
    district: str(),
    division: str(),
    postalCode: str(),
    deliveryArea,
    latitude: num(),
    longitude: num(),
    totalSlots: int(),
    availableSlots: int(),
    occupiedSlots: int(),
    reservedSlots: int(),
    lockerFee: num('Flat locker service fee per parcel leg'),
    temperature: num('Temperature in °C for temperature-controlled units'),
    status: { type: 'string', enum: ['AVAILABLE', 'OCCUPIED', 'RESERVED', 'MAINTENANCE', 'OFFLINE'] },
    kioskPaired: bool('Whether a smart-locker display is paired with this locker'),
    lastPingAt: str('Last heartbeat received from the paired display'),
    compartments: { type: 'array', items: { type: 'object', additionalProperties: true } },
    createdAt: str(),
  },
};

export async function lockerRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.post('/', {
    schema: {
      tags: ['Lockers'],
      summary: 'Create locker',
      description: 'Create a parcel locker with the given number of compartments (admin)',
      body: {
        type: 'object',
        required: ['code', 'name', 'totalSlots'],
        properties: {
          code: str('Unique locker code'),
          name: str(),
          address: str(),
          city: str(),
          district: str(),
          division: str(),
          postalCode: str(),
          deliveryArea,
          latitude: num(),
          longitude: num(),
          totalSlots: int('Number of compartments'),
          lockerFee: num('Flat locker service fee per parcel leg'),
          temperature: num('Temperature in °C'),
        },
      },
      response: created({ locker: lockerSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.create.bind(controller));

  app.get('/', {
    schema: {
      tags: ['Lockers'],
      summary: 'List lockers',
      description: 'Paginated list of parcel lockers',
      query: {
        ...paginationQuery,
        properties: { ...paginationQuery.properties, city: str(), size: str('Filter by compartment size') },
      },
      response: paginated(lockerSchema),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT)],
  }, controller.list.bind(controller));

  app.get('/:id', {
    schema: {
      tags: ['Lockers'],
      summary: 'Get locker',
      description: 'Get a locker with its compartments and stored parcels',
      params: idParam,
      response: ok({ locker: lockerSchema }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT)],
  }, controller.getById.bind(controller));

  app.get('/stats/occupancy', {
    schema: {
      tags: ['Lockers'],
      summary: 'Occupancy stats',
      description: 'Aggregated occupancy statistics across all lockers',
      response: ok({
        totalLockers: int(),
        totalSlots: int(),
        availableSlots: int(),
        occupiedSlots: int(),
        occupancyRate: num('Percentage'),
        byLocker: { type: 'array', items: { type: 'object', additionalProperties: true } },
      }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT)],
  }, controller.getStatus.bind(controller));

  app.post('/:id/assign', {
    schema: {
      tags: ['Lockers'],
      summary: 'Assign compartment',
      description: 'Assign a compartment to a parcel (auto-picks the smallest fitting compartment)',
      params: idParam,
      body: { type: 'object', required: ['parcelId'], properties: { parcelId: str('Parcel ID'), size: str('Preferred compartment size') } },
      response: ok({
        compartment: { type: 'object', additionalProperties: true },
        code: str('Access code'),
        parcelId: str(),
      }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.assignCompartment.bind(controller));

  app.post('/:id/compartments/:compartmentId/unlock', {
    schema: {
      tags: ['Lockers'],
      summary: 'Unlock compartment',
      description: 'Unlock a compartment for pickup using OTP or QR access',
      params: params({ id: str(), compartmentId: str('Compartment ID') }, ['id', 'compartmentId']),
      body: { type: 'object', properties: { otp: str('OTP code (optional, else QR)'), qr: str('QR token (optional)') } },
      response: ok({
        unlocked: bool(),
        compartmentId: str(),
        accessType: { type: 'string', enum: ['OTP', 'QR'] },
        message: str(),
      }),
    },
    preHandler: [authorize(
      UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR,
      UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT,
      UserRole.RIDER, UserRole.CUSTOMER,
    )],
  }, controller.unlockCompartment.bind(controller));

  app.put('/:id/compartments', {
    schema: {
      tags: ['Lockers'],
      summary: 'Update compartment sizes / active state',
      description:
        'Admin or support sets the size of individual compartments (A1, A10, ...) and can take a free compartment out of service. Occupied or reserved compartments cannot be deactivated.',
      params: idParam,
      body: {
        type: 'object',
        required: ['compartments'],
        properties: {
          compartments: {
            type: 'array',
            minItems: 1,
            maxItems: 500,
            items: {
              type: 'object',
              required: ['id'],
              properties: {
                id: str('Compartment id'),
                size: { type: 'string', enum: ['SMALL', 'MEDIUM', 'LARGE', 'XLARGE'] },
                isActive: bool('Whether the compartment is available for use'),
              },
            },
          },
        },
      },
      response: ok(lockerSchema),
    },
    preHandler: [authorize(
      UserRole.SUPER_ADMIN,
      UserRole.ADMIN,
      UserRole.SUPPORT_MANAGER,
      UserRole.SUPPORT_AGENT,
    )],
  }, controller.updateCompartments.bind(controller));

  app.patch('/:id/status', {
    schema: {
      tags: ['Lockers'],
      summary: 'Update locker status',
      description: 'Change the operating status of a locker',
      params: idParam,
      body: {
        type: 'object',
        required: ['status'],
        properties: { status: { type: 'string', enum: ['AVAILABLE', 'OCCUPIED', 'RESERVED', 'MAINTENANCE', 'OFFLINE'] } },
      },
      response: ok({ locker: lockerSchema }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT)],
  }, controller.updateStatus.bind(controller));

  app.put('/:id', {
    schema: {
      tags: ['Lockers'],
      summary: 'Update locker',
      description: 'Edit locker details. Growing totalSlots adds compartments; shrinking removes only free ones and is refused when surplus compartments are not empty.',
      params: idParam,
      body: {
        type: 'object',
        properties: {
          name: str(),
          address: str(),
          city: str(),
          district: str(),
          division: str(),
          postalCode: str(),
          deliveryArea,
          latitude: num(),
          longitude: num(),
          temperature: num('Temperature in °C'),
          lockerFee: num('Flat locker service fee per parcel leg'),
          totalSlots: int('Total compartments (grow/shrink the grid)'),
          status: { type: 'string', enum: ['AVAILABLE', 'OCCUPIED', 'RESERVED', 'MAINTENANCE', 'OFFLINE'] },
          isActive: bool(),
        },
      },
      response: ok({ locker: lockerSchema }),
    },
    preHandler: [authorize(
      UserRole.SUPER_ADMIN,
      UserRole.ADMIN,
      UserRole.SUPPORT_MANAGER,
      UserRole.SUPPORT_AGENT,
    )],
  }, controller.update.bind(controller));

  app.post('/:id/pairing-code', {
    schema: {
      tags: ['Lockers'],
      summary: 'Generate smart display pairing code',
      description: 'Issues a one-time code (15 min) for the locker display and a new staff PIN. Shown once to the admin; the display exchanges the code for a device key.',
      params: idParam,
      response: ok({
        lockerId: str(),
        lockerCode: str(),
        lockerName: str(),
        pairingCode: str('One-time code to enter on the locker display'),
        staffPin: str('6-digit PIN for staff drop-off and maintenance on the display'),
        expiresAt: str(),
      }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.issueKioskPairing.bind(controller));

  app.delete('/:id/kiosk', {
    schema: {
      tags: ['Lockers'],
      summary: 'Revoke smart display',
      description: 'Revokes the paired display key and staff PIN. Parcels and compartments are untouched.',
      params: idParam,
      response: ok({ paired: bool() }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.revokeKiosk.bind(controller));

  app.delete('/:id', {
    schema: {
      tags: ['Lockers'],
      summary: 'Delete locker',
      description: 'Delete a locker and its compartments. Refused while compartments hold parcels or parcels still reference the locker.',
      params: idParam,
      response: { 204: { type: 'null', description: 'Deleted' } },
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.remove.bind(controller));
}
