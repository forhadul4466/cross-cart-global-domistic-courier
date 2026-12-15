import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { BadRequestError, NotFoundError } from '@core/errors/index.js';
import { sendCreated, sendPaginated, sendSuccess } from '@core/utils/response.js';
import { UserRole } from '@core/types/index.js';
import { Vehicle } from '@dbmodels/models/index.js';
import { VehicleExpense, VehicleFuelLog, VehicleTrip } from '@dbmodels/enterprise.models.js';
import { pageParams, pagedMeta } from '@core/utils/scope.js';

const READ_ROLES = [
  UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.FRANCHISE_ADMIN,
  UserRole.BRANCH_MANAGER, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.OPERATIONS_MANAGER,
  UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT,
] as const;
const WRITE_ROLES = [
  UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.FRANCHISE_ADMIN,
  UserRole.BRANCH_MANAGER, UserRole.HUB_MANAGER, UserRole.OPERATIONS_MANAGER,
] as const;

function view(doc: any) {
  return { ...doc, id: doc._id };
}

async function ensureVehicle(id: string) {
  const vehicle = await Vehicle.findById(id).lean();
  if (!vehicle) throw new NotFoundError('Vehicle not found');
  return vehicle as any;
}

export async function vehicleExtensionRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  // ---- Trips --------------------------------------------------------------
  app.get('/:id/trips', {
    schema: { tags: ['Vehicles'], summary: 'List vehicle trips' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const vehicle = await ensureVehicle((request.params as any).id);
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = { vehicleId: vehicle._id };
    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.from || query.to) {
      filter.startedAt = {};
      if (query.from) filter.startedAt.$gte = new Date(query.from);
      if (query.to) filter.startedAt.$lte = new Date(query.to);
    }
    const [rows, total, distanceAgg] = await Promise.all([
      VehicleTrip.find(filter).sort({ startedAt: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
      VehicleTrip.countDocuments(filter),
      VehicleTrip.aggregate([
        { $match: { vehicleId: vehicle._id } },
        { $group: { _id: null, trips: { $sum: 1 }, distanceKm: { $sum: { $ifNull: ['$distanceKm', 0] } } } },
      ]),
    ]);
    const summary = (distanceAgg as any[])[0] || { trips: 0, distanceKm: 0 };
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit), 'Success', { vehicleId: vehicle._id, summary });
  });

  app.post('/:id/trips', {
    schema: { tags: ['Vehicles'], summary: 'Record a vehicle trip' },
    preHandler: [authorize(...WRITE_ROLES)],
  }, async (request, reply) => {
    const vehicle = await ensureVehicle((request.params as any).id);
    const body = (request.body || {}) as any;
    if (!body.origin || !body.destination) throw new BadRequestError('origin and destination are required');
    const startedAt = body.startedAt ? new Date(body.startedAt) : undefined;
    const endedAt = body.endedAt ? new Date(body.endedAt) : undefined;
    let distanceKm = body.distanceKm !== undefined ? Number(body.distanceKm) : undefined;
    if (distanceKm === undefined && body.startOdometer !== undefined && body.endOdometer !== undefined) {
      distanceKm = Number(body.endOdometer) - Number(body.startOdometer);
      if (distanceKm < 0) throw new BadRequestError('endOdometer must be greater than startOdometer');
    }
    const trip = await VehicleTrip.create({
      vehicleId: vehicle._id,
      driverId: body.driverId,
      riderId: body.riderId,
      origin: String(body.origin),
      destination: String(body.destination),
      purpose: body.purpose,
      status: body.status ? String(body.status).toUpperCase() : endedAt ? 'COMPLETED' : startedAt ? 'IN_PROGRESS' : 'SCHEDULED',
      startedAt,
      endedAt,
      startOdometer: body.startOdometer,
      endOdometer: body.endOdometer,
      distanceKm,
      notes: body.notes,
      createdBy: request.user!.id,
    });
    if (body.endOdometer !== undefined) {
      await Vehicle.updateOne({ _id: vehicle._id }, { $set: { odometerKm: Number(body.endOdometer) } });
    }
    sendCreated(reply, view(trip.toObject()), 'Vehicle trip recorded');
  });

  app.patch('/:id/trips/:tripId', {
    schema: { tags: ['Vehicles'], summary: 'Update vehicle trip status / odometer' },
    preHandler: [authorize(...WRITE_ROLES)],
  }, async (request, reply) => {
    const vehicle = await ensureVehicle((request.params as any).id);
    const { tripId } = request.params as any;
    const body = (request.body || {}) as any;
    const update: Record<string, any> = {};
    for (const field of ['status', 'startedAt', 'endedAt', 'startOdometer', 'endOdometer', 'distanceKm', 'notes', 'driverId', 'riderId']) {
      if (body[field] !== undefined) update[field] = body[field];
    }
    for (const field of ['startedAt', 'endedAt']) if (update[field] !== undefined) update[field] = update[field] ? new Date(update[field]) : null;
    if (update.status) update.status = String(update.status).toUpperCase();
    const trip = await VehicleTrip.findOneAndUpdate({ _id: tripId, vehicleId: vehicle._id }, { $set: update }, { new: true }).lean();
    if (!trip) throw new NotFoundError('Vehicle trip not found');
    sendSuccess(reply, view(trip), 'Vehicle trip updated');
  });

  // ---- Fuel ---------------------------------------------------------------
  app.get('/:id/fuel', {
    schema: { tags: ['Vehicles'], summary: 'List vehicle fuel logs' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const vehicle = await ensureVehicle((request.params as any).id);
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const [rows, total, agg] = await Promise.all([
      VehicleFuelLog.find({ vehicleId: vehicle._id }).sort({ fueledAt: -1 }).skip(skip).limit(limit).lean(),
      VehicleFuelLog.countDocuments({ vehicleId: vehicle._id }),
      VehicleFuelLog.aggregate([
        { $match: { vehicleId: vehicle._id } },
        { $group: { _id: null, liters: { $sum: '$liters' }, amount: { $sum: '$amount' }, entries: { $sum: 1 } } },
      ]),
    ]);
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit), 'Success', {
      vehicleId: vehicle._id,
      summary: (agg as any[])[0] || { liters: 0, amount: 0, entries: 0 },
    });
  });

  app.post('/:id/fuel', {
    schema: { tags: ['Vehicles'], summary: 'Record vehicle fuel purchase' },
    preHandler: [authorize(...WRITE_ROLES)],
  }, async (request, reply) => {
    const vehicle = await ensureVehicle((request.params as any).id);
    const body = (request.body || {}) as any;
    if (!Number.isFinite(Number(body.liters)) || Number(body.liters) <= 0) throw new BadRequestError('liters must be greater than 0');
    if (!Number.isFinite(Number(body.amount)) || Number(body.amount) < 0) throw new BadRequestError('amount is required');
    const log = await VehicleFuelLog.create({
      vehicleId: vehicle._id,
      liters: Number(body.liters),
      amount: Number(body.amount),
      odometerKm: body.odometerKm !== undefined ? Number(body.odometerKm) : undefined,
      station: body.station,
      fuelType: body.fuelType,
      fueledAt: body.fueledAt ? new Date(body.fueledAt) : new Date(),
      receiptUrl: body.receiptUrl,
      recordedBy: request.user!.id,
    });
    if (body.odometerKm !== undefined) {
      await Vehicle.updateOne({ _id: vehicle._id }, { $set: { odometerKm: Number(body.odometerKm) } });
    }
    sendCreated(reply, view(log.toObject()), 'Fuel log recorded');
  });

  // ---- Expenses -----------------------------------------------------------
  app.get('/:id/expenses', {
    schema: { tags: ['Vehicles'], summary: 'List vehicle expenses' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const vehicle = await ensureVehicle((request.params as any).id);
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = { vehicleId: vehicle._id };
    if (query.category) filter.category = String(query.category).toUpperCase();
    if (query.status) filter.status = String(query.status).toUpperCase();
    const [rows, total, agg] = await Promise.all([
      VehicleExpense.find(filter).sort({ incurredAt: -1 }).skip(skip).limit(limit).lean(),
      VehicleExpense.countDocuments(filter),
      VehicleExpense.aggregate([
        { $match: { vehicleId: vehicle._id, status: { $ne: 'REJECTED' } } },
        { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
      ]),
    ]);
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit), 'Success', {
      vehicleId: vehicle._id,
      summary: (agg as any[])[0] || { total: 0, count: 0 },
    });
  });

  app.post('/:id/expenses', {
    schema: { tags: ['Vehicles'], summary: 'Record vehicle expense' },
    preHandler: [authorize(...WRITE_ROLES)],
  }, async (request, reply) => {
    const vehicle = await ensureVehicle((request.params as any).id);
    const body = (request.body || {}) as any;
    if (!Number.isFinite(Number(body.amount)) || Number(body.amount) < 0) throw new BadRequestError('amount is required');
    const expense = await VehicleExpense.create({
      vehicleId: vehicle._id,
      category: body.category ? String(body.category).toUpperCase() : 'OTHER',
      amount: Number(body.amount),
      description: body.description,
      incurredAt: body.incurredAt ? new Date(body.incurredAt) : new Date(),
      receiptUrl: body.receiptUrl,
      status: 'PENDING',
      recordedBy: request.user!.id,
    });
    sendCreated(reply, view(expense.toObject()), 'Vehicle expense recorded');
  });

  app.patch('/:id/expenses/:expenseId/status', {
    schema: { tags: ['Vehicles'], summary: 'Approve or reject a vehicle expense' },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.OPERATIONS_MANAGER)],
  }, async (request, reply) => {
    await ensureVehicle((request.params as any).id);
    const { expenseId } = request.params as any;
    const status = String((request.body as any)?.status || '').toUpperCase();
    if (!['APPROVED', 'REJECTED', 'PENDING'].includes(status)) throw new BadRequestError('status must be APPROVED, REJECTED or PENDING');
    const expense = await VehicleExpense.findOneAndUpdate(
      { _id: expenseId, vehicleId: (request.params as any).id },
      { $set: { status } },
      { new: true },
    ).lean();
    if (!expense) throw new NotFoundError('Vehicle expense not found');
    sendSuccess(reply, view(expense), 'Vehicle expense status updated');
  });
}
