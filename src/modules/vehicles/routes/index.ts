import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { VehiclesController } from '../controllers/vehicles.controller.js';
import { ok, created, paginated, idParam, paginationQuery, str, num } from '@core/utils/swagger.js';

const controller = new VehiclesController();

const READ_ROLES = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.HUB_MANAGER,
  UserRole.HUB_OPERATOR,
  UserRole.SUPPORT_MANAGER,
] as const;

const WRITE_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN] as const;

const vehicleSchema = {
  type: 'object',
  properties: {
    id: str('Vehicle ID'),
    registrationNumber: str(),
    type: { type: 'string', enum: ['MOTORCYCLE', 'BICYCLE', 'VAN', 'PICKUP', 'TRUCK', 'CAR', 'OTHER'] },
    brand: str(),
    modelName: str(),
    color: str(),
    year: { type: 'integer' },
    capacityKg: num(),
    ownership: { type: 'string', enum: ['COMPANY', 'RIDER', 'PARTNER'] },
    riderId: str(),
    hubId: str(),
    status: { type: 'string', enum: ['ACTIVE', 'MAINTENANCE', 'SUSPENDED', 'RETIRED'] },
    insuranceProvider: str(),
    insurancePolicyNo: str(),
    insuranceExpiry: str(),
    fitnessExpiry: str(),
    taxTokenExpiry: str(),
    registrationExpiry: str(),
    lastMaintenanceAt: str(),
    nextMaintenanceAt: str(),
    odometerKm: num(),
    photoUrl: str(),
    documentUrls: { type: 'array', items: str() },
    notes: str(),
    rider: { type: 'object', nullable: true, additionalProperties: true },
    hub: { type: 'object', nullable: true, additionalProperties: true },
    createdAt: str(),
    updatedAt: str(),
  },
};

const vehicleBody = {
  type: 'object',
  required: ['registrationNumber'],
  properties: {
    registrationNumber: str('Registration / plate number'),
    type: { type: 'string', enum: ['MOTORCYCLE', 'BICYCLE', 'VAN', 'PICKUP', 'TRUCK', 'CAR', 'OTHER'] },
    brand: str(),
    modelName: str(),
    color: str(),
    year: { type: 'integer' },
    capacityKg: num(),
    ownership: { type: 'string', enum: ['COMPANY', 'RIDER', 'PARTNER'] },
    riderId: str('Rider ID (optional)'),
    hubId: str('Hub ID (optional)'),
    status: { type: 'string', enum: ['ACTIVE', 'MAINTENANCE', 'SUSPENDED', 'RETIRED'] },
    insuranceProvider: str(),
    insurancePolicyNo: str(),
    insuranceExpiry: str(),
    fitnessExpiry: str(),
    taxTokenExpiry: str(),
    registrationExpiry: str(),
    lastMaintenanceAt: str(),
    nextMaintenanceAt: str(),
    odometerKm: num(),
    photoUrl: str(),
    documentUrls: { type: 'array', items: str(), maxItems: 20 },
    notes: str(),
  },
};

export async function vehiclesRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.get('/my', {
    schema: {
      tags: ['Vehicles'],
      summary: 'My assigned vehicle',
      description: 'Returns the vehicle currently assigned to the signed-in rider',
      response: ok({ vehicle: { type: 'object', nullable: true, additionalProperties: true } }),
    },
    preHandler: [authorize(UserRole.RIDER)],
  }, controller.myVehicle.bind(controller));

  app.get('/stats', {
    schema: {
      tags: ['Vehicles'],
      summary: 'Fleet statistics',
      description: 'Fleet counts plus insurance, fitness and maintenance items due within 30 days',
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...READ_ROLES)],
  }, controller.stats.bind(controller));

  app.get('/', {
    schema: {
      tags: ['Vehicles'],
      summary: 'List fleet vehicles',
      description: 'Paginated vehicle register searchable by plate, brand, model or insurance policy',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          status: str(),
          type: str(),
          ownership: str(),
          hubId: str(),
          riderId: str(),
          search: str(),
        },
      },
      response: paginated(vehicleSchema),
    },
    preHandler: [authorize(...READ_ROLES)],
  }, controller.list.bind(controller));

  app.post('/', {
    schema: {
      tags: ['Vehicles'],
      summary: 'Add a vehicle',
      description: 'Register a fleet vehicle and optionally assign it to a rider',
      body: vehicleBody,
      response: created({ vehicle: vehicleSchema }),
    },
    preHandler: [authorize(...WRITE_ROLES)],
  }, controller.create.bind(controller));

  app.get('/:id', {
    schema: {
      tags: ['Vehicles'],
      summary: 'Get vehicle',
      description: 'Vehicle detail with assignment and maintenance history',
      params: idParam,
      response: ok({ vehicle: vehicleSchema }),
    },
    preHandler: [authorize(...READ_ROLES)],
  }, controller.getById.bind(controller));

  app.put('/:id', {
    schema: {
      tags: ['Vehicles'],
      summary: 'Update vehicle',
      description: 'Update vehicle details, documents, expiry dates and status',
      params: idParam,
      body: { ...vehicleBody, required: [] },
      response: ok({ vehicle: vehicleSchema }),
    },
    preHandler: [authorize(...WRITE_ROLES)],
  }, controller.update.bind(controller));

  app.delete('/:id', {
    schema: {
      tags: ['Vehicles'],
      summary: 'Retire a vehicle',
      description: 'Soft-delete the vehicle and close its active assignment',
      params: idParam,
      response: ok(),
    },
    preHandler: [authorize(...WRITE_ROLES)],
  }, controller.remove.bind(controller));

  app.post('/:id/assign', {
    schema: {
      tags: ['Vehicles'],
      summary: 'Assign a rider',
      description: 'Assign the vehicle to a rider, closing the rider’s previous vehicle assignment',
      params: idParam,
      body: {
        type: 'object',
        required: ['riderId'],
        properties: {
          riderId: str(),
          odometerStart: num(),
          notes: str(),
        },
      },
      response: ok({ vehicle: vehicleSchema }),
    },
    preHandler: [authorize(...WRITE_ROLES)],
  }, controller.assign.bind(controller));

  app.post('/:id/unassign', {
    schema: {
      tags: ['Vehicles'],
      summary: 'Unassign the rider',
      description: 'Close the active assignment and optionally record the return odometer',
      params: idParam,
      body: { type: 'object', properties: { odometerEnd: num(), notes: str() } },
      response: ok({ vehicle: vehicleSchema }),
    },
    preHandler: [authorize(...WRITE_ROLES)],
  }, controller.unassign.bind(controller));

  app.post('/:id/maintenance', {
    schema: {
      tags: ['Vehicles'],
      summary: 'Record maintenance',
      description: 'Log a service/repair and update the vehicle’s maintenance dates and odometer',
      params: idParam,
      body: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['SERVICE', 'REPAIR', 'INSPECTION', 'TYRE', 'INSURANCE', 'OTHER'] },
          description: str(),
          cost: num(),
          odometerKm: num(),
          vendor: str(),
          performedAt: str(),
          nextDueAt: str(),
          invoiceUrl: str(),
          status: { type: 'string', enum: ['ACTIVE', 'MAINTENANCE', 'SUSPENDED', 'RETIRED'] },
        },
      },
      response: created({ maintenance: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(...WRITE_ROLES)],
  }, controller.addMaintenance.bind(controller));

  app.get('/:id/maintenance', {
    schema: {
      tags: ['Vehicles'],
      summary: 'Vehicle maintenance history',
      params: idParam,
      query: paginationQuery,
      response: paginated({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...READ_ROLES)],
  }, controller.listMaintenance.bind(controller));
}
