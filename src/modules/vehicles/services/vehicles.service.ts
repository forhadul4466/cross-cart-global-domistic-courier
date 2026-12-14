import {
  Vehicle,
  VehicleAssignment,
  VehicleMaintenance,
  Rider,
  Hub,
  User,
} from '@dbmodels/models/index.js';
import { AuthUser } from '@core/types/index.js';
import { BadRequestError, NotFoundError } from '@core/errors/index.js';
import { parsePagination } from '@core/utils/helpers.js';

const VEHICLE_TYPES = ['MOTORCYCLE', 'BICYCLE', 'VAN', 'PICKUP', 'TRUCK', 'CAR', 'OTHER'];
const VEHICLE_STATUSES = ['ACTIVE', 'MAINTENANCE', 'SUSPENDED', 'RETIRED'];
const OWNERSHIPS = ['COMPANY', 'RIDER', 'PARTNER'];
const MAINTENANCE_TYPES = ['SERVICE', 'REPAIR', 'INSPECTION', 'TYRE', 'INSURANCE', 'OTHER'];

function toDate(value: any): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function normalizeRegistration(value: any): string {
  return String(value || '').trim().toUpperCase().replace(/\s+/g, ' ');
}

export class VehiclesService {
  private async validateRefs(data: any) {
    if (data.riderId) {
      const rider = await Rider.findOne({ _id: data.riderId, deletedAt: null }).lean();
      if (!rider) throw new BadRequestError('Rider not found');
    }
    if (data.hubId) {
      const hub = await Hub.findById(data.hubId).lean();
      if (!hub) throw new BadRequestError('Hub not found');
    }
  }

  private buildPayload(data: any, partial = false) {
    const payload: Record<string, any> = {};
    const set = (key: string, value: any) => {
      if (value !== undefined) payload[key] = value;
    };

    if (data.registrationNumber !== undefined) {
      const registrationNumber = normalizeRegistration(data.registrationNumber);
      if (!registrationNumber) throw new BadRequestError('registrationNumber is required');
      payload.registrationNumber = registrationNumber;
    } else if (!partial) {
      throw new BadRequestError('registrationNumber is required');
    }

    if (data.type !== undefined) {
      const type = String(data.type).toUpperCase();
      if (!VEHICLE_TYPES.includes(type)) throw new BadRequestError(`type must be one of ${VEHICLE_TYPES.join(', ')}`);
      payload.type = type;
    }
    if (data.ownership !== undefined) {
      const ownership = String(data.ownership).toUpperCase();
      if (!OWNERSHIPS.includes(ownership)) {
        throw new BadRequestError(`ownership must be one of ${OWNERSHIPS.join(', ')}`);
      }
      payload.ownership = ownership;
    }
    if (data.status !== undefined) {
      const status = String(data.status).toUpperCase();
      if (!VEHICLE_STATUSES.includes(status)) {
        throw new BadRequestError(`status must be one of ${VEHICLE_STATUSES.join(', ')}`);
      }
      payload.status = status;
    }

    set('brand', data.brand);
    set('modelName', data.modelName ?? data.model);
    set('color', data.color);
    set('year', data.year != null ? Number(data.year) : undefined);
    set('capacityKg', data.capacityKg != null ? Number(data.capacityKg) : undefined);
    set('riderId', data.riderId || undefined);
    set('hubId', data.hubId || undefined);
    set('insuranceProvider', data.insuranceProvider);
    set('insurancePolicyNo', data.insurancePolicyNo);
    set('insuranceExpiry', toDate(data.insuranceExpiry));
    set('fitnessExpiry', toDate(data.fitnessExpiry));
    set('taxTokenExpiry', toDate(data.taxTokenExpiry));
    set('registrationExpiry', toDate(data.registrationExpiry));
    set('lastMaintenanceAt', toDate(data.lastMaintenanceAt));
    set('nextMaintenanceAt', toDate(data.nextMaintenanceAt));
    set('odometerKm', data.odometerKm != null ? Number(data.odometerKm) : undefined);
    set('photoUrl', data.photoUrl);
    set('documentUrls', Array.isArray(data.documentUrls) ? data.documentUrls.slice(0, 20) : undefined);
    set('notes', data.notes);
    return payload;
  }

  async create(data: any, actor: AuthUser) {
    const payload = this.buildPayload(data);
    await this.validateRefs(payload);
    const existing = await Vehicle.findOne({ registrationNumber: payload.registrationNumber, deletedAt: null }).lean();
    if (existing) throw new BadRequestError('A vehicle with this registration number already exists');

    const vehicle = await Vehicle.create({ ...payload, createdBy: actor.id });

    if (payload.riderId) {
      await this.recordAssignment(String(vehicle._id), payload.riderId, actor.id, {
        odometerStart: payload.odometerKm,
      });
    }
    return { vehicle: await this.hydrateOne(String(vehicle._id)) };
  }

  async list(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { deletedAt: null };
    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.type) filter.type = String(query.type).toUpperCase();
    if (query.hubId) filter.hubId = String(query.hubId);
    if (query.riderId) filter.riderId = String(query.riderId);
    if (query.ownership) filter.ownership = String(query.ownership).toUpperCase();
    if (query.search) {
      const search = String(query.search).trim();
      filter.$or = [
        { registrationNumber: { $regex: search, $options: 'i' } },
        { brand: { $regex: search, $options: 'i' } },
        { modelName: { $regex: search, $options: 'i' } },
        { insurancePolicyNo: { $regex: search, $options: 'i' } },
      ];
    }

    const [data, total] = await Promise.all([
      Vehicle.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      Vehicle.countDocuments(filter),
    ]);

    return {
      data: await this.hydrate(data as any[]),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNext: page * limit < total,
        hasPrev: page > 1,
      },
    };
  }

  private async hydrate(docs: any[]) {
    const riderIds = [...new Set(docs.map((doc) => String(doc.riderId || '')).filter(Boolean))];
    const hubIds = [...new Set(docs.map((doc) => String(doc.hubId || '')).filter(Boolean))];
    const [riders, hubs] = await Promise.all([
      Rider.find({ _id: { $in: riderIds } }).select('userId phone vehicleType status').lean(),
      Hub.find({ _id: { $in: hubIds } }).select('name code').lean(),
    ]);
    const userIds = [...new Set(riders.map((rider: any) => String(rider.userId || '')).filter(Boolean))];
    const users = userIds.length
      ? await User.find({ _id: { $in: userIds } }).select('fullName phone').lean()
      : [];
    const riderMap = new Map(riders.map((rider: any) => [String(rider._id), rider]));
    const hubMap = new Map(hubs.map((hub: any) => [String(hub._id), hub]));
    const userMap = new Map(users.map((user: any) => [String(user._id), user]));

    return docs.map((doc) => {
      const rider: any = riderMap.get(String(doc.riderId || ''));
      const user: any = rider ? userMap.get(String(rider.userId || '')) : null;
      return {
        ...doc,
        id: doc._id,
        rider: rider
          ? {
              id: rider._id,
              userId: rider.userId,
              fullName: user?.fullName ?? null,
              phone: user?.phone ?? rider.phone ?? null,
              status: rider.status,
            }
          : null,
        hub: hubMap.get(String(doc.hubId || ''))
          ? { ...hubMap.get(String(doc.hubId || '')), id: doc.hubId }
          : null,
      };
    });
  }

  private async hydrateOne(id: string) {
    const doc = await Vehicle.findOne({ _id: id, deletedAt: null }).lean();
    if (!doc) throw new NotFoundError('Vehicle not found');
    const [hydrated] = await this.hydrate([doc]);
    return hydrated;
  }

  async getById(id: string) {
    const vehicle = await this.hydrateOne(id);
    const [assignments, maintenance] = await Promise.all([
      VehicleAssignment.find({ vehicleId: id }).sort({ assignedAt: -1 }).limit(20).lean(),
      VehicleMaintenance.find({ vehicleId: id }).sort({ performedAt: -1 }).limit(20).lean(),
    ]);
    return {
      vehicle: {
        ...vehicle,
        assignments: assignments.map((row: any) => ({ ...row, id: row._id })),
        maintenance: maintenance.map((row: any) => ({ ...row, id: row._id })),
      },
    };
  }

  async update(id: string, data: any) {
    const vehicle = await Vehicle.findOne({ _id: id, deletedAt: null });
    if (!vehicle) throw new NotFoundError('Vehicle not found');
    const payload = this.buildPayload(data, true);
    await this.validateRefs(payload);
    if (payload.registrationNumber && payload.registrationNumber !== vehicle.registrationNumber) {
      const duplicate = await Vehicle.findOne({
        registrationNumber: payload.registrationNumber,
        _id: { $ne: id },
        deletedAt: null,
      }).lean();
      if (duplicate) throw new BadRequestError('A vehicle with this registration number already exists');
    }

    if (payload.riderId !== undefined && String(payload.riderId || '') !== String(vehicle.riderId || '')) {
      await this.assignmentGuard(id);
      if (payload.riderId) {
        await this.recordAssignment(id, payload.riderId, 'SYSTEM', { odometerStart: payload.odometerKm });
      } else {
        vehicle.riderId = undefined;
      }
    }

    Object.assign(vehicle, payload);
    await vehicle.save();
    return { vehicle: await this.hydrateOne(id) };
  }

  /** Close any active assignment for the vehicle before a new rider takes it. */
  private async assignmentGuard(vehicleId: string) {
    const active = await VehicleAssignment.findOne({ vehicleId, returnedAt: null });
    if (active) {
      active.returnedAt = new Date();
      await active.save();
    }
  }

  private async recordAssignment(
    vehicleId: string,
    riderId: string,
    assignedBy: string,
    extra: { odometerStart?: number; notes?: string } = {},
  ) {
    // A rider can only hold one company vehicle at a time.
    await VehicleAssignment.updateMany(
      { riderId, returnedAt: null },
      { $set: { returnedAt: new Date() } },
    );
    await VehicleAssignment.create({
      vehicleId,
      riderId,
      assignedBy,
      assignedAt: new Date(),
      odometerStart: extra.odometerStart,
      notes: extra.notes,
    });
    await Vehicle.findByIdAndUpdate(vehicleId, { $set: { riderId, status: 'ACTIVE' } });
  }

  async assign(id: string, data: any, actor: AuthUser) {
    if (!data?.riderId) throw new BadRequestError('riderId is required');
    const vehicle = await Vehicle.findOne({ _id: id, deletedAt: null });
    if (!vehicle) throw new NotFoundError('Vehicle not found');
    if (vehicle.status === 'RETIRED') throw new BadRequestError('A retired vehicle cannot be assigned');
    const rider = await Rider.findOne({ _id: data.riderId, deletedAt: null }).lean();
    if (!rider) throw new BadRequestError('Rider not found');

    await this.assignmentGuard(id);
    await this.recordAssignment(id, data.riderId, actor.id, {
      odometerStart: data.odometerStart != null ? Number(data.odometerStart) : vehicle.odometerKm,
      notes: data.notes,
    });
    return { vehicle: await this.hydrateOne(id) };
  }

  async unassign(id: string, data: any, actor: AuthUser) {
    const vehicle = await Vehicle.findOne({ _id: id, deletedAt: null });
    if (!vehicle) throw new NotFoundError('Vehicle not found');
    const active = await VehicleAssignment.findOne({ vehicleId: id, returnedAt: null });
    if (!active) throw new BadRequestError('This vehicle is not assigned to a rider');
    active.returnedAt = new Date();
    active.odometerEnd = data?.odometerEnd != null ? Number(data.odometerEnd) : undefined;
    active.notes = data?.notes ?? active.notes;
    await active.save();
    vehicle.riderId = undefined;
    if (active.odometerEnd != null) vehicle.odometerKm = active.odometerEnd;
    await vehicle.save();
    return { vehicle: await this.hydrateOne(id) };
  }

  async addMaintenance(id: string, data: any, actor: AuthUser) {
    const vehicle = await Vehicle.findOne({ _id: id, deletedAt: null });
    if (!vehicle) throw new NotFoundError('Vehicle not found');
    const type = String(data?.type || 'SERVICE').toUpperCase();
    if (!MAINTENANCE_TYPES.includes(type)) {
      throw new BadRequestError(`type must be one of ${MAINTENANCE_TYPES.join(', ')}`);
    }
    const performedAt = toDate(data.performedAt) ?? new Date();
    const record = await VehicleMaintenance.create({
      vehicleId: id,
      type,
      description: data.description,
      cost: data.cost != null ? Number(data.cost) : undefined,
      odometerKm: data.odometerKm != null ? Number(data.odometerKm) : undefined,
      vendor: data.vendor,
      performedAt,
      nextDueAt: toDate(data.nextDueAt),
      invoiceUrl: data.invoiceUrl,
      createdBy: actor.id,
    });

    vehicle.lastMaintenanceAt = performedAt;
    if (data.nextDueAt) vehicle.nextMaintenanceAt = toDate(data.nextDueAt);
    if (data.odometerKm != null) vehicle.odometerKm = Number(data.odometerKm);
    if (data.status) {
      const status = String(data.status).toUpperCase();
      if (!VEHICLE_STATUSES.includes(status)) throw new BadRequestError('Invalid vehicle status');
      vehicle.status = status;
    }
    await vehicle.save();
    return { maintenance: { ...record.toObject(), id: record._id } };
  }

  async listMaintenance(id: string, query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter = { vehicleId: id };
    const [data, total] = await Promise.all([
      VehicleMaintenance.find(filter).skip(skip).limit(limit).sort({ performedAt: -1 }).lean(),
      VehicleMaintenance.countDocuments(filter),
    ]);
    return {
      data: data.map((row: any) => ({ ...row, id: row._id })),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNext: page * limit < total,
        hasPrev: page > 1,
      },
    };
  }

  async remove(id: string) {
    const vehicle = await Vehicle.findOne({ _id: id, deletedAt: null });
    if (!vehicle) throw new NotFoundError('Vehicle not found');
    vehicle.deletedAt = new Date();
    vehicle.status = 'RETIRED';
    vehicle.riderId = undefined;
    await vehicle.save();
    await VehicleAssignment.updateMany(
      { vehicleId: id, returnedAt: null },
      { $set: { returnedAt: new Date() } },
    );
    return { removed: true };
  }

  async stats() {
    const now = new Date();
    const in30 = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const base = { deletedAt: null };
    const [byStatus, byType, byOwnership, expiringInsurance, expiringFitness, maintenanceDue] = await Promise.all([
      Vehicle.aggregate([{ $match: base }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
      Vehicle.aggregate([{ $match: base }, { $group: { _id: '$type', count: { $sum: 1 } } }]),
      Vehicle.aggregate([{ $match: base }, { $group: { _id: '$ownership', count: { $sum: 1 } } }]),
      Vehicle.countDocuments({ ...base, insuranceExpiry: { $gte: now, $lte: in30 } }),
      Vehicle.countDocuments({ ...base, fitnessExpiry: { $gte: now, $lte: in30 } }),
      Vehicle.countDocuments({ ...base, nextMaintenanceAt: { $gte: now, $lte: in30 } }),
    ]);
    return {
      total: byStatus.reduce((sum, row) => sum + row.count, 0),
      byStatus: byStatus.map((row) => ({ status: row._id, count: row.count })),
      byType: byType.map((row) => ({ type: row._id, count: row.count })),
      byOwnership: byOwnership.map((row) => ({ ownership: row._id, count: row.count })),
      expiring: {
        insurance: expiringInsurance,
        fitness: expiringFitness,
        maintenance: maintenanceDue,
      },
    };
  }

  /** Rider's currently assigned vehicle, used by the rider app/profile. */
  async myVehicle(riderId: string) {
    const vehicle = await Vehicle.findOne({ riderId, deletedAt: null }).lean();
    if (!vehicle) return { vehicle: null };
    return { vehicle: await this.hydrateOne(String(vehicle._id)) };
  }
}

export const vehiclesService = new VehiclesService();
