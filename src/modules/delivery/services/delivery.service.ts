import { DeliveryAssignment, Parcel, Rider, TrackingEvent, RiderEarning, RiderPerformance, ScanHistory, RiderWallet, RiderWalletTransaction, ReturnRequest } from '@dbmodels/models/index.js';
import { auditService } from '@core/audit/audit.service.js';
import { AuditAction, AuthUser, ParcelStatus, UserRole } from '@core/types/index.js';
import { NotFoundError, BadRequestError, ForbiddenError, ConflictError } from '@core/errors/index.js';
import { generateOtp } from '@core/security/encryption.js';
import { calculateDistance, parsePagination, escapeRegex } from '@core/utils/helpers.js';
import { eventBus } from '@infra/event-bus/event-bus.js';
import { uploadFile, isCloudinaryConfigured } from '@infra/storage/cloudinary.js';
import { isAutomationEnabled, getAutomationNumber, getAutomationValue } from '@core/automation/index.js';
import { recordRun } from '@core/automation/runs.js';
import { pickBestRider, assertRiderCanTakeDelivery, buildRiderServiceAreaFilter, scoreRiderGeoMatch } from '@modules/rider/services/rider-selection.service.js';
import { getRedis } from '@infra/cache/redis.js';
import { logger } from '@infra/logger/logger.js';
import { smsService } from '@modules/sms/services/sms.service.js';
import { SmsTemplate } from '@modules/sms/templates/sms-templates.js';
import { codWalletService } from '@modules/cod/services/cod-wallet.service.js';
import mongoose from 'mongoose';

const round2 = (n: number) => Math.round(n * 100) / 100;

// Rider GPS tolerance: pickup allows 1 km proximity, delivery allows 300 m
const GEO_FENCE_RADIUS_METERS = 300;

/**
 * Parcel statuses a parcel must be in before it can be handed to a rider for
 * last-mile delivery. Anything else (cancelled, delivered, returned, already
 * picked up, ...) must never be (re-)activated by an assignment.
 */
const DELIVERABLE_STATUSES: ParcelStatus[] = [
  ParcelStatus.ARRIVED_DESTINATION_HUB,
  ParcelStatus.ARRIVED_HUB,
  ParcelStatus.SORTED,
  ParcelStatus.RIDER_ASSIGNED,
  ParcelStatus.FAILED_DELIVERY,
  ParcelStatus.ON_HOLD,
];

/**
 * Mongo duplicate-key error (E11000) — raised by the partial unique index on
 * active delivery assignments when two concurrent assigns race past the
 * pre-check. Mapped to a ConflictError by the callers.
 */
function isMongoDuplicateKeyError(error: any): boolean {
  return Boolean(error)
    && (error.code === 11000
      || error.codeName === 'DuplicateKey'
      || /duplicate key/i.test(String(error?.message || '')));
}

/** Drop the public tracking cache entry for a parcel (best effort). */
async function invalidateTrackingCache(trackingNumber?: string | null): Promise<void> {
  if (!trackingNumber) return;
  await getRedis().del(`tracking:${trackingNumber}`);
}

/** Fallback when no automation config row exists. */
const DEFAULT_MAX_DELIVERY_ATTEMPTS = 3;

/** Read the retry policy from the automation settings (default 3). */
async function getMaxDeliveryAttempts(): Promise<number> {
  const n = await getAutomationNumber('automation.maxDeliveryAttempts');
  return n > 0 ? n : DEFAULT_MAX_DELIVERY_ATTEMPTS;
}

/**
 * OTP validity: hub assigns parcels in the morning for same-day delivery,
 * so a code must stay usable for the whole shift, not just minutes.
 */
const OTP_VALIDITY_MS = 12 * 60 * 60 * 1000;

/**
 * Delivery OTP belongs to the RECIPIENT — the rider must never see it, the
 * recipient reads it out at the door. This pushes it by SMS (best effort:
 * a provider outage must never block the handover itself).
 */
async function sendRecipientOtpSms(parcel: any, otp: string): Promise<void> {
  const phone = parcel?.recipientPhone;
  if (!phone || !otp) return;
  try {
    await smsService.sendTemplate(phone, SmsTemplate.DELIVERY_OTP, {
      trackingNumber: parcel.trackingNumber || '',
      otp,
    }, { triggeredBy: 'delivery-assign' }, 'bn');
  } catch {
    // Non-fatal: the hub handover receipt also lists the code per parcel.
  }
}

const DATA_URL_RE = /^data:([^;]+);base64,(.+)$/;

async function resolveProof(value?: string, folder = 'delivery-proofs'): Promise<string | undefined> {
  if (!value) return value;
  if (!isCloudinaryConfigured()) return value;
  const match = value.match(DATA_URL_RE);
  if (!match) return value;
  const buffer = Buffer.from(match[2], 'base64');
  const { secureUrl } = await uploadFile(buffer, { folder });
  return secureUrl;
}

export class DeliveryService {
  /**
   * Delivery mutations are limited to the assigned rider (or operations
   * staff). Without this any authenticated account could complete or fail
   * another rider's delivery by iterating assignment ids.
   */
  private async assertRiderOrStaff(assignment: any, actor: AuthUser): Promise<void> {
    // Merchants may only view assignments for their own parcels.
    if (actor.merchantId) {
      const populated = typeof assignment.parcelId === 'object' ? assignment.parcelId : null;
      const merchantId = populated?.merchantId
        ?? (await Parcel.findById(assignment.parcelId).select('merchantId').lean())?.merchantId;
      if (merchantId && String(merchantId) === String(actor.merchantId)) return;
      throw new ForbiddenError('Access denied to this delivery');
    }

    const staffRoles: string[] = [
      UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR,
      UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT,
    ];
    if (staffRoles.includes(actor.role)) return;
    if (actor.role !== UserRole.RIDER) {
      throw new ForbiddenError('Access denied to this delivery');
    }
    const rider = await Rider.findOne({ userId: actor.id }).select('_id').lean();
    const assignedRider = (assignment as any).riderId ?? (assignment as any).rider;
    const assignedRiderId =
      assignedRider && typeof assignedRider === 'object'
        ? assignedRider._id ?? assignedRider.id
        : assignedRider;
    if (!rider || String(assignedRiderId) !== String((rider as any)._id)) {
      throw new ForbiddenError('Access denied to this delivery');
    }
  }

  async assign(data: { parcelIds: string[]; riderId: string }, actor: AuthUser) {
    // A rider claiming an available delivery may only assign it to themselves,
    // regardless of what the client sends.
    let riderId = data.riderId;
    if (actor.role === UserRole.RIDER) {
      const ownRider = await Rider.findOne({ userId: actor.id }).lean();
      if (!ownRider) throw new ForbiddenError('No rider profile for this user');
      if (data.riderId && data.riderId !== (ownRider as any)._id) {
        throw new ForbiddenError('Riders can only claim deliveries for themselves');
      }
      riderId = (ownRider as any)._id;
    }

    const rider = await Rider.findById(riderId).lean();
    if (!rider) throw new NotFoundError('Rider not found');

    // The candidate rider must be active, available and under their workload
    // caps (concurrent + daily) before parcels are handed over.
    await assertRiderCanTakeDelivery(rider);

    const maxAttempts = await getMaxDeliveryAttempts();

    // Hub actors can only hand over parcels at THEIR hub to riders of
    // THEIR hub — never another hub's parcels or riders.
    const isHubActor = [UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role);
    if (isHubActor) {
      if (!actor.hubId) throw new BadRequestError('You are not assigned to a hub yet — ask an admin to assign you first');
      if (String((rider as any).hubId) !== String(actor.hubId)) {
        throw new ForbiddenError('This rider does not belong to your hub');
      }
      const hubMismatch = await Parcel.countDocuments({
        _id: { $in: data.parcelIds },
        currentHubId: { $ne: actor.hubId },
      });
      if (hubMismatch > 0) {
        throw new BadRequestError('Some parcels are not held at your hub — receive them first (Incoming / Scan)');
      }
    }

    // M18: strict zone matching is enforced for rider self-claims only —
    // admin / hub assignments are authorized overrides and stay un-gated.
    const strictZone = actor.role === UserRole.RIDER
      && (await getAutomationValue('automation.strictRiderZoneMatch')) === true;
    const riderArea = (rider as any)?.deliveryArea || {};
    const riderHasServiceArea = (Array.isArray(riderArea.postalCodes) && riderArea.postalCodes.length > 0)
      || Boolean(riderArea.districtId)
      || (Array.isArray((rider as any)?.serviceDistricts) && (rider as any).serviceDistricts.length > 0);

    const assignments: any[] = [];
    const assignedParcels = new Map<string, any>();
    const otpTargets: { parcel: any; otp: string }[] = [];

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      for (const parcelId of data.parcelIds) {
        const parcel = await Parcel.findById(parcelId).session(session).lean();
        if (!parcel) throw new NotFoundError(`Parcel ${parcelId} not found`);

        // Only hub-ready parcels may enter last-mile delivery — a cancelled,
        // delivered, returned or already-picked-up parcel must never be
        // resurrected by an assignment.
        if (!DELIVERABLE_STATUSES.includes((parcel as any).status)) {
          throw new ConflictError(
            `Parcel ${(parcel as any).trackingNumber || parcelId} cannot be assigned for delivery in its current status (${(parcel as any).status || 'unknown'})`,
          );
        }

        if (strictZone && riderHasServiceArea) {
          const geoScore = scoreRiderGeoMatch(rider, {
            city: (parcel as any).recipientCity,
            district: (parcel as any).recipientDistrict,
            districtId: (parcel as any).recipientDistrictId ? String((parcel as any).recipientDistrictId) : undefined,
            postalCode: (parcel as any).recipientPostalCode,
            division: (parcel as any).recipientDivision,
          });
          if (geoScore === 0) {
            throw new ForbiddenError(`Parcel ${(parcel as any).trackingNumber || parcelId} is outside your service area`);
          }
        }

        if (Number((parcel as any).deliveryAttempts || 0) >= maxAttempts) {
          throw new BadRequestError(
            `Parcel ${(parcel as any).trackingNumber} reached the maximum of ${maxAttempts} delivery attempts and must be returned`,
          );
        }

        const activeAssignment = await DeliveryAssignment.findOne({
          parcelId,
          status: { $in: ['ASSIGNED', 'IN_TRANSIT'] },
        }).session(session).lean();
        if (activeAssignment) {
          throw new ConflictError('This parcel already has an active delivery assignment');
        }

        const otp = generateOtp(4);
        const [doc] = await DeliveryAssignment.create([{
          parcelId,
          riderId,
          assignedBy: actor.id,
          status: 'ASSIGNED',
          otpCode: otp,
          otpExpiresAt: new Date(Date.now() + OTP_VALIDITY_MS),
          deliveryAttempts: 0,
        }], { session });

        // The recipient gets their parcel's own OTP by SMS — one code per
        // parcel, never shared between assignments. Delivery is deferred to
        // after the commit so a network call never lengthens the transaction.
        otpTargets.push({ parcel, otp });
        assignedParcels.set(String((parcel as any)._id), parcel);
        assignments.push((doc as any).toObject());
      }

      // Status-filtered handover: the parcel only flips when it is still in a
      // deliverable status, so this can never overwrite a concurrent
      // cancel / return / delivery.
      const handed = await Parcel.updateMany(
        { _id: { $in: data.parcelIds }, status: { $in: DELIVERABLE_STATUSES } },
        { $set: { status: ParcelStatus.OUT_FOR_DELIVERY, deliveryAssignedTo: riderId } },
        { session },
      );

      // One tracking event per parcel whose status actually changed (every
      // validated parcel is in a deliverable status, i.e. not yet
      // OUT_FOR_DELIVERY, so all of them changed).
      if (Number((handed as any)?.modifiedCount || 0) > 0) {
        await TrackingEvent.insertMany(assignments.map((a: any) => ({
          parcelId: a.parcelId,
          status: ParcelStatus.OUT_FOR_DELIVERY,
          note: `Assigned to rider for delivery — assignment ${String(a._id)}`,
          createdBy: actor.id,
        })), { session });
      }

      await session.commitTransaction();
    } catch (error: any) {
      await session.abortTransaction().catch(() => undefined);
      // The partial unique index on active assignments turns a concurrent
      // double-assign (racing past the pre-check above) into E11000.
      if (isMongoDuplicateKeyError(error)) {
        throw new ConflictError('This parcel already has an active delivery assignment');
      }
      throw error;
    } finally {
      session.endSession();
    }

    // Best-effort recipient OTP delivery once the handover is committed.
    for (const target of otpTargets) {
      await sendRecipientOtpSms(target.parcel, target.otp);
    }

    await auditService.record({
      action: AuditAction.DELIVERY_ASSIGNED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'delivery', resourceId: data.parcelIds.join(','),
      details: { riderId },
    });

    // Notify listeners (notification dispatcher, webhooks) that the parcels
    // are out for delivery with their new assignments.
    for (const assignment of assignments) {
      const assignedParcel: any = assignedParcels.get(String(assignment.parcelId));
      // Top-level fields keep the notification dispatcher, webhook dispatcher
      // and socket gateway working; nested objects remain for compatibility.
      const payload = {
        parcelId: assignment.parcelId,
        trackingNumber: assignedParcel?.trackingNumber,
        merchantId: assignedParcel?.merchantId,
        riderId,
        assignmentId: assignment._id,
        status: ParcelStatus.OUT_FOR_DELIVERY,
        parcel: assignedParcel ?? null,
        assignment,
      };

      eventBus.publish({
        eventName: 'parcel.out_for_delivery',
        aggregateId: assignment.parcelId,
        aggregateType: 'parcel',
        payload,
        occurredAt: new Date(),
      });

      eventBus.publish({
        eventName: 'delivery.assigned',
        aggregateId: assignment._id,
        aggregateType: 'delivery',
        payload,
        occurredAt: new Date(),
      });
    }

    return assignments.map((a: any) => ({ ...a, id: a._id }));
  }

  async startDelivery(assignmentId: string, actor: AuthUser): Promise<any> {
    const assignment = await DeliveryAssignment.findById(assignmentId).lean();
    if (!assignment) throw new NotFoundError('Assignment not found');
    await this.assertRiderOrStaff(assignment, actor);

    if ((assignment as any).status === 'IN_TRANSIT') {
      return { ...(assignment as any), id: (assignment as any)._id };
    }

    const updated = await DeliveryAssignment.findOneAndUpdate(
      { _id: assignmentId, status: 'ASSIGNED' },
      { $set: { status: 'IN_TRANSIT', startedAt: new Date() } },
      { returnDocument: 'after' },
    ).lean();
    if (!updated) throw new BadRequestError('Only an assigned delivery can be started');

    // Send a fresh OTP when the rider actually starts the trip. This covers
    // pre-scheduled reattempts whose OTP was intentionally not sent days in
    // advance.
    try {
      if ((updated as any).otpCode && (updated as any).otpVerified !== true) {
        const populated = await DeliveryAssignment.findById(assignmentId)
          .populate('parcelId', 'trackingNumber recipientPhone')
          .lean();
        await sendRecipientOtpSms((populated as any)?.parcelId, (updated as any).otpCode);
      }
    } catch (error: any) {
      logger.warn({ error: error?.message, assignmentId }, 'Failed to send delivery OTP on start');
    }

    return { ...updated, id: (updated as any)._id };
  }

  async confirmDelivery(assignmentId: string, data: { signature?: string; photo?: string; note?: string; recipientName?: string; overrideOtp?: boolean; overrideReason?: string }, actor: AuthUser): Promise<any> {
    const assignment = await DeliveryAssignment.findById(assignmentId).lean();
    if (!assignment) throw new NotFoundError('Assignment not found');
    await this.assertRiderOrStaff(assignment, actor);

    if (data.overrideOtp) {
      // Manual override is a last resort (recipient phone lost/unreachable).
      // Restricted to company admins and always requires a written reason.
      if (![UserRole.SUPER_ADMIN, UserRole.ADMIN].includes(actor.role)) {
        throw new ForbiddenError('Only an administrator may override recipient OTP verification');
      }
      if (!data.overrideReason || !String(data.overrideReason).trim()) {
        throw new BadRequestError('An override reason is required when bypassing OTP verification');
      }
    }

    return this.confirmAssignment(assignment, data, actor);
  }

  private async confirmAssignment(assignment: any, data: { signature?: string; photo?: string; note?: string; recipientName?: string; overrideOtp?: boolean; overrideReason?: string }, actor: AuthUser, location?: { latitude?: number; longitude?: number }): Promise<any> {
    // Business rule: a delivery may not be completed until the recipient's OTP
    // has been verified. The socket handler already requires the OTP; this
    // closes the HTTP `/confirm` and `scan { confirm: true }` bypass. An admin
    // override is recorded on the tracking event and in the audit log.
    const otpOverride = data.overrideOtp === true;
    if (!otpOverride && (assignment as any).otpVerified !== true) {
      throw new BadRequestError('Recipient OTP verification is required before confirming delivery');
    }

    const deliveryLocation = location && location.latitude !== undefined && location.longitude !== undefined
      ? `${location.latitude},${location.longitude}`
      : undefined;

    // Who actually received the parcel (optional). It is recorded on the
    // tracking event only — parcel.recipientName stays the addressee.
    const receivedBy = data.recipientName ? String(data.recipientName).trim() : undefined;
    const baseNote = receivedBy
      ? `${data.note || 'Delivered successfully'} — Received by ${receivedBy}`
      : (data.note || 'Delivered successfully');
    const deliveryNote = otpOverride
      ? `${baseNote} — OTP override by ${actor.id}: ${String(data.overrideReason).trim()}`
      : baseNote;

    const [photoUrl, signatureUrl] = await Promise.all([
      resolveProof(data.photo),
      resolveProof(data.signature),
    ]);

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      // Atomically claim the assignment: only the caller that moves it out of
      // ASSIGNED/IN_TRANSIT performs the delivery side effects (earnings, COD,
      // tracking). A duplicate confirm call is an idempotent no-op.
      const updated = await DeliveryAssignment.findOneAndUpdate(
        { _id: assignment._id, status: { $in: ['ASSIGNED', 'IN_TRANSIT'] } },
        {
          $set: {
            status: 'DELIVERED',
            deliveredAt: new Date(),
            signature: signatureUrl,
            deliveryPhoto: photoUrl,
            notes: data.note,
            deliveryLatitude: location?.latitude,
            deliveryLongitude: location?.longitude,
            deliveryLocation,
          },
        },
        { session, returnDocument: 'after' },
      ).lean();

      if (!updated) {
        const current = await DeliveryAssignment.findById(assignment._id).session(session).lean();
        await session.abortTransaction();
        if ((current as any)?.status === 'DELIVERED') {
          return { ...(current as any), id: (current as any)._id, idempotent: true };
        }
        throw new BadRequestError('This delivery can no longer be confirmed');
      }

      const parcelDoc = await Parcel.findById((assignment as any).parcelId)
        .select(
          'trackingNumber userId merchantId recipientUserId recipientPhone codAmount codStatus codCollection codPaymentMethod ' +
          'riderDeliveryCommission riderCodCommissionPct riderCommissionStatus',
        )
        .lean();
      const codAmount = Number((parcelDoc as any)?.codAmount || 0);
      // The rider may already have collected the cash through `/cod/collect`.
      // Never count the same liability twice: only the first collector stamps
      // the parcel and increments the rider's COD wallet.
      const codAlreadyCollected = ['COLLECTED', 'DEPOSIT_PENDING', 'DEPOSITED', 'SETTLED']
        .includes(String((parcelDoc as any)?.codStatus || ''));
      // Receiver-wallet settlement is attempted before cash collection. If it
      // succeeds, the rider has no COD cash to deposit for this parcel.
      const receiverWalletSettlement = !codAlreadyCollected && codAmount > 0
        ? await codWalletService.settleFromReceiverWallet(
            { ...(parcelDoc as any), _id: (assignment as any).parcelId },
            session,
          )
        : { settled: false };
      const collectCodNow = codAmount > 0 && !codAlreadyCollected && !receiverWalletSettlement.settled;
      const codFields = receiverWalletSettlement.settled
        ? (receiverWalletSettlement.fields || {})
        : collectCodNow
          ? { codCollection: codAmount, codCollectedAt: new Date(), codStatus: 'COLLECTED', codPaymentMethod: 'CASH' }
          : {};

      // Rider commission: the weight-bracket snapshot fixed at booking and
      // locked at hub receive pays out here — as-is, including a legitimate
      // 0. Only legacy parcels booked before the commission system (no
      // snapshot field at all) keep the old flat default.
      const codCommissionPct = Number((parcelDoc as any)?.riderCodCommissionPct || 0);
      const deliveryCommission = (parcelDoc as any)?.riderDeliveryCommission != null
        ? Number((parcelDoc as any).riderDeliveryCommission)
        : 20;
      // COD commission is owed on COD this assignment's rider is accountable
      // for: collected at the door right now (collectCodNow stamps it below)
      // or earlier via /cod/collect. The codBalance liability increment stays
      // tied to collectCodNow only — never double-counted.
      const codCollectedByThisRider = !receiverWalletSettlement.settled && codAmount > 0
        && ['COLLECTED', 'DEPOSIT_PENDING', 'DEPOSITED', 'SETTLED']
          .includes(String((parcelDoc as any)?.codStatus || ''));
      const codCommission = !receiverWalletSettlement.settled && (collectCodNow || codCollectedByThisRider) && codCommissionPct > 0
        ? round2((codAmount * codCommissionPct) / 100)
        : 0;
      const EARNING_AMOUNT = round2(deliveryCommission + codCommission);

      await Parcel.findByIdAndUpdate((assignment as any).parcelId, {
        $set: {
          status: ParcelStatus.DELIVERED,
          deliveredAt: new Date(),
          signature: signatureUrl,
          deliveryPhoto: photoUrl,
          deliveryLatitude: location?.latitude,
          deliveryLongitude: location?.longitude,
          deliveryLocation,
          // Commission paid out — the override window is closed for good.
          riderCommissionStatus: 'EARNED',
          ...codFields,
        },
      }, { session });

      await TrackingEvent.create([{
        parcelId: (assignment as any).parcelId,
        status: ParcelStatus.DELIVERED,
        location: deliveryLocation || (location?.latitude && location?.longitude ? `${location.latitude},${location.longitude}` : undefined),
        latitude: location?.latitude,
        longitude: location?.longitude,
        note: deliveryNote,
        createdBy: actor.id,
        photo: photoUrl,
      }], { session });

      const EARNING_DESCRIPTION = [
        `Delivery commission ৳${round2(deliveryCommission)}`,
        codCommission > 0 ? `+ COD ${codCommissionPct}% commission ৳${round2(codCommission)}` : null,
      ].filter(Boolean).join(' ');

      const riderId = (assignment as any).riderId;

      const earning = await RiderEarning.create([{
        riderId,
        type: 'DELIVERY_FEE',
        amount: EARNING_AMOUNT,
        parcelId: (assignment as any).parcelId,
        description: EARNING_DESCRIPTION,
        status: 'COMPLETED',
      }], { session });
      const earningId = String((earning[0] as any)._id);

      const wallet = await RiderWallet.findOneAndUpdate(
        { riderId },
        {
          $setOnInsert: { riderId },
          $inc: { balance: EARNING_AMOUNT, totalEarned: EARNING_AMOUNT },
          $set: { lastTransactionAt: new Date() },
        },
        { session, upsert: true, returnDocument: 'after' },
      ).lean();

      const walletBalanceAfter = Number((wallet as any).balance || 0);

      await RiderWalletTransaction.create([{
        walletId: (wallet as any)._id,
        type: 'EARNING',
        amount: EARNING_AMOUNT,
        balanceAfter: walletBalanceAfter,
        reference: earningId,
        description: EARNING_DESCRIPTION,
        status: 'COMPLETED',
      }], { session });

      // COD is a liability held by the rider, not earnings.
      if (collectCodNow) {
        const codWallet = await RiderWallet.findOneAndUpdate(
          { riderId },
          { $inc: { codBalance: codAmount }, $set: { lastTransactionAt: new Date() } },
          { session, upsert: true, returnDocument: 'after' },
        ).lean();
        await RiderWalletTransaction.create([{
          walletId: (codWallet as any)._id,
          type: 'COD_COLLECTED',
          amount: codAmount,
          balanceAfter: Number((codWallet as any).codBalance || 0),
          reference: String((assignment as any).parcelId),
          description: 'COD collected on delivery (liability)',
          status: 'COMPLETED',
        }], { session });
      }

      await RiderPerformance.findOneAndUpdate(
        { riderId },
        {
          $inc: { totalDeliveries: 1, successfulDeliveries: 1 },
          $setOnInsert: { periodStart: new Date(0), periodEnd: new Date() },
        },
        { session, upsert: true, setDefaultsOnInsert: true },
      );

      await session.commitTransaction();

      if (otpOverride) {
        await auditService.record({
          action: AuditAction.DELIVERY_OTP_OVERRIDDEN,
          actorId: actor.id,
          actorRole: actor.role,
          resourceType: 'delivery_assignment',
          resourceId: String((assignment as any)._id),
          details: {
            parcelId: String((assignment as any).parcelId),
            reason: String(data.overrideReason).trim(),
          },
        }).catch((error: any) => logger.error({ error: error?.message }, 'Failed to audit OTP override'));
      }

      const parcel = await Parcel.findById((assignment as any).parcelId).select('trackingNumber merchantId').lean();
      // The public tracking cache now holds a stale status — drop it.
      await invalidateTrackingCache((parcel as any)?.trackingNumber);
      eventBus.publish({
        eventName: 'parcel.delivered',
        aggregateId: (assignment as any).parcelId,
        aggregateType: 'parcel',
        payload: {
          parcelId: (assignment as any).parcelId,
          trackingNumber: (parcel as any)?.trackingNumber,
          merchantId: (parcel as any)?.merchantId,
          status: ParcelStatus.DELIVERED,
        },
        occurredAt: new Date(),
      });
      return { ...(updated as any), id: (updated as any)._id, ...(receivedBy ? { receivedBy } : {}), ...(otpOverride ? { otpOverridden: true } : {}) };
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }
  }

  async scanBarcode(
    data: { barcode: string; otp?: string; latitude?: number; longitude?: number; signature?: string; photo?: string; note?: string; recipientName?: string; confirm?: boolean },
    actor: AuthUser,
  ): Promise<any> {
    const trackingNumber = String(data.barcode || '').trim().replace(/\*/g, '');
    if (!trackingNumber) throw new BadRequestError('Barcode is required');

    const parcel = await Parcel.findOne({ trackingNumber }).lean();
    if (!parcel) throw new NotFoundError(`No parcel found for barcode ${trackingNumber}`);

    const rider = await Rider.findOne({ userId: actor.id }).lean();
    if (!rider) throw new ForbiddenError('No rider profile for this user');

    const assignment = await DeliveryAssignment.findOne({
      parcelId: (parcel as any)._id,
      riderId: (rider as any)._id,
      status: { $in: ['ASSIGNED', 'IN_TRANSIT'] },
    }).lean();
    if (!assignment) throw new ForbiddenError('This parcel is not assigned to you for delivery');

    const response: any = {
      scanValid: true,
      trackingNumber,
      parcelId: (parcel as any)._id,
      assignmentId: (assignment as any)._id,
      recipientName: (parcel as any).recipientName,
      recipientPhone: (parcel as any).recipientPhone,
      recipientAddress: (parcel as any).recipientAddress,
      recipientDistrict: (parcel as any).recipientDistrict,
      codAmount: (parcel as any).codAmount,
      weight: (parcel as any).weight,
      otpVerified: false,
    };

    if (data.latitude !== undefined && data.longitude !== undefined
      && (parcel as any).recipientLatitude && (parcel as any).recipientLongitude) {
      const distanceMeters = Math.round(
        calculateDistance(
          data.latitude, data.longitude,
          (parcel as any).recipientLatitude, (parcel as any).recipientLongitude,
        ) * 1000,
      );
      response.distanceMeters = distanceMeters;
      if (distanceMeters > GEO_FENCE_RADIUS_METERS) {
        throw new BadRequestError(`You are ${distanceMeters}m away from the delivery location`);
      }
      response.geoVerified = true;
    }

    await ScanHistory.create({
      parcelId: (parcel as any)._id,
      scanType: 'DELIVERY_SCAN',
      scannedBy: actor.id,
      location: data.latitude && data.longitude
        ? `${data.latitude},${data.longitude}`
        : undefined,
      latitude: data.latitude,
      longitude: data.longitude,
      photo: data.photo,
    });

    // Phase 1: hub scan - rider scans the parcel at the hub before leaving
    if ((assignment as any).status === 'ASSIGNED') {
      await Parcel.findByIdAndUpdate((parcel as any)._id, {
        $set: { status: ParcelStatus.OUT_FOR_DELIVERY, deliveryAssignedTo: (rider as any)._id },
      });

      await TrackingEvent.create({
        parcelId: (parcel as any)._id,
        status: ParcelStatus.OUT_FOR_DELIVERY,
        location: data.latitude && data.longitude ? `${data.latitude},${data.longitude}` : undefined,
        latitude: data.latitude,
        longitude: data.longitude,
        photo: data.photo,
        note: 'Parcel scanned at hub. Out for delivery.',
        createdBy: actor.id,
      });

      await DeliveryAssignment.findByIdAndUpdate((assignment as any)._id, {
        $set: { status: 'IN_TRANSIT', startedAt: new Date() },
      });

      // The hub scan replaces `startDelivery` for most riders, so the fresh
      // OTP SMS must be sent here too — especially for scheduled reattempts
      // whose code was deliberately not sent days in advance.
      try {
        if ((assignment as any).otpCode && (assignment as any).otpVerified !== true) {
          await sendRecipientOtpSms(parcel as any, (assignment as any).otpCode);
        }
      } catch (error: any) {
        logger.warn({ error: error?.message, parcelId: String((parcel as any)._id) }, 'Failed to send delivery OTP on hub scan');
      }

      return { ...response, phase: 'out_for_delivery', delivered: false, message: 'Parcel scanned at hub. Out for delivery.' };
    }

    // Phase 2: doorstep scan - rider scans the parcel at the customer's door
    if (data.otp) {
      if ((assignment as any).otpExpiresAt && new Date((assignment as any).otpExpiresAt).getTime() < Date.now()) {
        throw new BadRequestError('OTP has expired. Request a new code.');
      }
      if (Number((assignment as any).otpAttempts || 0) >= 5) {
        throw new BadRequestError('Too many OTP attempts. Request a new code.');
      }
      if ((assignment as any).otpCode !== data.otp) {
        await DeliveryAssignment.findByIdAndUpdate((assignment as any)._id, { $inc: { otpAttempts: 1 } });
        throw new BadRequestError('Invalid OTP');
      }
      response.otpVerified = true;
      (assignment as any).otpVerified = true;
      await DeliveryAssignment.findByIdAndUpdate((assignment as any)._id, { $set: { otpVerified: true, otpAttempts: 0 } });
    }

    if (!data.otp && !data.confirm) {
      response.phase = 'delivery_ready';
      response.delivered = false;
      response.message = 'Barcode matched. Add the delivery photo and confirm.';
      return response;
    }

    response.otpVerified = response.otpVerified || false;
    const confirmed = await this.confirmAssignment(assignment, data, actor, { latitude: data.latitude, longitude: data.longitude });
    response.delivered = true;
    response.phase = 'delivered';
    response.deliveryLocation = data.latitude && data.longitude ? `${data.latitude},${data.longitude}` : undefined;
    response.message = 'Delivery confirmed';
    return { ...response, ...confirmed };
  }

  async failDelivery(assignmentId: string, data: { reason: string; note?: string; location?: string; latitude?: number; longitude?: number }, actor: AuthUser): Promise<any> {
    const existingAssignment = await DeliveryAssignment.findById(assignmentId).lean();
    if (!existingAssignment) throw new NotFoundError('Assignment not found');
    await this.assertRiderOrStaff(existingAssignment, actor);

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      // Claim the assignment so a failure cannot be recorded twice.
      const assignment = await DeliveryAssignment.findOneAndUpdate(
        { _id: assignmentId, status: { $in: ['ASSIGNED', 'IN_TRANSIT'] } },
        {
          $set: { status: 'FAILED', failReason: data.reason, notes: data.note || data.reason },
          $inc: { deliveryAttempts: 1 },
        },
        { session, new: true },
      ).lean();
      if (!assignment) {
        throw new BadRequestError('Only an active delivery can be marked as failed');
      }

      // Attempts are tracked on the parcel so the count survives re-assignment
      // (a new assignment record starts with its own zero counter).
      const failedParcel = await Parcel.findByIdAndUpdate(
        (assignment as any).parcelId,
        { $set: { deliveryAssignedTo: null }, $inc: { deliveryAttempts: 1 } },
        { session, new: true },
      ).lean();
      if (!failedParcel) throw new NotFoundError('Parcel not found');

      const attempts = Number((failedParcel as any).deliveryAttempts || 1);
      const maxAttempts = await getMaxDeliveryAttempts();
      const exhausted = attempts >= maxAttempts;
      const autoReturnEnabled = exhausted && await isAutomationEnabled('automation.autoReturnAfterMaxAttempts');
      const note = data.note ? `${data.reason} - ${data.note}` : data.reason;
      let autoReturnRequest: any = null;

      if (autoReturnEnabled) {
        // Close the failed-delivery loop: queue the parcel for return instead of
        // letting it sit in FAILED_DELIVERY forever.
        await Parcel.findByIdAndUpdate((failedParcel as any)._id, {
          $set: { status: ParcelStatus.RETURN_REQUESTED },
        }, { session });

        if ((failedParcel as any).merchantId) {
          const existingReturn = await ReturnRequest.findOne({
            parcelId: (failedParcel as any)._id,
          }).session(session).lean();
          if (!existingReturn) {
            const returnCharge = Number(await getAutomationNumber('automation.returnChargeAmount')) || 0;
            const [createdReturn] = await ReturnRequest.create([{
              parcelId: (failedParcel as any)._id,
              merchantId: (failedParcel as any).merchantId,
              reason: 'MAX_DELIVERY_ATTEMPTS',
              description: `Automatic return after ${attempts} failed delivery attempts: ${note}`,
              requestedBy: actor.id,
              status: 'PENDING',
              previousStatus: ParcelStatus.FAILED_DELIVERY,
              ...(returnCharge > 0 ? { returnCharge } : {}),
            }], { session });
            autoReturnRequest = (createdReturn as any)?.toObject?.() ?? null;
          }
        }

        await TrackingEvent.create([{
          parcelId: (assignment as any).parcelId,
          status: ParcelStatus.RETURN_REQUESTED,
          location: data.location || undefined,
          latitude: data.latitude,
          longitude: data.longitude,
          note: `${note} (attempt ${attempts}/${maxAttempts} - return requested)`,
          createdBy: actor.id,
        }], { session });
      } else {
        // Not exhausted, or exhausted with auto-return disabled: the parcel
        // stays in FAILED_DELIVERY (return can be requested manually).
        await Parcel.findByIdAndUpdate((failedParcel as any)._id, {
          $set: { status: ParcelStatus.FAILED_DELIVERY },
        }, { session });

        await TrackingEvent.create([{
          parcelId: (assignment as any).parcelId,
          status: ParcelStatus.FAILED_DELIVERY,
          location: data.location || undefined,
          latitude: data.latitude,
          longitude: data.longitude,
          note: `${note} (attempt ${attempts}/${maxAttempts}${exhausted ? ' - return pending manual action' : ''})`,
          createdBy: actor.id,
        }], { session });
      }

      await RiderPerformance.findOneAndUpdate(
        { riderId: (assignment as any).riderId },
        {
          $inc: { failedDeliveries: 1 },
          $setOnInsert: { periodStart: new Date(0), periodEnd: new Date() },
        },
        { session, upsert: true, setDefaultsOnInsert: true },
      );

      await session.commitTransaction();

      const failedParcelFull = await Parcel.findById((assignment as any).parcelId).lean();
      await invalidateTrackingCache((failedParcelFull as any)?.trackingNumber);

      // Notify listeners about the failed attempt.
      eventBus.publish({
        eventName: 'parcel.failed_delivery',
        aggregateId: (assignment as any).parcelId,
        aggregateType: 'parcel',
        payload: {
          parcelId: (assignment as any).parcelId,
          trackingNumber: (failedParcelFull as any)?.trackingNumber,
          merchantId: (failedParcelFull as any)?.merchantId,
          riderId: (assignment as any).riderId,
          assignmentId: (assignment as any)._id,
          status: ParcelStatus.FAILED_DELIVERY,
          failReason: data.reason,
          attempts,
          parcel: failedParcelFull ?? failedParcel,
          assignment,
        },
        occurredAt: new Date(),
      });

      // Non-final failure: automatically schedule the next reattempt.
      if (!exhausted && await isAutomationEnabled('automation.autoReattemptFailedDeliveries')) {
        await scheduleAutoReattempt(String((assignment as any).parcelId));
      }

      if (autoReturnRequest) {
        eventBus.publish({
          eventName: 'return.created',
          aggregateId: String(autoReturnRequest._id),
          aggregateType: 'return',
          payload: { return: { ...autoReturnRequest, id: autoReturnRequest._id } },
          occurredAt: new Date(),
        });
      }

      return {
        ...assignment,
        id: (assignment as any)._id,
        deliveryAttempts: attempts,
        maxAttempts,
        returnRequested: autoReturnEnabled,
        parcelStatus: autoReturnEnabled ? ParcelStatus.RETURN_REQUESTED : ParcelStatus.FAILED_DELIVERY,
      };
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }
  }

  async getAvailableDeliveries(riderUserId: string, query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const rider = await Rider.findOne({ userId: riderUserId }).lean();
    if (!rider) {
      return {
        data: [],
        meta: { total: 0, page, limit, totalPages: 0, hasNext: false, hasPrev: false },
      };
    }

    // Only parcels that are ready for last-mile delivery and have no active assignment.
    const activeParcelIds = await DeliveryAssignment.distinct('parcelId', {
      status: { $in: ['ASSIGNED', 'IN_TRANSIT'] },
    });
    const filter: Record<string, any> = {
      // SORTED parcels are as deliverable as arrived-hub ones — the pool must
      // not hide them once the sorting desk is done.
      status: { $in: [ParcelStatus.ARRIVED_DESTINATION_HUB, ParcelStatus.SORTED, ParcelStatus.FAILED_DELIVERY] },
      deliveryAssignedTo: null,
      _id: { $nin: activeParcelIds },
    };

    // Zone-aware pool: when the rider has a service area configured (zipcode
    // list / district / service districts), only parcels inside that area are
    // offered unless the rider explicitly asks for everything (?all=true).
    // Riders without any service area see the full pool (legacy behaviour).
    if (query.all !== 'true') {
      const areaClauses = buildRiderServiceAreaFilter(rider);
      if (areaClauses) filter.$and = [{ $or: areaClauses }];
    }

    if (query.search) {
      const term = String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { trackingNumber: { $regex: term, $options: 'i' } },
        { recipientPhone: { $regex: term } },
        { recipientName: { $regex: term, $options: 'i' } },
        { recipientDistrict: { $regex: term, $options: 'i' } },
      ];
    }

    const [data, total] = await Promise.all([
      Parcel.find(filter)
        .select('trackingNumber recipientName recipientPhone recipientAddress recipientDistrict recipientCity recipientArea weight codAmount status priority merchantId createdAt')
        .sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Parcel.countDocuments(filter),
    ]);

    return {
      data: data.map((p: any) => ({ ...p, id: p._id, deliveryAssignedTo: undefined })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  /**
   * Detail for a single available (unassigned) delivery. The generic
   * GET /parcels/:id is deliberately restricted to parcels assigned to the
   * rider, so the rider app needs this scoped endpoint to open a parcel it is
   * about to claim. Only the fields the delivery screen needs are exposed.
   */
  async getAvailableDeliveryById(riderUserId: string, parcelId: string) {
    const rider = await Rider.findOne({ userId: riderUserId }).lean();
    if (!rider) throw new NotFoundError('Rider profile not found for this account');

    const parcel = await Parcel.findOne({
      _id: parcelId,
      status: { $in: [ParcelStatus.ARRIVED_DESTINATION_HUB, ParcelStatus.SORTED, ParcelStatus.FAILED_DELIVERY] },
    })
      .select(
        'trackingNumber recipientName recipientPhone recipientAddress recipientDistrict recipientCity ' +
        'recipientArea weight codAmount status priority merchantId createdAt senderName senderAddress ' +
        'deliveryAssignedTo currentHubId deliveryAttempts',
      )
      .lean();
    if (!parcel) throw new NotFoundError('Delivery is no longer available');

    const activeAssignment = await DeliveryAssignment.findOne({
      parcelId,
      status: { $in: ['ASSIGNED', 'IN_TRANSIT'] },
    }).select('_id riderId status').lean();

    const activeRiderId = (parcel as any).deliveryAssignedTo ?? (activeAssignment as any)?.riderId ?? null;

    return {
      ...(parcel as any),
      id: (parcel as any)._id,
      // Keep the stale-link case truthful so the UI can say "assigned to
      // another rider" instead of pretending the parcel is claimable.
      deliveryAssignedTo: activeRiderId ? String(activeRiderId) : null,
      activeAssignmentId: (activeAssignment as any)?._id ?? null,
      assignedToMe: activeAssignment
        ? String((activeAssignment as any).riderId) === String((rider as any)._id)
        : false,
    };
  }

  async getRiderDeliveries(riderUserId: string, query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const rider = await Rider.findOne({ userId: riderUserId }).lean();
    if (!rider) {
      return {
        data: [],
        meta: { total: 0, page, limit, totalPages: 0, hasNext: false, hasPrev: false },
      };
    }
    const filter: Record<string, any> = { riderId: (rider as any)._id };
    if (query.status) filter.status = query.status;

    const [data, total] = await Promise.all([
      DeliveryAssignment.find(filter)
        .populate('parcelId', 'trackingNumber recipientName recipientPhone recipientAddress recipientDistrict weight codAmount status')
        .skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      DeliveryAssignment.countDocuments(filter),
    ]);

    return {
      data: data.map((d: any) => {
        // The delivery OTP belongs to the recipient (sent to their phone) —
        // the claiming rider must never read it out of the app.
        const { otpCode, ...rest } = d;
        return { ...rest, id: d._id, parcel: d.parcelId ? { ...d.parcelId, id: (d.parcelId as any)._id } : null };
      }),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async listByHub(hubId: string, query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    if (!hubId) throw new BadRequestError('hubId is required');

    const riders = await Rider.find({ hubId }).select('_id').lean();
    const riderIds = riders.map((r: any) => String(r._id));
    const filter: Record<string, any> = { riderId: { $in: riderIds } };

    // A rider filter must stay inside this hub; never let a hub query another
    // hub's assignments by guessing a rider id.
    if (query.riderId) {
      if (!riderIds.includes(String(query.riderId))) {
        return {
          data: [],
          meta: { total: 0, page, limit, totalPages: 0, hasNext: false, hasPrev: page > 1 },
        };
      }
      filter.riderId = query.riderId;
    }

    if (query.status) {
      const statuses = String(query.status).split(',').map((s) => s.trim()).filter(Boolean);
      filter.status = statuses.length > 1 ? { $in: statuses } : statuses[0];
    }

    if (query.fromDate || query.toDate) {
      filter.createdAt = {};
      if (query.fromDate) filter.createdAt.$gte = new Date(String(query.fromDate));
      if (query.toDate) filter.createdAt.$lte = new Date(String(query.toDate));
    }

    // Tracking number / recipient search runs on the parcel first, then the
    // assignment filter is narrowed to those parcel ids.
    if (query.search) {
      const term = escapeRegex(String(query.search));
      const parcels = await Parcel.find({
        $or: [
          { trackingNumber: { $regex: term, $options: 'i' } },
          { recipientName: { $regex: term, $options: 'i' } },
          { recipientPhone: { $regex: term, $options: 'i' } },
        ],
      })
        .select('_id')
        .limit(2000)
        .lean();
      if (parcels.length === 0) {
        return {
          data: [],
          meta: { total: 0, page, limit, totalPages: 0, hasNext: false, hasPrev: page > 1 },
        };
      }
      filter.parcelId = { $in: parcels.map((p: any) => p._id) };
    }

    const [data, total] = await Promise.all([
      DeliveryAssignment.find(filter)
        .populate('parcelId', 'trackingNumber recipientName recipientPhone recipientAddress recipientDistrict weight codAmount status')
        .populate('riderId', 'phone status')
        .skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      DeliveryAssignment.countDocuments(filter),
    ]);

    return {
      data: data.map((d: any) => {
        // Never expose the recipient's live OTP to hub staff; they can only
        // verify it with the recipient. OTP status is enough for the UI.
        const { otpCode: _otpCode, ...safe } = d;
        return {
          ...safe,
          id: d._id,
          parcel: d.parcelId ? { ...d.parcelId, id: (d.parcelId as any)._id } : null,
          rider: d.riderId ? { id: (d.riderId as any)._id, phone: (d.riderId as any).phone, status: (d.riderId as any).status } : null,
        };
      }),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  /** Today's delivery workload for a hub (used by the hub deliveries board). */
  async statsByHub(hubId: string) {
    if (!hubId) throw new BadRequestError('hubId is required');
    const riders = await Rider.find({ hubId }).select('_id').lean();
    const riderIds = riders.map((r: any) => r._id);
    const riderFilter = { riderId: { $in: riderIds } };

    const date = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Dhaka',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const start = new Date(`${date}T00:00:00+06:00`);

    const [assigned, inTransit, deliveredToday, failedToday, total] = await Promise.all([
      DeliveryAssignment.countDocuments({ ...riderFilter, status: 'ASSIGNED' }),
      DeliveryAssignment.countDocuments({ ...riderFilter, status: 'IN_TRANSIT' }),
      DeliveryAssignment.countDocuments({ ...riderFilter, status: 'DELIVERED', deliveredAt: { $gte: start } }),
      DeliveryAssignment.countDocuments({ ...riderFilter, status: 'FAILED', updatedAt: { $gte: start } }),
      DeliveryAssignment.countDocuments(riderFilter),
    ]);

    return {
      assigned,
      inTransit,
      active: assigned + inTransit,
      deliveredToday,
      failedToday,
      total,
      date,
    };
  }

  async getById(id: string, actor?: AuthUser): Promise<any> {
    const doc = await DeliveryAssignment.findById(id)
      .populate('parcelId', 'trackingNumber merchantId storeId recipientName recipientPhone recipientAddress recipientDistrict recipientCity recipientArea recipientLatitude recipientLongitude senderAddress senderLatitude senderLongitude weight codAmount cashCollection deliveryCharge codCharge insuranceCharge status paymentStatus deliveryPhoto signature deliveryLocation deliveryLatitude deliveryLongitude receivedBy deliveredAt')
      .populate('riderId', 'phone status hubId currentLatitude currentLongitude lastLocationUpdate')
      .lean();
    if (!doc) throw new NotFoundError('Delivery assignment not found');
    if (actor) await this.assertRiderOrStaff(doc, actor);

    const assignment: any = { ...doc, id: (doc as any)._id };
    if (doc.parcelId) {
      assignment.parcel = { ...(doc.parcelId as any), id: (doc.parcelId as any)._id };
      delete assignment.parcelId;
    }
    if (doc.riderId) {
      assignment.rider = { ...(doc.riderId as any), id: (doc.riderId as any)._id };
      delete assignment.riderId;
    }

    const events = await TrackingEvent.find({ parcelId: assignment.parcel?.id })
      .sort({ createdAt: 1 })
      .select('status location description note createdAt')
      .lean();
    assignment.events = events.map((event: any) => ({
      ...event,
      id: event._id,
      label: String(event.status ?? '').replace(/_/g, ' '),
      description: event.description || event.note || null,
    }));

    const riderLat = Number(assignment.rider?.currentLatitude);
    const riderLng = Number(assignment.rider?.currentLongitude);
    assignment.riderLocation =
      Number.isFinite(riderLat) && Number.isFinite(riderLng) && (riderLat !== 0 || riderLng !== 0)
        ? {
            latitude: riderLat,
            longitude: riderLng,
            updatedAt: assignment.rider?.lastLocationUpdate ?? null,
          }
        : null;

    const proofLat = Number(assignment.deliveryLatitude ?? assignment.parcel?.deliveryLatitude);
    const proofLng = Number(assignment.deliveryLongitude ?? assignment.parcel?.deliveryLongitude);
    assignment.deliveryProof =
      assignment.status === 'DELIVERED'
        ? {
            photo: assignment.deliveryPhoto || assignment.parcel?.deliveryPhoto || null,
            signature: assignment.signature || assignment.parcel?.signature || null,
            location: assignment.deliveryLocation || assignment.parcel?.deliveryLocation || null,
            latitude: Number.isFinite(proofLat) && proofLat !== 0 ? proofLat : null,
            longitude: Number.isFinite(proofLng) && proofLng !== 0 ? proofLng : null,
            deliveredAt: assignment.deliveredAt || assignment.parcel?.deliveredAt || null,
            receivedBy: assignment.parcel?.receivedBy || null,
            verified: Boolean(assignment.otpVerified),
          }
        : null;

    // Only operations staff may read the recipient OTP (e.g. print a slip).
    // Riders and merchants get the assignment without the code.
    const staffCanSeeOtp = [UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT]
      .includes(actor?.role as UserRole);
    if (!staffCanSeeOtp) delete assignment.otpCode;
    return assignment;
  }

  async verifyOtp(assignmentId: string, data: { otp: string }, actor: AuthUser) {
    const assignment = await DeliveryAssignment.findById(assignmentId).lean();
    if (!assignment) throw new NotFoundError('Assignment not found');
    await this.assertRiderOrStaff(assignment, actor);

    if ((assignment as any).otpVerified) return { verified: true, idempotent: true };

    if ((assignment as any).otpExpiresAt && new Date((assignment as any).otpExpiresAt).getTime() < Date.now()) {
      throw new BadRequestError('OTP has expired. Request a new code.');
    }
    if (Number((assignment as any).otpAttempts || 0) >= 5) {
      throw new BadRequestError('Too many OTP attempts. Request a new code.');
    }
    if ((assignment as any).otpCode !== data.otp) {
      await DeliveryAssignment.findByIdAndUpdate(assignmentId, { $inc: { otpAttempts: 1 } });
      throw new BadRequestError('Invalid OTP');
    }

    await DeliveryAssignment.findByIdAndUpdate(assignmentId, { $set: { otpVerified: true, otpAttempts: 0 } });

    return { verified: true };
  }

  /**
   * Issue a fresh OTP for an active assignment (staff or the assigned rider,
   * e.g. the recipient lost the SMS or the code expired mid-shift). The new
   * code is only re-delivered to the recipient's phone — it is never returned
   * in the response.
   */
  async regenerateOtp(assignmentId: string, actor: AuthUser) {
    const assignment = await DeliveryAssignment.findById(assignmentId)
      .populate('parcelId', 'trackingNumber recipientPhone')
      .lean();
    if (!assignment) throw new NotFoundError('Assignment not found');
    await this.assertRiderOrStaff(assignment, actor);

    if ((assignment as any).status === 'DELIVERED') {
      throw new BadRequestError('This delivery is already completed');
    }

    const otp = generateOtp(4);
    await DeliveryAssignment.findByIdAndUpdate(assignmentId, {
      $set: {
        otpCode: otp,
        otpExpiresAt: new Date(Date.now() + OTP_VALIDITY_MS),
        otpVerified: false,
        otpAttempts: 0,
      },
    });

    await sendRecipientOtpSms((assignment as any).parcelId, otp);
    await auditService.record({
      action: AuditAction.DELIVERY_ASSIGNED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'delivery', resourceId: assignmentId,
      details: { otpRegenerated: true },
    });

    return { regenerated: true, expiresAt: new Date(Date.now() + OTP_VALIDITY_MS).toISOString() };
  }

  async scheduleRedelivery(assignmentId: string, data: { scheduledDate: string; timeSlot?: string }, actor: AuthUser) {
    const existing = await DeliveryAssignment.findById(assignmentId).lean();
    if (!existing) throw new NotFoundError('Assignment not found');
    await this.assertRiderOrStaff(existing, actor);

    // Only a failed attempt can be rescheduled. Without this guard a delivered
    // or cancelled assignment could be pushed back into OUT_FOR_DELIVERY.
    if ((existing as any).status !== 'FAILED') {
      throw new BadRequestError('Only a failed delivery can be rescheduled');
    }

    const when = new Date(data.scheduledDate);
    if (Number.isNaN(when.getTime())) throw new BadRequestError('scheduledDate is required');

    const parcel = await Parcel.findById((existing as any).parcelId).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');
    const maxAttempts = await getMaxDeliveryAttempts();
    if (Number((parcel as any).deliveryAttempts || 0) >= maxAttempts) {
      throw new BadRequestError(
        `Parcel reached the maximum of ${maxAttempts} delivery attempts and must be returned`,
      );
    }

    await Parcel.findByIdAndUpdate((existing as any).parcelId, {
      $set: { status: ParcelStatus.OUT_FOR_DELIVERY, expectedDelivery: when },
    });

    const otp = generateOtp(4);
    await DeliveryAssignment.findByIdAndUpdate(assignmentId, {
      $set: {
        status: 'ASSIGNED',
        otpCode: otp,
        // Keep the code valid through the scheduled delivery window. The SMS is
        // only sent now when the retry is imminent; otherwise `startDelivery`
        // sends it when the rider begins the trip.
        otpExpiresAt: new Date(when.getTime() + OTP_VALIDITY_MS),
        otpVerified: false,
        otpAttempts: 0,
      },
    });

    if (when.getTime() <= Date.now() + 3_600_000) {
      const refreshed = await DeliveryAssignment.findById(assignmentId)
        .populate('parcelId', 'trackingNumber recipientPhone')
        .lean();
      await sendRecipientOtpSms((refreshed as any)?.parcelId, otp);
    }

    return { rescheduled: true, newDate: when.toISOString() };
  }

  /** Rider accepts a delivery assignment (stamps acceptedAt). */
  async acceptDelivery(assignmentId: string, actor: AuthUser): Promise<any> {
    const assignment = await DeliveryAssignment.findById(assignmentId).lean();
    if (!assignment) throw new NotFoundError('Assignment not found');
    await this.assertRiderOrStaff(assignment, actor);

    if ((assignment as any).status !== 'ASSIGNED') {
      throw new BadRequestError('Only an assigned delivery can be accepted');
    }
    if ((assignment as any).acceptedAt) {
      return { ...(assignment as any), id: (assignment as any)._id, idempotent: true };
    }

    const updated = await DeliveryAssignment.findOneAndUpdate(
      { _id: assignmentId, status: 'ASSIGNED' },
      { $set: { acceptedAt: new Date() } },
      { returnDocument: 'after' },
    ).lean();
    if (!updated) throw new BadRequestError('This delivery can no longer be accepted');

    await auditService.record({
      action: AuditAction.DELIVERY_ASSIGNED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'delivery', resourceId: assignmentId,
      details: { accepted: true, riderId: (assignment as any).riderId },
    });

    eventBus.publish({
      eventName: 'delivery.accepted',
      aggregateId: assignmentId,
      aggregateType: 'delivery',
      payload: { parcelId: (assignment as any).parcelId, riderId: (assignment as any).riderId },
      occurredAt: new Date(),
    });

    return { ...(updated as any), id: (updated as any)._id };
  }

  /**
   * Rider rejects a delivery assignment: rejection is recorded on the
   * assignment, the parcel is reset to ARRIVED_DESTINATION_HUB so it can be
   * re-assigned, and (when enabled) the best other rider is tried immediately
   * up to the configured reassign limit. The old riderId stays on the
   * rejected assignment row (the schema requires it) — its REJECTED status
   * makes it inactive and it feeds the exclusion list for reassignment.
   */
  async rejectDelivery(assignmentId: string, data: { reason: string }, actor: AuthUser): Promise<any> {
    if (!data?.reason || !String(data.reason).trim()) {
      throw new BadRequestError('A rejection reason is required');
    }

    const assignment = await DeliveryAssignment.findById(assignmentId).lean();
    if (!assignment) throw new NotFoundError('Assignment not found');
    await this.assertRiderOrStaff(assignment, actor);

    const updated = await DeliveryAssignment.findOneAndUpdate(
      { _id: assignmentId, status: { $in: ['ASSIGNED', 'IN_TRANSIT'] } },
      {
        $set: {
          status: 'REJECTED',
          rejectedAt: new Date(),
          rejectedReason: String(data.reason),
          notes: String(data.reason),
        },
      },
      { returnDocument: 'after' },
    ).lean();
    if (!updated) throw new BadRequestError('This delivery can no longer be rejected');

    // The parcel goes back to the hub queue for re-assignment.
    await Parcel.findByIdAndUpdate((assignment as any).parcelId, {
      $set: { status: ParcelStatus.ARRIVED_DESTINATION_HUB, deliveryAssignedTo: null },
    });

    // The queue reset is a public status change: record it on the timeline
    // and drop the stale public tracking cache entry.
    await TrackingEvent.create([{
      parcelId: (assignment as any).parcelId,
      status: ParcelStatus.ARRIVED_DESTINATION_HUB,
      note: 'Rider did not accept; returned to hub queue',
      createdBy: actor.id,
    }]);
    const rejectedParcel = await Parcel.findById((assignment as any).parcelId).select('trackingNumber').lean();
    await invalidateTrackingCache((rejectedParcel as any)?.trackingNumber);

    await auditService.record({
      action: AuditAction.DELIVERY_ASSIGNED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'delivery', resourceId: assignmentId,
      details: { rejected: true, riderId: (assignment as any).riderId, reason: data.reason },
    });

    eventBus.publish({
      eventName: 'delivery.rejected',
      aggregateId: assignmentId,
      aggregateType: 'delivery',
      payload: {
        parcelId: (assignment as any).parcelId,
        riderId: (assignment as any).riderId,
        reason: data.reason,
      },
      occurredAt: new Date(),
    });

    // Automation: immediately try another rider, bounded by the reassign limit.
    let reassignedTo: string | null = null;
    if (await isAutomationEnabled('automation.autoAssignDeliveryRiders')) {
      const maxRetries = await getAutomationNumber('automation.deliveryAutoAssignMaxRetries');
      const rejectedCount = await DeliveryAssignment.countDocuments({
        parcelId: (assignment as any).parcelId,
        status: 'REJECTED',
      });
      if (maxRetries > 0 && rejectedCount >= maxRetries) {
        eventBus.publish({
          eventName: 'delivery.unassignable',
          aggregateId: (assignment as any).parcelId,
          aggregateType: 'parcel',
          payload: { reason: 'Max rider rejections reached', rejectedCount },
          occurredAt: new Date(),
        });
      } else {
        try {
          const result = await this.autoAssignDelivery({
            parcelId: String((assignment as any).parcelId),
            excludeRiderIds: [String((assignment as any).riderId)],
          }, actor);
          reassignedTo = result ? String((result.rider as any)._id) : null;
        } catch {
          // Manual fallback: the parcel stays in the hub queue.
        }
      }
    }

    return { ...(updated as any), id: (updated as any)._id, reassignedTo };
  }

  /**
   * Reassign an active delivery to another rider (or to the best available
   * rider when riderId is omitted). The old assignment is closed and a fresh
   * assignment (with a new recipient OTP) is created for the new rider.
   */
  async reassignDelivery(data: { assignmentId: string; riderId?: string }, actor: AuthUser): Promise<any> {
    const assignment = await DeliveryAssignment.findById(data.assignmentId).lean();
    if (!assignment) throw new NotFoundError('Assignment not found');
    await this.assertRiderOrStaff(assignment, actor);
    if (!['ASSIGNED', 'IN_TRANSIT'].includes(String((assignment as any).status))) {
      throw new BadRequestError('Only an active delivery assignment can be reassigned');
    }

    const parcel = await Parcel.findById((assignment as any).parcelId).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');
    const maxAttempts = await getMaxDeliveryAttempts();
    if (Number((parcel as any).deliveryAttempts || 0) >= maxAttempts) {
      throw new ConflictError(
        `Parcel ${(parcel as any).trackingNumber} reached the maximum of ${maxAttempts} delivery attempts and must be returned`,
      );
    }

    const oldRiderId = String((assignment as any).riderId);
    let newRiderId = data.riderId ? String(data.riderId) : null;

    // Hub actors can only reassign to riders of their own hub.
    const isHubActor = [UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role);
    if (isHubActor && actor.hubId) {
      const parcelHubOk = String((parcel as any).currentHubId) === String(actor.hubId);
      if (!parcelHubOk) throw new ForbiddenError('This parcel is not held at your hub');
    }

    if (newRiderId) {
      if (newRiderId === oldRiderId) {
        throw new BadRequestError('This delivery is already assigned to that rider');
      }
      const rider = await Rider.findById(newRiderId).lean();
      if (!rider) throw new NotFoundError('Rider not found');
      if (isHubActor && actor.hubId && String((rider as any).hubId) !== String(actor.hubId)) {
        throw new ForbiddenError('This rider does not belong to your hub');
      }
      await assertRiderCanTakeDelivery(rider, 'DELIVERY');
    } else {
      const rider = await pickBestRider({
        hubId: (parcel as any).currentHubId ? String((parcel as any).currentHubId) : undefined,
        city: (parcel as any).recipientCity,
        district: (parcel as any).recipientDistrict,
        districtId: (parcel as any).recipientDistrictId ? String((parcel as any).recipientDistrictId) : undefined,
        division: (parcel as any).recipientDivision,
        postalCode: (parcel as any).recipientPostalCode,
        excludeRiderIds: [oldRiderId],
        taskType: 'DELIVERY',
      });
      if (!rider) throw new ConflictError('No available rider found for reassignment');
      newRiderId = String((rider as any)._id);
    }

    // Close the old assignment and open a fresh one for the new rider —
    // atomically. The claim on the old row guarantees the reassignment is
    // mutually exclusive with a concurrent confirm / reject / reassign, so
    // two active assignments for the same parcel can never exist.
    const otp = generateOtp(4);
    const session = await mongoose.startSession();
    let created: any = null;
    try {
      session.startTransaction();

      const claimedOld = await DeliveryAssignment.findOneAndUpdate(
        { _id: (assignment as any)._id, status: { $in: ['ASSIGNED', 'IN_TRANSIT'] } },
        {
          $set: {
            status: 'REJECTED',
            rejectedAt: new Date(),
            rejectedReason: `Reassigned to rider ${newRiderId}`,
            notes: 'Reassigned to another rider',
          },
        },
        { session },
      ).lean();
      if (!claimedOld) throw new ConflictError('This delivery can no longer be reassigned');

      [created] = await DeliveryAssignment.create([{
        parcelId: (assignment as any).parcelId,
        riderId: newRiderId,
        assignedBy: actor.id,
        status: 'ASSIGNED',
        otpCode: otp,
        otpExpiresAt: new Date(Date.now() + OTP_VALIDITY_MS),
        deliveryAttempts: 0,
      }], { session });

      await Parcel.findByIdAndUpdate((assignment as any).parcelId, {
        $set: { status: ParcelStatus.OUT_FOR_DELIVERY, deliveryAssignedTo: newRiderId },
      }, { session });

      await session.commitTransaction();
    } catch (error: any) {
      await session.abortTransaction().catch(() => undefined);
      if (isMongoDuplicateKeyError(error)) {
        throw new ConflictError('This parcel already has an active delivery assignment');
      }
      throw error;
    } finally {
      session.endSession();
    }

    await sendRecipientOtpSms(parcel, otp);

    await auditService.record({
      action: AuditAction.DELIVERY_ASSIGNED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'delivery', resourceId: String((created as any)._id),
      details: { reassigned: true, fromRiderId: oldRiderId, toRiderId: newRiderId },
    });

    eventBus.publish({
      eventName: 'delivery.reassigned',
      aggregateId: (assignment as any).parcelId,
      aggregateType: 'parcel',
      payload: {
        parcelId: (assignment as any).parcelId,
        fromRiderId: oldRiderId,
        toRiderId: newRiderId,
        assignmentId: (created as any)._id,
      },
      occurredAt: new Date(),
    });

    return { ...(created as any).toObject(), id: (created as any)._id, previousRiderId: oldRiderId };
  }

  /**
   * Auto-assign the best available rider to one parcel (hub/district aware).
   * Riders that previously rejected the parcel are excluded. Reuses assign()
   * internals so OTP / SMS / audit / events stay consistent. Returns
   * { rider, assignment } or null when nothing can be assigned.
   */
  async autoAssignDelivery(
    data: { parcelId: string; hubId?: string; excludeRiderIds?: string[] },
    actor?: AuthUser,
  ): Promise<{ rider: any; assignment: any } | null> {
    const parcel = await Parcel.findById(data.parcelId).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');

    const maxAttempts = await getMaxDeliveryAttempts();
    if (Number((parcel as any).deliveryAttempts || 0) >= maxAttempts) {
      throw new ConflictError(
        `Parcel ${(parcel as any).trackingNumber} reached the maximum of ${maxAttempts} delivery attempts and must be returned`,
      );
    }

    const activeAssignment = await DeliveryAssignment.findOne({
      parcelId: data.parcelId,
      status: { $in: ['ASSIGNED', 'IN_TRANSIT'] },
    }).lean();
    if (activeAssignment) return null; // already assigned — idempotent no-op

    const rejectedRiders = await DeliveryAssignment.distinct('riderId', {
      parcelId: data.parcelId,
      status: 'REJECTED',
    });
    const exclude = [
      ...(data.excludeRiderIds ?? []).map(String),
      ...((rejectedRiders as any[]) || []).map(String),
    ];

    const rider = await pickBestRider({
      hubId: data.hubId
        ? String(data.hubId)
        : ((parcel as any).currentHubId ? String((parcel as any).currentHubId) : undefined),
      city: (parcel as any).recipientCity,
      district: (parcel as any).recipientDistrict,
      districtId: (parcel as any).recipientDistrictId ? String((parcel as any).recipientDistrictId) : undefined,
      division: (parcel as any).recipientDivision,
      postalCode: (parcel as any).recipientPostalCode,
      excludeRiderIds: exclude,
      taskType: 'DELIVERY',
    });
    if (!rider) return null;

    const systemActor: AuthUser = {
      id: actor?.id ?? 'system',
      role: actor?.role ?? UserRole.ADMIN,
      permissions: [],
    };
    const assignments = await this.assign(
      { parcelIds: [String((parcel as any)._id)], riderId: String((rider as any)._id) },
      systemActor,
    );
    return { rider, assignment: assignments[0] };
  }

  /**
   * Scheduler sweep: reassign deliveries whose assigned rider never accepted
   * within the timeout, or that were rejected and are still unassigned.
   * Wrapped in a recorded automation run. Idempotent: assigned parcels are
   * skipped and rejected ones only re-fire while no active assignment exists.
   */
  async runDeliveryAutoAssignSweep(): Promise<any> {
    return recordRun({ automation: 'delivery.autoAssignSweep' }, async () => {
      const enabled = await isAutomationEnabled('automation.autoAssignDeliveryRiders');
      if (!enabled) {
        return { skipped: true, reason: 'automation.autoAssignDeliveryRiders is disabled', created: 0, reassigned: 0 };
      }

      let created = 0;
      let reassigned = 0;
      const skipped: any[] = [];

      // (0) Parcels that reached their destination hub but have no delivery
      // task yet. This is the `autoCreateDeliveryTasks` automation: create the
      // task and hand it to the best available rider in one step.
      if (await isAutomationEnabled('automation.autoCreateDeliveryTasks')) {
        const waiting = await Parcel.find({
          status: { $in: [ParcelStatus.ARRIVED_DESTINATION_HUB, ParcelStatus.SORTED] },
          deliveryAssignedTo: null,
          currentHubId: { $ne: null },
        }).sort({ createdAt: 1 }).limit(50).lean();

        for (const parcel of waiting as any[]) {
          try {
            const result = await this.autoAssignDelivery({
              parcelId: String(parcel._id),
              hubId: parcel.currentHubId ? String(parcel.currentHubId) : undefined,
            });
            if (result) created += 1;
            else skipped.push({ id: String(parcel._id), reason: 'no available rider' });
          } catch (err: any) {
            skipped.push({ id: String(parcel._id), reason: err?.message ?? String(err) });
          }
        }
      }

      // Reassignment of rejected / unaccepted tasks is a separate automation
      // switch. Stopping it leaves new task creation untouched.
      if (!(await isAutomationEnabled('automation.autoReassignUnacceptedTasks'))) {
        return { created, reassigned, skipped, note: 'automation.autoReassignUnacceptedTasks is disabled' };
      }

      const timeoutMinutes = (await getAutomationNumber('automation.deliveryAcceptTimeoutMinutes')) || 120;
      const cutoff = new Date(Date.now() - timeoutMinutes * 60_000);

      // (a) ASSIGNED but never accepted within the timeout.
      const stale = await DeliveryAssignment.find({
        status: 'ASSIGNED',
        acceptedAt: null,
        createdAt: { $lte: cutoff },
      }).limit(50).lean();

      for (const a of stale as any[]) {
        const assignmentId = String(a._id);
        try {
          const flipped = await DeliveryAssignment.findOneAndUpdate(
            { _id: assignmentId, status: 'ASSIGNED', acceptedAt: null },
            {
              $set: {
                status: 'REJECTED',
                rejectedAt: new Date(),
                rejectedReason: 'Not accepted within the auto-assign timeout',
                notes: 'Auto-reassigned: acceptance timeout',
              },
            },
          ).lean();
          if (!flipped) {
            skipped.push({ id: assignmentId, reason: 'state changed' });
            continue;
          }
          const parcelId = String(a.parcelId);
          await Parcel.findByIdAndUpdate(parcelId, {
            $set: { status: ParcelStatus.ARRIVED_DESTINATION_HUB, deliveryAssignedTo: null },
          });
          // The queue reset is a public status change — keep the timeline
          // truthful for the merchant / customer timeline.
          await TrackingEvent.create([{
            parcelId,
            status: ParcelStatus.ARRIVED_DESTINATION_HUB,
            note: 'Rider did not accept; returned to hub queue',
            createdBy: 'system',
          }]);
          eventBus.publish({
            eventName: 'delivery.rejected',
            aggregateId: assignmentId,
            aggregateType: 'delivery',
            payload: { parcelId, riderId: a.riderId, reason: 'Acceptance timeout' },
            occurredAt: new Date(),
          });
          const result = await this.autoAssignDelivery({ parcelId });
          if (result) {
            reassigned += 1;
          } else {
            eventBus.publish({
              eventName: 'delivery.unassignable',
              aggregateId: parcelId,
              aggregateType: 'parcel',
              payload: { reason: 'No available rider after acceptance timeout' },
              occurredAt: new Date(),
            });
            skipped.push({ id: parcelId, reason: 'no available rider' });
          }
        } catch (err: any) {
          skipped.push({ id: assignmentId, reason: err?.message ?? String(err) });
        }
      }

      // (b) REJECTED assignments whose parcel is still awaiting delivery and
      // has no active assignment. Never re-open a delivered, returned or
      // cancelled parcel: only parcels physically waiting at a hub qualify.
      const rejected = await DeliveryAssignment.find({ status: 'REJECTED' })
        .sort({ createdAt: -1 }).limit(50).lean();
      for (const a of rejected as any[]) {
        const parcelId = String(a.parcelId);
        try {
          const parcel = await Parcel.findById(parcelId).select('status').lean();
          if (!parcel) continue;
          if (![ParcelStatus.ARRIVED_DESTINATION_HUB, ParcelStatus.SORTED].includes((parcel as any).status)) {
            continue;
          }
          const active = await DeliveryAssignment.findOne({
            parcelId,
            status: { $in: ['ASSIGNED', 'IN_TRANSIT'] },
          }).lean();
          if (active) continue; // already re-assigned elsewhere
          const result = await this.autoAssignDelivery({ parcelId });
          if (result) {
            reassigned += 1;
          } else {
            skipped.push({ id: parcelId, reason: 'no available rider' });
          }
        } catch (err: any) {
          skipped.push({ id: parcelId, reason: err?.message ?? String(err) });
        }
      }

      return { created, reassigned, examined: stale.length + rejected.length, skipped };
    });
  }
}

/**
 * Auto-reattempt: re-activate the latest assignment for a failed parcel,
 * scheduled `automation.reattemptDelayHours` from now. Resilient by design —
 * failures are logged and never break the fail-delivery flow.
 */
export async function scheduleAutoReattempt(parcelId: string): Promise<any> {
  try {
    return await recordRun({ automation: 'delivery.autoReattempt' }, async () => {
      const parcel = await Parcel.findById(parcelId).lean();
      if (!parcel) return null;
      const maxAttempts = await getMaxDeliveryAttempts();
      if (Number((parcel as any).deliveryAttempts || 0) >= maxAttempts) return null;
      // Only a parcel whose last attempt genuinely failed may be reactivated —
      // never a delivered, returned, cancelled or already re-assigned one.
      if (String((parcel as any).status || '') !== ParcelStatus.FAILED_DELIVERY) return null;

      // Only the failed assignment for this parcel can be re-armed.
      const assignment = await DeliveryAssignment.findOne({ parcelId, status: 'FAILED' })
        .sort({ createdAt: -1 }).lean();
      if (!assignment) return null;

      const delayHours = (await getAutomationNumber('automation.reattemptDelayHours')) || 24;
      const when = new Date(Date.now() + delayHours * 3_600_000);

      const otp = generateOtp(4);
      await DeliveryAssignment.findByIdAndUpdate((assignment as any)._id, {
        $set: {
          status: 'ASSIGNED',
          otpCode: otp,
          otpExpiresAt: new Date(when.getTime() + OTP_VALIDITY_MS),
          otpVerified: false,
          otpAttempts: 0,
          notes: `Auto reattempt scheduled for ${when.toISOString()}`,
        },
      });
      await Parcel.findByIdAndUpdate(parcelId, {
        $set: {
          status: ParcelStatus.OUT_FOR_DELIVERY,
          expectedDelivery: when,
          deliveryAssignedTo: (assignment as any).riderId,
        },
      });

      if (when.getTime() <= Date.now() + 3_600_000) {
        const populated = await DeliveryAssignment.findById((assignment as any)._id)
          .populate('parcelId', 'trackingNumber recipientPhone')
          .lean();
        await sendRecipientOtpSms((populated as any)?.parcelId, otp);
      }

      return { rescheduled: true, scheduledFor: when.toISOString(), assignmentId: (assignment as any)._id };
    });
  } catch (err: any) {
    logger.warn(`delivery.autoReattempt failed for parcel ${parcelId}: ${err?.message ?? String(err)}`);
    return null;
  }
}

/** Scheduler entry point: delivery auto-assign sweep. */
export async function runDeliveryAutoAssignSweep(): Promise<any> {
  return new DeliveryService().runDeliveryAutoAssignSweep();
}

/** Standalone helper: auto-assign the best rider to one parcel. */
export async function autoAssignDeliveryRider(
  data: { parcelId: string; hubId?: string; excludeRiderIds?: string[] },
  actor?: AuthUser,
): Promise<any | null> {
  return new DeliveryService().autoAssignDelivery(data, actor);
}
