import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  Parcel,
  PickupShop,
  PickupShopScan,
  TrackingEvent,
  User,
} from '@dbmodels/models/index.js';
import { AuthUser, ParcelStatus, UserRole } from '@core/types/index.js';
import { AuditAction } from '@core/types/index.js';
import { auditService } from '@core/audit/audit.service.js';
import { eventBus } from '@core/infrastructure/event-bus/event-bus.js';
import { NotificationService } from '@modules/notification/services/notification.service.js';
import { findReceiverUserId } from '@modules/parcel/services/receiver-lookup.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '@core/errors/index.js';
import { calculateDistance, escapeRegex, normalizeBdPhone, parsePagination } from '@core/utils/helpers.js';

const notificationService = new NotificationService();

const SHOP_ROLES = [UserRole.PICKUP_SHOP_MANAGER, UserRole.PICKUP_SHOP_STAFF];
const ADMIN_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN];

/** Statuses from which a parcel can legitimately arrive at a pickup shop. */
const INTAKE_SOURCE_STATUSES: string[] = [
  ParcelStatus.ARRIVED_HUB,
  ParcelStatus.SORTED,
  ParcelStatus.ARRIVED_DESTINATION_HUB,
  ParcelStatus.RIDER_ASSIGNED,
  ParcelStatus.OUT_FOR_DELIVERY,
  ParcelStatus.AT_PICKUP_SHOP,
];

const CLOSED_PARCEL_STATUSES: string[] = [
  ParcelStatus.DELIVERED,
  ParcelStatus.CANCELLED,
  ParcelStatus.RETURNED,
  ParcelStatus.RETURN_IN_TRANSIT,
  ParcelStatus.RETURN_REQUESTED,
  ParcelStatus.FAILED_DELIVERY,
];

const SHOP_FIELDS = [
  'name',
  'legalName',
  'contactName',
  'contactPhone',
  'email',
  'address',
  'city',
  'district',
  'division',
  'postalCode',
  'latitude',
  'longitude',
  'deliveryArea',
  'openingHours',
  'holidays',
  'capacity',
  'maxHoldDays',
  'notes',
] as const;

export interface PickupShopCreateInput {
  code?: string;
  name: string;
  legalName?: string;
  contactName: string;
  contactPhone: string;
  email?: string;
  address: string;
  city: string;
  district: string;
  division: string;
  postalCode?: string;
  latitude?: number;
  longitude?: number;
  deliveryArea?: any;
  openingHours?: string;
  holidays?: Array<{ date: string; reason?: string }>;
  capacity?: number;
  maxHoldDays?: number;
  commissionRate?: number;
  notes?: string;
}

export interface PickupShopScanInput {
  trackingNumber: string;
  notes?: string;
  latitude?: number;
  longitude?: number;
}

export interface PickupShopCollectInput extends PickupShopScanInput {
  pickupCode?: string;
  idType?: string;
  idNumber?: string;
  codCollected?: boolean;
  codAmount?: number;
}

function isAdmin(actor: AuthUser): boolean {
  return ADMIN_ROLES.includes(actor.role as any);
}

function isShopActor(actor: AuthUser): boolean {
  return SHOP_ROLES.includes(actor.role as any);
}

function normalizeTrackingNumber(value: string): string {
  const tracking = String(value || '').trim();
  if (!tracking) throw new BadRequestError('trackingNumber is required');
  return tracking;
}

function maskIdNumber(value: string): string {
  const digits = String(value || '').replace(/\s+/g, '');
  if (digits.length <= 4) return '*'.repeat(digits.length);
  return `${'*'.repeat(Math.max(0, digits.length - 4))}${digits.slice(-4)}`;
}

function hashCode(code: string): string {
  return crypto.createHash('sha256').update(code).digest('hex');
}

/** Six-digit numeric collection code; leaders are preserved. */
function generatePickupCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

function summarizeParcel(parcel: any) {
  if (!parcel) return null;
  return {
    id: String(parcel._id),
    trackingNumber: parcel.trackingNumber,
    status: parcel.status,
    recipientName: parcel.recipientName,
    recipientPhone: parcel.recipientPhone,
    recipientAddress: parcel.recipientAddress,
    recipientCity: parcel.recipientCity,
    recipientDistrict: parcel.recipientDistrict,
    merchantId: parcel.merchantId ?? null,
    codAmount: Number(parcel.codAmount || 0),
    paymentMethod: parcel.paymentMethod,
    paymentStatus: parcel.paymentStatus,
    pickupShopId: parcel.pickupShopId ?? null,
    pickupShopName: parcel.pickupShopName ?? null,
    pickupShopStatus: parcel.pickupShopStatus ?? null,
    pickupShopIntakeAt: parcel.pickupShopIntakeAt ?? null,
    pickupShopCollectedAt: parcel.pickupShopCollectedAt ?? null,
    createdAt: parcel.createdAt,
  };
}

function publicShop(shop: any) {
  if (!shop) return null;
  return {
    id: String(shop._id),
    code: shop.code,
    name: shop.name,
    contactName: shop.contactName,
    contactPhone: shop.contactPhone,
    address: shop.address,
    city: shop.city,
    district: shop.district,
    division: shop.division,
    postalCode: shop.postalCode ?? null,
    latitude: shop.latitude ?? null,
    longitude: shop.longitude ?? null,
    openingHours: shop.openingHours ?? null,
    capacity: shop.capacity,
    maxHoldDays: shop.maxHoldDays,
    status: shop.status,
    distanceKm: shop.distanceKm ?? null,
    availableSlots: shop.availableSlots ?? null,
  };
}

async function sendRecipientReadyNotice(parcel: any, shop: any, code: string): Promise<void> {
  const userId = parcel.recipientUserId || await findReceiverUserId(parcel.recipientPhone).catch(() => null);
  if (userId) {
    try {
      await notificationService.send({
        userId: String(userId),
        type: 'PARCEL_AT_PICKUP_SHOP',
        title: 'Parcel ready for pickup',
        body: `${parcel.trackingNumber} is waiting at ${shop.name}. Collection code: ${code}. Bring a photo ID.`,
        data: { parcelId: String(parcel._id) },
      });
    } catch {
      /* notification is best effort */
    }
  }

  if (parcel.recipientPhone) {
    try {
      await notificationService.sendViaProvider({
        channel: 'sms',
        to: String(parcel.recipientPhone),
        type: 'parcel.at_pickup_shop',
        variables: {
          awb: String(parcel.trackingNumber || ''),
          shopName: String(shop.name || ''),
          shopAddress: String(shop.address || ''),
          code,
          holdDays: String(shop.maxHoldDays || 7),
        },
      });
    } catch {
      /* SMS is best effort */
    }
  }
}

async function sendCollectedNotice(parcel: any, shop: any): Promise<void> {
  const userIds = new Set<string>();
  if (parcel.userId) userIds.add(String(parcel.userId));
  const receiverId = parcel.recipientUserId || await findReceiverUserId(parcel.recipientPhone).catch(() => null);
  if (receiverId) userIds.add(String(receiverId));

  for (const userId of userIds) {
    try {
      await notificationService.send({
        userId,
        type: 'PARCEL_COLLECTED_FROM_SHOP',
        title: 'Parcel collected',
        body: `${parcel.trackingNumber} was collected from ${shop.name}.`,
        data: { parcelId: String(parcel._id) },
      });
    } catch {
      /* notification is best effort */
    }
  }
}

async function assertShopExists(shopId: string) {
  const shop = await PickupShop.findById(shopId).lean();
  if (!shop) throw new NotFoundError('Pickup shop not found');
  return shop as any;
}

async function shopStockCount(shopId: string): Promise<number> {
  return Parcel.countDocuments({
    pickupShopId: shopId,
    pickupShopStatus: 'IN_STOCK',
    status: ParcelStatus.AT_PICKUP_SHOP,
  });
}

export class PickupShopService {
  /** Shop-scoped actors may only read/scan their own shop. */
  private assertShopScope(actor: AuthUser, shopId: string): void {
    if (isAdmin(actor)) return;
    if (!actor.pickupShopId || String(actor.pickupShopId) !== String(shopId)) {
      throw new ForbiddenError('Access denied to this pickup shop');
    }
  }

  private actorShopId(actor: AuthUser): string {
    if (!actor.pickupShopId) {
      throw new ForbiddenError('Your account is not linked to a pickup shop');
    }
    return String(actor.pickupShopId);
  }

  private async assertCanScan(actor: AuthUser, shop: any): Promise<void> {
    if (shop.status !== 'ACTIVE' || !shop.isActive) {
      throw new BadRequestError('This pickup shop is not accepting parcels');
    }
    if (!isAdmin(actor) && !isShopActor(actor)) {
      throw new ForbiddenError('Pickup shop scan permission required');
    }
  }

  async list(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (query.status) filter.status = query.status;
    if (query.district) filter.district = { $regex: `^${escapeRegex(String(query.district))}$`, $options: 'i' };
    if (query.division) filter.division = { $regex: `^${escapeRegex(String(query.division))}$`, $options: 'i' };
    if (query.city) filter.city = { $regex: escapeRegex(String(query.city)), $options: 'i' };
    if (query.isActive !== undefined && query.isActive !== '') {
      filter.isActive = query.isActive === true || query.isActive === 'true';
    }
    if (query.search) {
      const regex = { $regex: escapeRegex(String(query.search)), $options: 'i' };
      filter.$or = [{ name: regex }, { code: regex }, { contactPhone: regex }, { address: regex }];
    }

    const [data, total] = await Promise.all([
      PickupShop.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      PickupShop.countDocuments(filter),
    ]);

    const ids = data.map((shop: any) => String(shop._id));
    const counts = ids.length
      ? await Parcel.aggregate([
        { $match: { pickupShopId: { $in: ids }, pickupShopStatus: 'IN_STOCK' } },
        { $group: { _id: '$pickupShopId', count: { $sum: 1 } } },
      ])
      : [];
    const countMap = new Map(counts.map((row: any) => [String(row._id), row.count]));

    const enriched = data.map((shop: any) => ({
      ...shop,
      id: String(shop._id),
      stockCount: countMap.get(String(shop._id)) || 0,
    }));

    return {
      data: enriched,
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

  /** Public counter lookup used by checkout / recipient delivery options. */
  async nearby(query: Record<string, any>) {
    const filter: Record<string, any> = { status: 'ACTIVE', isActive: true };
    if (query.district) filter.district = { $regex: `^${escapeRegex(String(query.district))}$`, $options: 'i' };
    if (query.division) filter.division = { $regex: `^${escapeRegex(String(query.division))}$`, $options: 'i' };
    if (query.city) filter.city = { $regex: escapeRegex(String(query.city)), $options: 'i' };
    if (query.search) {
      const regex = { $regex: escapeRegex(String(query.search)), $options: 'i' };
      filter.$or = [{ name: regex }, { address: regex }, { city: regex }, { district: regex }];
    }

    const limit = Math.min(50, Math.max(1, parseInt(String(query.limit || 20), 10) || 20));
    const shops = await PickupShop.find(filter).limit(200).lean();
    const ids = shops.map((shop: any) => String(shop._id));
    const counts = ids.length
      ? await Parcel.aggregate([
        { $match: { pickupShopId: { $in: ids }, pickupShopStatus: 'IN_STOCK' } },
        { $group: { _id: '$pickupShopId', count: { $sum: 1 } } },
      ])
      : [];
    const countMap = new Map(counts.map((row: any) => [String(row._id), row.count]));

    const lat = query.latitude !== undefined ? Number(query.latitude) : NaN;
    const lng = query.longitude !== undefined ? Number(query.longitude) : NaN;
    const withDistance = shops.map((shop: any) => {
      const stockCount = countMap.get(String(shop._id)) || 0;
      const distanceKm = Number.isFinite(lat) && Number.isFinite(lng)
        && Number.isFinite(Number(shop.latitude)) && Number.isFinite(Number(shop.longitude))
        ? calculateDistance(lat, lng, Number(shop.latitude), Number(shop.longitude))
        : null;
      return {
        ...shop,
        distanceKm: distanceKm === null ? null : Math.round(distanceKm * 10) / 10,
        stockCount,
        availableSlots: Math.max(0, Number(shop.capacity || 0) - stockCount),
      };
    });

    withDistance.sort((a: any, b: any) => {
      if (a.distanceKm !== null && b.distanceKm !== null) return a.distanceKm - b.distanceKm;
      if (a.distanceKm !== null) return -1;
      if (b.distanceKm !== null) return 1;
      return String(a.name).localeCompare(String(b.name));
    });

    return withDistance.slice(0, limit).map(publicShop);
  }

  async stats() {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const [
      total,
      active,
      paused,
      closed,
      inStock,
      intakeToday,
      collectionToday,
      codInStock,
    ] = await Promise.all([
      PickupShop.countDocuments({}),
      PickupShop.countDocuments({ status: 'ACTIVE', isActive: true }),
      PickupShop.countDocuments({ status: 'PAUSED' }),
      PickupShop.countDocuments({ status: 'CLOSED' }),
      Parcel.countDocuments({ pickupShopStatus: 'IN_STOCK' }),
      PickupShopScan.countDocuments({ action: 'INTAKE', scannedAt: { $gte: startOfDay } }),
      PickupShopScan.countDocuments({ action: 'COLLECTION', scannedAt: { $gte: startOfDay } }),
      Parcel.aggregate([
        { $match: { pickupShopStatus: 'IN_STOCK' } },
        { $group: { _id: null, amount: { $sum: { $ifNull: ['$codAmount', 0] } } } },
      ]),
    ]);

    return {
      total,
      active,
      paused,
      closed,
      inStock,
      intakeToday,
      collectionToday,
      codInStock: Number(codInStock?.[0]?.amount || 0),
    };
  }

  async getById(id: string, actor: AuthUser) {
    this.assertShopScope(actor, id);
    const shop = await assertShopExists(id);
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const [stockCount, intakeToday, collectionToday, recentScans] = await Promise.all([
      shopStockCount(id),
      PickupShopScan.countDocuments({ shopId: id, action: 'INTAKE', scannedAt: { $gte: startOfDay } }),
      PickupShopScan.countDocuments({ shopId: id, action: 'COLLECTION', scannedAt: { $gte: startOfDay } }),
      PickupShopScan.find({ shopId: id }).sort({ scannedAt: -1 }).limit(20).lean(),
    ]);

    return {
      shop: { ...shop, id: String(shop._id), stockCount, intakeToday, collectionToday },
      recentScans: recentScans.map((scan: any) => ({ ...scan, id: String(scan._id) })),
    };
  }

  async create(data: PickupShopCreateInput, actor: AuthUser) {
    const required: Array<keyof PickupShopCreateInput> = ['name', 'contactName', 'contactPhone', 'address', 'city', 'district', 'division'];
    for (const field of required) {
      if (!String(data[field] || '').trim()) throw new BadRequestError(`${field} is required`);
    }

    const contactPhone = normalizeBdPhone(data.contactPhone);
    const code = String(data.code || '').trim().toUpperCase() || await this.nextCode();

    const duplicate = await PickupShop.findOne({ code }).select('_id').lean();
    if (duplicate) throw new BadRequestError('A pickup shop with this code already exists');

    const doc = await PickupShop.create({
      code,
      name: data.name.trim(),
      legalName: data.legalName,
      contactName: data.contactName.trim(),
      contactPhone,
      email: data.email,
      address: data.address.trim(),
      city: data.city.trim(),
      district: data.district.trim(),
      division: data.division.trim(),
      postalCode: data.postalCode,
      latitude: data.latitude,
      longitude: data.longitude,
      deliveryArea: data.deliveryArea,
      openingHours: data.openingHours,
      holidays: data.holidays || [],
      capacity: data.capacity ?? 50,
      maxHoldDays: data.maxHoldDays ?? 7,
      commissionRate: data.commissionRate ?? 0,
      notes: data.notes,
      status: 'ACTIVE',
      isActive: true,
    });

    await auditService.record({
      action: AuditAction.SETTINGS_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'pickup_shop',
      resourceId: String((doc as any)._id),
      details: { created: true, code },
    });

    return { ...(doc as any).toObject(), id: String((doc as any)._id) };
  }

  private async nextCode(): Promise<string> {
    for (let i = 0; i < 20; i += 1) {
      const code = `PS-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const exists = await PickupShop.exists({ code });
      if (!exists) return code;
    }
    throw new BadRequestError('Could not allocate a pickup shop code. Try again.');
  }

  async update(id: string, data: Record<string, any>, actor: AuthUser) {
    this.assertShopScope(actor, id);
    await assertShopExists(id);

    const patch: Record<string, any> = {};
    const managerFields = SHOP_FIELDS.filter((field) => field !== 'capacity' && field !== 'maxHoldDays');
    const allowed = isAdmin(actor) ? [...SHOP_FIELDS, 'code', 'commissionRate', 'status', 'isActive'] : managerFields;
    for (const field of allowed) {
      if (data[field] !== undefined) patch[field] = data[field];
    }
    if (patch.contactPhone) patch.contactPhone = normalizeBdPhone(patch.contactPhone);
    if (patch.code) patch.code = String(patch.code).toUpperCase();

    if (patch.code) {
      const duplicate = await PickupShop.findOne({ code: patch.code, _id: { $ne: id } }).select('_id').lean();
      if (duplicate) throw new BadRequestError('A pickup shop with this code already exists');
    }
    if (patch.capacity !== undefined && Number(patch.capacity) < 1) {
      throw new BadRequestError('capacity must be at least 1');
    }
    if (patch.maxHoldDays !== undefined && Number(patch.maxHoldDays) < 1) {
      throw new BadRequestError('maxHoldDays must be at least 1');
    }
    if (!Object.keys(patch).length) throw new BadRequestError('No supported fields to update');

    const updated = await PickupShop.findByIdAndUpdate(id, { $set: patch }, { new: true, runValidators: true }).lean();
    if (!updated) throw new NotFoundError('Pickup shop not found');

    await auditService.record({
      action: AuditAction.SETTINGS_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'pickup_shop',
      resourceId: id,
      details: { changedFields: Object.keys(patch) },
    });

    return { ...updated, id: String((updated as any)._id) };
  }

  async updateStatus(id: string, status: string, actor: AuthUser) {
    if (!['ACTIVE', 'PAUSED', 'CLOSED'].includes(status)) {
      throw new BadRequestError('status must be ACTIVE, PAUSED or CLOSED');
    }
    await assertShopExists(id);
    const updated = await PickupShop.findByIdAndUpdate(
      id,
      { $set: { status, isActive: status === 'ACTIVE' } },
      { new: true },
    ).lean();
    await auditService.record({
      action: AuditAction.SETTINGS_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'pickup_shop',
      resourceId: id,
      details: { status },
    });
    return { ...(updated as any), id: String((updated as any)._id) };
  }

  async me(actor: AuthUser) {
    const shopId = this.actorShopId(actor);
    return this.getById(shopId, actor);
  }

  async listStock(query: Record<string, any>, actor: AuthUser) {
    const shopId = this.actorShopId(actor);
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {
      pickupShopId: shopId,
      pickupShopStatus: 'IN_STOCK',
      status: ParcelStatus.AT_PICKUP_SHOP,
    };
    if (query.search) {
      const regex = { $regex: escapeRegex(String(query.search)), $options: 'i' };
      filter.$or = [{ trackingNumber: regex }, { recipientName: regex }, { recipientPhone: regex }];
    }

    const [data, total] = await Promise.all([
      Parcel.find(filter)
        .select('trackingNumber status recipientName recipientPhone recipientAddress recipientCity recipientDistrict codAmount paymentMethod paymentStatus pickupShopStatus pickupShopIntakeAt createdAt')
        .sort({ pickupShopIntakeAt: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Parcel.countDocuments(filter),
    ]);

    return {
      data: data.map(summarizeParcel),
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

  async listScans(query: Record<string, any>, actor: AuthUser) {
    const shopId = this.actorShopId(actor);
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { shopId };
    if (query.action) filter.action = query.action;
    if (query.from || query.to) {
      filter.scannedAt = {};
      if (query.from) filter.scannedAt.$gte = new Date(String(query.from));
      if (query.to) filter.scannedAt.$lte = new Date(String(query.to));
    }

    const [data, total] = await Promise.all([
      PickupShopScan.find(filter).sort({ scannedAt: -1 }).skip(skip).limit(limit).lean(),
      PickupShopScan.countDocuments(filter),
    ]);

    return {
      data: data.map((scan: any) => ({ ...scan, id: String(scan._id) })),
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

  async listCollections(query: Record<string, any>, actor: AuthUser) {
    const shopId = this.actorShopId(actor);
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {
      pickupShopId: shopId,
      pickupShopStatus: 'COLLECTED',
    };
    if (query.from || query.to) {
      filter.pickupShopCollectedAt = {};
      if (query.from) filter.pickupShopCollectedAt.$gte = new Date(String(query.from));
      if (query.to) filter.pickupShopCollectedAt.$lte = new Date(String(query.to));
    }

    const [data, total] = await Promise.all([
      Parcel.find(filter)
        .select('trackingNumber status recipientName recipientPhone pickupShopStatus pickupShopCollectedAt pickupShopCollectedBy codAmount paymentMethod paymentStatus deliveredAt')
        .sort({ pickupShopCollectedAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Parcel.countDocuments(filter),
    ]);

    return {
      data: data.map(summarizeParcel),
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

  /**
   * Counter intake: rider/hub dropped a parcel, or a redirected parcel arrived.
   * The parcel must already be routed to this shop (deliveryPreference
   * PICKUP_SHOP) unless an admin performs a forced intake.
   */
  async scanIntake(input: PickupShopScanInput, actor: AuthUser) {
    const trackingNumber = normalizeTrackingNumber(input.trackingNumber);
    const shopId = this.actorShopId(actor);
    const shop = await assertShopExists(shopId);
    await this.assertCanScan(actor, shop);

    const parcel = await Parcel.findOne({ trackingNumber }).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');

    if (parcel.pickupShopId && String(parcel.pickupShopId) !== shopId) {
      throw new BadRequestError('This parcel is assigned to another pickup shop');
    }
    if (CLOSED_PARCEL_STATUSES.includes(String(parcel.status))) {
      throw new BadRequestError(`Parcel cannot be received in status ${parcel.status}`);
    }
    if (parcel.pickupShopStatus === 'IN_STOCK' && String(parcel.pickupShopId) === shopId) {
      return {
        alreadyInStock: true,
        parcel: summarizeParcel(parcel),
        message: 'Parcel is already in this shop\'s stock',
      };
    }
    if (
      !parcel.pickupShopId
      && parcel.deliveryPreference !== 'PICKUP_SHOP'
      && !isAdmin(actor)
      && parcel.status !== ParcelStatus.AT_PICKUP_SHOP
    ) {
      throw new BadRequestError('Parcel is not routed to a pickup shop. Update the delivery preference first.');
    }
    if (!INTAKE_SOURCE_STATUSES.includes(String(parcel.status)) && !isAdmin(actor)) {
      throw new BadRequestError(`Parcel cannot be received in status ${parcel.status}`);
    }

    const stockCount = await shopStockCount(shopId);
    if (stockCount >= Number(shop.capacity || 0)) {
      throw new BadRequestError('Pickup shop is at capacity. Collect parcels before accepting more.');
    }

    const pickupCode = generatePickupCode();
    const now = new Date();

    const session = await mongoose.startSession();
    let updated: any = null;
    try {
      session.startTransaction();

      updated = await Parcel.findOneAndUpdate(
        { _id: (parcel as any)._id, status: parcel.status },
        {
          $set: {
            status: ParcelStatus.AT_PICKUP_SHOP,
            pickupShopId: shopId,
            pickupShopCode: shop.code,
            pickupShopName: shop.name,
            pickupShopStatus: 'IN_STOCK',
            pickupShopAssignedAt: parcel.pickupShopAssignedAt || now,
            pickupShopIntakeAt: now,
            pickupShopPickupCodeHash: hashCode(pickupCode),
            pickupShopPickupCodeIssuedAt: now,
          },
        },
        { new: true, session },
      ).lean();

      if (!updated) throw new BadRequestError('Parcel changed concurrently. Refresh and retry.');

      await PickupShopScan.create([{
        shopId,
        parcelId: (parcel as any)._id,
        trackingNumber,
        action: 'INTAKE',
        scannedBy: actor.id,
        notes: input.notes,
        latitude: input.latitude,
        longitude: input.longitude,
        scannedAt: now,
      }], { session });

      await TrackingEvent.create([{
        parcelId: (parcel as any)._id,
        status: ParcelStatus.AT_PICKUP_SHOP,
        location: shop.address,
        note: `Ready for collection at ${shop.name}`,
        createdBy: actor.id,
      }], { session });

      await PickupShop.updateOne({ _id: shopId }, { $set: { lastIntakeAt: now } }, { session });

      await session.commitTransaction();
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }

    await sendRecipientReadyNotice(updated, shop, pickupCode);

    eventBus.publish({
      eventName: 'pickup_shop.parcel_stored',
      aggregateId: String((updated as any)._id),
      aggregateType: 'parcel',
      payload: {
        parcelId: String((updated as any)._id),
        trackingNumber,
        shopId,
        merchantId: (updated as any).merchantId ?? null,
      },
      occurredAt: new Date(),
    });

    await auditService.record({
      action: AuditAction.PARCEL_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'parcel',
      resourceId: String((updated as any)._id),
      details: { pickupShopId: shopId, scan: 'INTAKE' },
    });

    return {
      scan: 'INTAKE',
      pickupCode,
      parcel: summarizeParcel(updated),
    };
  }

  async scanCollect(input: PickupShopCollectInput, actor: AuthUser) {
    const trackingNumber = normalizeTrackingNumber(input.trackingNumber);
    const shopId = this.actorShopId(actor);
    const shop = await assertShopExists(shopId);
    await this.assertCanScan(actor, shop);

    const parcel = await Parcel.findOne({ trackingNumber }).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');
    if (parcel.pickupShopId && String(parcel.pickupShopId) !== shopId) {
      throw new BadRequestError('This parcel belongs to another pickup shop');
    }
    if (parcel.pickupShopStatus === 'COLLECTED') {
      throw new BadRequestError('Parcel has already been collected');
    }
    if (parcel.pickupShopStatus !== 'IN_STOCK' || parcel.status !== ParcelStatus.AT_PICKUP_SHOP) {
      throw new BadRequestError('Parcel is not in stock at this pickup shop');
    }

    const code = String(input.pickupCode || '').trim();
    const idNumber = String(input.idNumber || '').trim();
    if (!code && !idNumber) {
      throw new BadRequestError('Provide the recipient pickup code or a photo ID number');
    }
    if (code && parcel.pickupShopPickupCodeHash && hashCode(code) !== parcel.pickupShopPickupCodeHash) {
      throw new BadRequestError('Pickup code does not match');
    }

    const codDue = parcel.paymentMethod === 'COD' && parcel.paymentStatus !== 'PAID'
      ? Number(parcel.codAmount || 0)
      : 0;
    if (codDue > 0 && input.codCollected !== true) {
      throw new BadRequestError(`Collect the COD amount (${codDue}) before handing over the parcel`);
    }
    const codAmount = codDue > 0 ? Number(input.codAmount || codDue) : 0;

    const now = new Date();
    const session = await mongoose.startSession();
    let updated: any = null;
    try {
      session.startTransaction();

      const patch: Record<string, any> = {
        status: ParcelStatus.DELIVERED,
        deliveredAt: now,
        actualDelivery: now,
        pickupShopStatus: 'COLLECTED',
        pickupShopCollectedAt: now,
        pickupShopCollectedBy: actor.id,
        deliveryNote: `Collected from pickup shop ${shop.name}`,
      };
      if (codDue > 0) {
        patch.paymentStatus = 'PAID';
        patch.paidAt = now;
        patch.codCollection = codAmount;
        patch.codCollectedAt = now;
        patch.codStatus = 'COLLECTED';
      }

      updated = await Parcel.findOneAndUpdate(
        { _id: (parcel as any)._id, pickupShopStatus: 'IN_STOCK' },
        { $set: patch },
        { new: true, session },
      ).lean();
      if (!updated) throw new BadRequestError('Parcel changed concurrently. Refresh and retry.');

      await PickupShopScan.create([{
        shopId,
        parcelId: (parcel as any)._id,
        trackingNumber,
        action: 'COLLECTION',
        scannedBy: actor.id,
        idVerified: Boolean(idNumber),
        idType: input.idType,
        idNumberMasked: idNumber ? maskIdNumber(idNumber) : undefined,
        pickupCodeUsed: Boolean(code),
        codAmount,
        notes: input.notes,
        latitude: input.latitude,
        longitude: input.longitude,
        scannedAt: now,
      }], { session });

      await TrackingEvent.create([{
        parcelId: (parcel as any)._id,
        status: ParcelStatus.DELIVERED,
        location: shop.address,
        note: `Collected from ${shop.name}`,
        createdBy: actor.id,
      }], { session });

      await PickupShop.updateOne({ _id: shopId }, { $set: { lastCollectionAt: now } }, { session });

      await session.commitTransaction();
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }

    await sendCollectedNotice(updated, shop);

    eventBus.publish({
      eventName: 'pickup_shop.parcel_collected',
      aggregateId: String((updated as any)._id),
      aggregateType: 'parcel',
      payload: {
        parcelId: String((updated as any)._id),
        trackingNumber,
        shopId,
        merchantId: (updated as any).merchantId ?? null,
        codAmount,
      },
      occurredAt: new Date(),
    });

    await auditService.record({
      action: AuditAction.PARCEL_DELIVERED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'parcel',
      resourceId: String((updated as any)._id),
      details: { pickupShopId: shopId, scan: 'COLLECTION', codAmount, idVerified: Boolean(idNumber) },
    });

    return {
      scan: 'COLLECTION',
      codAmount,
      parcel: summarizeParcel(updated),
    };
  }

  /** Staff directory for the shop portal (read-only; admin manages accounts). */
  async listStaff(actor: AuthUser) {
    const shopId = this.actorShopId(actor);
    const users = await User.find({
      pickupShopId: shopId,
      role: { $in: SHOP_ROLES },
      deletedAt: null,
    })
      .select('fullName phone email role isActive lastLoginAt createdAt')
      .sort({ createdAt: -1 })
      .lean();
    return users.map((user: any) => ({ ...user, id: String(user._id) }));
  }
}

export const pickupShopService = new PickupShopService();
