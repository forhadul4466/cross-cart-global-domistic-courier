import { CustomerAddress, District, Parcel, PickupRequest, TrackingEvent, User, Zone, DeliveryAssignment, Rider, MerchantStore } from '@dbmodels/models/index.js';
import { AuthUser, ParcelStatus } from '@core/types/index.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '@core/errors/index.js';
import { generateTrackingNumber } from '@core/security/encryption.js';
import { calculateQuote } from '@modules/pricing/services/quote-engine.service.js';
import { walletService } from '@modules/wallet/services/wallet.service.js';
import { eventBus } from '@infra/event-bus/event-bus.js';
import { escapeRegex, parsePagination } from '@core/utils/helpers.js';
import { ParcelService } from '@modules/parcel/services/parcel.service.js';
import { AddressService } from '@modules/address/services/address.service.js';
import { RouteService } from '@modules/route/services/route.service.js';
import { findReceiverUserId } from '@modules/parcel/services/receiver-lookup.js';
import { deliveryPreferenceService } from './delivery-preference.service.js';
import { lockerBookingService } from '@modules/locker/services/locker-booking.service.js';
import mongoose from 'mongoose';

const addressService = new AddressService();
const routeService = new RouteService();

/**
 * Resolve the destination to a delivery ZONE (URBAN / SUBURBAN / REMOTE ...)
 * so zone-scoped pricing rules can actually match. A raw district name never
 * equals a zone code — without this lookup every customer quote silently
 * fell back to GLOBAL pricing.
 */
export async function resolveDeliveryZone(
  zoneInput: string | undefined,
  districtName: string | undefined,
): Promise<string> {
  if (zoneInput) {
    const explicit = await Zone.findOne({
      isActive: true,
      $or: [
        { code: zoneInput.toUpperCase() },
        { name: { $regex: `^${escapeRegex(zoneInput)}$`, $options: 'i' } },
      ],
    })
      .sort({ priority: 1 })
      .lean() as any;
    if (explicit) return String(explicit.code || explicit.name);
  }

  if (districtName) {
    const district = await District.findOne({
      name: { $regex: `^${escapeRegex(districtName)}$`, $options: 'i' },
    }).lean() as any;
    if (district) {
      const zone = await Zone.findOne({ isActive: true, districtIds: String(district._id) })
        .sort({ priority: 1 })
        .lean() as any;
      if (zone) return String(zone.code || zone.name);
      if (district.divisionId) {
        const divisionZone = await Zone.findOne({ isActive: true, divisionIds: String(district.divisionId) })
          .sort({ priority: 1 })
          .lean() as any;
        if (divisionZone) return String(divisionZone.code || divisionZone.name);
      }
    }
  }

  return zoneInput || districtName || '';
}

export class CustomerService {
  private parcelService = new ParcelService();
  async createAddress(userId: string, data: any) {
    if (data.isDefault) {
      await CustomerAddress.updateMany({ userId, isDefault: true }, { $set: { isDefault: false } });
    }

    const doc = await CustomerAddress.create({
      userId,
      label: data.label,
      fullName: data.fullName,
      phone: data.phone,
      alternatePhone: data.alternatePhone,
      address: data.address,
      city: data.city,
      district: data.district,
      division: data.division,
      postalCode: data.postalCode,
      latitude: data.latitude,
      longitude: data.longitude,
      googleMapsLink: data.googleMapsLink,
      deliveryArea: data.deliveryArea,
      isDefault: data.isDefault || false,
    });
    return { ...(doc as any).toObject(), id: (doc as any)._id };
  }

  async listAddresses(userId: string) {
    const data = await CustomerAddress.find({ userId, isActive: true, deletedAt: null })
      .sort({ isDefault: -1, createdAt: -1 })
      .lean();
    return data.map((d: any) => ({ ...d, id: d._id }));
  }

  async updateAddress(id: string, userId: string, data: any) {
    const address = await CustomerAddress.findOne({ _id: id, userId }).lean();
    if (!address) throw new NotFoundError('Address not found');

    if (data.isDefault) {
      await CustomerAddress.updateMany(
        { userId, isDefault: true, _id: { $ne: id } },
        { $set: { isDefault: false } },
      );
    }

    // Only customer-editable address fields may reach the database.
    const allowed = [
      'label', 'fullName', 'phone', 'alternatePhone', 'address', 'city',
      'district', 'division', 'postalCode', 'latitude', 'longitude',
      'googleMapsLink', 'deliveryArea', 'isDefault',
    ];
    const patch: Record<string, any> = {};
    for (const field of allowed) {
      if (data[field] !== undefined) patch[field] = data[field];
    }

    const doc = await CustomerAddress.findByIdAndUpdate(id, { $set: patch }, { returnDocument: 'after', runValidators: true }).lean();
    if (doc) (doc as any).id = (doc as any)._id;
    return doc;
  }

  async deleteAddress(id: string, userId: string) {
    const address = await CustomerAddress.findOne({ _id: id, userId }).lean();
    if (!address) throw new NotFoundError('Address not found');

    await CustomerAddress.findByIdAndUpdate(id, { $set: { isActive: false, deletedAt: new Date() } });
  }

  /**
   * Track a parcel. The route is customer-authenticated, but a tracking
   * number is not proof of ownership: full recipient contact details and
   * proof-of-delivery artefacts are only returned to the customer the parcel
   * belongs to. Everyone else gets the same privacy-safe projection as the
   * public tracking endpoint.
   */
  async trackParcel(trackingNumber: string, actor: AuthUser) {
    const parcel = await Parcel.findOne({ trackingNumber })
      .select('trackingNumber userId status recipientName recipientCity recipientDistrict recipientAddress recipientPhone recipientLatitude recipientLongitude weight packageType expectedDelivery createdAt deliveredAt deliveryPhoto signature deliveryNote deliveryLocation deliveryLatitude deliveryLongitude receivedBy')
      .lean();
    if (!parcel) throw new NotFoundError('Tracking number not found');

    const trackingEvents = await TrackingEvent.find({ parcelId: parcel._id })
      .select('status location note createdAt')
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();

    const assignment = await DeliveryAssignment.findOne({ parcelId: parcel._id }).sort({ createdAt: -1 }).lean();
    const rider = (assignment as any)?.riderId ? await Rider.findById((assignment as any).riderId).lean() : null;
    const riderUser = rider
      ? await User.findById((rider as any).userId).select('fullName').lean()
      : null;

    const isOwner = Boolean((parcel as any).userId) && String((parcel as any).userId) === String(actor.id);
    const recipientName = String((parcel as any).recipientName || '');
    const maskedRecipient = recipientName
      ? recipientName.trim().split(/\s+/).map((part, index, all) => (index === all.length - 1 && all.length > 1 ? `${part.charAt(0)}.` : part)).join(' ')
      : undefined;

    const activeDelivery = ['OUT_FOR_DELIVERY', 'RIDER_ASSIGNED', 'IN_TRANSIT'].includes(String((parcel as any).status));
    const riderLat = Number((rider as any)?.currentLatitude);
    const riderLng = Number((rider as any)?.currentLongitude);
    const riderLocation =
      rider && activeDelivery && Number.isFinite(riderLat) && Number.isFinite(riderLng) && (riderLat !== 0 || riderLng !== 0)
        ? {
            latitude: isOwner ? riderLat : Math.round(riderLat * 1000) / 1000,
            longitude: isOwner ? riderLng : Math.round(riderLng * 1000) / 1000,
            updatedAt: (rider as any).lastLocationUpdate ?? null,
          }
        : null;

    const dropoffLat = Number((parcel as any).recipientLatitude);
    const dropoffLng = Number((parcel as any).recipientLongitude);
    const dropoffLocation =
      Number.isFinite(dropoffLat) && Number.isFinite(dropoffLng) && (dropoffLat !== 0 || dropoffLng !== 0)
        ? {
            latitude: isOwner ? dropoffLat : Math.round(dropoffLat * 1000) / 1000,
            longitude: isOwner ? dropoffLng : Math.round(dropoffLng * 1000) / 1000,
            address: isOwner ? (parcel as any).recipientAddress : null,
            city: (parcel as any).recipientCity,
            district: (parcel as any).recipientDistrict,
          }
        : null;

    const delivered = String((parcel as any).status) === 'DELIVERED';
    const proofLat = Number((assignment as any)?.deliveryLatitude ?? (parcel as any).deliveryLatitude);
    const proofLng = Number((assignment as any)?.deliveryLongitude ?? (parcel as any).deliveryLongitude);
    const deliveryProof = delivered
      ? {
          photo: (assignment as any)?.deliveryPhoto || (parcel as any).deliveryPhoto || null,
          signature: isOwner ? (assignment as any)?.signature || (parcel as any).signature || null : null,
          location: (assignment as any)?.deliveryLocation || (parcel as any).deliveryLocation || null,
          latitude: Number.isFinite(proofLat) && proofLat !== 0 ? proofLat : null,
          longitude: Number.isFinite(proofLng) && proofLng !== 0 ? proofLng : null,
          deliveredAt: (assignment as any)?.deliveredAt || (parcel as any).deliveredAt || null,
          receivedBy: (parcel as any).receivedBy || null,
          verified: Boolean((assignment as any)?.otpVerified),
        }
      : null;

    const safe = {
      id: (parcel as any)._id,
      trackingNumber: (parcel as any).trackingNumber,
      status: (parcel as any).status,
      recipientName: isOwner ? (parcel as any).recipientName : maskedRecipient,
      recipientCity: (parcel as any).recipientCity,
      recipientDistrict: (parcel as any).recipientDistrict,
      weight: (parcel as any).weight,
      packageType: (parcel as any).packageType,
      expectedDelivery: (parcel as any).expectedDelivery,
      createdAt: (parcel as any).createdAt,
      deliveredAt: (parcel as any).deliveredAt,
      riderName: (riderUser as any)?.fullName ?? null,
      riderLocation,
      dropoffLocation,
      deliveryProof,
      trackingEvents: trackingEvents.map((e: any) => ({
        ...e,
        id: e._id,
        label: String(e.status ?? '').replace(/_/g, ' '),
        description: e.note || String(e.status ?? '').replace(/_/g, ' '),
      })),
    };

    if (!isOwner) return safe;

    return {
      ...safe,
      recipientAddress: (parcel as any).recipientAddress,
      recipientPhone: (parcel as any).recipientPhone,
      deliveryPhoto: (parcel as any).deliveryPhoto,
      signature: (parcel as any).signature,
      deliveryNote: (parcel as any).deliveryNote,
    };
  }

  async requestReschedule(data: { parcelId: string; newDate: string; reason: string }, actor: AuthUser) {
    const parcel = await Parcel.findById(data.parcelId).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');
    if (String((parcel as any).userId) !== String(actor.id)) {
      throw new ForbiddenError('Access denied to this parcel');
    }
    if ([ParcelStatus.DELIVERED, ParcelStatus.CANCELLED, ParcelStatus.RETURNED].includes((parcel as any).status)) {
      throw new BadRequestError('Delivered, cancelled or returned parcels cannot be rescheduled');
    }

    const when = new Date(data.newDate);
    if (Number.isNaN(when.getTime()) || when.getTime() < Date.now() - 60_000) {
      throw new BadRequestError('newDate must be a valid future date');
    }

    await Parcel.findByIdAndUpdate(data.parcelId, {
      $set: { expectedDelivery: when, rescheduleReason: data.reason, rescheduledAt: new Date() },
    });

    await TrackingEvent.create({
      parcelId: data.parcelId,
      status: parcel.status as ParcelStatus,
      note: `Delivery rescheduled to ${when.toISOString()}: ${data.reason}`,
      createdBy: actor.id,
    });

    return { rescheduled: true, newDate: when.toISOString() };
  }

  async requestReturn(data: { parcelId: string; reason: string }, actor: AuthUser) {
    const parcel = await Parcel.findById(data.parcelId).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');
    if (String((parcel as any).userId) !== String(actor.id)) {
      throw new ForbiddenError('Access denied to this parcel');
    }
    if (![ParcelStatus.DELIVERED, ParcelStatus.FAILED_DELIVERY, ParcelStatus.ON_HOLD].includes((parcel as any).status)) {
      throw new BadRequestError('Only delivered or failed parcels can be returned');
    }

    // Use the canonical returns workflow instead of creating a bare record.
    const { ReturnsService } = await import('@modules/returns/services/returns.service.js');
    const returnsService = new ReturnsService();
    return returnsService.create({
      parcelId: data.parcelId,
      reason: data.reason,
      returnAddress: (parcel as any).senderAddress,
      returnCity: (parcel as any).senderCity,
      returnDistrict: (parcel as any).senderDistrict,
    }, actor);
  }

  // Parcel management methods
  async createParcel(userId: string, data: any) {
    const user = await User.findById(userId).lean();
    if (!user) throw new NotFoundError('User not found');

    // Sender details default to the customer's saved (default) address so the
    // parcel always carries a real pickup / return address.
    const defaultAddress: any =
      (await CustomerAddress.findOne({ userId, isActive: true, deletedAt: null, isDefault: true }).lean()) ||
      (await CustomerAddress.findOne({ userId, isActive: true, deletedAt: null }).sort({ createdAt: -1 }).lean());

    const senderAddress = data.senderAddress || (defaultAddress
      ? [defaultAddress.address, defaultAddress.city, defaultAddress.district].filter(Boolean).join(', ')
      : '');

    // Validate and enrich the destination exactly like merchant bookings do.
    // The customer form may send only an area id from the address picker, or
    // free text; the resolver supplies the full delivery-area snapshot and
    // rejects inactive/non-deliverable areas.
    const resolvedDestination = await addressService.resolveParcelDestination({
      areaId: data.recipientAreaId,
      thanaId: data.recipientThanaId,
      upazilaId: data.recipientUpazilaId,
      districtId: data.recipientDistrictId,
      divisionId: data.recipientDivisionId,
      postalCode: data.recipientPostalCode,
      address: data.recipientAddress,
      hints: {
        divisionName: data.recipientDivision,
        districtName: data.recipientDistrict,
        thanaName: data.recipientThana || data.recipientCity,
        postalCode: data.recipientPostalCode,
      },
    });

    const destinationHub = resolvedDestination?.districtName
      ? await routeService.getHubForDistrict(resolvedDestination.districtName).catch(() => null)
      : null;
    const receiverUserId = data.recipientUserId || await findReceiverUserId(data.recipientPhone);
    // Preferences belong to the receiver, not the sender: a customer sending a
    // parcel must not impose their own safe-place/neighbour choice on someone
    // else. Self-shipments still resolve to the same account.
    const deliveryDefaults = receiverUserId
      ? await deliveryPreferenceService.applyToParcel(
          receiverUserId,
          data,
          resolvedDestination?.districtName || data.recipientDistrict,
        )
      : {};

    const parcelData = {
      userId,
      trackingNumber: generateTrackingNumber(),
      senderName: data.senderName || defaultAddress?.fullName || (user as any).fullName || '',
      senderPhone: data.senderPhone || defaultAddress?.phone || (user as any).phone || '',
      senderAddress,
      senderLatitude: data.senderLatitude ?? defaultAddress?.latitude,
      senderLongitude: data.senderLongitude ?? defaultAddress?.longitude,
      recipientName: data.recipientName,
      recipientPhone: data.recipientPhone,
      recipientUserId: receiverUserId || undefined,
      recipientAddress: data.recipientAddress,
      recipientCity: resolvedDestination?.thanaName
        || resolvedDestination?.upazilaName
        || data.recipientCity
        || data.recipientDistrict
        || '',
      recipientDistrict: resolvedDestination?.districtName || data.recipientDistrict,
      recipientDivision: resolvedDestination?.divisionName || data.recipientDivision || data.recipientDistrict || '',
      recipientUpazila: resolvedDestination?.upazilaName || data.recipientUpazila || undefined,
      recipientThana: resolvedDestination?.thanaName || data.recipientThana || undefined,
      recipientArea: resolvedDestination?.areaName || data.recipientArea || undefined,
      recipientPostalCode: resolvedDestination?.postalCode || data.recipientPostalCode || undefined,
      // Preserve the smart-address selection: zone-based routing and the
      // doorstep geo-fence depend on these fields.
      recipientAreaId: resolvedDestination?.areaId || data.recipientAreaId || undefined,
      recipientDistrictId: resolvedDestination?.districtId || data.recipientDistrictId || undefined,
      recipientUpazilaId: resolvedDestination?.upazilaId || data.recipientUpazilaId || undefined,
      recipientThanaId: resolvedDestination?.thanaId || data.recipientThanaId || undefined,
      recipientDivisionId: resolvedDestination?.divisionId || data.recipientDivisionId || undefined,
      recipientZoneId: resolvedDestination?.zoneId || data.recipientZoneId || data.zoneId || undefined,
      recipientZoneCode: resolvedDestination?.zoneCode || data.recipientZoneCode || undefined,
      recipientZoneType: resolvedDestination?.zoneType || data.recipientZoneType || undefined,
      recipientLatitude: resolvedDestination?.latitude
        ?? data.recipientLatitude
        ?? data.lat
        ?? undefined,
      recipientLongitude: resolvedDestination?.longitude
        ?? data.recipientLongitude
        ?? data.lng
        ?? undefined,
      receiverIdentityConfirmedAt: data.receiverConfirmed ? new Date() : undefined,
      receiverIdentityConfirmedBy: data.receiverConfirmed ? userId : undefined,
      destinationHubId: destinationHub?.hubId || data.destinationHubId || undefined,
      weight: data.weight,
      length: data.length,
      width: data.width,
      height: data.height,
      packageType: data.packageType || 'DOCUMENT',
      priority: data.priority || 'STANDARD',
      codAmount: data.codAmount || 0,
      contents: data.contents || '',
      deliveryNote: data.deliveryNote || '',
      ...deliveryDefaults,
    };

    // Price the shipment with the CUSTOMER audience rules
    // (falls back to the built-in default when no rule matches). The zone is
    // resolved from the district so zone-scoped rules actually match.
    const resolvedZone = await resolveDeliveryZone(
      data.zone || resolvedDestination?.zoneCode,
      resolvedDestination?.districtName || data.recipientDistrict,
    );
    const quote = await calculateQuote({
      audience: 'CUSTOMER',
      userId,
      zone: resolvedZone,
      weight: Number(data.weight) || 0,
      length: data.length,
      width: data.width,
      height: data.height,
      distance: data.distance,
      codAmount: Number(data.codAmount) || 0,
      serviceType: data.priority || 'STANDARD',
    });

    const payWithWallet = data.paymentMethod === 'WALLET';
    const chargeMethod: 'WALLET' | 'CASH' =
      data.deliveryChargePaymentMethod === 'WALLET' || payWithWallet ? 'WALLET' : 'CASH';
    const now = new Date();
    const pickupAddress = senderAddress || 'Customer pickup address';
    const pickupCity = defaultAddress?.city || data.senderCity || data.recipientCity || 'Unknown';
    const pickupDistrict = defaultAddress?.district || data.senderDistrict || data.recipientDistrict || 'Unknown';
    const dayStart = new Date(now); dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(now); dayEnd.setHours(23, 59, 59, 999);

    // Create the parcel and its pickup call atomically. A customer parcel must
    // be visible to riders as an available pickup as soon as it is created.
    const session = await mongoose.startSession();
    let doc: any;
    let pickup: any = null;
    let pickupCreated = false;
    let lockerResult: any = null;
    const hasOriginLocker = Boolean(data.originLockerId);
    try {
      session.startTransaction();

      [doc] = await Parcel.create([{
        ...parcelData,
        deliveryCharge: quote.deliveryCharge,
        codFee: quote.codFee,
        vatAmount: quote.vatAmount,
        totalCharge: quote.totalCharge,
        deliveryChargePaymentMethod: chargeMethod,
        deliveryChargeStatus: chargeMethod === 'WALLET' ? 'PAID' : 'PENDING_PICKUP',
        deliveryChargeCollection: chargeMethod === 'CASH' ? quote.totalCharge : 0,
        paymentMethod: chargeMethod === 'WALLET' ? 'WALLET' : 'COD',
        paymentStatus: chargeMethod === 'WALLET' ? 'PAID' : 'UNPAID',
        paidAt: chargeMethod === 'WALLET' ? now : undefined,
      }], { session });

      if (data.originLockerId || data.destinationLockerId) {
        lockerResult = await lockerBookingService.createForParcel({
          parcel: doc,
          originLockerId: data.originLockerId,
          destinationLockerId: data.destinationLockerId,
          size: data.lockerSize,
          payer: data.lockerFeePayer,
          actor: { id: userId, role: 'CUSTOMER' },
          session,
        });
      }

      // Group consecutive pickups for the same customer/address/day into one
      // pickup request so a rider does not get several calls for one stop.
      // When the customer booked an origin locker, they drop the parcel there
      // instead, so no door pickup is created.
      if (!hasOriginLocker) {
      const existingPickup = await PickupRequest.findOne({
        source: 'CUSTOMER',
        customerId: userId,
        status: 'PENDING',
        address: pickupAddress,
        pickupDate: { $gte: dayStart, $lte: dayEnd },
      }).session(session);

      if (existingPickup) {
        pickup = await PickupRequest.findByIdAndUpdate(
          existingPickup._id,
          { $inc: { totalParcels: 1 } },
          { session, returnDocument: 'after' },
        );
      } else {
        const [createdPickup] = await PickupRequest.create([{
          source: 'CUSTOMER',
          customerId: userId,
          senderName: parcelData.senderName,
          senderPhone: parcelData.senderPhone,
          requestNumber: `PU-${Date.now()}-${Math.floor(Math.random() * 900000 + 100000)}`,
          status: 'PENDING',
          pickupDate: now,
          pickupTimeSlot: data.pickupTimeSlot || '09:00-18:00',
          address: pickupAddress,
          city: pickupCity,
          district: pickupDistrict,
          deliveryArea: defaultAddress?.deliveryArea ?? undefined,
          instructions: `Customer pickup for parcel ${(doc as any).trackingNumber}`,
          latitude: defaultAddress?.latitude ?? data.senderLatitude,
          longitude: defaultAddress?.longitude ?? data.senderLongitude,
          totalParcels: 1,
        }], { session });
        pickup = createdPickup;
        pickupCreated = true;
      }

      await Parcel.findByIdAndUpdate(doc._id, {
        $set: {
          pickupRequestId: pickup._id,
          pickupRequestedAt: now,
          status: ParcelStatus.PICKUP_REQUESTED,
        },
      }, { session });

      await TrackingEvent.create([{
        parcelId: doc._id,
        status: ParcelStatus.PICKUP_REQUESTED,
        location: pickupAddress,
        note: `Pickup requested from ${pickupAddress}`,
        createdBy: userId,
      }], { session });
      }

      // Wallet payment is part of the same transaction: an insufficient
      // balance aborts everything, so no "PAID" parcel can exist without the
      // matching debit.
      if (chargeMethod === 'WALLET') {
        await walletService.debit(userId, quote.totalCharge, 'PAYMENT_DEDUCT', {
          referenceType: 'PARCEL',
          referenceId: String(doc._id),
          description: `Payment for parcel ${(doc as any).trackingNumber}`,
        }, session);
      }

      await session.commitTransaction();
    } catch (error) {
      await session.abortTransaction();
      throw error;
    } finally {
      session.endSession();
    }

    if (pickupCreated && pickup) {
      eventBus.publish({
        eventName: 'pickup.created',
        aggregateId: pickup._id,
        aggregateType: 'pickup',
        payload: { customerId: userId, source: 'CUSTOMER' },
        occurredAt: now,
      });
    }

    const parcel = (doc as any).toObject();
    if (lockerResult?.lockerPayment) {
      await lockerBookingService.notifyFeePaymentDue(
        { ...parcel, lockerFeePayer: data.lockerFeePayer || 'SENDER' },
        lockerResult.lockerPayment,
      );
    }
    return {
      ...parcel,
      id: (doc as any)._id,
      status: hasOriginLocker ? ParcelStatus.LOCKER_BOOKED : ParcelStatus.PICKUP_REQUESTED,
      pickupRequestId: pickup?._id,
      pickupRequest: pickup ? { ...(pickup as any).toObject(), id: pickup._id } : null,
      ...(lockerResult
        ? {
            lockerMode: lockerResult.lockerMode,
            originLockerId: data.originLockerId,
            destinationLockerId: data.destinationLockerId,
            lockerFeePayer: data.lockerFeePayer || 'SENDER',
            lockerFeeAmount: lockerResult.totalFee,
            lockerFeeStatus: lockerResult.totalFee > 0 ? 'PENDING' : 'NOT_REQUIRED',
            lockerBookings: lockerResult.bookings,
            lockerDropCodes: lockerResult.dropCodes,
            lockerPayment: lockerResult.lockerPayment,
          }
        : {}),
      pricing: {
        billableWeight: quote.billableWeight,
        deliveryCharge: quote.deliveryCharge,
        codFee: quote.codFee,
        vatAmount: quote.vatAmount,
        totalCharge: quote.totalCharge,
        appliedRule: quote.appliedRule,
        fallback: quote.fallback,
      },
      paidViaWallet: payWithWallet,
    };
  }
  
  async listCustomerParcels(userId: string, query: Record<string, any> = {}) {
    const { page, limit, skip } = parsePagination(query);
    const user = await User.findById(userId).select('phone').lean();
    const scope: Record<string, any>[] = [{ userId }];
    if ((user as any)?.phone) scope.push({ recipientPhone: (user as any).phone });

    const filter: Record<string, any> = { $or: scope };
    if (query.status) filter.status = query.status;
    if (query.search) {
      const term = escapeRegex(String(query.search));
      filter.$and = [{
        $or: [
          { trackingNumber: { $regex: term, $options: 'i' } },
          { recipientName: { $regex: term, $options: 'i' } },
        ],
      }];
    }

    const [rows, total] = await Promise.all([
      Parcel.find(filter)
        .select('trackingNumber recipientName recipientCity status codAmount weight packageType expectedDelivery createdAt senderName senderPhone deliveryCharge codFee vatAmount totalCharge paymentMethod paymentStatus')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Parcel.countDocuments(filter),
    ]);

    const data = rows.map((p) => ({ ...p, id: p._id }));
    const meta = {
      total,
      page,
      limit,
      totalPages: Math.max(Math.ceil(total / limit), 1),
      hasNext: page * limit < total,
      hasPrev: page > 1,
    };
    return { data, meta };
  }

  /** Customer cancels one of their own parcels before pickup. */
  async cancelCustomerParcel(id: string, actor: AuthUser) {
    return this.parcelService.cancel(id, actor);
  }
  
  async getCustomerParcel(id: string, userId: string) {
    // Senders see parcels they booked. Receivers can also open incoming
    // parcels from "My Delivery" and see the same tracking detail screen.
    const user = await User.findById(userId).select('phone fullName').lean();
    const phoneDigits = String((user as any)?.phone || '').replace(/\D/g, '');
    const localPhone = phoneDigits.length >= 11 ? phoneDigits.slice(-11) : phoneDigits;
    const receiverOr: Record<string, any>[] = [{ recipientUserId: userId }];
    if (localPhone.length >= 6) {
      receiverOr.push({ recipientPhone: { $regex: `${escapeRegex(localPhone)}$` } });
    }
    if ((user as any)?.fullName) {
      receiverOr.push({
        recipientName: { $regex: `^${escapeRegex(String((user as any).fullName).trim())}$`, $options: 'i' },
      });
    }
    const parcel = await Parcel.findOne({ _id: id, $or: [{ userId }, ...receiverOr] })
      .select('trackingNumber recipientName recipientPhone recipientCity recipientAddress recipientDistrict recipientDivision weight packageType expectedDelivery codAmount codStatus codSettledAt codPaymentMethod deliveryCharge totalCharge paymentMethod paymentStatus deliveryChargePaymentMethod deliveryChargeStatus deliveryChargeCollection contents deliveryNote status senderName senderPhone senderAddress senderCity senderDistrict senderLatitude senderLongitude recipientLatitude recipientLongitude storeId deliveryPhoto signature deliveryLocation deliveryLatitude deliveryLongitude deliveredAt receivedBy createdAt pickupId lockerMode originLockerId destinationLockerId originLockerBookingId destinationLockerBookingId lockerFeePayer lockerFeeAmount lockerFeeStatus lockerFeePaymentId')
      .lean();

    if (!parcel) throw new NotFoundError('Parcel not found');

    // The portal renders a full timeline; events live in their own collection.
    const [events, assignment, store] = await Promise.all([
      TrackingEvent.find({ parcelId: id })
        .sort({ createdAt: 1 })
        .limit(100)
        .lean(),
      DeliveryAssignment.findOne({ parcelId: id }).sort({ createdAt: -1 }).lean(),
      (parcel as any).storeId
        ? MerchantStore.findById((parcel as any).storeId)
            .select('name phone address city district division latitude longitude googleMapsLink')
            .lean()
        : null,
    ]);
    const rider = (parcel as any).deliveryAssignedTo
      ? await Rider.findById((parcel as any).deliveryAssignedTo).lean()
      : (assignment as any)?.riderId
        ? await Rider.findById((assignment as any).riderId).lean()
        : null;
    const riderUser = rider
      ? await User.findById((rider as any).userId).select('fullName phone avatarUrl').lean()
      : null;

    const riderLat = Number((rider as any)?.currentLatitude);
    const riderLng = Number((rider as any)?.currentLongitude);
    const riderLive =
      rider &&
      Number.isFinite(riderLat) &&
      Number.isFinite(riderLng) &&
      (riderLat !== 0 || riderLng !== 0) &&
      (['OUT_FOR_DELIVERY', 'RIDER_ASSIGNED', 'IN_TRANSIT'].includes(String((parcel as any).status)) ||
        ['ASSIGNED', 'IN_TRANSIT'].includes(String((assignment as any)?.status)))
        ? {
            latitude: riderLat,
            longitude: riderLng,
            updatedAt: (rider as any).lastLocationUpdate ?? null,
            status: (rider as any).status ?? null,
          }
        : null;

    const pickupLat = Number((parcel as any).senderLatitude ?? (store as any)?.latitude);
    const pickupLng = Number((parcel as any).senderLongitude ?? (store as any)?.longitude);
    const dropLat = Number((parcel as any).recipientLatitude);
    const dropLng = Number((parcel as any).recipientLongitude);
    const deliveryLat = Number((assignment as any)?.deliveryLatitude ?? (parcel as any).deliveryLatitude);
    const deliveryLng = Number((assignment as any)?.deliveryLongitude ?? (parcel as any).deliveryLongitude);
    const delivered = String((parcel as any).status) === 'DELIVERED';
    const deliveryProof = delivered
      ? {
          photo: (assignment as any)?.deliveryPhoto || (parcel as any).deliveryPhoto || null,
          signature: (assignment as any)?.signature || (parcel as any).signature || null,
          location: (assignment as any)?.deliveryLocation || (parcel as any).deliveryLocation || null,
          latitude: Number.isFinite(deliveryLat) && deliveryLat !== 0 ? deliveryLat : null,
          longitude: Number.isFinite(deliveryLng) && deliveryLng !== 0 ? deliveryLng : null,
          deliveredAt: (assignment as any)?.deliveredAt || (parcel as any).deliveredAt || null,
          receivedBy: (parcel as any).receivedBy || null,
          verified: Boolean((assignment as any)?.otpVerified),
        }
      : null;

    return {
      ...parcel,
      id: parcel._id,
      lockerFeePaymentUrl: lockerBookingService.getFeePaymentUrl((parcel as any).lockerFeePaymentId),
      rider: rider
        ? {
            id: (rider as any)._id,
            name: (riderUser as any)?.fullName || null,
            phone: (riderUser as any)?.phone || (rider as any).phone || null,
            avatarUrl: (riderUser as any)?.avatarUrl || (rider as any).profilePhoto || null,
            vehicleType: (rider as any).vehicleType || null,
            vehicleRegNo: (rider as any).vehicleRegNo || null,
            rating: (rider as any).rating ?? null,
            status: (rider as any).status || null,
          }
        : null,
      riderLocation: riderLive,
      store: store ? { ...store, id: (store as any)._id } : null,
      pickupLocation:
        Number.isFinite(pickupLat) && Number.isFinite(pickupLng) && (pickupLat !== 0 || pickupLng !== 0)
          ? {
              latitude: pickupLat,
              longitude: pickupLng,
              address: (parcel as any).senderAddress || (store as any)?.address || null,
              city: (parcel as any).senderCity || (store as any)?.city || null,
              district: (parcel as any).senderDistrict || (store as any)?.district || null,
            }
          : null,
      dropoffLocation:
        Number.isFinite(dropLat) && Number.isFinite(dropLng) && (dropLat !== 0 || dropLng !== 0)
          ? {
              latitude: dropLat,
              longitude: dropLng,
              address: (parcel as any).recipientAddress || null,
              city: (parcel as any).recipientCity || null,
              district: (parcel as any).recipientDistrict || null,
            }
          : null,
      deliveryProof,
      trackingEvents: (events as any[]).map((e) => ({
        id: e._id,
        status: e.status,
        description: e.description,
        note: e.note,
        location: e.location,
        createdAt: e.createdAt,
      })),
    };
  }

  async updateCustomerParcel(id: string, userId: string, data: any) {
    const existing = await Parcel.findOne({ _id: id, userId }).select('status').lean();
    if (!existing) throw new NotFoundError('Parcel not found');

    const updatableStatuses = [ParcelStatus.CREATED, ParcelStatus.PICKUP_REQUESTED, ParcelStatus.PICKUP_ASSIGNED, ParcelStatus.PICKED_UP];
    if (!updatableStatuses.includes(existing.status as ParcelStatus)) {
      throw new BadRequestError('Parcel cannot be updated in current status');
    }

    const allowed = ['recipientName', 'recipientPhone', 'recipientAddress', 'recipientCity', 'recipientDistrict', 'recipientDivision', 'weight', 'contents', 'deliveryNote'];
    const patch: any = {};
    for (const key of allowed) {
      if (data[key] === undefined) continue;
      // Optional text fields must never be wiped by a form that submits an
      // empty string for a field the edit screen never loaded.
      if ((key === 'contents' || key === 'deliveryNote') && String(data[key]).trim() === '') continue;
      patch[key] = data[key];
    }

    const parcel = await Parcel.findOneAndUpdate(
      { _id: id, userId },
      { $set: patch },
      { returnDocument: 'after' }
    ).select('trackingNumber recipientName recipientPhone recipientCity recipientAddress recipientDistrict recipientDivision weight packageType expectedDelivery codAmount codStatus deliveryCharge totalCharge contents deliveryNote status senderName senderPhone createdAt deliveredAt pickupId').lean();

    if (!parcel) throw new NotFoundError('Parcel not found');

    return { ...parcel, id: parcel._id };
  }

  // Profile methods
  async getProfile(userId: string) {
    const user = await User.findById(userId)
      .select('fullName email phone address city district division postalCode')
      .lean();
    
    if (!user) throw new NotFoundError('User not found');
    
    return { ...user, id: user._id };
  }
  
  async updateProfile(userId: string, data: any) {
    // Never allow role / isActive / merchantId / hubId or credential fields
    // to be mass-assigned from the customer profile endpoint.
    const allowed = [
      'fullName', 'phone', 'email', 'avatarUrl', 'avatar', 'address', 'city',
      'district', 'division', 'postalCode',
    ];
    const patch: Record<string, any> = {};
    for (const field of allowed) {
      if (data[field] !== undefined) patch[field] = data[field];
    }

    const user = await User.findByIdAndUpdate(
      userId,
      { $set: patch },
      { returnDocument: 'after', runValidators: true },
    ).select('fullName email phone avatarUrl address city district division postalCode').lean();

    if (!user) throw new NotFoundError('User not found');

    return { ...user, id: user._id };
  }
  
  // Dashboard method
  async getDashboard(userId: string) {
    // Get parcel statistics
    const [totalParcels, inTransit, delivered, pending] = await Promise.all([
      Parcel.countDocuments({ userId }),
      Parcel.countDocuments({ userId, status: { $in: ['PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY'] } }),
      Parcel.countDocuments({ userId, status: 'DELIVERED' }),
      Parcel.countDocuments({ userId, status: { $in: ['CREATED', 'CONFIRMED', 'PROCESSING'] } })
    ]);
    
    // Get recent parcels (last 5)
    const recentParcels = await Parcel.find({ userId })
      .select('trackingNumber recipientName recipientCity status createdAt')
      .sort({ createdAt: -1 })
      .limit(5)
      .lean();
    
    // Get recent activity (last 5 tracking events)
    const recentActivity = await TrackingEvent.find({
      parcelId: { $in: await Parcel.find({ userId }).select('_id').lean().then(parcels => parcels.map(p => p._id)) }
    })
      .select('status location note createdAt')
      .sort({ createdAt: -1 })
      .limit(5)
      .lean();
    
    return {
      totalParcels,
      inTransit,
      delivered,
      pending,
      recentParcels: recentParcels.map(p => ({
        ...p,
        id: p._id
      })),
      recentActivity: recentActivity.map(a => ({
        ...a,
        id: a._id,
        message: `${a.status}: ${a.note || 'Status updated'}`  // Format note for display
      }))
    };
  }
}
