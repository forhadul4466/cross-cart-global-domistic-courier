import {
  ParcelLocker,
  LockerCompartment,
  LockerAccessLog,
  LockerBooking,
  Parcel,
  TrackingEvent,
} from '@dbmodels/models/index.js';
import { AuditAction, LockerStatus, ParcelStatus } from '@core/types/index.js';
import { NotFoundError, BadRequestError, UnauthorizedError } from '@core/errors/index.js';
import { parsePagination } from '@core/utils/helpers.js';
import { auditService } from '@core/audit/audit.service.js';
import { config } from '@config/index.js';
import { NotificationService } from '@modules/notification/services/notification.service.js';
import { getRedis } from '@infra/cache/redis.js';
import mongoose from 'mongoose';
import crypto from 'crypto';

const PAIRING_CODE_TTL_MS = 15 * 60 * 1000;
const KIOSK_UNLOCK_WINDOW_MS = 5 * 60 * 1000;
const KIOSK_MAX_FAILED_ATTEMPTS = 15;
const notificationService = new NotificationService();

const sha256 = (value: string): string => crypto.createHash('sha256').update(value, 'utf8').digest('hex');

const randomDigits = (length = 6): string => {
  let out = '';
  for (let i = 0; i < length; i++) out += crypto.randomInt(0, 10).toString();
  return out;
};

const newDeviceKey = (): string => `lk_${crypto.randomBytes(24).toString('hex')}`;

/** Constant-time comparison of a presented secret with a stored SHA-256 hash. */
const hashMatches = (presented: string, storedHash?: string | null): boolean => {
  if (!storedHash) return false;
  const a = Buffer.from(sha256(presented), 'hex');
  const b = Buffer.from(storedHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

const rowLabel = (row: number): string =>
  row < 26 ? String.fromCharCode(65 + row) : `R${row + 1}`;

/** Drop the public tracking cache entry for a parcel (best effort). */
const invalidateTrackingCache = async (trackingNumber?: string | null): Promise<void> => {
  if (!trackingNumber) return;
  try {
    await getRedis().del(`tracking:${trackingNumber}`);
  } catch {
    /* cache is optional */
  }
};

type Actor = { id: string; role: string };

export class LockerService {
  async create(data: any) {
    const totalSlots = Number(data.totalSlots);
    if (!Number.isInteger(totalSlots) || totalSlots < 1) {
      throw new BadRequestError('totalSlots must be a whole number of at least 1');
    }

    const doc = await ParcelLocker.create({
      code: String(data.code || '').trim().toUpperCase(),
      name: data.name,
      address: data.address,
      city: data.city,
      district: data.district,
      division: data.division,
      postalCode: data.postalCode,
      latitude: data.latitude,
      longitude: data.longitude,
      deliveryArea: data.deliveryArea,
      totalSlots,
      availableSlots: totalSlots,
      lockerFee: Number(data.lockerFee || 0),
      temperature: data.temperature,
    });
    const locker = (doc as any).toObject();

    const compartments = [];
    const sizeTypes = ['SMALL', 'MEDIUM', 'LARGE', 'XLARGE'];
    let counter = 0;

    for (let row = 0; row < Math.ceil(totalSlots / 10); row++) {
      for (let col = 0; col < 10 && counter < totalSlots; col++) {
        compartments.push({
          lockerId: locker._id,
          code: `${rowLabel(row)}${col + 1}`,
          size: sizeTypes[Math.floor(counter / 4) % sizeTypes.length],
          status: LockerStatus.AVAILABLE,
        });
        counter++;
      }
    }

    await LockerCompartment.insertMany(compartments);

    return { ...locker, id: locker._id };
  }

  async list(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (query.district) filter.district = query.district;
    if (query.status) filter.status = query.status;

    const [data, total] = await Promise.all([
      ParcelLocker.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      ParcelLocker.countDocuments(filter),
    ]);

    return {
      data: data.map((l: any) => ({
        ...l,
        id: l._id,
        kioskPaired: Boolean(l.kioskKeyIssuedAt),
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async getById(id: string) {
    const locker: any = await ParcelLocker.findById(id).lean();
    if (!locker) throw new NotFoundError('Locker not found');

    const [compartments, parcels] = await Promise.all([
      LockerCompartment.find({ lockerId: id }).sort({ code: 1 }).lean(),
      Parcel.find({ lockerId: id, status: { $ne: ParcelStatus.DELIVERED } })
        .select('trackingNumber recipientName status lockerCompartmentCode lockerStoredAt')
        .lean(),
    ]);

    return {
      ...locker,
      id: locker._id,
      kioskPaired: Boolean(locker.kioskKeyIssuedAt),
      compartments: compartments.map((c: any) => ({ ...c, id: c._id })),
      parcels: parcels.map((p: any) => ({ ...p, id: p._id })),
    };
  }

  /**
   * Store a parcel in the first free (optionally size-matched) compartment.
   * The access code is issued now and is the only credential that can open
   * this compartment later (the public tracking number is never enough).
   */
  async assignCompartment(
    lockerId: string,
    data: { parcelId: string; size?: string },
    actor?: Actor,
  ) {
    const locker: any = await ParcelLocker.findById(lockerId).lean();
    if (!locker) throw new NotFoundError('Locker not found');
    if (!locker.isActive) throw new BadRequestError('Locker is not active');
    if ([LockerStatus.MAINTENANCE, LockerStatus.OFFLINE].includes(locker.status)) {
      throw new BadRequestError(`Locker is ${String(locker.status).toLowerCase()} and cannot accept parcels`);
    }
    if (Number(locker.availableSlots) <= 0) throw new BadRequestError('No available compartments');

    const parcel: any = await Parcel.findById(data.parcelId).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');
    if (parcel.lockerId) throw new BadRequestError('Parcel is already stored in a locker');
    if ([ParcelStatus.DELIVERED, ParcelStatus.CANCELLED, ParcelStatus.RETURNED].includes(parcel.status)) {
      throw new BadRequestError(`A ${String(parcel.status).toLowerCase()} parcel cannot be stored in a locker`);
    }
    // COD must be collected in person by a rider: a locker compartment can
    // never collect or record the cash, so COD parcels are rejected outright.
    if (Number(parcel.codAmount || 0) > 0) {
      throw new BadRequestError('COD parcels cannot be stored in lockers; COD must be collected by a rider at delivery');
    }

    const sizeFilter: Record<string, any> = { lockerId, status: LockerStatus.AVAILABLE, isActive: true };
    if (data.size) sizeFilter.size = data.size;

    // A fresh access code is issued for every locker drop-off; the
    // compartment code itself is never an access secret.
    const accessCode = randomDigits(6);

    const session = await mongoose.startSession();
    let compartment: any = null;
    try {
      session.startTransaction();

      // Claim one compartment atomically so two concurrent assigns cannot
      // take the same slot.
      compartment = await LockerCompartment.findOneAndUpdate(
        sizeFilter,
        { $set: { status: LockerStatus.OCCUPIED, occupiedBy: data.parcelId, openedAt: new Date() } },
        { session, sort: { code: 1 }, new: true },
      ).lean();
      if (!compartment) throw new BadRequestError('No suitable compartment available');

      await ParcelLocker.findByIdAndUpdate(lockerId, {
        $inc: { availableSlots: -1, occupiedSlots: 1 },
      }, { session });

      await Parcel.findByIdAndUpdate(data.parcelId, {
        $set: {
          lockerId,
          lockerCode: accessCode,
          lockerCompartmentCode: compartment.code,
          lockerStoredAt: new Date(),
          status: ParcelStatus.OUT_FOR_DELIVERY,
        },
      }, { session });

      await TrackingEvent.create([{
        parcelId: data.parcelId,
        status: ParcelStatus.OUT_FOR_DELIVERY,
        location: [locker.name, locker.address].filter(Boolean).join(', '),
        note: `Parcel stored in locker ${locker.name}, compartment ${compartment.code}`,
        createdBy: actor?.id || 'system',
        metadata: { lockerId, compartmentId: compartment._id, compartmentCode: compartment.code, source: actor?.role || 'SYSTEM' },
      }], { session });

      await session.commitTransaction();
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }

    await invalidateTrackingCache(parcel.trackingNumber);
    await this.notifyLockerStored(parcel, locker, compartment.code, accessCode);

    await auditService.record({
      action: AuditAction.PARCEL_UPDATED,
      actorId: actor?.id || 'system',
      actorRole: actor?.role || 'SYSTEM',
      resourceType: 'parcel',
      resourceId: data.parcelId,
      details: {
        event: 'parcel_stored_in_locker',
        lockerId,
        lockerCode: locker.code,
        compartment: compartment.code,
      },
    });

    return {
      compartment: (compartment as any).code,
      locker: locker.name,
      lockerId,
      code: accessCode,
      parcelId: data.parcelId,
      trackingNumber: parcel.trackingNumber,
    };
  }

  async unlockCompartment(
    lockerId: string,
    compartmentId: string,
    data: { otp?: string; qrCode?: string; qr?: string },
    actor?: Actor,
  ) {
    const [locker, compartment] = await Promise.all([
      ParcelLocker.findById(lockerId).lean(),
      LockerCompartment.findOne({ _id: compartmentId, lockerId }).lean(),
    ]);
    if (!locker) throw new NotFoundError('Locker not found');
    if (!compartment) throw new NotFoundError('Compartment not found');
    if ((compartment as any).status !== LockerStatus.OCCUPIED || !(compartment as any).occupiedBy) {
      throw new BadRequestError('Compartment is not occupied');
    }

    const qr = data.qrCode || data.qr;
    const otp = data.otp != null ? String(data.otp) : undefined;
    // Staff may open a compartment for maintenance / support. Everyone else
    // must present a valid OTP or QR credential.
    const staffRoles = ['SUPER_ADMIN', 'ADMIN', 'HUB_MANAGER', 'HUB_OPERATOR', 'SUPPORT_MANAGER', 'SUPPORT_AGENT'];
    const isStaffOverride = !!actor && staffRoles.includes(actor.role);
    if (!isStaffOverride && !otp && !qr) {
      throw new BadRequestError('An OTP or QR code is required to unlock this compartment');
    }

    const parcel: any = await Parcel.findById((compartment as any).occupiedBy).lean();
    if (!parcel) throw new NotFoundError('Parcel for this compartment was not found');

    // The tracking number is printed on every label and known to the sender,
    // the recipient and support — it is a locator, never a credential. The
    // only valid unlock credentials are the compartment access code
    // (parcel.lockerCode, issued at drop-off) and the parcel deliveryOtp.
    const validOtp = !!otp
      && (otp === (parcel as any).lockerCode || otp === (parcel as any).deliveryOtp);
    const validQr = !!qr && qr === (parcel as any).lockerCode;

    if (!isStaffOverride && !validOtp && !validQr) {
      await LockerAccessLog.create({
        lockerId,
        compartmentId,
        accessType: otp ? 'OTP' : 'QR',
        accessedBy: actor?.id || 'KIOSK',
        status: 'FAILED',
        metadata: { reason: 'invalid_credential', source: actor?.role || 'SYSTEM' },
      });
      throw new BadRequestError('Invalid OTP or QR code');
    }

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      const released = await LockerCompartment.findOneAndUpdate(
        { _id: compartmentId, lockerId, status: LockerStatus.OCCUPIED },
        { $set: { status: LockerStatus.AVAILABLE, closedAt: new Date() }, $unset: { occupiedBy: 1, openedAt: 1 } },
        { session, new: true },
      ).lean();
      if (!released) throw new BadRequestError('Compartment is no longer occupied');

      await ParcelLocker.findByIdAndUpdate(lockerId, {
        $inc: { availableSlots: 1, occupiedSlots: -1 },
      }, { session });

      await Parcel.findByIdAndUpdate((parcel as any)._id, {
        $set: { status: ParcelStatus.DELIVERED, deliveredAt: new Date() },
        $unset: {
          lockerId: 1,
          lockerCode: 1,
          lockerCompartmentCode: 1,
          lockerStoredAt: 1,
        },
      }, { session });

      await TrackingEvent.create([{
        parcelId: (parcel as any)._id,
        status: ParcelStatus.DELIVERED,
        location: [locker.name, locker.address].filter(Boolean).join(', '),
        note: `Picked up from locker ${locker.name}, compartment ${(compartment as any).code}`,
        createdBy: actor?.id || 'locker-kiosk',
        metadata: { lockerId, compartmentId, compartmentCode: (compartment as any).code, source: actor?.role || 'KIOSK' },
      }], { session });

      await LockerAccessLog.create([{
        lockerId,
        compartmentId,
        accessType: otp ? 'OTP' : qr ? 'QR' : 'STAFF',
        accessedBy: actor?.id || 'KIOSK',
        status: 'SUCCESS',
        metadata: { parcelId: (parcel as any)._id, trackingNumber: (parcel as any).trackingNumber, source: actor?.role || 'SYSTEM' },
      }], { session });

      await session.commitTransaction();
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }

    await invalidateTrackingCache(parcel.trackingNumber);

    return {
      unlocked: true,
      compartment: (compartment as any).code,
      parcelId: (parcel as any)._id,
      trackingNumber: (parcel as any).trackingNumber,
    };
  }

  /** Admin generates a short-lived pairing code for a locker display. */
  async issueKioskPairing(lockerId: string, actor: Actor) {
    const locker: any = await ParcelLocker.findById(lockerId)
      .select('+pairingCodeHash +kioskStaffPinHash +pendingStaffPinHash')
      .lean();
    if (!locker) throw new NotFoundError('Locker not found');

    const pairingCode = randomDigits(6);
    const staffPin = randomDigits(6);
    const expiresAt = new Date(Date.now() + PAIRING_CODE_TTL_MS);

    await ParcelLocker.updateOne(
      { _id: lockerId },
      {
        $set: {
          pairingCodeHash: sha256(pairingCode),
          pairingCodeExpiresAt: expiresAt,
          // Activated only when the display redeems the pairing code, so an
          // abandoned pairing attempt does not break the current display.
          pendingStaffPinHash: sha256(staffPin),
        },
      },
    );

    await auditService.record({
      action: AuditAction.SETTINGS_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'locker',
      resourceId: lockerId,
      details: { event: 'kiosk_pairing_code_issued', lockerCode: locker.code },
    });

    return {
      lockerId,
      lockerCode: locker.code,
      lockerName: locker.name,
      pairingCode,
      staffPin,
      expiresAt,
    };
  }

  /** Public endpoint used once by the display: exchange a pairing code for a device key. */
  async pairKiosk(data: { code?: string; pairingCode?: string }) {
    const code = String(data.code || '').trim().toUpperCase();
    const pairingCode = String(data.pairingCode || '').trim();
    if (!code || !pairingCode) {
      throw new BadRequestError('Locker code and pairing code are required');
    }

    const locker: any = await ParcelLocker.findOne({ code })
      .select('+pairingCodeHash +pendingStaffPinHash +kioskStaffPinHash')
      .lean();
    if (!locker || !locker.pairingCodeHash) {
      throw new BadRequestError('Invalid locker code or pairing code');
    }
    if (locker.isActive === false) {
      throw new BadRequestError('This locker is inactive. Enable it in Admin → Lockers before pairing.');
    }
    if (locker.pairingCodeExpiresAt && new Date(locker.pairingCodeExpiresAt).getTime() < Date.now()) {
      throw new BadRequestError('This pairing code has expired. Generate a new code in Admin → Lockers.');
    }
    if (!hashMatches(pairingCode, locker.pairingCodeHash)) {
      throw new BadRequestError('Invalid locker code or pairing code');
    }

    const deviceKey = newDeviceKey();
    const set: Record<string, any> = {
      kioskKeyHash: sha256(deviceKey),
      kioskKeyIssuedAt: new Date(),
      lastPingAt: new Date(),
    };
    // A new pairing may carry a new staff PIN. Promote it only now, when the
    // display actually redeems the code.
    if (locker.pendingStaffPinHash) set.kioskStaffPinHash = locker.pendingStaffPinHash;
    await ParcelLocker.updateOne(
      { _id: locker._id },
      {
        $set: set,
        $unset: { pairingCodeHash: 1, pairingCodeExpiresAt: 1, pendingStaffPinHash: 1 },
      },
    );

    return {
      lockerId: locker._id,
      lockerCode: locker.code,
      lockerName: locker.name,
      deviceKey,
    };
  }

  async authenticateKiosk(deviceKey: string) {
    if (!deviceKey) throw new UnauthorizedError('Locker display is not paired');
    const locker: any = await ParcelLocker.findOne({
      kioskKeyHash: sha256(deviceKey),
      isActive: true,
    }).lean();
    if (!locker) {
      throw new UnauthorizedError('This locker display is not paired, or its access was revoked');
    }
    return locker;
  }

  async getKioskInfo(lockerId: string) {
    const [locker, compartments] = await Promise.all([
      ParcelLocker.findById(lockerId)
        .select('code name address city district division postalCode status totalSlots availableSlots occupiedSlots temperature isActive lastPingAt')
        .lean(),
      LockerCompartment.find({ lockerId }).sort({ code: 1 }).select('code size status isActive').lean(),
    ]);
    if (!locker) throw new NotFoundError('Locker not found');

    await ParcelLocker.updateOne({ _id: lockerId }, { $set: { lastPingAt: new Date() } });

    const occupied = compartments.filter((c: any) => c.status === LockerStatus.OCCUPIED).length;
    const available = compartments.filter((c: any) => c.status === LockerStatus.AVAILABLE && c.isActive !== false).length;

    return {
      locker: { ...(locker as any), id: (locker as any)._id, kioskPaired: true },
      compartments: compartments.map((c: any) => ({
        id: c._id,
        code: c.code,
        size: c.size,
        status: c.status,
        isActive: c.isActive !== false,
      })),
      stats: {
        total: compartments.length,
        occupied,
        available,
      },
      serverTime: new Date().toISOString(),
    };
  }

  async kioskHeartbeat(lockerId: string) {
    await ParcelLocker.updateOne({ _id: lockerId }, { $set: { lastPingAt: new Date() } });
    const locker = await ParcelLocker.findById(lockerId).select('status isActive').lean();
    return {
      ok: true,
      status: (locker as any)?.status || 'UNKNOWN',
      serverTime: new Date().toISOString(),
    };
  }

  /** Customer pickup at the display: the credential is always required, even though the device is authenticated. */
  async kioskUnlock(lockerId: string, data: { otp?: string; qr?: string }) {
    const code = String(data.otp || data.qr || '').trim();
    if (!code) throw new BadRequestError('Enter the 6-digit pickup PIN or scan the QR code');

    const since = new Date(Date.now() - KIOSK_UNLOCK_WINDOW_MS);
    const failedAttempts = await LockerAccessLog.countDocuments({
      lockerId,
      status: 'FAILED',
      createdAt: { $gte: since },
    });
    if (failedAttempts >= KIOSK_MAX_FAILED_ATTEMPTS) {
      throw new BadRequestError('Too many invalid attempts. Please wait 5 minutes and try again.');
    }

    const compartments = await LockerCompartment.find({
      lockerId,
      status: LockerStatus.OCCUPIED,
      occupiedBy: { $exists: true, $ne: null },
    }).select('_id code occupiedBy').lean();
    if (compartments.length === 0) {
      throw new BadRequestError('No parcels are waiting in this locker right now');
    }

    const parcel: any = await Parcel.findOne({
      _id: { $in: compartments.map((c: any) => c.occupiedBy) },
      $or: [{ lockerCode: code }, { deliveryOtp: code }],
    }).select('_id trackingNumber lockerCode deliveryOtp status').lean();

    const compartment = parcel
      ? compartments.find((c: any) => String(c.occupiedBy) === String(parcel._id))
      : null;

    if (!parcel || !compartment) {
      await LockerAccessLog.create({
        lockerId,
        accessType: data.qr ? 'QR' : 'OTP',
        accessedBy: 'KIOSK',
        status: 'FAILED',
        metadata: { reason: 'no_matching_parcel', source: 'KIOSK' },
      });
      throw new BadRequestError('Invalid PIN or QR code. Please check the code and try again.');
    }
    if (parcel.status === ParcelStatus.RETURN_REQUESTED) {
      throw new BadRequestError('The pickup deadline has passed. This parcel is being returned to the hub.');
    }
    if (!config.locker.paymentDummyMode) {
      const booking: any = await LockerBooking.findOne({
        parcelId: String(parcel._id),
        lockerId,
        direction: 'DESTINATION_PICKUP',
        status: 'STORED',
      }).lean();
      if (Number(parcel.codAmount || 0) > 0 && parcel.paymentStatus !== 'PAID') {
        throw new BadRequestError('COD payment must be completed before the locker opens');
      }
      if (booking && Number(booking.feeAmount || 0) > 0 && booking.paymentStatus !== 'PAID') {
        throw new BadRequestError('Locker fee is not paid yet');
      }
    }

    const credential = data.qr ? { qr: code } : { otp: code };
    const result = await this.unlockCompartment(
      lockerId,
      String((compartment as any)._id),
      credential,
      { id: 'locker-kiosk', role: 'LOCKER_KIOSK' },
    );

    await LockerBooking.updateOne(
      {
        parcelId: String(parcel._id),
        lockerId,
        direction: 'DESTINATION_PICKUP',
        status: 'STORED',
      },
      {
        $set: { status: 'COLLECTED', collectedAt: new Date() },
        $unset: { pickupCodeHash: 1, pickupDeadlineAt: 1 },
      },
    );

    return result;
  }

  /** Staff drop-off at the display: requires the locker staff PIN. */
  async kioskAssign(lockerId: string, data: { staffPin?: string; trackingNumber?: string; size?: string }) {
    await this.assertKioskStaffPin(lockerId, data.staffPin);
    const trackingNumber = String(data.trackingNumber || '').trim().toUpperCase();
    if (!trackingNumber) throw new BadRequestError('Tracking number is required');

    const parcel: any = await Parcel.findOne({
      trackingNumber: { $regex: `^${trackingNumber.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
    }).select('_id trackingNumber').lean();
    if (!parcel) throw new NotFoundError(`No parcel found for ${trackingNumber}`);

    return this.assignCompartment(lockerId, { parcelId: String(parcel._id), size: data.size }, {
      id: 'locker-kiosk',
      role: 'LOCKER_KIOSK',
    });
  }

  /** Recent access trail for the staff screen. */
  async kioskAccessLogs(lockerId: string, data: { staffPin?: string; limit?: number }) {
    await this.assertKioskStaffPin(lockerId, data.staffPin);
    const limit = Math.min(50, Math.max(1, Number(data.limit) || 20));

    const [logs, compartments] = await Promise.all([
      LockerAccessLog.find({ lockerId }).sort({ createdAt: -1 }).limit(limit).lean(),
      LockerCompartment.find({ lockerId }).select('_id code').lean(),
    ]);
    const codeById = new Map(compartments.map((c: any) => [String(c._id), c.code]));

    return {
      logs: logs.map((log: any) => ({
        id: log._id,
        compartmentCode: log.compartmentId ? codeById.get(String(log.compartmentId)) || null : null,
        accessType: log.accessType,
        status: log.status,
        trackingNumber: log.metadata?.trackingNumber || null,
        source: log.metadata?.source || null,
        createdAt: log.createdAt,
      })),
    };
  }

  async kioskSetMaintenance(lockerId: string, data: { staffPin?: string; status?: string }) {
    await this.assertKioskStaffPin(lockerId, data.staffPin);
    const status = String(data.status || '').toUpperCase();
    if (![LockerStatus.AVAILABLE, LockerStatus.MAINTENANCE].includes(status as LockerStatus)) {
      throw new BadRequestError('Status must be AVAILABLE or MAINTENANCE');
    }
    await ParcelLocker.updateOne({ _id: lockerId }, { $set: { status } });
    return { status };
  }

  async kioskUnpair(lockerId: string, data: { staffPin?: string }) {
    await this.assertKioskStaffPin(lockerId, data.staffPin);
    await ParcelLocker.updateOne(
      { _id: lockerId },
      {
        $unset: {
          kioskKeyHash: 1,
          kioskKeyIssuedAt: 1,
          kioskStaffPinHash: 1,
          pendingStaffPinHash: 1,
          pairingCodeHash: 1,
          pairingCodeExpiresAt: 1,
        },
      },
    );
    return { paired: false };
  }

  /** Admin-side revoke. Keeps the locker and its parcels, only removes display access. */
  async revokeKiosk(lockerId: string, actor: Actor) {
    const locker = await ParcelLocker.findById(lockerId).lean();
    if (!locker) throw new NotFoundError('Locker not found');
    await ParcelLocker.updateOne(
      { _id: lockerId },
      {
        $unset: {
          kioskKeyHash: 1,
          kioskKeyIssuedAt: 1,
          kioskStaffPinHash: 1,
          pendingStaffPinHash: 1,
          pairingCodeHash: 1,
          pairingCodeExpiresAt: 1,
        },
      },
    );
    await auditService.record({
      action: AuditAction.SETTINGS_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'locker',
      resourceId: lockerId,
      details: { event: 'kiosk_display_revoked', lockerCode: (locker as any).code },
    });
    return { paired: false };
  }

  private async assertKioskStaffPin(lockerId: string, staffPin?: string): Promise<void> {
    if (!staffPin) throw new UnauthorizedError('Staff PIN is required');
    const locker: any = await ParcelLocker.findById(lockerId).select('+kioskStaffPinHash').lean();
    if (!locker) throw new NotFoundError('Locker not found');
    if (!locker.kioskStaffPinHash) {
      throw new BadRequestError('This display has no staff PIN. Generate a new pairing code in Admin → Lockers.');
    }
    if (!hashMatches(String(staffPin), locker.kioskStaffPinHash)) {
      throw new UnauthorizedError('Invalid staff PIN');
    }
  }

  private async notifyLockerStored(parcel: any, locker: any, compartmentCode: string, accessCode: string): Promise<void> {
    if (!parcel?.recipientPhone) return;
    try {
      await notificationService.sendViaProvider({
        channel: 'sms',
        to: String(parcel.recipientPhone),
        type: 'locker.parcel_stored',
        variables: {
          awb: String(parcel.trackingNumber || ''),
          lockerName: String(locker.name || ''),
          lockerAddress: String(locker.address || ''),
          compartment: compartmentCode,
          code: accessCode,
        },
      });
    } catch {
      /* SMS provider failure must not roll back a successful locker assignment */
    }
  }

  async getOccupancyStats() {
    const lockers = await ParcelLocker.find()
      .select('name code district totalSlots availableSlots occupiedSlots status lastPingAt kioskKeyIssuedAt')
      .lean();

    const totalSlots = lockers.reduce((s, l: any) => s + l.totalSlots, 0);
    const totalAvailable = lockers.reduce((s, l: any) => s + l.availableSlots, 0);
    const totalOccupied = lockers.reduce((s, l: any) => s + l.occupiedSlots, 0);

    return {
      lockers: lockers.map((l: any) => ({
        ...l,
        id: l._id,
        kioskPaired: Boolean(l.kioskKeyIssuedAt),
      })),
      summary: {
        totalLockers: lockers.length,
        totalSlots,
        totalAvailable,
        totalOccupied,
        utilizationPct: totalSlots > 0 ? Math.round((totalOccupied / totalSlots) * 100) : 0,
      },
    };
  }

  async updateStatus(id: string, data: { status: LockerStatus }) {
    const locker = await ParcelLocker.findById(id).lean();
    if (!locker) throw new NotFoundError('Locker not found');
    const updated = await ParcelLocker.findByIdAndUpdate(id, { $set: { status: data.status } }, { returnDocument: 'after' }).lean();
    return { ...(updated as any), id: (updated as any)._id };
  }

  /**
   * Admin/support compartment setup. A1, A10, ... can each get their own size
   * and can be taken out of service. Occupied or reserved compartments cannot
   * be deactivated; size changes are allowed so hardware can be corrected
   * without waiting for a parcel to leave.
   */
  async updateCompartments(
    lockerId: string,
    data: { compartments?: Array<{ id?: string; size?: string; isActive?: boolean }> },
    actor: Actor,
  ) {
    const items = Array.isArray(data?.compartments) ? data.compartments : [];
    if (items.length === 0) throw new BadRequestError('At least one compartment update is required');
    if (items.length > 500) throw new BadRequestError('Too many compartment updates (maximum 500)');

    const locker: any = await ParcelLocker.findById(lockerId).lean();
    if (!locker) throw new NotFoundError('Locker not found');

    const compartments: any[] = await LockerCompartment.find({ lockerId }).lean();
    const byId = new Map(compartments.map((compartment) => [String(compartment._id), compartment]));
    const sizes = ['SMALL', 'MEDIUM', 'LARGE', 'XLARGE'];
    const seen = new Set<string>();
    const updates: Array<{ id: string; patch: Record<string, any>; code: string }> = [];

    for (const item of items) {
      const id = String(item?.id || '');
      if (!id) throw new BadRequestError('Every compartment update needs an id');
      if (seen.has(id)) throw new BadRequestError(`Duplicate compartment update: ${id}`);
      seen.add(id);

      const current = byId.get(id);
      if (!current) throw new BadRequestError(`Compartment ${id} does not belong to this locker`);

      const patch: Record<string, any> = {};
      if (item.size !== undefined) {
        const size = String(item.size).toUpperCase();
        if (!sizes.includes(size)) {
          throw new BadRequestError(`Invalid compartment size for ${current.code}: ${item.size}`);
        }
        patch.size = size;
      }

      if (item.isActive !== undefined) {
        const nextActive = Boolean(item.isActive);
        const currentActive = current.isActive !== false;
        if (nextActive !== currentActive) {
          if (!nextActive && current.status !== LockerStatus.AVAILABLE) {
            throw new BadRequestError(
              `Compartment ${current.code} is ${String(current.status).toLowerCase()} and cannot be deactivated`,
            );
          }
          patch.isActive = nextActive;
        }
      }

      if (Object.keys(patch).length > 0) {
        updates.push({ id, patch, code: current.code });
      }
    }

    if (updates.length > 0) {
      await LockerCompartment.bulkWrite(
        updates.map((update) => ({
          updateOne: {
            filter: { _id: update.id, lockerId },
            update: { $set: update.patch },
          },
        })),
      );

      // Keep the locker counters in sync after taking a free compartment out
      // of service (or bringing it back).
      if (updates.some((update) => update.patch.isActive !== undefined)) {
        const availableSlots = await LockerCompartment.countDocuments({
          lockerId,
          status: LockerStatus.AVAILABLE,
          isActive: { $ne: false },
        });
        await ParcelLocker.updateOne({ _id: lockerId }, { $set: { availableSlots } });
      }

      await auditService.record({
        action: AuditAction.SETTINGS_UPDATED,
        actorId: actor.id,
        actorRole: actor.role,
        resourceType: 'locker',
        resourceId: lockerId,
        details: {
          event: 'locker_compartments_updated',
          lockerCode: locker.code,
          updates: updates.map((update) => ({ code: update.code, ...update.patch })),
        },
      });
    }

    return this.getById(lockerId);
  }

  /**
   * Recompute the compartment grid codes for a given total slot count.
   * Mirrors the layout used by create(): rows of 10 cells labelled A1.., B1..
   */
  private codesForCount(count: number): string[] {
    const codes: string[] = [];
    const rows = Math.ceil(count / 10);
    for (let row = 0; row < rows; row++) {
      const remaining = count - row * 10;
      const cols = Math.min(10, remaining);
      for (let col = 0; col < cols; col++) codes.push(`${rowLabel(row)}${col + 1}`);
    }
    return codes;
  }

  async update(id: string, data: any) {
    const locker = await ParcelLocker.findById(id).lean();
    if (!locker) throw new NotFoundError('Locker not found');

    const patch: Record<string, any> = {};
    for (const key of ['name', 'address', 'city', 'district', 'division', 'postalCode', 'latitude', 'longitude', 'deliveryArea', 'temperature', 'isActive', 'lockerFee']) {
      if (data[key] !== undefined) patch[key] = key === 'lockerFee' ? Math.max(0, Number(data[key]) || 0) : data[key];
    }
    if (data.status !== undefined) patch.status = data.status;

    // Changing the compartment count: grow adds new compartments, shrink
    // removes only FREE compartments (never ones holding parcels).
    const newTotal = data.totalSlots != null ? Number(data.totalSlots) : null;
    if (newTotal != null && !Number.isInteger(newTotal)) {
      throw new BadRequestError('totalSlots must be a whole number');
    }
    if (newTotal != null && newTotal !== (locker as any).totalSlots) {
      if (newTotal < 1) throw new BadRequestError('totalSlots must be at least 1');

      if (newTotal > (locker as any).totalSlots) {
        const targetCodes = this.codesForCount(newTotal);
        const existing = await LockerCompartment.find({ lockerId: id }).select('code').lean();
        const existingCodes = new Set(existing.map((c: any) => c.code));
        const sizeTypes = ['SMALL', 'MEDIUM', 'LARGE', 'XLARGE'];
        const toAdd = targetCodes
          .filter((code) => !existingCodes.has(code))
          .map((code, idx) => ({
            lockerId: id,
            code,
            size: sizeTypes[Math.floor(idx / 4) % sizeTypes.length],
            status: LockerStatus.AVAILABLE,
          }));
        if (toAdd.length > 0) await LockerCompartment.insertMany(toAdd);
      } else {
        const targetCodes = new Set(this.codesForCount(newTotal));
        const all = await LockerCompartment.find({ lockerId: id }).sort({ code: 1 }).lean();
        const toRemove = all.filter((c: any) => !targetCodes.has((c as any).code));
        const blocked = toRemove.filter((c: any) => (c as any).status !== LockerStatus.AVAILABLE);
        if (blocked.length > 0) {
          throw new BadRequestError('Cannot reduce compartments: some surplus compartments are not empty');
        }
        if (toRemove.length > 0) {
          await LockerCompartment.deleteMany({ _id: { $in: toRemove.map((c: any) => (c as any)._id) } });
        }
      }

      const remainingTotal = await LockerCompartment.countDocuments({ lockerId: id });
      const occupiedTotal = await LockerCompartment.countDocuments({ lockerId: id, status: LockerStatus.OCCUPIED });
      patch.totalSlots = remainingTotal;
      patch.occupiedSlots = occupiedTotal;
      patch.availableSlots = remainingTotal - occupiedTotal;
    }

    const updated = Object.keys(patch).length
      ? await ParcelLocker.findByIdAndUpdate(id, { $set: patch }, { returnDocument: 'after' }).lean()
      : locker;

    const compartments = await LockerCompartment.find({ lockerId: id }).sort({ code: 1 }).lean();
    return {
      ...(updated as any),
      id: (updated as any)._id,
      kioskPaired: Boolean((updated as any).kioskKeyIssuedAt),
      compartments: compartments.map((c: any) => ({ ...c, id: c._id })),
    };
  }

  async remove(id: string) {
    const locker = await ParcelLocker.findById(id).lean();
    if (!locker) throw new NotFoundError('Locker not found');

    const occupied = await LockerCompartment.countDocuments({
      lockerId: id,
      occupiedBy: { $exists: true, $ne: null },
    });
    if (occupied > 0) throw new BadRequestError('Cannot delete locker: compartments still hold parcels');
    const attachedParcels = await Parcel.countDocuments({ lockerId: id });
    if (attachedParcels > 0) throw new BadRequestError('Cannot delete locker: parcels still reference it');

    await LockerCompartment.deleteMany({ lockerId: id });
    await ParcelLocker.deleteOne({ _id: id });
  }
}

export default LockerService;
