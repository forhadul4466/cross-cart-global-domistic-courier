import crypto from 'crypto';
import mongoose from 'mongoose';
import QRCode from 'qrcode';
import {
  LockerAccessLog,
  LockerBooking,
  LockerCompartment,
  Parcel,
  ParcelLocker,
  Payment,
  PickupRequest,
  Rider,
  TrackingEvent,
} from '@dbmodels/models/index.js';
import { AuditAction, LockerStatus, ParcelStatus, UserRole } from '@core/types/index.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '@core/errors/index.js';
import { parsePagination } from '@core/utils/helpers.js';
import { auditService } from '@core/audit/audit.service.js';
import { NotificationService } from '@modules/notification/services/notification.service.js';
import { OPEN_PAYMENT_STATUSES, buildManualInstructions } from '@modules/payments/manual-payment.js';
import { outboxService } from '@infra/outbox/outbox.service.js';
import { config } from '@config/index.js';

const HOLD_MS = 3 * 24 * 60 * 60 * 1000;
// A destination compartment is held while the parcel travels through the hub
// network, so its reservation window is longer than the 3-day pickup deadline.
const DESTINATION_HOLD_MS = 7 * 24 * 60 * 60 * 1000;
const RIDER_CODE_TTL_MS = 15 * 60 * 1000;
const PICKUP_DEADLINE_MS = 3 * 24 * 60 * 60 * 1000;
const notificationService = new NotificationService();
const SIZES = ['SMALL', 'MEDIUM', 'LARGE', 'XLARGE'] as const;
type LockerSize = (typeof SIZES)[number];

const STAFF_ROLES: string[] = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.HUB_MANAGER,
  UserRole.HUB_OPERATOR,
  UserRole.SUPPORT_MANAGER,
  UserRole.SUPPORT_AGENT,
  UserRole.FINANCE_MANAGER,
  UserRole.FINANCE_AGENT,
];

const round2 = (n: number) => Math.round(n * 100) / 100;
const hashSecret = (value: string) => crypto.createHash('sha256').update(value, 'utf8').digest('hex');
const randomDigits = (length = 6): string => {
  let out = '';
  for (let i = 0; i < length; i++) out += crypto.randomInt(0, 10).toString();
  return out;
};

type Actor = { id: string; role: string; merchantId?: string };

function sizeForParcel(parcel: any, requested?: string): LockerSize {
  if (requested && SIZES.includes(requested as LockerSize)) return requested as LockerSize;
  const weight = Number(parcel?.weight || 0);
  if (weight <= 2) return 'SMALL';
  if (weight <= 5) return 'MEDIUM';
  if (weight <= 15) return 'LARGE';
  return 'XLARGE';
}

function canManageBooking(actor: Actor, booking: any): boolean {
  if (STAFF_ROLES.includes(actor.role)) return true;
  if (actor.merchantId && String(booking.merchantId) === String(actor.merchantId)) return true;
  if (booking.userId && String(booking.userId) === String(actor.id)) return true;
  return String(booking.createdBy) === String(actor.id);
}

export class LockerBookingService {
  /** Portal-facing locker search. Only lockers with a free compartment of the requested size are returned. */
  async available(query: Record<string, any>) {
    const size = query.size && SIZES.includes(String(query.size).toUpperCase() as LockerSize)
      ? String(query.size).toUpperCase()
      : undefined;
    const filter: Record<string, any> = {
      isActive: true,
      status: { $nin: [LockerStatus.MAINTENANCE, LockerStatus.OFFLINE] },
    };
    if (query.district) filter.district = query.district;
    if (query.city) filter.city = query.city;
    if (query.areaId) filter['deliveryArea.areaId'] = String(query.areaId);

    const lockers: any[] = await ParcelLocker.find(filter)
      .select('code name address city district division postalCode deliveryArea status totalSlots availableSlots occupiedSlots reservedSlots lockerFee latitude longitude')
      .sort({ name: 1 })
      .lean();
    if (lockers.length === 0) return { data: [] };

    const counts = await LockerCompartment.aggregate([
      {
        $match: {
          lockerId: { $in: lockers.map((l) => String(l._id)) },
          status: LockerStatus.AVAILABLE,
          isActive: true,
        },
      },
      { $group: { _id: { lockerId: '$lockerId', size: '$size' }, count: { $sum: 1 } } },
    ]);

    const byLocker = new Map<string, Record<string, number>>();
    for (const row of counts) {
      const key = String(row._id.lockerId);
      if (!byLocker.has(key)) byLocker.set(key, {});
      (byLocker.get(key) as Record<string, number>)[row._id.size] = row.count;
    }

    const data = lockers
      .map((locker) => {
        const availableBySize = byLocker.get(String(locker._id)) || {};
        return {
          ...locker,
          id: locker._id,
          availableBySize,
          totalAvailable: Object.values(availableBySize).reduce((sum, n) => sum + n, 0),
        };
      })
      .filter((locker) => !size || (locker.availableBySize?.[size] || 0) > 0);

    return { data };
  }

  /**
   * Reserve the first free compartment of the requested size for each requested
   * leg. Uses the caller's transaction so parcel create + reservations commit
   * or roll back together.
   */
  async createForParcel(input: {
    parcel: any;
    originLockerId?: string;
    destinationLockerId?: string;
    size?: string;
    payer?: 'SENDER' | 'RECEIVER';
    actor: Actor;
    session?: mongoose.ClientSession;
  }) {
    const { parcel, actor, session } = input;
    const originLockerId = input.originLockerId ? String(input.originLockerId) : '';
    const destinationLockerId = input.destinationLockerId ? String(input.destinationLockerId) : '';

    if (!originLockerId && !destinationLockerId) return [];

    if (originLockerId && originLockerId === destinationLockerId) {
      throw new BadRequestError('Origin and destination locker must be different');
    }

    const payer = input.payer === 'RECEIVER' ? 'RECEIVER' : 'SENDER';
    const size = sizeForParcel(parcel, input.size);
    const now = new Date();
    const bookings: any[] = [];
    const dropCodes: Array<{ bookingId: string; direction: string; code: string }> = [];
    let totalFee = 0;

    const reserve = async (lockerId: string, direction: 'ORIGIN_DROP' | 'DESTINATION_PICKUP') => {
      const holdExpiresAt = new Date(
        now.getTime() + (direction === 'ORIGIN_DROP' ? HOLD_MS : DESTINATION_HOLD_MS),
      );
      const locker: any = await ParcelLocker.findById(lockerId).session(session || null).lean();
      if (!locker) throw new NotFoundError(`Locker not found: ${lockerId}`);
      if (!locker.isActive) throw new BadRequestError(`Locker ${locker.code} is not active`);
      if ([LockerStatus.MAINTENANCE, LockerStatus.OFFLINE].includes(locker.status)) {
        throw new BadRequestError(`Locker ${locker.code} is ${String(locker.status).toLowerCase()}`);
      }

      const bookingId = crypto.randomUUID();
      const compartment: any = await LockerCompartment.findOneAndUpdate(
        {
          lockerId,
          status: LockerStatus.AVAILABLE,
          isActive: true,
          size,
        },
        {
          $set: {
            status: LockerStatus.RESERVED,
            reservedBy: bookingId,
            reservedAt: now,
            reservationExpiresAt: holdExpiresAt,
          },
        },
        { session, sort: { code: 1 }, new: true },
      ).lean();
      if (!compartment) {
        throw new BadRequestError(
          `No ${size.toLowerCase()} compartment available at ${locker.name}. Choose another locker or size.`,
        );
      }

      await ParcelLocker.updateOne(
        { _id: lockerId },
        { $inc: { availableSlots: -1, reservedSlots: 1 } },
        { session },
      );

      const fee = round2(Math.max(0, Number(locker.lockerFee || 0)));
      totalFee += fee;

      const dropCode = direction === 'ORIGIN_DROP' ? randomDigits(6) : undefined;
      const bookingNumber = `LB-${Date.now().toString(36).toUpperCase()}-${randomDigits(4)}`;
      const doc: any = {
        _id: bookingId,
        bookingNumber,
        parcelId: String(parcel._id),
        lockerId,
        merchantId: parcel.merchantId,
        userId: parcel.userId,
        createdBy: actor.id,
        direction,
        payer,
        feeAmount: fee,
        paymentStatus: fee > 0 ? 'PENDING' : 'NOT_REQUIRED',
        size,
        compartmentId: String(compartment._id),
        compartmentCode: compartment.code,
        status: 'RESERVED',
        holdExpiresAt,
        ...(dropCode ? { dropCodeHash: hashSecret(dropCode) } : {}),
        metadata: { lockerCode: locker.code, lockerName: locker.name, source: actor.role },
      };

      const [created] = await LockerBooking.create([doc], session ? { session } : {});
      const plain = (created as any).toObject();
      // Never leak credential hashes in a create response.
      delete plain.dropCodeHash;
      delete plain.pickupCodeHash;
      delete plain.authCodeHash;
      plain.id = plain._id;
      bookings.push(plain);
      await this.enqueueBookingEvent('locker.booking.created', plain, parcel.trackingNumber, session);
      if (dropCode) {
        dropCodes.push({ bookingId, direction, code: dropCode });
      }
      return plain;
    };

    const originBooking = originLockerId ? await reserve(originLockerId, 'ORIGIN_DROP') : null;
    const destinationBooking = destinationLockerId ? await reserve(destinationLockerId, 'DESTINATION_PICKUP') : null;

    const lockerMode = originBooking && destinationBooking
      ? 'BOTH'
      : originBooking
        ? 'ORIGIN_ONLY'
        : 'DESTINATION_ONLY';

    // Create one sandbox-ready payment for the whole locker fee. The link and
    // QR are returned once with the parcel create response; the same payment
    // can later be completed by the sandbox page or a signed provider webhook.
    let lockerPayment: any = null;
    if (totalFee > 0) {
      const [paymentDoc] = await Payment.create([{
        paymentNumber: `LP-${Date.now().toString(36).toUpperCase()}-${randomDigits(4)}`,
        merchantId: parcel.merchantId,
        userId: parcel.userId,
        amount: round2(totalFee),
        method: 'BANGLA_QR',
        purpose: 'LOCKER_FEE',
        reference: String(parcel._id),
        status: 'PENDING',
        createdBy: actor.id,
        note: `Locker fee for ${parcel.trackingNumber || parcel._id} (${payer.toLowerCase()} pays)`,
      }], session ? { session } : {});

      const paymentId = String((paymentDoc as any)._id);
      await LockerBooking.updateMany(
        { _id: { $in: bookings.map((booking) => String(booking._id)) } },
        { $set: { paymentId } },
        session ? { session } : {},
      );
      for (const booking of bookings) booking.paymentId = paymentId;
      lockerPayment = await this.buildPaymentView(paymentDoc as any, payer, parcel);
    }

    await Parcel.findByIdAndUpdate(String(parcel._id), {
      $set: {
        lockerMode,
        ...(originLockerId ? { originLockerId } : {}),
        ...(destinationLockerId ? { destinationLockerId } : {}),
        ...(originBooking ? { originLockerBookingId: String(originBooking._id) } : {}),
        ...(destinationBooking ? { destinationLockerBookingId: String(destinationBooking._id) } : {}),
        lockerFeePayer: payer,
        lockerFeeAmount: round2(totalFee),
        lockerFeeStatus: totalFee > 0 ? 'PENDING' : 'NOT_REQUIRED',
        ...(lockerPayment ? { lockerFeePaymentId: lockerPayment.id } : {}),
        ...(originBooking ? { status: ParcelStatus.LOCKER_BOOKED } : {}),
      },
    }, { session });

    await TrackingEvent.create([{
      parcelId: String(parcel._id),
      status: originBooking ? ParcelStatus.LOCKER_BOOKED : ParcelStatus.CREATED,
      note: [
        originBooking ? `Origin locker booked: ${originBooking.compartmentCode}` : null,
        destinationBooking ? `Destination locker booked: ${destinationBooking.compartmentCode}` : null,
        totalFee > 0 ? `Locker fee ৳${round2(totalFee)} (${payer.toLowerCase()} pays)` : null,
      ].filter(Boolean).join(' · '),
      createdBy: actor.id,
      metadata: {
        originLockerBookingId: originBooking?._id,
        destinationLockerBookingId: destinationBooking?._id,
      },
    }], session ? { session } : {});

    return { bookings, dropCodes, lockerMode, totalFee, lockerPayment };
  }

  /** URL of the hosted locker payment page. */
  private paymentLink(paymentId: string): string {
    const base = String(config.locker.paymentLinkBaseUrl || '').trim()
      || `${config.publicBaseUrl.replace(/\/+$/, '')}/locker-pay`;
    return `${base.replace(/\/+$/, '')}/${paymentId}`;
  }

  /** Public helper used by parcel detail responses and the admin panel. */
  getFeePaymentUrl(paymentId?: string | null): string | null {
    return paymentId ? this.paymentLink(String(paymentId)) : null;
  }

  /**
   * Booking state change for realtime clients. Written to the outbox inside the
   * caller's transaction, so an event exists only if the change committed.
   */
  private async enqueueBookingEvent(
    eventName: 'locker.booking.created' | 'locker.booking.updated',
    booking: any,
    trackingNumber: string | undefined,
    session?: mongoose.ClientSession,
  ): Promise<void> {
    await outboxService.enqueue({
      eventName,
      aggregateId: String(booking._id),
      aggregateType: 'locker_booking',
      payload: {
        bookingId: String(booking._id),
        bookingNumber: booking.bookingNumber,
        parcelId: String(booking.parcelId),
        trackingNumber,
        merchantId: booking.merchantId ? String(booking.merchantId) : undefined,
        lockerId: String(booking.lockerId),
        direction: booking.direction,
        status: booking.status,
        paymentStatus: booking.paymentStatus,
        payer: booking.payer,
        feeAmount: booking.feeAmount,
        compartmentCode: booking.compartmentCode,
      },
      occurredAt: new Date(),
    }, session);
  }

  /**
   * Kiosk fee lookup: find a parcel's locker-fee payment by tracking number so
   * the locker display can show the amount, status and hosted payment link.
   */
  async getFeePaymentForTracking(trackingNumber: string) {
    const tracking = String(trackingNumber || '').trim().toUpperCase();
    if (!tracking) throw new BadRequestError('Tracking number is required');
    const parcel: any = await Parcel.findOne({ trackingNumber: tracking })
      .select('trackingNumber lockerFeeStatus lockerFeeAmount lockerFeePayer lockerFeePaymentId senderName recipientName')
      .lean();
    if (!parcel) throw new NotFoundError('Parcel not found');
    if (!parcel.lockerFeePaymentId) {
      return {
        trackingNumber: tracking,
        required: false,
        paid: true,
        status: 'NOT_REQUIRED',
        amount: 0,
        payer: null,
        paymentId: null,
        paymentUrl: null,
      };
    }
    const payment: any = await Payment.findById(parcel.lockerFeePaymentId).lean();
    const status = String(payment?.status || parcel.lockerFeeStatus || 'PENDING').toUpperCase();
    const paid = ['COMPLETED', 'PAID'].includes(status);
    return {
      trackingNumber: tracking,
      required: !paid,
      paid,
      status,
      amount: Number(payment?.amount ?? parcel.lockerFeeAmount ?? 0),
      payer: payment?.payer ?? parcel.lockerFeePayer ?? null,
      paymentId: String(parcel.lockerFeePaymentId),
      paymentUrl: paid ? null : this.getFeePaymentUrl(String(parcel.lockerFeePaymentId)),
      senderName: parcel.senderName ?? null,
      recipientName: parcel.recipientName ?? null,
    };
  }

  private async buildPaymentView(payment: any, payer: string, parcel: any) {
    const paymentUrl = this.paymentLink(String(payment._id));
    const qrCode = await QRCode.toDataURL(paymentUrl, { width: 320, margin: 1 });
    return {
      id: String(payment._id),
      paymentNumber: payment.paymentNumber,
      amount: round2(Number(payment.amount || 0)),
      method: payment.method,
      purpose: payment.purpose,
      status: payment.status,
      payer,
      trackingNumber: parcel?.trackingNumber,
      paymentUrl,
      qrCode,
      sandboxMode: config.locker.paymentSandbox,
      manual: true,
      instructions: buildManualInstructions({
        method: payment.method,
        amount: round2(Number(payment.amount || 0)),
        reference: payment.paymentNumber,
      }),
    };
  }

  /**
   * Public payment-page payload. Deliberately excludes phone numbers and
   * internal ids; the unguessable payment id acts as the link token.
   */
  async getFeePaymentDetails(paymentId: string) {
    const payment: any = await Payment.findOne({ _id: paymentId, purpose: 'LOCKER_FEE' }).lean();
    if (!payment) throw new NotFoundError('Locker payment not found');

    const parcel: any = await Parcel.findById(payment.reference)
      .select('trackingNumber status lockerFeePayer lockerFeeStatus recipientName')
      .lean();
    if (!parcel) throw new NotFoundError('Parcel for this locker payment was not found');

    const bookings: any[] = await LockerBooking.find({
      parcelId: String(parcel._id),
      paymentId: String(payment._id),
    }).select('direction lockerId compartmentCode status feeAmount payer holdExpiresAt pickupDeadlineAt').lean();
    const lockers: any[] = await ParcelLocker.find({
      _id: { $in: bookings.map((booking) => booking.lockerId) },
    }).select('code name address city district').lean();
    const lockerMap = new Map(lockers.map((locker) => [String(locker._id), locker]));

    const amount = round2(Number(payment.amount || 0));
    const qrCode = OPEN_PAYMENT_STATUSES.includes(String(payment.status))
      ? await QRCode.toDataURL(this.paymentLink(String(payment._id)), { width: 360, margin: 1 })
      : undefined;

    return {
      id: String(payment._id),
      paymentNumber: payment.paymentNumber,
      amount,
      method: payment.method,
      purpose: payment.purpose,
      status: payment.status,
      payer: parcel.lockerFeePayer,
      trackingNumber: parcel.trackingNumber,
      parcelStatus: parcel.status,
      lockerFeeStatus: parcel.lockerFeeStatus,
      recipientName: parcel.recipientName,
      paymentUrl: this.paymentLink(String(payment._id)),
      qrCode,
      sandboxMode: config.locker.paymentSandbox,
      manual: true,
      instructions: buildManualInstructions({ method: payment.method, amount, reference: payment.paymentNumber }),
      proof: payment.proof?.transactionId
        ? { transactionId: payment.proof.transactionId, submittedAt: payment.proof.submittedAt }
        : null,
      ...(payment.rejectionReason ? { rejectionReason: payment.rejectionReason } : {}),
      paidAt: payment.completedAt,
      bookings: bookings.map((booking) => ({
        direction: booking.direction,
        compartmentCode: booking.compartmentCode,
        status: booking.status,
        feeAmount: booking.feeAmount,
        payer: booking.payer,
        holdExpiresAt: booking.holdExpiresAt,
        pickupDeadlineAt: booking.pickupDeadlineAt,
        locker: lockerMap.get(String(booking.lockerId)) || null,
      })),
    };
  }

  /**
   * Called inside the payment transaction after the gateway/sandbox has
   * claimed the payment. Marks every active booking and the parcel paid.
   */
  async markFeePaid(payment: any, _transactionId: string, session?: mongoose.ClientSession): Promise<void> {
    const paymentId = String(payment._id);
    const parcelId = String(payment.reference || '');
    if (!parcelId) throw new BadRequestError('Locker payment is missing its parcel reference');

    const parcel: any = await Parcel.findById(parcelId).select('status trackingNumber').session(session || null).lean();
    if (!parcel) throw new NotFoundError('Parcel for this locker payment was not found');
    if ([ParcelStatus.CANCELLED, ParcelStatus.RETURNED].includes(parcel.status)) {
      throw new BadRequestError('This parcel was cancelled; the locker payment cannot be completed');
    }

    await LockerBooking.updateMany(
      { paymentId, status: { $nin: ['CANCELLED', 'EXPIRED', 'RETURNED'] } },
      { $set: { paymentStatus: 'PAID' } },
      session ? { session } : {},
    );
    const paidBookings: any[] = await LockerBooking.find({
      paymentId,
      status: { $nin: ['CANCELLED', 'EXPIRED', 'RETURNED'] },
    }).session(session || null).lean();
    for (const booking of paidBookings) {
      await this.enqueueBookingEvent('locker.booking.updated', booking, parcel.trackingNumber, session);
    }
    await Parcel.updateOne(
      { _id: parcelId },
      { $set: { lockerFeeStatus: 'PAID' } },
      session ? { session } : {},
    );
  }

  /** Best-effort SMS with the payment link to the selected payer. */
  async notifyFeePaymentDue(parcel: any, payment: any): Promise<void> {
    const payer = String(parcel?.lockerFeePayer || payment?.payer || 'SENDER');
    const to = payer === 'RECEIVER' ? parcel?.recipientPhone : parcel?.senderPhone;
    if (!to) return;
    try {
      await notificationService.sendViaProvider({
        channel: 'sms',
        to: String(to),
        type: 'locker.fee_payment_due',
        variables: {
          awb: String(parcel?.trackingNumber || ''),
          amount: String(round2(Number(payment?.amount || 0))),
          paymentUrl: String(payment?.paymentUrl || this.paymentLink(String(payment?.id || ''))),
        },
      });
    } catch {
      /* notification is best effort */
    }
  }

  async list(query: Record<string, any>, actor: Actor) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (STAFF_ROLES.includes(actor.role)) {
      if (query.merchantId) filter.merchantId = query.merchantId;
      if (query.lockerId) filter.lockerId = query.lockerId;
    } else if (actor.merchantId) {
      filter.merchantId = actor.merchantId;
    } else {
      filter.$or = [{ userId: actor.id }, { createdBy: actor.id }];
    }
    if (query.status) filter.status = query.status;
    if (query.direction) filter.direction = query.direction;
    if (query.parcelId) filter.parcelId = query.parcelId;

    const [rows, total] = await Promise.all([
      LockerBooking.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      LockerBooking.countDocuments(filter),
    ]);

    const lockerIds = [...new Set(rows.map((r: any) => String(r.lockerId)))];
    const parcelIds = [...new Set(rows.map((r: any) => String(r.parcelId)))];
    const [lockers, parcels] = await Promise.all([
      ParcelLocker.find({ _id: { $in: lockerIds } }).select('code name address city district').lean(),
      Parcel.find({ _id: { $in: parcelIds } }).select('trackingNumber status recipientName recipientPhone').lean(),
    ]);
    const lockerMap = new Map(lockers.map((l: any) => [String(l._id), l]));
    const parcelMap = new Map(parcels.map((p: any) => [String(p._id), p]));

    return {
      data: rows.map((row: any) => ({
        ...row,
        id: row._id,
        locker: lockerMap.get(String(row.lockerId)) || null,
        parcel: parcelMap.get(String(row.parcelId)) || null,
        paymentUrl: this.getFeePaymentUrl(row.paymentId),
        dropCode: undefined,
        pickupCode: undefined,
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async getById(id: string, actor: Actor) {
    const booking: any = await LockerBooking.findById(id).lean();
    if (!booking) throw new NotFoundError('Locker booking not found');
    if (!canManageBooking(actor, booking)) throw new ForbiddenError('Access denied to this locker booking');
    const [locker, parcel] = await Promise.all([
      ParcelLocker.findById(booking.lockerId).select('code name address city district').lean(),
      Parcel.findById(booking.parcelId).select('trackingNumber status recipientName recipientPhone').lean(),
    ]);
    return {
      ...booking,
      id: booking._id,
      locker,
      parcel,
      paymentUrl: this.getFeePaymentUrl((booking as any).paymentId),
    };
  }

  async cancel(id: string, actor: Actor, reason?: string) {
    const booking: any = await LockerBooking.findById(id).lean();
    if (!booking) throw new NotFoundError('Locker booking not found');
    if (!canManageBooking(actor, booking)) throw new ForbiddenError('Access denied to this locker booking');
    if (!['RESERVED', 'AWAITING_DROP'].includes(booking.status)) {
      throw new BadRequestError('Only a reserved locker booking can be cancelled from here');
    }

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      if (booking.compartmentId) {
        const released = await LockerCompartment.findOneAndUpdate(
          { _id: booking.compartmentId, lockerId: booking.lockerId, status: LockerStatus.RESERVED, reservedBy: id },
          { $set: { status: LockerStatus.AVAILABLE }, $unset: { reservedBy: 1, reservedAt: 1, reservationExpiresAt: 1 } },
          { session, new: true },
        ).lean();
        if (released) {
          await ParcelLocker.updateOne(
            { _id: booking.lockerId },
            { $inc: { availableSlots: 1, reservedSlots: -1 } },
            { session },
          );
        }
      }

      const cancelled = await LockerBooking.findOneAndUpdate(
        { _id: id, status: { $in: ['RESERVED', 'AWAITING_DROP'] } },
        { $set: { status: 'CANCELLED', cancelledAt: new Date(), ...(reason ? { 'metadata.cancelReason': reason } : {}) } },
        { session, new: true },
      ).lean();
      if (!cancelled) throw new BadRequestError('Locker booking is no longer cancellable');

      const parcel: any = await Parcel.findById(booking.parcelId)
        .select('originLockerId destinationLockerId lockerFeeAmount trackingNumber')
        .session(session)
        .lean();
      await this.enqueueBookingEvent('locker.booking.updated', cancelled, parcel?.trackingNumber, session);
      const remainingFee = Math.max(0, round2(Number(parcel?.lockerFeeAmount || 0) - Number(booking.feeAmount || 0)));
      const feePatch = {
        lockerFeeAmount: remainingFee,
        lockerFeeStatus: remainingFee <= 0 ? 'NOT_REQUIRED' : 'PENDING',
      };

      if (String(booking.direction) === 'ORIGIN_DROP') {
        await Parcel.findByIdAndUpdate(booking.parcelId, {
          $unset: { originLockerId: 1, originLockerBookingId: 1 },
          $set: {
            ...feePatch,
            lockerMode: parcel?.destinationLockerId ? 'DESTINATION_ONLY' : 'NONE',
            ...(parcel?.destinationLockerId ? {} : { status: ParcelStatus.CANCELLED, cancelledAt: new Date() }),
          },
        }, { session });
      } else {
        await Parcel.findByIdAndUpdate(booking.parcelId, {
          $unset: { destinationLockerId: 1, destinationLockerBookingId: 1 },
          $set: {
            ...feePatch,
            lockerMode: parcel?.originLockerId ? 'ORIGIN_ONLY' : 'NONE',
          },
        }, { session });
      }

      await session.commitTransaction();
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }
    await outboxService.flush(20);

    await auditService.record({
      action: AuditAction.PARCEL_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'locker_booking',
      resourceId: id,
      details: { event: 'locker_booking_cancelled', reason },
    });

    return { id, status: 'CANCELLED' };
  }

  /**
   * Payment rules:
   * - sender-pay fee: sender must pay before dropping at the origin;
   * - receiver-pay fee / COD: the parcel still moves, but the recipient cannot
   *   open the destination locker until the fee and COD are cleared.
   * The rider's origin and return actions are never blocked by payment.
   */
  private assertFeePaid(booking: any): void {
    if (config.locker.paymentDummyMode) return;
    if (booking.payer !== 'SENDER') return;
    if (Number(booking.feeAmount || 0) > 0 && booking.paymentStatus !== 'PAID') {
      throw new BadRequestError('Locker fee is not paid yet. Open the payment link from the booking SMS to pay.');
    }
  }

  /** Sender self drop-off at the origin locker using the one-time drop code. */
  async kioskDropOff(lockerId: string, data: { trackingNumber?: string; dropCode?: string }) {
    const trackingNumber = String(data.trackingNumber || '').trim().toUpperCase();
    const dropCode = String(data.dropCode || '').trim();
    if (!trackingNumber || !dropCode) throw new BadRequestError('Tracking number and drop code are required');

    const parcel: any = await Parcel.findOne({ trackingNumber }).select('trackingNumber status codAmount paymentStatus senderPhone recipientName').lean();
    if (!parcel) throw new NotFoundError(`No parcel found for ${trackingNumber}`);

    const booking: any = await LockerBooking.findOne({
      parcelId: String(parcel._id),
      lockerId,
      direction: 'ORIGIN_DROP',
      status: { $in: ['RESERVED', 'AWAITING_DROP'] },
    }).select('+dropCodeHash').lean();
    if (!booking) throw new NotFoundError('This parcel has no origin locker reservation at this locker');
    if (!booking.dropCodeHash || hashSecret(dropCode) !== booking.dropCodeHash) {
      await LockerAccessLog.create({
        lockerId,
        accessType: 'DROP_CODE',
        status: 'FAILED',
        accessedBy: 'KIOSK',
        metadata: { reason: 'invalid_drop_code', parcelId: String(parcel._id) },
      });
      throw new BadRequestError('Invalid drop code');
    }

    this.assertFeePaid(booking);
    const locker: any = await ParcelLocker.findById(lockerId).lean();
    if (!locker) throw new NotFoundError('Locker not found');
    const now = new Date();

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      const compartment: any = await LockerCompartment.findOneAndUpdate(
        {
          _id: booking.compartmentId,
          lockerId,
          status: LockerStatus.RESERVED,
          reservedBy: String(booking._id),
        },
        {
          $set: { status: LockerStatus.OCCUPIED, occupiedBy: String(parcel._id), openedAt: now },
          $unset: { reservedBy: 1, reservedAt: 1, reservationExpiresAt: 1 },
        },
        { session, new: true },
      ).lean();
      if (!compartment) throw new BadRequestError('The reserved compartment is no longer available');

      await ParcelLocker.updateOne(
        { _id: lockerId },
        { $inc: { reservedSlots: -1, occupiedSlots: 1 } },
        { session },
      );

      await LockerBooking.updateOne(
        { _id: booking._id, status: { $in: ['RESERVED', 'AWAITING_DROP'] } },
        {
          $set: { status: 'STORED', storedAt: now },
          $unset: { dropCodeHash: 1, holdExpiresAt: 1 },
        },
        { session },
      );
      await this.enqueueBookingEvent('locker.booking.updated', { ...booking, status: 'STORED' }, parcel.trackingNumber, session);

      await Parcel.findByIdAndUpdate(parcel._id, {
        $set: {
          status: ParcelStatus.AT_ORIGIN_LOCKER,
          lockerId,
          lockerCompartmentCode: compartment.code,
          lockerStoredAt: now,
        },
      }, { session });

      const pickup = await PickupRequest.create([{
        source: 'LOCKER',
        lockerId,
        lockerBookingId: String(booking._id),
        lockerName: locker.name,
        lockerCompartmentCode: compartment.code,
        requestNumber: `PL-${Date.now()}-${randomDigits(4)}`,
        status: 'PENDING',
        pickupDate: now,
        pickupTimeSlot: '09:00-18:00',
        address: [locker.name, locker.address].filter(Boolean).join(', '),
        city: locker.city,
        district: locker.district,
        deliveryArea: locker.deliveryArea,
        latitude: locker.latitude,
        longitude: locker.longitude,
        instructions: `Collect parcel ${trackingNumber} from origin locker ${locker.code}, compartment ${compartment.code}`,
        totalParcels: 1,
        collectedParcels: 0,
      }], { session });

      await Parcel.findByIdAndUpdate(parcel._id, {
        $set: { pickupRequestId: String((pickup[0] as any)._id), pickupRequestedAt: now },
      }, { session });

      await TrackingEvent.create([{
        parcelId: String(parcel._id),
        status: ParcelStatus.AT_ORIGIN_LOCKER,
        location: [locker.name, locker.address].filter(Boolean).join(', '),
        note: `Sender dropped parcel in origin locker ${locker.code}, compartment ${compartment.code}`,
        createdBy: 'locker-kiosk',
        metadata: { lockerId, lockerBookingId: String(booking._id), compartmentCode: compartment.code, pickupRequestId: String((pickup[0] as any)._id) },
      }], { session });

      await LockerAccessLog.create([{
        lockerId,
        compartmentId: String(compartment._id),
        accessType: 'DROP_CODE',
        accessedBy: 'KIOSK',
        status: 'SUCCESS',
        metadata: { parcelId: String(parcel._id), trackingNumber, bookingId: String(booking._id), source: 'SENDER' },
      }], { session });

      await session.commitTransaction();

      return {
        action: 'ORIGIN_STORED',
        locker: locker.name,
        lockerCode: locker.code,
        compartment: compartment.code,
        trackingNumber,
      };
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }
  }

  /** Rider opens a locker with the one-time authorization code from the rider panel. */
  async courierAccess(lockerId: string, code: string) {
    const value = String(code || '').trim();
    if (!value) throw new BadRequestError('Rider authorization code is required');

    const now = new Date();
    const booking: any = await LockerBooking.findOne({
      lockerId,
      authCodeHash: hashSecret(value),
      authCodeExpiresAt: { $gt: now },
      status: { $in: ['STORED', 'RESERVED', 'AWAITING_DROP'] },
    }).select('+authCodeHash +pickupCodeHash').lean();
    if (!booking) {
      await LockerAccessLog.create({
        lockerId,
        accessType: 'RIDER_CODE',
        status: 'FAILED',
        accessedBy: 'KIOSK',
        metadata: { reason: 'invalid_or_expired_code' },
      });
      throw new BadRequestError('Invalid or expired rider authorization code');
    }

    const [parcel, locker] = await Promise.all([
      Parcel.findById(booking.parcelId).lean(),
      ParcelLocker.findById(lockerId).lean(),
    ]);
    if (!parcel) throw new NotFoundError('Parcel for this locker booking was not found');
    if (!locker) throw new NotFoundError('Locker not found');

    if (booking.direction === 'ORIGIN_DROP') {
      if (booking.status !== 'STORED') throw new BadRequestError('The parcel has not been dropped in this locker yet');

      const session = await mongoose.startSession();
      try {
        session.startTransaction();
        const released = await LockerCompartment.findOneAndUpdate(
          { _id: booking.compartmentId, lockerId, status: LockerStatus.OCCUPIED, occupiedBy: String(booking.parcelId) },
          { $set: { status: LockerStatus.AVAILABLE, closedAt: now }, $unset: { occupiedBy: 1, openedAt: 1 } },
          { session, new: true },
        ).lean();
        if (!released) throw new BadRequestError('Compartment is no longer occupied');
        await ParcelLocker.updateOne({ _id: lockerId }, { $inc: { availableSlots: 1, occupiedSlots: -1 } }, { session });
        await LockerBooking.updateOne(
          { _id: booking._id },
          { $set: { status: 'COLLECTED', collectedAt: now }, $unset: { authCodeHash: 1, authCodeExpiresAt: 1 } },
          { session },
        );
        await this.enqueueBookingEvent('locker.booking.updated', { ...booking, status: 'COLLECTED' }, parcel.trackingNumber, session);
        await TrackingEvent.create([{
          parcelId: String(parcel._id),
          status: ParcelStatus.AT_ORIGIN_LOCKER,
          location: [locker.name, locker.address].filter(Boolean).join(', '),
          note: `Origin locker ${locker.code} opened for pickup rider; compartment ${booking.compartmentCode}`,
          createdBy: 'locker-kiosk',
          metadata: { lockerId, bookingId: String(booking._id), stage: 'ORIGIN_COLLECTED' },
        }], { session });
        await LockerAccessLog.create([{
          lockerId,
          compartmentId: booking.compartmentId,
          accessType: 'RIDER_CODE',
          accessedBy: 'KIOSK',
          status: 'SUCCESS',
          metadata: { parcelId: String(parcel._id), trackingNumber: parcel.trackingNumber, bookingId: String(booking._id), stage: 'ORIGIN_COLLECTED' },
        }], { session });
        await session.commitTransaction();
        await outboxService.flush(20);
        return { action: 'ORIGIN_COLLECTED', compartment: booking.compartmentCode, trackingNumber: parcel.trackingNumber };
      } catch (error) {
        await session.abortTransaction().catch(() => undefined);
        throw error;
      } finally {
        session.endSession();
      }
    }

    // Destination visit. If the parcel is overdue, the same code is a
    // return-to-hub collection instead of a recipient store.
    if (parcel.status === ParcelStatus.RETURN_REQUESTED) {
      const session = await mongoose.startSession();
      try {
        session.startTransaction();
        const released = await LockerCompartment.findOneAndUpdate(
          { _id: booking.compartmentId, lockerId, status: LockerStatus.OCCUPIED, occupiedBy: String(parcel._id) },
          { $set: { status: LockerStatus.AVAILABLE, closedAt: now }, $unset: { occupiedBy: 1, openedAt: 1 } },
          { session, new: true },
        ).lean();
        if (released) {
          await ParcelLocker.updateOne({ _id: lockerId }, { $inc: { availableSlots: 1, occupiedSlots: -1 } }, { session });
        }
        await LockerBooking.updateOne(
          { _id: booking._id },
          { $set: { status: 'RETURNED', returnedAt: now }, $unset: { authCodeHash: 1, authCodeExpiresAt: 1, pickupCodeHash: 1, pickupDeadlineAt: 1 } },
          { session },
        );
        await this.enqueueBookingEvent('locker.booking.updated', { ...booking, status: 'RETURNED' }, parcel.trackingNumber, session);
        await Parcel.findByIdAndUpdate(parcel._id, {
          $set: { status: ParcelStatus.RETURN_IN_TRANSIT },
          $unset: { lockerId: 1, lockerCode: 1, lockerCompartmentCode: 1, lockerStoredAt: 1 },
        }, { session });
        if (booking.returnTaskId) {
          await PickupRequest.updateOne(
            { _id: booking.returnTaskId },
            { $set: { status: 'COMPLETED', collectedParcels: 1, completedAt: now } },
            { session },
          );
        }
        await TrackingEvent.create([{
          parcelId: String(parcel._id),
          status: ParcelStatus.RETURN_IN_TRANSIT,
          location: [locker.name, locker.address].filter(Boolean).join(', '),
          note: `Overdue parcel collected from destination locker ${locker.code}; returning to hub`,
          createdBy: 'locker-kiosk',
          metadata: { lockerId, bookingId: String(booking._id), stage: 'RETURN_COLLECTED' },
        }], { session });
        await session.commitTransaction();
        await outboxService.flush(20);
        return { action: 'RETURN_COLLECTED', compartment: booking.compartmentCode, trackingNumber: parcel.trackingNumber };
      } catch (error) {
        await session.abortTransaction().catch(() => undefined);
        throw error;
      } finally {
        session.endSession();
      }
    }

    if (!['RESERVED', 'AWAITING_DROP'].includes(booking.status)) {
      throw new BadRequestError('This destination locker booking cannot be stored again');
    }

    const pickupCode = randomDigits(6);
    const pickupDeadlineAt = new Date(now.getTime() + PICKUP_DEADLINE_MS);
    const session = await mongoose.startSession();
    try {
      session.startTransaction();
      const compartment: any = await LockerCompartment.findOneAndUpdate(
        {
          _id: booking.compartmentId,
          lockerId,
          status: LockerStatus.RESERVED,
          reservedBy: String(booking._id),
        },
        {
          $set: { status: LockerStatus.OCCUPIED, occupiedBy: String(parcel._id), openedAt: now },
          $unset: { reservedBy: 1, reservedAt: 1, reservationExpiresAt: 1 },
        },
        { session, new: true },
      ).lean();
      if (!compartment) throw new BadRequestError('The reserved destination compartment is no longer available');

      await ParcelLocker.updateOne(
        { _id: lockerId },
        { $inc: { reservedSlots: -1, occupiedSlots: 1 } },
        { session },
      );
      await LockerBooking.updateOne(
        { _id: booking._id },
        {
          $set: {
            status: 'STORED',
            storedAt: now,
            pickupDeadlineAt,
            pickupCodeHash: hashSecret(pickupCode),
          },
          $unset: { authCodeHash: 1, authCodeExpiresAt: 1, holdExpiresAt: 1 },
        },
        { session },
      );
      await this.enqueueBookingEvent(
        'locker.booking.updated',
        { ...booking, status: 'STORED', storedAt: now, pickupDeadlineAt },
        parcel.trackingNumber,
        session,
      );
      await Parcel.findByIdAndUpdate(parcel._id, {
        $set: {
          status: ParcelStatus.AT_DESTINATION_LOCKER,
          lockerId,
          lockerCode: pickupCode,
          lockerCompartmentCode: compartment.code,
          lockerStoredAt: now,
        },
      }, { session });
      await TrackingEvent.create([{
        parcelId: String(parcel._id),
        status: ParcelStatus.AT_DESTINATION_LOCKER,
        location: [locker.name, locker.address].filter(Boolean).join(', '),
        note: `Parcel stored in destination locker ${locker.code}, compartment ${compartment.code}. Pickup PIN sent to recipient.`,
        createdBy: 'locker-kiosk',
        metadata: { lockerId, bookingId: String(booking._id), compartmentCode: compartment.code },
      }], { session });
      await LockerAccessLog.create([{
        lockerId,
        compartmentId: String(compartment._id),
        accessType: 'RIDER_CODE',
        accessedBy: 'KIOSK',
        status: 'SUCCESS',
        metadata: { parcelId: String(parcel._id), trackingNumber: parcel.trackingNumber, bookingId: String(booking._id), stage: 'DESTINATION_STORED' },
      }], { session });
      await session.commitTransaction();
      await outboxService.flush(20);

      await this.sendLockerPickupPin(parcel, locker, compartment.code, pickupCode);
      return {
        action: 'DESTINATION_STORED',
        compartment: compartment.code,
        trackingNumber: parcel.trackingNumber,
        pickupSent: true,
      };
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }
  }

  /** Rider panel: active locker leg for a parcel assigned to this rider. */
  async getRiderBookingForParcel(parcelId: string, actor: Actor) {
    const rider: any = await Rider.findOne({ userId: actor.id }).lean();
    if (!rider) throw new ForbiddenError('No rider profile linked to this account');
    const parcel: any = await Parcel.findById(parcelId).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');

    const pickup = parcel.pickupRequestId
      ? await PickupRequest.findById(parcel.pickupRequestId).select('assignedTo').lean()
      : null;
    const pickupAssigned = String(parcel.pickupAssignedTo || '') === String(rider._id)
      || String((pickup as any)?.assignedTo || '') === String(rider._id);
    const deliveryAssigned = String(parcel.deliveryAssignedTo || '') === String(rider._id);

    const bookings = await LockerBooking.find({
      parcelId,
      status: { $in: ['RESERVED', 'AWAITING_DROP', 'STORED'] },
    }).lean();
    const visible = bookings.filter((booking: any) => {
      if (booking.direction === 'ORIGIN_DROP') return pickupAssigned;
      return deliveryAssigned || String(booking.returnTaskId || '') === String(parcel.pickupRequestId || '');
    });
    if (visible.length === 0) return { bookings: [] };

    const lockerIds = [...new Set(visible.map((b: any) => String(b.lockerId)))];
    const lockers = await ParcelLocker.find({ _id: { $in: lockerIds } })
      .select('code name address city district latitude longitude')
      .lean();
    const lockerMap = new Map(lockers.map((l: any) => [String(l._id), l]));

    return {
      bookings: visible.map((booking: any) => ({
        ...booking,
        id: booking._id,
        locker: lockerMap.get(String(booking.lockerId)) || null,
      })),
      parcel: { id: parcel._id, trackingNumber: parcel.trackingNumber, status: parcel.status },
      riderId: rider._id,
    };
  }

  /** Generate a fresh 15-minute rider code for the kiosk. */
  async issueRiderAuthorization(bookingId: string, actor: Actor) {
    const rider: any = await Rider.findOne({ userId: actor.id }).lean();
    if (!rider) throw new ForbiddenError('No rider profile linked to this account');
    const booking: any = await LockerBooking.findById(bookingId).lean();
    if (!booking) throw new NotFoundError('Locker booking not found');
    if (!['RESERVED', 'AWAITING_DROP', 'STORED'].includes(booking.status)) {
      throw new BadRequestError('This locker booking is not active');
    }

    const parcel: any = await Parcel.findById(booking.parcelId).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');

    let assigned = false;
    if (booking.direction === 'ORIGIN_DROP') {
      assigned = String(parcel.pickupAssignedTo || '') === String(rider._id);
      if (!assigned && parcel.pickupRequestId) {
        const pickup = await PickupRequest.findById(parcel.pickupRequestId).select('assignedTo').lean();
        assigned = String((pickup as any)?.assignedTo || '') === String(rider._id);
      }
    } else {
      assigned = String(parcel.deliveryAssignedTo || '') === String(rider._id);
      if (!assigned && booking.returnTaskId) {
        const pickup = await PickupRequest.findById(booking.returnTaskId).select('assignedTo').lean();
        assigned = String((pickup as any)?.assignedTo || '') === String(rider._id);
      }
    }
    if (!assigned) throw new ForbiddenError('This locker task is not assigned to you');

    const code = randomDigits(6);
    const expiresAt = new Date(Date.now() + RIDER_CODE_TTL_MS);
    await LockerBooking.updateOne(
      { _id: bookingId },
      { $set: { authCodeHash: hashSecret(code), authCodeExpiresAt: expiresAt } },
    );
    const locker = await ParcelLocker.findById(booking.lockerId).select('code name address city district').lean();
    return {
      code,
      expiresAt,
      action: booking.direction === 'ORIGIN_DROP'
        ? 'ORIGIN_COLLECT'
        : parcel.status === ParcelStatus.RETURN_REQUESTED
          ? 'RETURN_COLLECT'
          : 'DESTINATION_STORE',
      booking: { ...booking, id: booking._id, locker },
    };
  }

  /** Create return-to-hub tasks for destination lockers past the 3-day deadline. */
  async expireStoredPickups(now = new Date()) {
    const due = await LockerBooking.find({
      direction: 'DESTINATION_PICKUP',
      status: 'STORED',
      pickupDeadlineAt: { $lte: now },
      returnTaskId: { $exists: false },
    }).lean();

    let created = 0;
    for (const booking of due) {
      const [parcel, locker] = await Promise.all([
        Parcel.findById(booking.parcelId).lean(),
        ParcelLocker.findById(booking.lockerId).lean(),
      ]);
      if (!parcel || !locker) continue;
      const pickup = await PickupRequest.create({
        source: 'LOCKER',
        lockerId: String(booking.lockerId),
        lockerBookingId: String(booking._id),
        lockerName: locker.name,
        lockerCompartmentCode: booking.compartmentCode,
        returnToHub: true,
        requestNumber: `RL-${Date.now()}-${randomDigits(4)}`,
        status: 'PENDING',
        pickupDate: now,
        pickupTimeSlot: '09:00-18:00',
        address: [locker.name, locker.address].filter(Boolean).join(', '),
        city: locker.city,
        district: locker.district,
        deliveryArea: (locker as any).deliveryArea,
        latitude: locker.latitude,
        longitude: locker.longitude,
        instructions: `Overdue locker parcel ${parcel.trackingNumber}. Collect from ${locker.code} compartment ${booking.compartmentCode} and return to hub.`,
        totalParcels: 1,
        collectedParcels: 0,
      });
      await LockerBooking.updateOne(
        { _id: booking._id },
        { $set: { returnTaskId: String((pickup as any)._id) } },
      );
      await Parcel.findByIdAndUpdate(parcel._id, {
        $set: {
          status: ParcelStatus.RETURN_REQUESTED,
          pickupRequestId: String((pickup as any)._id),
          pickupRequestedAt: now,
        },
      });
      await TrackingEvent.create({
        parcelId: String(parcel._id),
        status: ParcelStatus.RETURN_REQUESTED,
        location: [locker.name, locker.address].filter(Boolean).join(', '),
        note: 'Destination locker pickup deadline passed; return-to-hub task created',
        createdBy: 'system',
        metadata: { lockerId: String(booking.lockerId), bookingId: String(booking._id), returnTaskId: String((pickup as any)._id) },
      });
      await this.sendLockerOverdueNotice(parcel, locker, String(booking.compartmentCode || '—'));
      created++;
    }
    return { created };
  }

  private async sendLockerPickupPin(parcel: any, locker: any, compartmentCode: string, code: string): Promise<void> {
    const recipients = [parcel.recipientPhone, parcel.senderPhone].filter(Boolean).map(String);
    for (const to of recipients) {
      try {
        await notificationService.sendViaProvider({
          channel: 'sms',
          to,
          type: 'locker.parcel_stored',
          variables: {
            awb: String(parcel.trackingNumber || ''),
            lockerName: String(locker.name || ''),
            lockerAddress: String(locker.address || ''),
            compartment: compartmentCode,
            code,
          },
        });
      } catch {
        /* SMS failure must not roll back the locker store */
      }
    }
  }

  private async sendLockerOverdueNotice(parcel: any, locker: any, compartmentCode: string): Promise<void> {
    const recipients = [parcel.recipientPhone, parcel.senderPhone].filter(Boolean).map(String);
    for (const to of recipients) {
      try {
        await notificationService.sendViaProvider({
          channel: 'sms',
          to,
          type: 'locker.parcel_overdue',
          variables: {
            awb: String(parcel.trackingNumber || ''),
            lockerName: String(locker.name || ''),
            lockerAddress: String(locker.address || ''),
            compartment: compartmentCode,
          },
        });
      } catch {
        /* notification is best effort */
      }
    }
  }

  /**
   * Cancel every still-reserved locker leg for a parcel (parcel cancellation).
   * Safe to call inside the parcel cancellation transaction.
   */
  async cancelForParcel(parcelId: string, actor: Actor, existingSession?: mongoose.ClientSession) {
    const session = existingSession || await mongoose.startSession();
    const ownsSession = !existingSession;
    try {
      if (ownsSession) session.startTransaction();
      const bookings = await LockerBooking.find({
        parcelId,
        status: { $in: ['RESERVED', 'AWAITING_DROP'] },
      }).session(session).lean();
      const parcelRow: any = await Parcel.findById(parcelId).select('trackingNumber').session(session).lean();

      for (const booking of bookings) {
        if (booking.compartmentId) {
          const released = await LockerCompartment.findOneAndUpdate(
            {
              _id: booking.compartmentId,
              lockerId: booking.lockerId,
              status: LockerStatus.RESERVED,
              reservedBy: String(booking._id),
            },
            { $set: { status: LockerStatus.AVAILABLE }, $unset: { reservedBy: 1, reservedAt: 1, reservationExpiresAt: 1 } },
            { session, new: true },
          ).lean();
          if (released) {
            await ParcelLocker.updateOne(
              { _id: booking.lockerId },
              { $inc: { availableSlots: 1, reservedSlots: -1 } },
              { session },
            );
          }
        }
        await LockerBooking.updateOne(
          { _id: booking._id, status: { $in: ['RESERVED', 'AWAITING_DROP'] } },
          { $set: { status: 'CANCELLED', cancelledAt: new Date() } },
          { session },
        );
        await this.enqueueBookingEvent(
          'locker.booking.updated',
          { ...booking, status: 'CANCELLED' },
          parcelRow?.trackingNumber,
          session,
        );
      }

      // A paid locker fee must not stay marked paid after the whole parcel is
      // cancelled. Refund in the same transaction when no locker leg remains.
      const parcel: any = await Parcel.findById(parcelId)
        .select('lockerFeePaymentId')
        .session(session)
        .lean();
      if (parcel?.lockerFeePaymentId) {
        const activeBooking = await LockerBooking.exists({
          parcelId,
          status: { $in: ['RESERVED', 'AWAITING_DROP', 'STORED'] },
        }).session(session);
        if (!activeBooking) {
          const payment: any = await Payment.findById(parcel.lockerFeePaymentId)
            .session(session)
            .lean();
          const wasPaid = ['COMPLETED', 'REFUNDED'].includes(String(payment?.status || ''));
          if (payment && wasPaid) {
            await Payment.updateOne(
              { _id: payment._id, status: 'COMPLETED' },
              { $set: { status: 'REFUNDED', refundedAt: new Date(), note: `${payment.note || 'Locker fee'} · refunded on parcel cancellation` } },
              { session },
            );
          } else if (OPEN_PAYMENT_STATUSES.includes(String(payment?.status))) {
            await Payment.updateOne(
              { _id: payment._id, status: { $in: OPEN_PAYMENT_STATUSES } },
              { $set: { status: 'FAILED', note: `${payment.note || 'Locker fee'} · parcel cancelled before payment` } },
              { session },
            );
          }
          await LockerBooking.updateMany(
            { parcelId, paymentId: String(parcel.lockerFeePaymentId) },
            { $set: { paymentStatus: wasPaid ? 'REFUNDED' : 'NOT_REQUIRED' } },
            { session },
          );
          const feeBookings: any[] = await LockerBooking.find({
            parcelId,
            paymentId: String(parcel.lockerFeePaymentId),
          }).session(session).lean();
          for (const feeBooking of feeBookings) {
            await this.enqueueBookingEvent('locker.booking.updated', feeBooking, parcelRow?.trackingNumber, session);
          }
          await Parcel.updateOne(
            { _id: parcelId },
            { $set: { lockerFeeStatus: wasPaid ? 'REFUNDED' : 'NOT_REQUIRED' } },
            { session },
          );
        }
      }

      if (ownsSession) await session.commitTransaction();
      return { cancelled: bookings.length };
    } catch (error) {
      if (ownsSession) await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      if (ownsSession) session.endSession();
    }
  }

  /** Release all expired reservations. Intended for a scheduled runner/admin action. */
  async expireDue(now = new Date()) {
    const due = await LockerBooking.find({
      status: { $in: ['RESERVED', 'AWAITING_DROP'] },
      holdExpiresAt: { $lte: now },
    }).select('_id').lean();

    let expired = 0;
    for (const row of due) {
      const booking: any = await LockerBooking.findById(row._id).lean();
      if (!booking) continue;
      const session = await mongoose.startSession();
      try {
        session.startTransaction();
        if (booking.compartmentId) {
          const released = await LockerCompartment.findOneAndUpdate(
            { _id: booking.compartmentId, lockerId: booking.lockerId, status: LockerStatus.RESERVED, reservedBy: String(booking._id) },
            { $set: { status: LockerStatus.AVAILABLE }, $unset: { reservedBy: 1, reservedAt: 1, reservationExpiresAt: 1 } },
            { session, new: true },
          ).lean();
          if (released) {
            await ParcelLocker.updateOne(
              { _id: booking.lockerId },
              { $inc: { availableSlots: 1, reservedSlots: -1 } },
              { session },
            );
          }
        }
        await LockerBooking.updateOne(
          { _id: booking._id, status: { $in: ['RESERVED', 'AWAITING_DROP'] } },
          { $set: { status: 'EXPIRED', cancelledAt: now } },
          { session },
        );
        const expiredParcel: any = await Parcel.findById(booking.parcelId).select('trackingNumber').lean();
        await this.enqueueBookingEvent(
          'locker.booking.updated',
          { ...booking, status: 'EXPIRED' },
          expiredParcel?.trackingNumber,
          session,
        );
        await session.commitTransaction();
        expired++;
      } catch {
        await session.abortTransaction().catch(() => undefined);
      } finally {
        session.endSession();
      }
    }
    return { expired };
  }
}

export const lockerBookingService = new LockerBookingService();
export default LockerBookingService;
