import { ReturnRequest, Parcel, Rider, Merchant, TrackingEvent, ScanHistory, User, Refund, HubInventory } from '@dbmodels/models/index.js';
import { AuthUser, ParcelStatus, UserRole } from '@core/types/index.js';
import { NotFoundError, ForbiddenError, BadRequestError } from '@core/errors/index.js';
import { parsePagination, calculateDistance } from '@core/utils/helpers.js';
import { eventBus } from '@infra/event-bus/event-bus.js';
import { isCloudinaryConfigured, uploadFile } from '@infra/storage/cloudinary.js';
import { getAutomationNumber } from '@core/automation/index.js';
import mongoose from 'mongoose';

const GEO_FENCE_RADIUS_METERS = 500;

/**
 * How old the rider's last known GPS position (PUT /riders/me/location)
 * may be to satisfy a return-scan geo-fence when the scan request itself
 * carries no coordinates.
 */
const LAST_KNOWN_LOCATION_MAX_AGE_MS = 60 * 60 * 1000;

const DATA_URL_RE = /^data:([^;]+);base64,(.+)$/;

/**
 * Upload a base64 data URL to Cloudinary (same helper delivery.service uses
 * for proof photos). Non-data-URL values pass through untouched, and when
 * Cloudinary is not configured the raw value is stored as-is.
 */
async function resolveProof(value?: string, folder = 'return-proofs'): Promise<string | undefined> {
  if (!value) return value;
  if (!isCloudinaryConfigured()) return value;
  const match = value.match(DATA_URL_RE);
  if (!match) return value;
  const buffer = Buffer.from(match[2], 'base64');
  const { secureUrl } = await uploadFile(buffer, { folder });
  return secureUrl;
}

export class ReturnsService {
  async create(data: any, actor: AuthUser) {
    const parcel = await Parcel.findById(data.parcelId).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');

    // Tenant / ownership boundary.
    if (actor.merchantId && String((parcel as any).merchantId) !== String(actor.merchantId)) {
      throw new ForbiddenError('Access denied to this parcel');
    }
    if (actor.role === UserRole.CUSTOMER) {
      const user = await User.findById(actor.id).select('phone').lean();
      const ownPhone = (user as any)?.phone;
      const allowed = String((parcel as any).userId || '') === String(actor.id)
        || (ownPhone && (parcel as any).recipientPhone === ownPhone);
      if (!allowed) throw new ForbiddenError('Access denied to this parcel');
    }

    // The return flow may only start from a state where the parcel has
    // actually reached the recipient's doorstep: delivered, a failed delivery,
    // or parked on hold. Anything else (CREATED, IN_TRANSIT, ARRIVED_HUB, …)
    // would rip the parcel out of the outbound state machine and mark it
    // RETURN_REQUESTED before it was ever delivered.
    const status = (parcel as any).status as ParcelStatus;
    const isAdminActor = actor.role === UserRole.SUPER_ADMIN || actor.role === UserRole.ADMIN;
    // Non-admins mirror customer.requestReturn's gate: an ON_HOLD parcel is
    // legitimately returnable (stuck at hub, owner wants it back).
    const allowedStatuses = isAdminActor
      ? [ParcelStatus.FAILED_DELIVERY, ParcelStatus.ON_HOLD, ParcelStatus.DELIVERED]
      : [ParcelStatus.DELIVERED, ParcelStatus.FAILED_DELIVERY, ParcelStatus.ON_HOLD];
    if (!allowedStatuses.includes(status)) {
      throw new BadRequestError(
        `A return cannot be created for a parcel in status ${status}. Allowed statuses: ${allowedStatuses.join(', ')}`,
      );
    }

    const existing = await ReturnRequest.findOne({ parcelId: data.parcelId }).lean();
    if (existing && (existing as any).status !== 'CANCELLED') {
      throw new BadRequestError('A return request already exists for this parcel');
    }
    // parcelId is unique, so a cancelled request must be removed before a new
    // one can be opened.
    if (existing) {
      await ReturnRequest.deleteOne({ _id: (existing as any)._id });
    }

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      // Per-company-policy return charge (0 = no charge); deducted from the
      // merchant's next settlement.
      const returnCharge = await getAutomationNumber('automation.returnChargeAmount');

      // Every return gets a scannable tracking identity so the reverse leg
      // can be followed exactly like the outbound leg.
      const returnTrackingNumber = `RTN-${(parcel as any).trackingNumber || String(data.parcelId).slice(-10).toUpperCase()}`;

      const [doc] = await ReturnRequest.create([{
        parcelId: data.parcelId,
        merchantId: (parcel as any).merchantId,
        returnTrackingNumber,
        reason: data.reason,
        description: data.description,
        requestedBy: actor.id,
        status: 'PENDING',
        previousStatus: (parcel as any).status,
        returnAddress: data.returnAddress,
        returnCity: data.returnCity,
        returnDistrict: data.returnDistrict,
        latitude: data.latitude,
        longitude: data.longitude,
        notes: data.notes,
        ...(returnCharge > 0 ? { returnCharge } : {}),
      }], { session });

      await Parcel.findByIdAndUpdate(data.parcelId, {
        $set: { status: ParcelStatus.RETURN_REQUESTED },
      }, { session });

      await TrackingEvent.create([{
        parcelId: data.parcelId,
        status: ParcelStatus.RETURN_REQUESTED,
        note: data.reason,
        createdBy: actor.id,
      }], { session });

      await session.commitTransaction();

      const r = (doc as any).toObject();

      // Merchant/customer notification hook (dispatcher wiring lives elsewhere).
      eventBus.publish({
        eventName: 'return.created',
        aggregateId: String(r._id),
        aggregateType: 'return',
        payload: { return: { ...r, id: r._id } },
        occurredAt: new Date(),
      });

      return { ...r, id: r._id };
    } finally {
      session.endSession();
    }
  }

  async list(query: Record<string, any>, actor: AuthUser) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (actor.merchantId) {
      filter.merchantId = actor.merchantId;
    } else if (query.merchantId) {
      filter.merchantId = query.merchantId;
    }
    // Riders only see return tasks assigned to them; customers only see the
    // return requests they raised themselves.
    if (actor.role === UserRole.RIDER) {
      const ownRider = await Rider.findOne({ userId: actor.id }).select('_id').lean() as any;
      filter.assignedTo = ownRider ? String(ownRider._id) : '__none__';
    } else if (actor.role === UserRole.CUSTOMER) {
      filter.requestedBy = actor.id;
    }
    if (query.status) filter.status = query.status;
    if (query.parcelId) filter.parcelId = query.parcelId;
    // Hub actors are always pinned to their own hub — a hub role can never
    // inspect another hub's returns, even by forged query params.
    const isHubActor = [UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role);
    const effectiveHubId = isHubActor ? (actor.hubId ?? '__none__') : query.hubId;
    if (effectiveHubId || query.search) {
      const hubParcels = effectiveHubId
        ? await Parcel.find({ currentHubId: effectiveHubId }).select('_id').lean()
        : [];
      const trackingParcels = query.search
        ? await Parcel.find({ trackingNumber: { $regex: String(query.search), $options: 'i' } }).select('_id').lean()
        : [];
      const ids = [...new Set([...hubParcels, ...trackingParcels].map((p: any) => p._id))];
      filter.parcelId = { $in: ids };
    }

    const [data, total] = await Promise.all([
      ReturnRequest.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      ReturnRequest.countDocuments(filter),
    ]);

    const parcelIds = [...new Set(data.map((d: any) => d.parcelId))];
    const parcels = await Parcel.find({ _id: { $in: parcelIds } })
      .select('trackingNumber recipientName recipientPhone merchantId status codAmount')
      .lean();
    const parcelMap: Record<string, any> = {};
    for (const p of parcels) parcelMap[(p as any)._id] = p;

    const merchantIds = [...new Set(data.map((d: any) => d.merchantId))];
    const merchants = await Merchant.find({ _id: { $in: merchantIds } }).select('companyName phone').lean();
    const merchantMap: Record<string, any> = {};
    for (const m of merchants) merchantMap[(m as any)._id] = m;

    return {
      data: data.map((d: any) => ({
        ...d,
        id: d._id,
        parcel: parcelMap[d.parcelId] ? { ...parcelMap[d.parcelId], id: (parcelMap[d.parcelId] as any)._id } : null,
        merchant: merchantMap[d.merchantId] ? { id: (merchantMap[d.merchantId] as any)._id, companyName: (merchantMap[d.merchantId] as any).companyName, phone: (merchantMap[d.merchantId] as any).phone } : null,
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async getById(id: string, actor?: AuthUser) {
    const item = await ReturnRequest.findById(id).lean();
    if (!item) throw new NotFoundError('Return request not found');
    if (actor?.merchantId && String((item as any).merchantId) !== String(actor.merchantId)) {
      throw new ForbiddenError('Access denied to this return request');
    }

    const [parcel, merchant, rider] = await Promise.all([
      Parcel.findById((item as any).parcelId).lean(),
      Merchant.findById((item as any).merchantId).lean(),
      (item as any).assignedTo ? Rider.findById((item as any).assignedTo).select('name phone').lean() : null,
    ]);

    return {
      ...item,
      id: (item as any)._id,
      parcel: parcel ? { ...parcel, id: (parcel as any)._id } : null,
      merchant: merchant ? { id: (merchant as any)._id, companyName: (merchant as any).companyName, phone: (merchant as any).phone } : null,
      rider: rider ? { id: (rider as any)._id, name: (rider as any).name, phone: (rider as any).phone } : null,
    };
  }

  async approve(id: string, actor: AuthUser) {
    const item = await ReturnRequest.findById(id).lean();
    if (!item) throw new NotFoundError('Return request not found');
    if ((item as any).status !== 'PENDING') throw new BadRequestError('Only pending returns can be approved');

    const updated = await ReturnRequest.findByIdAndUpdate(id, {
      $set: { status: 'APPROVED', approvedBy: actor.id },
    }, { returnDocument: 'after' }).lean();

    eventBus.publish({
      eventName: 'return.approved',
      aggregateId: id,
      aggregateType: 'return',
      payload: { return: { ...(updated as any), id: (updated as any)._id } },
      occurredAt: new Date(),
    });

    return { ...updated, id: (updated as any)._id };
  }

  async assign(id: string, data: { riderId: string }, actor: AuthUser) {
    const item = await ReturnRequest.findById(id).lean();
    if (!item) throw new NotFoundError('Return request not found');
    if (!['PENDING', 'APPROVED'].includes((item as any).status)) {
      throw new BadRequestError('Only pending or approved returns can be assigned');
    }

    const rider = await Rider.findById(data.riderId).lean();
    if (!rider) throw new NotFoundError('Rider not found');

    const updated = await ReturnRequest.findByIdAndUpdate(id, {
      $set: { status: 'ASSIGNED', assignedTo: data.riderId, assignedAt: new Date() },
    }, { returnDocument: 'after' }).lean();

    eventBus.publish({
      eventName: 'return.assigned',
      aggregateId: id,
      aggregateType: 'return',
      payload: { riderId: data.riderId, parcelId: (item as any).parcelId },
      occurredAt: new Date(),
    });

    return { ...updated, id: (updated as any)._id };
  }

  async scanBarcode(id: string, data: { barcode: string; latitude?: number; longitude?: number }, actor: AuthUser) {
    const item = await ReturnRequest.findById(id).lean();
    if (!item) throw new NotFoundError('Return request not found');
    if ((item as any).status === 'COMPLETED') throw new BadRequestError('Return already completed');
    if ((item as any).status === 'CANCELLED') throw new BadRequestError('Return was cancelled');
    if ((item as any).status !== 'ASSIGNED') throw new BadRequestError('Return is not assigned yet');

    const isStaff = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role);
    let rider: any = null;
    if (!isStaff) {
      rider = await Rider.findOne({ userId: actor.id }).lean();
      if (!rider || String((rider as any)._id) !== String((item as any).assignedTo)) {
        throw new ForbiddenError('You are not assigned to this return');
      }
    }

    const trackingNumber = String(data.barcode || '').trim().replace(/\*/g, '');
    if (!trackingNumber) throw new BadRequestError('Barcode is required');

    const parcel = await Parcel.findOne({ trackingNumber }).lean();
    if (!parcel) throw new NotFoundError(`No parcel found for barcode ${trackingNumber}`);
    if (String((parcel as any)._id) !== String((item as any).parcelId)) {
      throw new BadRequestError('This barcode does not belong to the assigned return');
    }

    const returnLat = Number((item as any).latitude);
    const returnLng = Number((item as any).longitude);
    let riderLat = Number(data.latitude);
    let riderLng = Number(data.longitude);

    if (!isStaff && returnLat && returnLng) {
      // Fall back to the rider's last known GPS position (PUT
      // /riders/me/location) when the scan request carries no coordinates.
      // Only a fresh position counts for the geo-fence.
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
      const distance = Math.round(calculateDistance(riderLat, riderLng, returnLat, returnLng) * 1000);
      if (distance > GEO_FENCE_RADIUS_METERS) {
        throw new ForbiddenError(`You are ${distance}m away from the return location`);
      }
    }

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      await ReturnRequest.findByIdAndUpdate(id, {
        $set: { status: 'COMPLETED', returnedAt: new Date(), processedAt: new Date() },
      }, { session });

      await Parcel.findByIdAndUpdate((parcel as any)._id, {
        $set: { status: ParcelStatus.RETURNED, returnedAt: new Date() },
      }, { session });

      await TrackingEvent.create([{
        parcelId: (parcel as any)._id,
        status: ParcelStatus.RETURNED,
        location: (item as any).returnAddress,
        note: 'Parcel returned to merchant',
        createdBy: actor.id,
      }], { session });

      await ScanHistory.create([{
        parcelId: (parcel as any)._id,
        scanType: 'RETURN_SCAN',
        scannedBy: actor.id,
        location: data.latitude && data.longitude ? `${data.latitude},${data.longitude}` : (item as any).returnAddress,
      }], { session });

      await session.commitTransaction();

      eventBus.publish({
        eventName: 'parcel.returned',
        aggregateId: (parcel as any)._id,
        aggregateType: 'parcel',
        payload: {
          parcelId: (parcel as any)._id,
          trackingNumber,
          merchantId: (item as any).merchantId,
          status: ParcelStatus.RETURNED,
        },
        occurredAt: new Date(),
      });

      return {
        scanned: true,
        trackingNumber,
        status: 'COMPLETED',
        returnedAt: new Date(),
        message: 'Parcel returned to merchant successfully',
      };
    } finally {
      session.endSession();
    }
  }

  async cancel(id: string, data: { notes?: string }, actor: AuthUser) {
    const item = await ReturnRequest.findById(id).lean();
    if (!item) throw new NotFoundError('Return request not found');
    // Tenant boundary: merchant-scoped actors may only cancel their own
    // returns — matching the read boundary used by getById/list.
    if (actor.merchantId && String((item as any).merchantId) !== String(actor.merchantId)) {
      throw new ForbiddenError('Access denied to this return request');
    }
    if ((item as any).status === 'COMPLETED') throw new BadRequestError('Completed returns cannot be cancelled');
    if ((item as any).status === 'CANCELLED') return { ...item, id: (item as any)._id, idempotent: true };

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      const updated = await ReturnRequest.findOneAndUpdate(
        { _id: id, status: { $ne: 'COMPLETED' } },
        { $set: { status: 'CANCELLED', notes: data.notes } },
        { session, new: true },
      ).lean();
      if (!updated) throw new BadRequestError('Return can no longer be cancelled');

      // Release the parcel back to the status it had before the request.
      await this.restoreParcelStatus(item, actor, session, 'Return request cancelled');

      await session.commitTransaction();
      return { ...updated, id: (updated as any)._id };
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }
  }

  async reject(id: string, actor: AuthUser) {
    const item = await ReturnRequest.findById(id).lean();
    if (!item) throw new NotFoundError('Return request not found');
    if ((item as any).status === 'COMPLETED') throw new BadRequestError('Completed returns cannot be rejected');
    if ((item as any).status === 'CANCELLED') throw new BadRequestError('Return was cancelled');
    if ((item as any).status === 'REJECTED') throw new BadRequestError('Return already rejected');

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      const updated = await ReturnRequest.findOneAndUpdate(
        { _id: id, status: { $nin: ['COMPLETED', 'CANCELLED', 'REJECTED'] } },
        { $set: { status: 'REJECTED', decidedBy: actor.id, decidedAt: new Date() } },
        { session, new: true },
      ).lean();
      if (!updated) throw new BadRequestError('Return can no longer be rejected');

      await this.restoreParcelStatus(item, actor, session, 'Return request rejected');

      await session.commitTransaction();

      eventBus.publish({
        eventName: 'return.rejected',
        aggregateId: id,
        aggregateType: 'return',
        payload: { return: { ...(updated as any), id: (updated as any)._id } },
        occurredAt: new Date(),
      });

      return { ...updated, id: (updated as any)._id };
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }
  }

  /** Put the parcel back into a usable state when a return is cancelled/rejected. */
  private async restoreParcelStatus(
    item: any,
    actor: AuthUser,
    session: mongoose.ClientSession,
    note: string,
  ): Promise<void> {
    const parcel = await Parcel.findById(item.parcelId).session(session).lean();
    if (!parcel) return;
    // Only revert when the parcel is still held by the return flow.
    if ((parcel as any).status !== ParcelStatus.RETURN_REQUESTED) return;

    const fallback = (parcel as any).deliveredAt ? ParcelStatus.DELIVERED : ParcelStatus.FAILED_DELIVERY;
    const target = (item.previousStatus && Object.values(ParcelStatus).includes(item.previousStatus))
      ? item.previousStatus
      : fallback;

    await Parcel.findByIdAndUpdate((parcel as any)._id, {
      $set: { status: target, returnedAt: null },
    }, { session });

    await TrackingEvent.create([{
      parcelId: (parcel as any)._id,
      status: target,
      note,
      createdBy: actor.id,
    }], { session });
  }

  async process(
    id: string,
    data: { action: 'RESTOCK' | 'REFUND' | 'DISPOSE'; refundAmount?: number; notes?: string; proofPhoto?: string; proofSignature?: string },
    actor: AuthUser,
  ) {
    const item = await ReturnRequest.findById(id).lean();
    if (!item) throw new NotFoundError('Return request not found');
    if ((item as any).status === 'COMPLETED') throw new BadRequestError('Return already processed');
    if ((item as any).status === 'CANCELLED') throw new BadRequestError('Return was cancelled');
    if ((item as any).status === 'REJECTED') throw new BadRequestError('Return was rejected');
    if ((item as any).status !== 'APPROVED' && (item as any).status !== 'ASSIGNED') {
      throw new BadRequestError('Return must be approved before processing');
    }

    const action = String(data.action || '').toUpperCase();
    if (!['RESTOCK', 'REFUND', 'DISPOSE'].includes(action)) {
      throw new BadRequestError('Invalid action. Use RESTOCK, REFUND or DISPOSE');
    }

    const refundAmount = action === 'REFUND' ? Number(data.refundAmount || 0) : 0;
    if (action === 'REFUND') {
      if (!refundAmount || refundAmount <= 0) {
        throw new BadRequestError('refundAmount is required and must be greater than 0 for a REFUND return');
      }
      const parcel = await Parcel.findById((item as any).parcelId).lean();
      const maxRefundable = Number((parcel as any)?.totalCharge || 0) + Number((parcel as any)?.codAmount || 0);
      if (Number((parcel as any)?.totalCharge || 0) > 0 && refundAmount > maxRefundable + 0.001) {
        throw new BadRequestError(`refundAmount cannot exceed ${maxRefundable}`);
      }
    }

    // Return completion proof (base64 data URLs are uploaded to Cloudinary;
    // existing URLs pass through unchanged).
    const proofPhoto = await resolveProof(data.proofPhoto, 'return-proofs');
    const proofSignature = await resolveProof(data.proofSignature, 'return-proofs');

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      await ReturnRequest.findByIdAndUpdate(id, {
        $set: {
          status: 'COMPLETED',
          returnAction: action,
          refundAmount: action === 'REFUND' ? refundAmount : undefined,
          notes: data.notes,
          proofPhoto,
          proofSignature,
          processedBy: actor.id,
          processedAt: new Date(),
          returnedAt: new Date(),
        },
      }, { session });

      // A REFUND return queues an actual refund for finance; the return itself
      // must not pretend the money has already moved.
      if (action === 'REFUND' && (item as any).merchantId) {
        const openRefund = await Refund.findOne({
          parcelId: (item as any).parcelId,
          status: { $in: ['PENDING', 'APPROVED', 'PROCESSING'] },
        }).session(session).lean();
        if (!openRefund) {
          await Refund.create([{
            parcelId: (item as any).parcelId,
            merchantId: (item as any).merchantId,
            amount: refundAmount,
            reason: `Return refund: ${(item as any).reason}`,
            status: 'PENDING',
            requestedBy: actor.id,
            notes: data.notes,
          }], { session });
        }
      }

      await Parcel.findByIdAndUpdate((item as any).parcelId, {
        $set: { status: ParcelStatus.RETURNED, returnedAt: new Date() },
      }, { session });

      // A restocked return re-enters the hub's stock ledger: the hub that was
      // holding the parcel gets its returned counter bumped for the day.
      if (action === 'RESTOCK') {
        const parcelDoc = await Parcel.findById((item as any).parcelId)
          .select('currentHubId')
          .session(session)
          .lean();
        const hubId = (parcelDoc as any)?.currentHubId;
        if (hubId) {
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          await HubInventory.findOneAndUpdate(
            { hubId, date: today },
            { $inc: { totalReturned: 1 } },
            { upsert: true, session },
          );
        }
      }

      await TrackingEvent.create([{
        parcelId: (item as any).parcelId,
        status: ParcelStatus.RETURNED,
        note: `Return processed: ${action}${data.refundAmount ? ` (refunded ${data.refundAmount})` : ''}`,
        createdBy: actor.id,
      }], { session });

      await session.commitTransaction();

      // Reload the completed return for the completion event payload.
      const completed = await ReturnRequest.findById(id).lean();

      eventBus.publish({
        eventName: 'return.completed',
        aggregateId: id,
        aggregateType: 'return',
        payload: { return: completed ? { ...(completed as any), id: (completed as any)._id } : { id } },
        occurredAt: new Date(),
      });

      eventBus.publish({
        eventName: 'return.processed',
        aggregateId: id,
        aggregateType: 'return',
        payload: { returnId: id, parcelId: (item as any).parcelId, action },
        occurredAt: new Date(),
      });

      return {
        id,
        parcelId: (item as any).parcelId,
        status: 'COMPLETED',
        action,
        refundAmount: action === 'REFUND' ? Number(data.refundAmount || 0) : undefined,
        proofPhoto,
        proofSignature,
        returnedAt: new Date(),
      };
    } finally {
      session.endSession();
    }
  }
}
