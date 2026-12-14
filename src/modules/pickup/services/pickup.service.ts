import { PickupRequest, PickupAssignment, Merchant, MerchantStore, Rider, Parcel, TrackingEvent, ScanHistory, Hub, RiderEarning, RiderWallet, RiderWalletTransaction } from '@dbmodels/models/index.js';
import { auditService } from '@core/audit/audit.service.js';
import { AuditAction, AuthUser, ParcelStatus, UserRole } from '@core/types/index.js';

const round2 = (n: number) => Math.round(n * 100) / 100;
import { NotFoundError, ForbiddenError, BadRequestError, ConflictError } from '@core/errors/index.js';
import { parsePagination, calculateDistance, escapeRegex } from '@core/utils/helpers.js';
import { eventBus } from '@infra/event-bus/event-bus.js';
import { isAutomationEnabled, getAutomationNumber, getAutomationValue } from '@core/automation/index.js';
import { recordRun } from '@core/automation/runs.js';
import { pickBestRider, buildRiderServiceAreaFilter } from '@modules/rider/services/rider-selection.service.js';
import { getRedis } from '@infra/cache/redis.js';
import mongoose from 'mongoose';

// Rider GPS tolerance: pickup allows 1 km proximity, delivery allows 300 m
const GEO_FENCE_RADIUS_METERS = 1000;

/**
 * How old the rider's last known GPS position (pushed via PUT
 * /riders/me/location) may be to satisfy a scan geo-fence when the scan
 * request itself carries no coordinates.
 */
const LAST_KNOWN_LOCATION_MAX_AGE_MS = 60 * 60 * 1000;

/** Coordinates for a pickup: explicit pickup coordinates, otherwise the store. */
function pickupLocationSnapshot(pickup: any, store?: any) {
  const latitude = Number(pickup?.latitude ?? store?.latitude);
  const longitude = Number(pickup?.longitude ?? store?.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || (latitude === 0 && longitude === 0)) {
    return null;
  }
  return {
    latitude,
    longitude,
    address: pickup?.address ?? store?.address ?? null,
    city: pickup?.city ?? store?.city ?? null,
    district: pickup?.district ?? store?.district ?? null,
    source: pickup?.latitude != null && pickup?.longitude != null ? 'PICKUP' : 'STORE',
  };
}

/** Last known rider GPS for the live pickup map. */
function riderLocationSnapshot(rider: any) {
  if (!rider) return null;
  const latitude = Number(rider.currentLatitude);
  const longitude = Number(rider.currentLongitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || (latitude === 0 && longitude === 0)) {
    return null;
  }
  return {
    latitude,
    longitude,
    updatedAt: rider.lastLocationUpdate ?? null,
    status: rider.status ?? null,
  };
}

/**
 * M18: evaluate the rider's parcel-side service-area clauses (from
 * buildRiderServiceAreaFilter) against a pickup's location. Returns true when
 * at least one clause matches, i.e. the pickup sits inside the rider's area.
 */
function pickupMatchesRiderServiceArea(clauses: Record<string, any>[], pickup: any): boolean {
  const area = pickup?.deliveryArea || {};
  const districts = [pickup?.district, pickup?.city, area.districtName]
    .filter(Boolean).map(String);
  const districtId = area.districtId ? String(area.districtId) : null;
  const postalCodes = [
    ...(Array.isArray(area.postalCodes) ? area.postalCodes.map(String) : []),
    ...(area.postalCode ? [String(area.postalCode)] : []),
  ];

  const equalsAny = (values: string[], wanted: string[]) =>
    values.some((v) => wanted.some((w) => String(w).trim().toLowerCase() === String(v).trim().toLowerCase()));

  return clauses.some((clause) => {
    for (const [field, cond] of Object.entries(clause)) {
      if (field === 'recipientPostalCode') {
        const wanted = cond && typeof cond === 'object' && Array.isArray(cond.$in)
          ? (cond.$in as any[]).map(String)
          : [String(cond)];
        if (postalCodes.length === 0 || !equalsAny(postalCodes, wanted)) return false;
      } else if (field === 'recipientDistrictId') {
        const wanted = cond && typeof cond === 'object' && Array.isArray(cond.$in)
          ? (cond.$in as any[]).map(String)
          : [String(cond)];
        if (!districtId || !equalsAny([districtId], wanted)) return false;
      } else if (field === 'recipientDistrict') {
        if (districts.length === 0) return false;
        if (cond && typeof cond === 'object' && cond.$regex) {
          const re = new RegExp(cond.$regex, cond.$options || 'i');
          if (!districts.some((d) => re.test(d))) return false;
        } else {
          const wanted = cond && typeof cond === 'object' && Array.isArray(cond.$in)
            ? (cond.$in as any[]).map(String)
            : [String(cond)];
          if (!equalsAny(districts, wanted)) return false;
        }
      } else {
        // Unknown clause shape — fail closed for this clause.
        return false;
      }
    }
    return true;
  });
}

export class PickupService {
  async create(data: any, actor: AuthUser) {
    let merchantId = data.merchantId || actor.merchantId;

    if (actor.role === UserRole.MERCHANT || actor.role === UserRole.MERCHANT_STAFF) {
      if (!actor.merchantId) throw new ForbiddenError('No merchant profile');
      merchantId = actor.merchantId;
      const merchant = await Merchant.findById(actor.merchantId).select('verificationStatus isActive').lean();
      if (!merchant || merchant.isActive === false) throw new ForbiddenError('Merchant account is not active');
      if (merchant.verificationStatus !== 'VERIFIED') {
        throw new ForbiddenError('Your merchant account is pending admin approval. You can only view your data until approved.');
      }
    } else {
      // Staff (admin / hub roles) schedule pickups on behalf of a merchant, so
      // the merchant must be supplied explicitly — never create orphan pickups.
      if (!merchantId) {
        throw new BadRequestError('merchantId is required when scheduling a pickup for a merchant');
      }
      const merchant = await Merchant.findById(merchantId).select('isActive').lean();
      if (!merchant) throw new NotFoundError('Merchant not found');
      if (merchant.isActive === false) throw new BadRequestError('Merchant account is not active');
    }

    if (data.parcelIds && data.parcelIds.length > 0) {
      const parcels = await Parcel.find({ _id: { $in: data.parcelIds } }).lean();
      if (parcels.length !== data.parcelIds.length) {
        throw new BadRequestError('Some parcels not found');
      }
      const notOwned = parcels.some((p: any) => p.merchantId !== merchantId);
      if (notOwned) throw new ForbiddenError('Some parcels do not belong to this merchant');
    }

    // A store selection becomes the pickup address (and geofence location).
    let store: any = null;
    if (data.storeId) {
      store = await MerchantStore.findOne({
        _id: data.storeId,
        merchantId,
        isActive: true,
        deletedAt: null,
      }).lean();
      if (!store) throw new NotFoundError('Store not found');
      data.address = store.address;
      data.city = store.city;
      data.district = store.district;
      data.deliveryArea = store.deliveryArea;
      data.latitude = store.latitude;
      data.longitude = store.longitude;
    }

    // The request row, the parcel links and their tracking events commit (or
    // roll back) together — a half-created pickup must never be visible.
    const session = await mongoose.startSession();
    let pickup: any = null;
    try {
      session.startTransaction();

      const [doc] = await PickupRequest.create([{
        merchantId,
        storeId: store ? String(store._id) : undefined,
        storeName: store ? store.name : undefined,
        senderName: data.senderName || data.contactName,
        senderPhone: data.senderPhone || data.contactPhone,
        requestNumber: `PU-${Date.now()}`,
        status: 'PENDING',
        pickupDate: new Date(data.pickupDate),
        pickupTimeSlot: data.pickupTimeSlot,
        address: data.address,
        city: data.city,
        district: data.district,
        instructions: data.instructions,
        latitude: data.latitude,
        longitude: data.longitude,
        deliveryArea: data.deliveryArea,
        totalParcels: data.parcelIds?.length || data.totalParcels || 0,
      }], { session });
      pickup = (doc as any).toObject();

      if (data.parcelIds && data.parcelIds.length > 0) {
        // Only parcels that have not moved on yet may join a pickup — a
        // delivered / returned / cancelled / already picked-up parcel is
        // never regressed back to PICKUP_REQUESTED.
        const linkable = await Parcel.find({
          _id: { $in: data.parcelIds },
          merchantId,
          status: { $in: [ParcelStatus.CREATED, ParcelStatus.PICKUP_REQUESTED] },
        }).select('_id status').session(session).lean();

        if (linkable.length > 0) {
          const linkableIds = (linkable as any[]).map((p: any) => p._id);
          await Parcel.updateMany(
            { _id: { $in: linkableIds } },
            {
              $set: {
                pickupRequestId: pickup._id,
                status: ParcelStatus.PICKUP_REQUESTED,
              },
            },
            { session },
          );

          // A tracking event for every parcel that actually entered the
          // pickup (CREATED → PICKUP_REQUESTED). Parcels that were already
          // in PICKUP_REQUESTED keep their earlier event.
          const newlyRequested = (linkable as any[]).filter(
            (p: any) => p.status === ParcelStatus.CREATED,
          );
          if (newlyRequested.length > 0) {
            await TrackingEvent.insertMany(newlyRequested.map((p: any) => ({
              parcelId: p._id,
              status: ParcelStatus.PICKUP_REQUESTED,
              note: `Pickup requested — ${(pickup as any).requestNumber}`,
              createdBy: actor.id,
            })), { session });
          }
        }
      }

      await session.commitTransaction();
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }

    eventBus.publish({
      eventName: 'pickup.created',
      aggregateId: pickup._id,
      aggregateType: 'pickup',
      payload: { merchantId },
      occurredAt: new Date(),
    });

    return { ...pickup, id: pickup._id };
  }

  async list(query: Record<string, any>, actor: AuthUser) {
    const { page, limit, skip } = parsePagination(query);
    const and: Record<string, any>[] = [];

    if (actor.merchantId) and.push({ merchantId: actor.merchantId });
    if (query.status) and.push({ status: query.status });
    if (query.date) and.push({ pickupDate: new Date(query.date) });
    // Hub actors are pinned to their own hub's district merchants — a hub
    // role cannot inspect another hub's pickup area, even via query params.
    const isHubActor = [UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role);
    const effectiveHubId = isHubActor ? (actor.hubId ?? '__none__') : query.hubId;
    if (effectiveHubId) {
      const hub = await Hub.findById(effectiveHubId).select('district').lean();
      const merchantIds = hub && (hub as any).district
        ? (await Merchant.find({ district: (hub as any).district }).select('_id').lean()).map((m: any) => m._id)
        : [];
      const hubDistrict = String((hub as any)?.district || '').trim();
      and.push({
        $or: [
          { merchantId: { $in: merchantIds.length > 0 ? merchantIds : ['__none__'] } },
          // Locker-source pickups have no merchant; scope them by the hub's
          // district so the rider sees the locker collection task.
          ...(hubDistrict ? [{ source: 'LOCKER', district: hubDistrict }] : []),
        ],
      });
    }
    if (query.search) {
      const term = escapeRegex(String(query.search));
      // Also match the merchant name / phone so "search by merchant" works.
      const merchantMatches = await Merchant.find({
        $or: [
          { companyName: { $regex: term, $options: 'i' } },
          { tradeName: { $regex: term, $options: 'i' } },
          { phone: { $regex: term } },
        ],
      }).select('_id').lean();
      and.push({
        $or: [
          { requestNumber: { $regex: term, $options: 'i' } },
          { city: { $regex: term, $options: 'i' } },
          { senderName: { $regex: term, $options: 'i' } },
          { senderPhone: { $regex: term } },
          { merchantId: { $in: merchantMatches.map((m: any) => m._id) } },
        ],
      });
    }

    const filter = and.length > 0 ? { $and: and } : {};

    const [data, total] = await Promise.all([
      PickupRequest.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      PickupRequest.countDocuments(filter),
    ]);

    const merchantIds = [...new Set(data.map((p: any) => p.merchantId).filter(Boolean))];
    const storeIds = [...new Set(data.map((p: any) => p.storeId).filter(Boolean))];
    const riderIds = [...new Set(data.map((p: any) => p.assignedTo).filter(Boolean))];
    const [merchants, stores, riders] = await Promise.all([
      Merchant.find({ _id: { $in: merchantIds } }).select('companyName phone district').lean(),
      storeIds.length
        ? MerchantStore.find({ _id: { $in: storeIds } })
            .select('name phone address city district division latitude longitude googleMapsLink')
            .lean()
        : [],
      riderIds.length
        ? Rider.find({ _id: { $in: riderIds } })
            .select('currentLatitude currentLongitude lastLocationUpdate status')
            .lean()
        : [],
    ]);
    const merchantMap: Record<string, any> = {};
    for (const m of merchants) merchantMap[(m as any)._id] = m;
    const storeMap = new Map<string, any>(stores.map((s: any) => [String(s._id), s]));
    const riderMap = new Map<string, any>(riders.map((r: any) => [String(r._id), r]));

    return {
      data: data.map((p: any) => {
        const merchant = merchantMap[p.merchantId];
        const store = p.storeId ? storeMap.get(String(p.storeId)) : undefined;
        const rider = p.assignedTo ? riderMap.get(String(p.assignedTo)) : undefined;
        return {
          ...p,
          id: p._id,
          merchant: merchant ? { ...merchant, id: (merchant as any)._id } : null,
          store: store ? { ...store, id: (store as any)._id } : null,
          location: pickupLocationSnapshot(p, store),
          riderLocation: riderLocationSnapshot(rider),
        };
      }),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async listMy(userId: string, query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const rider = await Rider.findOne({ userId }).lean();
    if (!rider) {
      return {
        data: [],
        meta: { total: 0, page, limit, totalPages: 0, hasNext: false, hasPrev: false },
      };
    }
    const filter: Record<string, any> = { assignedTo: (rider as any)._id };
    if (query.status) filter.status = query.status;

    const [data, total] = await Promise.all([
      PickupRequest.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      PickupRequest.countDocuments(filter),
    ]);

    // The rider card needs the merchant / store name and address, not just
    // the merchantId stored on the pickup request.
    const merchantIds = [...new Set(data.map((p: any) => p.merchantId).filter(Boolean))];
    const storeIds = [...new Set(data.map((p: any) => p.storeId).filter(Boolean))];
    const [merchants, stores, ownRider] = await Promise.all([
      merchantIds.length
        ? Merchant.find({ _id: { $in: merchantIds } })
            .select('companyName tradeName phone logo address city district division')
            .lean()
        : [],
      storeIds.length
        ? MerchantStore.find({ _id: { $in: storeIds } })
            .select('name phone address city district division latitude longitude googleMapsLink')
            .lean()
        : [],
      Rider.findOne({ userId }).select('currentLatitude currentLongitude lastLocationUpdate status').lean(),
    ]);
    const merchantMap = new Map(merchants.map((m: any) => [String(m._id), m]));
    const storeMap = new Map(stores.map((s: any) => [String(s._id), s]));

    return {
      data: data.map((p: any) => {
        const merchant = merchantMap.get(String(p.merchantId));
        const store = p.storeId ? storeMap.get(String(p.storeId)) : undefined;
        return {
          ...p,
          id: p._id,
          merchant: merchant ? { ...merchant, id: (merchant as any)._id } : null,
          store: store ? { ...store, id: (store as any)._id } : null,
          location: pickupLocationSnapshot(p, store),
          riderLocation: riderLocationSnapshot(ownRider),
        };
      }),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async getById(id: string, actor?: AuthUser) {
    const pickup = await PickupRequest.findById(id).lean();
    if (!pickup) throw new NotFoundError('Pickup not found');

    if (actor) {
      if (actor.merchantId && String((pickup as any).merchantId) !== String(actor.merchantId)) {
        throw new ForbiddenError('Access denied to this pickup');
      }
      if (actor.role === UserRole.RIDER) {
        const rider = await Rider.findOne({ userId: actor.id }).select('_id').lean();
        if (!rider || String((pickup as any).assignedTo || '') !== String((rider as any)._id)) {
          throw new ForbiddenError('Access denied to this pickup');
        }
      }
    }

    const [merchant, rider, parcels, store] = await Promise.all([
      Merchant.findById((pickup as any).merchantId)
        .select('companyName tradeName phone email logo address city district division')
        .lean(),
      (pickup as any).assignedTo
        ? Rider.findById((pickup as any).assignedTo)
            .populate({ path: 'userId', select: 'fullName phone email avatarUrl' })
            .lean()
        : null,
      Parcel.find({ pickupRequestId: id }).select('trackingNumber status recipientName recipientAddress recipientCity recipientDistrict recipientLatitude recipientLongitude deliveryLatitude deliveryLongitude codAmount codStatus deliveryCharge deliveryChargePaymentMethod deliveryChargeStatus deliveryChargeCollection').lean(),
      (pickup as any).storeId
        ? MerchantStore.findById((pickup as any).storeId)
            .select('name phone address city district division postalCode latitude longitude googleMapsLink')
            .lean()
        : null,
    ]);

    const riderUser = (rider as any)?.userId;
    const riderUserObject = riderUser && typeof riderUser === 'object' ? riderUser : null;

    // Never return the populated user document directly: it contains
    // passwordHash, bank details and other private account fields.
    const safeRider = rider
      ? {
          id: (rider as any)._id,
          userId: riderUserObject?._id ?? riderUser,
          name: riderUserObject?.fullName ?? null,
          fullName: riderUserObject?.fullName ?? null,
          user: riderUserObject
            ? {
                id: riderUserObject._id,
                fullName: riderUserObject.fullName,
                phone: riderUserObject.phone,
                email: riderUserObject.email,
                avatarUrl: riderUserObject.avatarUrl,
              }
            : null,
          phone: (rider as any).phone || riderUserObject?.phone || null,
          alternatePhone: (rider as any).alternatePhone || null,
          email: riderUserObject?.email || null,
          avatarUrl: riderUserObject?.avatarUrl || null,
          profilePhoto: (rider as any).profilePhoto || null,
          status: (rider as any).status || null,
          vehicleType: (rider as any).vehicleType || null,
          vehicleRegNo: (rider as any).vehicleRegNo || null,
          vehicleBrand: (rider as any).vehicleBrand || null,
          vehicleModel: (rider as any).vehicleModel || null,
          vehicleColor: (rider as any).vehicleColor || null,
          rating: (rider as any).rating ?? 0,
          totalDeliveries: (rider as any).totalDeliveries ?? 0,
          kycStatus: (rider as any).kycStatus || null,
          isVerified: (rider as any).isVerified ?? false,
          shift: (rider as any).shift || null,
          serviceDistricts: (rider as any).serviceDistricts || [],
          currentLatitude: (rider as any).currentLatitude ?? null,
          currentLongitude: (rider as any).currentLongitude ?? null,
          lastLocationUpdate: (rider as any).lastLocationUpdate ?? null,
        }
      : null;

    return {
      ...pickup,
      id: (pickup as any)._id,
      merchant: merchant ? { ...merchant, id: (merchant as any)._id } : null,
      store: store ? { ...store, id: (store as any)._id } : null,
      location: pickupLocationSnapshot(pickup, store),
      rider: safeRider,
      riderLocation: riderLocationSnapshot(rider),
      parcels: parcels.map((p: any) => ({ ...p, id: p._id })),
    };
  }

  async assign(id: string, data: { riderId: string }, actor: AuthUser) {
    const pickup = await PickupRequest.findById(id).lean();
    if (!pickup) throw new NotFoundError('Pickup not found');

    // A rider claiming an available pickup may only claim it for themselves.
    let riderId = data.riderId;
    if (actor.role === UserRole.RIDER) {
      const ownRider = await Rider.findOne({ userId: actor.id }).lean();
      if (!ownRider) throw new ForbiddenError('No rider profile for this user');
      if (data.riderId && data.riderId !== (ownRider as any)._id) {
        throw new ForbiddenError('Riders can only claim pickups for themselves');
      }
      riderId = (ownRider as any)._id;

      // Strict zone matching on rider self-claims: a rider with a service
      // area cannot claim a pickup outside it when the automation is on.
      // Staff (admin / hub) assignments stay un-gated — they are authorized
      // overrides.
      if ((await getAutomationValue('automation.strictRiderZoneMatch')) === true) {
        const areaClauses = buildRiderServiceAreaFilter(ownRider);
        if (areaClauses && !pickupMatchesRiderServiceArea(areaClauses, pickup)) {
          throw new ForbiddenError('This pickup is outside your service area');
        }
      }
    }

    if (['COMPLETED', 'CANCELLED'].includes(String((pickup as any).status))) {
      throw new BadRequestError('This pickup is no longer available');
    }
    if ((pickup as any).assignedTo && (pickup as any).assignedTo !== riderId) {
      throw new ConflictError('This pickup is already assigned to another rider');
    }

    const activeAssignment = await PickupAssignment.findOne({
      pickupRequestId: id,
      status: { $in: ['ASSIGNED', 'IN_PROGRESS'] },
    }).lean();
    if (activeAssignment) {
      if ((activeAssignment as any).riderId === riderId) return pickup;
      throw new ConflictError('This pickup already has an active assignment');
    }

    const session = await mongoose.startSession();
    let updated;
    try {
      session.startTransaction();

      updated = await PickupRequest.findByIdAndUpdate(id, { $set: { status: 'ASSIGNED', assignedTo: riderId } }, { session, returnDocument: 'after' });

      await PickupAssignment.create([{
        pickupRequestId: id,
        riderId,
        assignedBy: actor.id,
        status: 'ASSIGNED',
      }], { session });

      // Only parcels still awaiting pickup move to PICKUP_ASSIGNED — a
      // parcel that was already picked up (or cancelled) is never regressed.
      const toAssign = await Parcel.find({
        pickupRequestId: id,
        status: { $in: [ParcelStatus.PICKUP_REQUESTED] },
      }).select('_id').session(session).lean();

      if (toAssign.length > 0) {
        const parcelIds = (toAssign as any[]).map((p: any) => p._id);
        await Parcel.updateMany(
          { _id: { $in: parcelIds } },
          { $set: { status: ParcelStatus.PICKUP_ASSIGNED, pickupAssignedTo: riderId } },
          { session },
        );
        await TrackingEvent.insertMany((toAssign as any[]).map((p: any) => ({
          parcelId: p._id,
          status: ParcelStatus.PICKUP_ASSIGNED,
          note: `Pickup assigned — ${(pickup as any).requestNumber}`,
          createdBy: actor.id,
        })), { session });
      }

      await session.commitTransaction();
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }

    await auditService.record({
      action: AuditAction.PICKUP_ASSIGNED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'pickup', resourceId: id,
      details: { riderId },
    });

    eventBus.publish({
      eventName: 'pickup.assigned',
      aggregateId: id,
      aggregateType: 'pickup',
      payload: { riderId, merchantId: (pickup as any).merchantId },
      occurredAt: new Date(),
    });

    return updated;
  }

  async scanBarcode(id: string, data: { barcode: string; latitude?: number; longitude?: number; photo?: string }, actor: AuthUser) {
    const pickup = await PickupRequest.findById(id).lean();
    if (!pickup) throw new NotFoundError('Pickup not found');
    if ((pickup as any).status === 'COMPLETED') throw new BadRequestError('Pickup already completed');
    if ((pickup as any).status === 'CANCELLED') throw new BadRequestError('Pickup was cancelled');
    if ((pickup as any).status !== 'ASSIGNED') throw new BadRequestError('Pickup is not assigned yet');

    const isStaff = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role);
    let rider: any = null;
    if (!isStaff) {
      rider = await Rider.findOne({ userId: actor.id }).lean();
      if (!rider || String((rider as any)._id) !== String((pickup as any).assignedTo)) {
        throw new ForbiddenError('You are not assigned to this pickup');
      }
    }

    const trackingNumber = String(data.barcode || '').trim().replace(/\*/g, '');
    if (!trackingNumber) throw new BadRequestError('Barcode is required');

    const pickupLat = Number((pickup as any).latitude);
    const pickupLng = Number((pickup as any).longitude);
    let riderLat = Number(data.latitude);
    let riderLng = Number(data.longitude);

    if (!isStaff && pickupLat && pickupLng) {
      // Rider apps push their GPS via PUT /riders/me/location before
      // scanning; when the scan request itself carries no coordinates the
      // last known position is used. Only a FRESH position counts — a stale
      // location must never silently pass the geo-fence.
      if (!riderLat || !riderLng) {
        const lastLat = Number((rider as any)?.currentLatitude);
        const lastLng = Number((rider as any)?.currentLongitude);
        const lastUpdateAt = (rider as any)?.lastLocationUpdate
          ? new Date((rider as any).lastLocationUpdate).getTime()
          : 0;
        const fresh = lastUpdateAt > 0 && Date.now() - lastUpdateAt <= LAST_KNOWN_LOCATION_MAX_AGE_MS;
        if (lastLat && lastLng && fresh) {
          riderLat = lastLat;
          riderLng = lastLng;
        } else {
          throw new BadRequestError('Location required. Send latitude and longitude to scan.');
        }
      }
      const distance = Math.round(calculateDistance(riderLat, riderLng, pickupLat, pickupLng) * 1000);
      if (distance > GEO_FENCE_RADIUS_METERS) {
        throw new ForbiddenError(`You are ${distance}m away from the pickup location`);
      }
    }

    const parcel = await Parcel.findOne({ trackingNumber }).lean();
    if (!parcel) throw new NotFoundError(`No parcel found for barcode ${trackingNumber}`);

    const belongsToPickup = (pickup as any).lockerBookingId
      ? String((parcel as any).pickupRequestId) === String((pickup as any)._id)
        || (String((parcel as any).lockerId || '') !== '' && String((parcel as any).lockerId) === String((pickup as any).lockerId))
      : (pickup as any).merchantId
        ? String((parcel as any).merchantId) === String((pickup as any).merchantId)
        : Boolean((pickup as any).customerId) && String((parcel as any).userId) === String((pickup as any).customerId);
    if (!belongsToPickup) {
      throw new BadRequestError('This parcel does not belong to this pickup');
    }

    const alreadyPicked = (parcel as any).status === ParcelStatus.PICKED_UP
      && String((parcel as any).pickupRequestId) === String((pickup as any)._id);
    if (alreadyPicked) {
      return {
        scanned: true,
        alreadyPicked: true,
        trackingNumber,
        collected: (pickup as any).collectedParcels,
        total: (pickup as any).totalParcels,
        message: 'This parcel was already scanned',
      };
    }

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      // Atomic claim: the parcel only flips when it is still awaiting
      // pickup, so a concurrent scan / cancel / status change can never be
      // overwritten by this one.
      const claimedParcel = await Parcel.findOneAndUpdate(
        {
          _id: (parcel as any)._id,
          status: {
            $in: [
              ParcelStatus.PICKUP_REQUESTED,
              ParcelStatus.PICKUP_ASSIGNED,
              ParcelStatus.CREATED,
              ParcelStatus.AT_ORIGIN_LOCKER,
            ],
          },
        },
        {
          $set: {
            status: ParcelStatus.PICKED_UP,
            pickedUpAt: new Date(),
            pickupRequestId: (pickup as any)._id,
            pickupAssignedTo: (pickup as any).assignedTo,
          },
        },
        { session, returnDocument: 'after' },
      ).lean();

      if (!claimedParcel) {
        // The pre-check above raced with another scan. Distinguish an
        // idempotent re-scan (already picked up) from a hard conflict.
        const current = await Parcel.findById((parcel as any)._id).session(session).lean();
        const pickedMeanwhile = (current as any)
          && (current as any).status === ParcelStatus.PICKED_UP
          && String((current as any).pickupRequestId) === String((pickup as any)._id);
        await session.abortTransaction();
        if (pickedMeanwhile) {
          return {
            scanned: true,
            alreadyPicked: true,
            trackingNumber,
            collected: (pickup as any).collectedParcels,
            total: (pickup as any).totalParcels,
            message: 'This parcel was already scanned',
          };
        }
        throw new BadRequestError('Parcel cannot be picked up in its current status');
      }

      await TrackingEvent.create([{
        parcelId: (parcel as any)._id,
        status: ParcelStatus.PICKED_UP,
        location: (pickup as any).address,
        latitude: data.latitude,
        longitude: data.longitude,
        photo: data.photo,
        note: `Picked up from ${(pickup as any).address}`,
        createdBy: actor.id,
      }], { session });

      await ScanHistory.create([{
        parcelId: (parcel as any)._id,
        scanType: 'PICKUP_SCAN',
        scannedBy: actor.id,
        location: data.latitude && data.longitude
          ? `${data.latitude},${data.longitude}`
          : (pickup as any).address,
        latitude: data.latitude,
        longitude: data.longitude,
        photo: data.photo,
      }], { session });

      // Atomic counter increment — the completion check reads the returned
      // document, so concurrent scans can never double-count or lose a scan.
      const updatedPickup = await PickupRequest.findByIdAndUpdate(
        id,
        { $inc: { collectedParcels: 1 } },
        { session, returnDocument: 'after' },
      ).lean();

      const collected = Number((updatedPickup as any)?.collectedParcels || 0);
      const total = Number((pickup as any).totalParcels || 0);
      let pickupCompleted = false;

      if (total > 0 && collected >= total) {
        // Exactly-once completion claim: only the scan that actually flips
        // the pickup to COMPLETED pays the commission and closes the
        // assignment rows. A racing duplicate final scan matches nothing.
        const completedClaim = await PickupRequest.findOneAndUpdate(
          { _id: id, status: { $ne: 'COMPLETED' } },
          { $set: { status: 'COMPLETED', completedAt: new Date() } },
          { session, returnDocument: 'after' },
        ).lean();
        pickupCompleted = Boolean(completedClaim);

        if (pickupCompleted) {
          // The final scan pays the pickup commission (for every picked-up
          // parcel of this pickup, scanned ones included) and closes the
          // pickup's active assignment rows — in the same transaction.
          await this.payPickupCommission(pickup, session);
          await PickupAssignment.updateMany(
            { pickupRequestId: id, status: { $in: ['ASSIGNED', 'IN_PROGRESS', 'ACCEPTED'] } },
            { $set: { status: 'COMPLETED' } },
            { session },
          );
        }
      }

      await session.commitTransaction();

      eventBus.publish({
        eventName: 'parcel.pickedup',
        aggregateId: (parcel as any)._id,
        aggregateType: 'parcel',
        payload: {
          parcelId: (parcel as any)._id,
          trackingNumber,
          merchantId: (pickup as any).merchantId,
          status: ParcelStatus.PICKED_UP,
        },
        occurredAt: new Date(),
      });

      if (pickupCompleted) {
        eventBus.publish({
          eventName: 'pickup.completed',
          aggregateId: id,
          aggregateType: 'pickup',
          payload: { merchantId: (pickup as any).merchantId },
          occurredAt: new Date(),
        });
      }

      return {
        scanned: true,
        alreadyPicked: false,
        pickupCompleted,
        trackingNumber,
        collected,
        total,
        parcelStatus: ParcelStatus.PICKED_UP,
        message: pickupCompleted ? 'All parcels collected. Pickup completed.' : `Scanned ${collected} of ${total} parcels`,
      };
    } finally {
      session.endSession();
    }
  }

  /**
   * Pickup commission payout — one batched ledger entry per completed pickup.
   * Finds the pickup's parcels that were actually picked up (by scan or by
   * bulk complete), sums their per-parcel snapshots and pays the assigned
   * rider once. Must run inside the caller's transaction so the payout
   * commits (or rolls back) with the completion claim.
   */
  private async payPickupCommission(pickup: any, session: mongoose.ClientSession): Promise<void> {
    const riderId = pickup?.assignedTo ? String(pickup.assignedTo) : null;
    if (!riderId) return;

    const parcels = (await Parcel.find({
      pickupRequestId: String((pickup as any)._id),
      status: ParcelStatus.PICKED_UP,
      riderPickupCommission: { $gt: 0 },
    }).select('_id riderPickupCommission').session(session).lean()) as any[];

    if (!parcels || parcels.length === 0) return;

    const total = round2(parcels.reduce((s, p) => s + Number(p.riderPickupCommission || 0), 0));
    if (total <= 0) return;

    const [earning] = await RiderEarning.create([{
      riderId,
      type: 'PICKUP_FEE',
      amount: total,
      parcelId: parcels.length === 1 ? String(parcels[0]._id) : undefined,
      description: `Pickup commission for ${parcels.length} parcel(s) — ${(pickup as any).requestNumber}`,
      status: 'COMPLETED',
    }], { session });

    const wallet = await RiderWallet.findOneAndUpdate(
      { riderId },
      {
        $setOnInsert: { riderId },
        $inc: { balance: total, totalEarned: total },
        $set: { lastTransactionAt: new Date() },
      },
      { session, upsert: true, returnDocument: 'after' },
    ).lean();

    await RiderWalletTransaction.create([{
      walletId: (wallet as any)._id,
      type: 'EARNING',
      amount: total,
      balanceAfter: Number((wallet as any).balance || 0),
      reference: String((earning as any)._id),
      description: `Pickup commission — ${(pickup as any).requestNumber}`,
      status: 'COMPLETED',
    }], { session });
  }

  async complete(id: string, data: any, actor: AuthUser) {
    const pickup = await PickupRequest.findById(id).lean();
    if (!pickup) throw new NotFoundError('Pickup not found');
    if ((pickup as any).status === 'COMPLETED') {
      throw new BadRequestError('Pickup already completed');
    }
    if ((pickup as any).status === 'CANCELLED') {
      throw new BadRequestError('Pickup was cancelled');
    }

    if (actor.role === UserRole.RIDER) {
      const rider = await Rider.findOne({ userId: actor.id }).select('_id').lean() as any;
      if (!rider || String((pickup as any).assignedTo) !== String(rider._id)) {
        throw new ForbiddenError('This pickup is not assigned to you');
      }
      const total = Number((pickup as any).totalParcels || 0);
      const collected = Number((pickup as any).collectedParcels || 0);
      if (total > 0 && collected < total) {
        throw new BadRequestError(`Scan all ${total} parcels before completing this pickup`);
      }
    }

    const now = new Date();
    const session = await mongoose.startSession();
    let completed: any = null;
    try {
      session.startTransaction();

      // Atomic claim: a cancelled or already-completed pickup cannot be completed.
      completed = await PickupRequest.findOneAndUpdate(
        { _id: id, status: { $in: ['PENDING', 'ASSIGNED', 'IN_PROGRESS'] } },
        {
          $set: {
            status: 'COMPLETED',
            completedAt: now,
            collectedParcels: Number(data?.collectedParcels ?? (pickup as any).collectedParcels ?? (pickup as any).totalParcels ?? 0),
          },
        },
        { session, new: true },
      ).lean();
      if (!completed) throw new BadRequestError('Pickup can no longer be completed');

      // Only parcels still awaiting pickup are advanced; cancelled parcels must
      // not be resurrected as picked up.
      const parcels = await Parcel.find({
        pickupRequestId: id,
        status: { $in: [ParcelStatus.PICKUP_REQUESTED, ParcelStatus.PICKUP_ASSIGNED] },
      }).select('_id riderPickupCommission').session(session).lean();

      if (parcels.length > 0) {
        const parcelIds = parcels.map((p: any) => p._id);
        await Parcel.updateMany(
          { _id: { $in: parcelIds } },
          { $set: { status: ParcelStatus.PICKED_UP, pickedUpAt: now } },
          { session },
        );
        await TrackingEvent.insertMany(parcels.map((p: any) => ({
          parcelId: p._id,
          status: ParcelStatus.PICKED_UP,
          location: (pickup as any).address,
          note: `Picked up with ${(pickup as any).requestNumber}`,
          createdBy: actor.id,
        })), { session });
      }

      // Cash delivery charges are handed to the pickup rider when the parcels
      // are collected. Record the liability and let the rider deposit it at the
      // hub together with COD through the cash-handover workflow.
      let collectionRiderId = (pickup as any).assignedTo;
      if (!collectionRiderId && actor.role === UserRole.RIDER) {
        const actorRider = await Rider.findOne({ userId: actor.id }).select('_id').session(session).lean();
        collectionRiderId = (actorRider as any)?._id;
      }
      const cashChargeParcels = await Parcel.find({
        pickupRequestId: id,
        deliveryChargePaymentMethod: 'CASH',
        deliveryChargeStatus: 'PENDING_PICKUP',
        deliveryChargeCollection: { $gt: 0 },
      })
        .select('_id deliveryChargeCollection')
        .session(session)
        .lean();
      if (collectionRiderId && cashChargeParcels.length > 0) {
        const chargeTotal = round2(
          cashChargeParcels.reduce((sum, parcel) => sum + Number((parcel as any).deliveryChargeCollection || 0), 0),
        );
        if (chargeTotal > 0) {
          await Parcel.updateMany(
            {
              _id: { $in: cashChargeParcels.map((parcel) => (parcel as any)._id) },
              deliveryChargeStatus: 'PENDING_PICKUP',
            },
            {
              $set: {
                deliveryChargeStatus: 'COLLECTED',
                deliveryChargeCollectedAt: now,
                deliveryChargeCollectedBy: String(collectionRiderId),
                // The sender has paid; the rider now holds company cash. This
                // also keeps settlement from deducting the charge from COD a
                // second time while the handover is still pending.
                paymentStatus: 'PAID',
                paidAt: now,
              },
            },
            { session },
          );
          const riderWallet = await RiderWallet.findOneAndUpdate(
            { riderId: collectionRiderId },
            { $inc: { codBalance: chargeTotal }, $set: { lastTransactionAt: now } },
            { upsert: true, new: true, session },
          ).lean();
          if (riderWallet) {
            await RiderWalletTransaction.create([{
              walletId: (riderWallet as any)._id,
              type: 'DELIVERY_CHARGE_COLLECTED',
              amount: chargeTotal,
              balanceAfter: Number((riderWallet as any).codBalance || 0),
              reference: String(id),
              description: `Delivery charge collected for pickup ${(pickup as any).requestNumber || id}`,
              status: 'COMPLETED',
            }], { session });
          }
        }
      }

      // Pickup commission payout - pays every picked-up parcel of this
      // pickup (scanned ones included), once, in the same transaction. The
      // completion claim above guarantees this fires exactly once.
      await this.payPickupCommission(pickup, session);

      await PickupAssignment.updateMany(
        { pickupRequestId: id, status: { $in: ['ASSIGNED', 'IN_PROGRESS', 'ACCEPTED'] } },
        { $set: { status: 'COMPLETED' } },
        { session },
      );

      await session.commitTransaction();
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }

    eventBus.publish({
      eventName: 'pickup.completed',
      aggregateId: id,
      aggregateType: 'pickup',
      payload: {
        merchantId: (pickup as any).merchantId,
        collectionNumber: (pickup as any).requestNumber,
      },
      occurredAt: new Date(),
    });

    await auditService.record({
      action: AuditAction.PICKUP_COMPLETED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'pickup',
      resourceId: id,
      details: { status: 'COMPLETED', collectedParcels: (completed as any).collectedParcels },
    });

    return { ...completed, id };
  }

  async cancel(id: string, actor: AuthUser, options: { reason?: string } = {}) {
    const pickup = await PickupRequest.findById(id).lean();
    if (!pickup) throw new NotFoundError('Pickup not found');
    if ((pickup as any).status === 'COMPLETED') {
      throw new BadRequestError('A completed pickup cannot be cancelled');
    }
    if ((pickup as any).status === 'CANCELLED') {
      return { ...pickup, id, alreadyCancelled: true };
    }

    const now = new Date();
    const session = await mongoose.startSession();
    let parcels: any[] = [];
    try {
      session.startTransaction();

      const claimed = await PickupRequest.findOneAndUpdate(
        { _id: id, status: { $ne: 'CANCELLED' } },
        { $set: { status: 'CANCELLED' } },
        { session, new: true },
      ).lean();
      if (!claimed) throw new BadRequestError('Pickup can no longer be cancelled');

      // Detach parcels that were never collected so they are not stuck behind a
      // cancelled pickup; they return to CREATED and can be re-requested.
      parcels = await Parcel.find({
        pickupRequestId: id,
        status: { $in: [ParcelStatus.PICKUP_REQUESTED, ParcelStatus.PICKUP_ASSIGNED] },
      }).select('_id trackingNumber').session(session).lean();

      if (parcels.length > 0) {
        const parcelIds = parcels.map((p: any) => p._id);
        await Parcel.updateMany(
          { _id: { $in: parcelIds } },
          {
            $set: { status: ParcelStatus.CREATED },
            $unset: { pickupRequestId: 1, pickupAssignedTo: 1 },
          },
          { session },
        );
        await TrackingEvent.insertMany(parcels.map((p: any) => ({
          parcelId: p._id,
          status: ParcelStatus.CREATED,
          note: `Pickup ${(pickup as any).requestNumber} cancelled; parcel is awaiting a new pickup`,
          createdBy: actor.id,
        })), { session });
      }

      await PickupAssignment.updateMany(
        { pickupRequestId: id, status: { $in: ['ASSIGNED', 'IN_PROGRESS', 'ACCEPTED'] } },
        { $set: { status: 'CANCELLED' } },
        { session },
      );

      await session.commitTransaction();
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }

    // The detached parcels' public tracking pages are now stale — drop the
    // cached timelines so the next read sees the reset status.
    for (const p of (parcels as any[])) {
      if (p.trackingNumber) {
        await getRedis().del(`tracking:${p.trackingNumber}`);
      }
    }

    // Merchants/customers learn about the cancellation through the
    // notification dispatcher.
    eventBus.publish({
      eventName: 'pickup.cancelled',
      aggregateId: id,
      aggregateType: 'pickup',
      payload: {
        merchantId: (pickup as any).merchantId ?? null,
        customerId: (pickup as any).customerId ?? null,
        requestNumber: (pickup as any).requestNumber,
        reason: options.reason ?? 'MANUAL',
      },
      occurredAt: new Date(),
    });

    return { ...(pickup as any), id, status: 'CANCELLED', cancelledAt: now };
  }

  /**
   * Rider accepts a pickup assignment. The assignment moves to ACCEPTED and
   * the acceptance timestamp is kept on the assignment notes (PickupRequest
   * has no acceptedAt field).
   */
  async acceptTask(id: string, actor: AuthUser) {
    const pickup = await PickupRequest.findById(id).lean();
    if (!pickup) throw new NotFoundError('Pickup not found');

    const rider = await Rider.findOne({ userId: actor.id }).lean();
    if (!rider) throw new ForbiddenError('No rider profile for this user');
    if (String((pickup as any).assignedTo || '') !== String((rider as any)._id)) {
      throw new ForbiddenError('This pickup is not assigned to you');
    }

    const assignment = await PickupAssignment.findOne({
      pickupRequestId: id,
      riderId: (rider as any)._id,
      status: 'ASSIGNED',
    }).lean();
    if (assignment) {
      await PickupAssignment.findByIdAndUpdate((assignment as any)._id, {
        $set: { status: 'ACCEPTED', notes: `Accepted at ${new Date().toISOString()}` },
      });
    }

    await auditService.record({
      action: AuditAction.PICKUP_ASSIGNED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'pickup', resourceId: id,
      details: { accepted: true, riderId: (rider as any)._id },
    });

    eventBus.publish({
      eventName: 'pickup.accepted',
      aggregateId: id,
      aggregateType: 'pickup',
      payload: { riderId: (rider as any)._id, merchantId: (pickup as any).merchantId },
      occurredAt: new Date(),
    });

    return { ...(pickup as any), id, accepted: true };
  }

  /**
   * Rider rejects a pickup assignment: the rejection is recorded on the
   * pickup request, the assignment is closed as REJECTED, the rider is
   * detached and the parcels go back to PICKUP_REQUESTED. When pickup
   * auto-assignment is enabled the best other rider is tried immediately,
   * up to the configured reassign limit per task.
   */
  async rejectTask(id: string, actor: AuthUser, reason: string) {
    if (!reason || !String(reason).trim()) throw new BadRequestError('A rejection reason is required');

    const pickup = await PickupRequest.findById(id).lean();
    if (!pickup) throw new NotFoundError('Pickup not found');

    const rider = await Rider.findOne({ userId: actor.id }).lean();
    if (!rider) throw new ForbiddenError('No rider profile for this user');
    if (String((pickup as any).assignedTo || '') !== String((rider as any)._id)) {
      throw new ForbiddenError('This pickup is not assigned to you');
    }

    const now = new Date();
    await PickupRequest.findByIdAndUpdate(id, {
      $set: {
        status: 'PENDING',
        assignedTo: null,
        rejectedBy: (rider as any)._id,
        rejectedReason: String(reason),
        rejectedAt: now,
      },
    });

    await PickupAssignment.updateMany(
      { pickupRequestId: id, riderId: (rider as any)._id, status: { $in: ['ASSIGNED', 'IN_PROGRESS', 'ACCEPTED'] } },
      { $set: { status: 'REJECTED', notes: `Rejected: ${reason}` } },
    );

    await Parcel.updateMany(
      { pickupRequestId: id, status: ParcelStatus.PICKUP_ASSIGNED },
      { $set: { status: ParcelStatus.PICKUP_REQUESTED, pickupAssignedTo: null } },
    );

    await auditService.record({
      action: AuditAction.PICKUP_ASSIGNED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'pickup', resourceId: id,
      details: { rejected: true, riderId: (rider as any)._id, reason },
    });

    eventBus.publish({
      eventName: 'pickup.rejected',
      aggregateId: id,
      aggregateType: 'pickup',
      payload: { riderId: (rider as any)._id, merchantId: (pickup as any).merchantId, reason },
      occurredAt: new Date(),
    });

    // Automation: immediately try another rider, bounded by the reassign limit.
    let reassignedTo: string | null = null;
    if (await isAutomationEnabled('automation.autoAssignPickupRiders')) {
      const maxRetries = await getAutomationNumber('automation.reassignMaxAttemptsPerTask');
      const rejectedCount = await PickupAssignment.countDocuments({ pickupRequestId: id, status: 'REJECTED' });
      if (maxRetries > 0 && rejectedCount >= maxRetries) {
        eventBus.publish({
          eventName: 'pickup.unassignable',
          aggregateId: id,
          aggregateType: 'pickup',
          payload: { merchantId: (pickup as any).merchantId, reason: 'Max rider rejections reached', rejectedCount },
          occurredAt: new Date(),
        });
      } else {
        try {
          const next = await this.autoAssignPickup(id, actor);
          reassignedTo = next ? String((next as any)._id) : null;
        } catch {
          // Manual fallback: the pickup stays unassigned.
        }
      }
    }

    return { ...(pickup as any), id, status: 'PENDING', rejected: true, reassignedTo };
  }

  /**
   * Record a pickup attempt (visit outcome) on the pickup request. Allowed
   * for the assigned rider or hub staff. When non-successful attempts reach
   * the retry policy the pickup.attempts_exhausted event fires.
   */
  async recordAttempt(id: string, actor: AuthUser, data: { result: string; reason?: string; note?: string }) {
    const result = String(data?.result || '').toUpperCase();
    const allowed = ['SUCCESS', 'FAILED', 'NO_ANSWER', 'CLOSED', 'RESCHEDULED'];
    if (!allowed.includes(result)) {
      throw new BadRequestError(`result must be one of ${allowed.join(', ')}`);
    }

    const pickup = await PickupRequest.findById(id).lean();
    if (!pickup) throw new NotFoundError('Pickup not found');

    const isStaff = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role);
    if (!isStaff) {
      const rider = await Rider.findOne({ userId: actor.id }).select('_id').lean();
      if (!rider || String((pickup as any).assignedTo || '') !== String((rider as any)._id)) {
        throw new ForbiddenError('Only the assigned rider or hub staff can record pickup attempts');
      }
    }

    const updated = await PickupRequest.findByIdAndUpdate(id, {
      $push: {
        attempts: {
          at: new Date(),
          by: actor.id,
          result,
          reason: data.reason,
          note: data.note,
        },
      },
    }, { returnDocument: 'after' }).lean();

    await auditService.record({
      action: AuditAction.PICKUP_ASSIGNED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'pickup', resourceId: id,
      details: { attempt: result, reason: data.reason },
    });

    if (result !== 'SUCCESS') {
      const attemptsCount = (((updated as any).attempts as any[]) || []).length;
      const maxAttempts = (await getAutomationNumber('automation.maxDeliveryAttempts')) || 3;
      if (attemptsCount >= maxAttempts) {
        eventBus.publish({
          eventName: 'pickup.attempts_exhausted',
          aggregateId: id,
          aggregateType: 'pickup',
          payload: { merchantId: (pickup as any).merchantId, attempts: attemptsCount, lastResult: result },
          occurredAt: new Date(),
        });
      }
    }

    return { ...(updated as any), id };
  }

  /**
   * Reschedule a pickup (date and/or time slot). Increments the reschedule
   * counter, stamps lastRescheduledAt and logs a RESCHEDULED attempt entry.
   */
  async reschedulePickup(id: string, data: { pickupDate?: string; pickupTimeSlot?: string }, actor: AuthUser) {
    const pickup = await PickupRequest.findById(id).lean();
    if (!pickup) throw new NotFoundError('Pickup not found');
    if (['COMPLETED', 'CANCELLED'].includes(String((pickup as any).status))) {
      throw new BadRequestError('This pickup can no longer be rescheduled');
    }
    if (!data?.pickupDate && !data?.pickupTimeSlot) {
      throw new BadRequestError('pickupDate or pickupTimeSlot is required');
    }

    let when: Date | undefined;
    if (data.pickupDate) {
      when = new Date(data.pickupDate);
      if (Number.isNaN(when.getTime())) throw new BadRequestError('pickupDate is not a valid date');
    }

    const now = new Date();
    const updated = await PickupRequest.findByIdAndUpdate(id, {
      $set: {
        ...(when ? { pickupDate: when } : {}),
        ...(data.pickupTimeSlot ? { pickupTimeSlot: data.pickupTimeSlot } : {}),
        rescheduleCount: Number((pickup as any).rescheduleCount || 0) + 1,
        lastRescheduledAt: now,
      },
      $push: {
        attempts: {
          at: now,
          by: actor.id,
          result: 'RESCHEDULED',
          note: when
            ? `Rescheduled to ${when.toISOString()}${data.pickupTimeSlot ? ` (${data.pickupTimeSlot})` : ''}`
            : `Rescheduled to time slot ${data.pickupTimeSlot}`,
        },
      },
    }, { returnDocument: 'after' }).lean();

    await auditService.record({
      action: AuditAction.PICKUP_ASSIGNED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'pickup', resourceId: id,
      details: { rescheduled: true, pickupDate: when?.toISOString(), pickupTimeSlot: data.pickupTimeSlot },
    });

    eventBus.publish({
      eventName: 'pickup.rescheduled',
      aggregateId: id,
      aggregateType: 'pickup',
      payload: {
        merchantId: (pickup as any).merchantId,
        pickupDate: when?.toISOString() ?? (pickup as any).pickupDate,
        pickupTimeSlot: data.pickupTimeSlot ?? (pickup as any).pickupTimeSlot,
      },
      occurredAt: new Date(),
    });

    return { ...(updated as any), id };
  }

  /**
   * Auto-assign the best available rider to an unassigned pickup. Used by
   * the /:id/auto-assign route and by rejectTask / the sweep. Returns the
   * assigned Rider, or null when the pickup is not assignable or no rider
   * is available. Riders that previously rejected this pickup are excluded.
   */
  async autoAssignPickup(id: string, actor?: AuthUser): Promise<any | null> {
    const pickup = await PickupRequest.findById(id).lean();
    if (!pickup) throw new NotFoundError('Pickup not found');
    if (['COMPLETED', 'CANCELLED'].includes(String((pickup as any).status))) return null;
    if ((pickup as any).assignedTo) return null;
    const activeAssignment = await PickupAssignment.findOne({
      pickupRequestId: id,
      status: { $in: ['ASSIGNED', 'IN_PROGRESS', 'ACCEPTED'] },
    }).lean();
    if (activeAssignment) return null;

    const rejectedRiders = await PickupAssignment.distinct('riderId', {
      pickupRequestId: id,
      status: 'REJECTED',
    });

    // Hub actors may only auto-assign riders of their own hub.
    const isHubActor = actor && [UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role);
    const pickupArea = (pickup as any).deliveryArea || {};
    const rider = await pickBestRider({
      hubId: isHubActor && actor.hubId ? String(actor.hubId) : undefined,
      city: (pickup as any).city,
      district: (pickup as any).district,
      districtId: pickupArea.districtId ? String(pickupArea.districtId) : undefined,
      division: pickupArea.divisionName,
      postalCode: pickupArea.postalCode || (Array.isArray(pickupArea.postalCodes) ? pickupArea.postalCodes[0] : undefined),
      excludeRiderIds: ((rejectedRiders as any[]) || []).map(String),
      taskType: 'PICKUP',
    });
    if (!rider) return null;

    const systemActor: AuthUser = {
      id: actor?.id ?? 'system',
      role: actor?.role ?? UserRole.ADMIN,
      permissions: [],
    };
    await this.assign(id, { riderId: String((rider as any)._id) }, systemActor);
    return rider;
  }

  /**
   * Scheduler sweep: auto-assign pickups that are (a) unassigned and older
   * than the accept timeout, or (b) were rejected by a rider. Wrapped in a
   * recorded automation run. Idempotent: assigned pickups no longer match.
   */
  async runPickupAutoAssignSweep(): Promise<any> {
    return recordRun({ automation: 'pickup.autoAssignSweep' }, async () => {
      const enabled = await isAutomationEnabled('automation.autoAssignPickupRiders');
      if (!enabled) {
        return { skipped: true, reason: 'automation.autoAssignPickupRiders is disabled', assigned: 0 };
      }

      const timeoutMinutes = (await getAutomationNumber('automation.pickupAcceptTimeoutMinutes')) || 30;
      const maxRetries = await getAutomationNumber('automation.reassignMaxAttemptsPerTask');
      const reassignEnabled = await isAutomationEnabled('automation.autoReassignUnacceptedTasks');
      const cutoff = new Date(Date.now() - timeoutMinutes * 60_000);

      const candidates = await PickupRequest.find({
        status: 'PENDING',
        assignedTo: null,
        $or: [
          { createdAt: { $lte: cutoff } },
          { rejectedAt: { $ne: null } },
        ],
      }).limit(50).lean();

      let assigned = 0;
      const skipped: any[] = [];
      for (const pickup of candidates as any[]) {
        const pickupId = String(pickup._id);
        try {
          if (!reassignEnabled && pickup.rejectedAt) {
            skipped.push({ id: pickupId, reason: 'auto-reassign is disabled' });
            continue;
          }
          const rejectedCount = await PickupAssignment.countDocuments({
            pickupRequestId: pickupId,
            status: 'REJECTED',
          });
          if (maxRetries > 0 && rejectedCount >= maxRetries) {
            eventBus.publish({
              eventName: 'pickup.unassignable',
              aggregateId: pickupId,
              aggregateType: 'pickup',
              payload: { merchantId: pickup.merchantId, reason: 'Max rider rejections reached', rejectedCount },
              occurredAt: new Date(),
            });
            skipped.push({ id: pickupId, reason: 'max rider rejections reached' });
            continue;
          }
          const rider = await this.autoAssignPickup(pickupId);
          if (rider) {
            assigned += 1;
          } else {
            eventBus.publish({
              eventName: 'pickup.unassignable',
              aggregateId: pickupId,
              aggregateType: 'pickup',
              payload: { merchantId: pickup.merchantId, reason: 'No available rider' },
              occurredAt: new Date(),
            });
            skipped.push({ id: pickupId, reason: 'no available rider' });
          }
        } catch (err: any) {
          skipped.push({ id: pickupId, reason: err?.message ?? String(err) });
        }
      }

      return { assigned, examined: candidates.length, skipped };
    });
  }
}

/** Scheduler entry point: pickup auto-assign sweep. */
export async function runPickupAutoAssignSweep(): Promise<any> {
  return new PickupService().runPickupAutoAssignSweep();
}

/** Standalone helper: auto-assign the best rider to one pickup. */
export async function autoAssignPickupRider(id: string, actor?: AuthUser): Promise<any | null> {
  return new PickupService().autoAssignPickup(id, actor);
}
