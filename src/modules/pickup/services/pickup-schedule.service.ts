import mongoose from 'mongoose';
import {
  Merchant,
  MerchantStore,
  PickupRequest,
  PickupSchedule,
} from '@dbmodels/models/index.js';
import { AuthUser, UserRole } from '@core/types/index.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '@core/errors/index.js';
import { parsePagination } from '@core/utils/helpers.js';
import { eventBus } from '@infra/event-bus/event-bus.js';
import { logger } from '@infra/logger/logger.js';

const DAY_MS = 86_400_000;

type ScheduleLike = {
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  daysOfWeek?: number[];
  dayOfMonth?: number;
  pickupTimeSlot: string;
  startDate: Date | string;
  endDate?: Date | string | null;
};

function dhakaParts(date: Date): { year: number; month: number; day: number; weekday: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    weekday: Math.max(0, weekdays.indexOf(get('weekday'))),
  };
}

/** Parse the start of a slot such as "09:00-12:00" or "09:00". */
function slotStart(slot: string): { hour: number; minute: number } {
  const match = String(slot || '').match(/(\d{1,2}):(\d{2})/);
  if (!match) throw new BadRequestError('pickupTimeSlot must start with a time such as 09:00');
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) throw new BadRequestError('pickupTimeSlot contains an invalid time');
  return { hour, minute };
}

function dhakaInstant(year: number, month: number, day: number, hour: number, minute: number): Date {
  // Bangladesh has no DST; UTC+6 is stable.
  return new Date(Date.UTC(year, month - 1, day, hour - 6, minute, 0, 0));
}

function startOfDhakaDay(value: Date | string): Date {
  const date = new Date(value);
  const { year, month, day } = dhakaParts(date);
  return dhakaInstant(year, month, day, 0, 0);
}

/**
 * Next occurrence of a schedule at or after `from`. Returns null when the
 * schedule has passed its end date.
 */
export function computeNextPickupRun(schedule: ScheduleLike, from = new Date()): Date | null {
  const { hour, minute } = slotStart(schedule.pickupTimeSlot);
  const startBoundary = startOfDhakaDay(schedule.startDate);
  const endBoundary = schedule.endDate
    ? new Date(startOfDhakaDay(schedule.endDate).getTime() + DAY_MS - 1)
    : null;
  const weekdays = Array.isArray(schedule.daysOfWeek) && schedule.daysOfWeek.length > 0
    ? schedule.daysOfWeek.map(Number)
    : [1, 2, 3, 4, 5];

  const cursor = new Date(Math.max(from.getTime(), startBoundary.getTime()));
  const { year, month, day } = dhakaParts(cursor);
  let candidate = dhakaInstant(year, month, day, hour, minute);
  if (candidate.getTime() < Math.max(from.getTime(), startBoundary.getTime())) {
    candidate = new Date(candidate.getTime() + DAY_MS);
  }

  for (let attempt = 0; attempt < 400; attempt += 1) {
    const parts = dhakaParts(candidate);
    if (endBoundary && candidate.getTime() > endBoundary.getTime()) return null;
    const matches =
      schedule.frequency === 'DAILY'
      || (schedule.frequency === 'WEEKLY' && weekdays.includes(parts.weekday))
      || (schedule.frequency === 'MONTHLY' && parts.day === Number(schedule.dayOfMonth || 1));
    if (matches && candidate.getTime() >= startBoundary.getTime()) return candidate;
    candidate = new Date(candidate.getTime() + DAY_MS);
  }
  return null;
}

export class PickupScheduleService {
  private async scope(actor: AuthUser, data: Record<string, any> = {}) {
    if (actor.role === UserRole.MERCHANT || actor.role === UserRole.MERCHANT_STAFF) {
      if (!actor.merchantId) throw new ForbiddenError('No merchant profile');
      const merchant = await Merchant.findById(actor.merchantId)
        .select('verificationStatus isActive')
        .lean();
      if (!merchant || (merchant as any).isActive === false) {
        throw new ForbiddenError('Merchant account is not active');
      }
      if ((merchant as any).verificationStatus !== 'VERIFIED') {
        throw new ForbiddenError('Your merchant account is pending approval');
      }
      return { source: 'MERCHANT' as const, merchantId: String(actor.merchantId), customerId: undefined };
    }

    if (actor.role === UserRole.CUSTOMER) {
      return { source: 'CUSTOMER' as const, merchantId: undefined, customerId: String(actor.id) };
    }

    if (actor.role === UserRole.ADMIN || actor.role === UserRole.SUPER_ADMIN) {
      if (data.merchantId) return { source: 'MERCHANT' as const, merchantId: String(data.merchantId), customerId: undefined };
      if (data.customerId) return { source: 'CUSTOMER' as const, merchantId: undefined, customerId: String(data.customerId) };
    }

    throw new ForbiddenError('Only merchants, customers and admins can manage pickup schedules');
  }

  private async prepare(data: Record<string, any>, actor: AuthUser) {
    const scope = await this.scope(actor, data);
    let store: any = null;
    if (data.storeId && scope.merchantId) {
      store = await MerchantStore.findOne({
        _id: data.storeId,
        merchantId: scope.merchantId,
        isActive: true,
        deletedAt: null,
      }).lean();
      if (!store) throw new NotFoundError('Store not found');
    }

    const address = String(data.address || store?.address || '').trim();
    const city = String(data.city || store?.city || '').trim();
    const district = String(data.district || store?.district || '').trim();
    if (!address || !city || !district) {
      throw new BadRequestError('address, city and district are required (or choose a store with an address)');
    }

    const frequency = String(data.frequency || 'WEEKLY').toUpperCase() as
      | 'DAILY'
      | 'WEEKLY'
      | 'MONTHLY';
    if (!['DAILY', 'WEEKLY', 'MONTHLY'].includes(frequency)) {
      throw new BadRequestError('frequency must be DAILY, WEEKLY or MONTHLY');
    }

    const pickupTimeSlot = String(data.pickupTimeSlot || '').trim();
    slotStart(pickupTimeSlot);

    const startDate = data.startDate ? new Date(data.startDate) : new Date();
    if (Number.isNaN(startDate.getTime())) throw new BadRequestError('startDate is invalid');
    const endDate = data.endDate ? new Date(data.endDate) : null;
    if (endDate && Number.isNaN(endDate.getTime())) throw new BadRequestError('endDate is invalid');
    if (endDate && endDate.getTime() < startDate.getTime()) {
      throw new BadRequestError('endDate must be after startDate');
    }

    const daysOfWeek = Array.isArray(data.daysOfWeek)
      ? [...new Set(data.daysOfWeek.map(Number))].filter((day) => day >= 0 && day <= 6)
      : [];
    const dayOfMonth = data.dayOfMonth != null ? Number(data.dayOfMonth) : undefined;
    if (frequency === 'WEEKLY' && daysOfWeek.length === 0) daysOfWeek.push(1, 2, 3, 4, 5);
    if (frequency === 'MONTHLY' && (!dayOfMonth || dayOfMonth < 1 || dayOfMonth > 28)) {
      throw new BadRequestError('dayOfMonth must be between 1 and 28 for monthly schedules');
    }

    const base = {
      ...scope,
      storeId: store ? String(store._id) : data.storeId,
      storeName: store?.name,
      senderName: data.senderName || store?.contactName || store?.name,
      senderPhone: data.senderPhone || store?.phone,
      address,
      city,
      district,
      latitude: data.latitude ?? store?.latitude,
      longitude: data.longitude ?? store?.longitude,
      deliveryArea: data.deliveryArea ?? store?.deliveryArea,
      instructions: data.instructions,
      frequency,
      daysOfWeek,
      dayOfMonth,
      pickupTimeSlot,
      startDate,
      endDate: endDate ?? undefined,
      notes: data.notes,
    };

    const nextRunAt = computeNextPickupRun(base as ScheduleLike);
    return { ...base, nextRunAt: nextRunAt ?? undefined };
  }

  async create(data: Record<string, any>, actor: AuthUser) {
    const prepared = await this.prepare(data, actor);
    const schedule: any = await PickupSchedule.create({
      ...prepared,
      status: 'ACTIVE',
      runCount: 0,
      createdBy: actor.id,
    });
    return { ...schedule.toObject(), id: schedule._id };
  }

  async list(query: Record<string, any>, actor: AuthUser) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (actor.role === UserRole.MERCHANT || actor.role === UserRole.MERCHANT_STAFF) {
      filter.merchantId = actor.merchantId;
    } else if (actor.role === UserRole.CUSTOMER) {
      filter.customerId = actor.id;
    } else if (query.merchantId) {
      filter.merchantId = query.merchantId;
    } else if (query.customerId) {
      filter.customerId = query.customerId;
    }
    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.frequency) filter.frequency = String(query.frequency).toUpperCase();

    const [data, total] = await Promise.all([
      PickupSchedule.find(filter).sort({ nextRunAt: 1, createdAt: -1 }).skip(skip).limit(limit).lean(),
      PickupSchedule.countDocuments(filter),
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

  async get(id: string, actor: AuthUser) {
    const schedule = await PickupSchedule.findById(id).lean();
    if (!schedule) throw new NotFoundError('Pickup schedule not found');
    this.assertOwnership(schedule, actor);
    return { ...(schedule as any), id: (schedule as any)._id };
  }

  private assertOwnership(schedule: any, actor: AuthUser) {
    if (actor.role === UserRole.SUPER_ADMIN || actor.role === UserRole.ADMIN) return;
    if (actor.role === UserRole.MERCHANT || actor.role === UserRole.MERCHANT_STAFF) {
      if (String(schedule.merchantId) !== String(actor.merchantId)) {
        throw new ForbiddenError('Access denied to this schedule');
      }
      return;
    }
    if (actor.role === UserRole.CUSTOMER && String(schedule.customerId) === String(actor.id)) return;
    throw new ForbiddenError('Access denied to this schedule');
  }

  async update(id: string, data: Record<string, any>, actor: AuthUser) {
    const existing = await PickupSchedule.findById(id).lean();
    if (!existing) throw new NotFoundError('Pickup schedule not found');
    this.assertOwnership(existing, actor);
    if (['COMPLETED', 'CANCELLED'].includes((existing as any).status)) {
      throw new BadRequestError('Completed or cancelled schedules cannot be edited');
    }

    const merged = { ...(existing as any), ...data };
    const prepared = await this.prepare(merged, actor);
    const schedule = await PickupSchedule.findByIdAndUpdate(
      id,
      { $set: { ...prepared, status: (existing as any).status } },
      { new: true },
    ).lean();
    return { ...(schedule as any), id: (schedule as any)._id };
  }

  async setStatus(id: string, status: string, actor: AuthUser) {
    const nextStatus = String(status || '').toUpperCase();
    const existing: any = await PickupSchedule.findById(id).lean();
    if (!existing) throw new NotFoundError('Pickup schedule not found');
    this.assertOwnership(existing, actor);

    if (nextStatus === 'CANCELLED') {
      await PickupSchedule.findByIdAndUpdate(id, {
        $set: { status: 'CANCELLED', nextRunAt: null },
      });
      return { id, status: 'CANCELLED' };
    }
    if (nextStatus === 'PAUSED') {
      if (existing.status !== 'ACTIVE') throw new BadRequestError('Only active schedules can be paused');
      await PickupSchedule.findByIdAndUpdate(id, { $set: { status: 'PAUSED' } });
      return { id, status: 'PAUSED' };
    }
    if (nextStatus === 'ACTIVE') {
      if (!['PAUSED', 'ACTIVE'].includes(existing.status)) {
        throw new BadRequestError('Only paused schedules can be resumed');
      }
      const nextRunAt = computeNextPickupRun(existing as ScheduleLike);
      await PickupSchedule.findByIdAndUpdate(id, {
        $set: { status: 'ACTIVE', nextRunAt },
      });
      return { id, status: 'ACTIVE', nextRunAt };
    }
    throw new BadRequestError('status must be ACTIVE, PAUSED or CANCELLED');
  }

  /**
   * Create a normal PickupRequest for every due schedule. The schedule is
   * claimed inside the same transaction, so two workers cannot double-create.
   */
  async runDueSchedules(now = new Date(), limit = 50): Promise<{ created: number }> {
    const due = await PickupSchedule.find({
      status: 'ACTIVE',
      nextRunAt: { $lte: now },
    }).sort({ nextRunAt: 1 }).limit(limit).lean();

    let created = 0;
    for (const schedule of due as any[]) {
      const nextRunAt = computeNextPickupRun(schedule as ScheduleLike, new Date(now.getTime() + 1000));
      const session = await mongoose.startSession();
      try {
        session.startTransaction();
        const claimed = await PickupSchedule.findOneAndUpdate(
          { _id: schedule._id, status: 'ACTIVE', nextRunAt: { $lte: now } },
          {
            $set: {
              lastRunAt: now,
              nextRunAt: nextRunAt ?? null,
              status: nextRunAt ? 'ACTIVE' : 'COMPLETED',
            },
            $inc: { runCount: 1 },
          },
          { new: false, session },
        ).lean();
        if (!claimed) {
          await session.abortTransaction();
          continue;
        }

        const [pickup] = await PickupRequest.create([{
          merchantId: schedule.merchantId,
          customerId: schedule.customerId,
          source: schedule.source,
          storeId: schedule.storeId,
          storeName: schedule.storeName,
          senderName: schedule.senderName,
          senderPhone: schedule.senderPhone,
          requestNumber: `PU-R-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
          status: 'PENDING',
          pickupScheduleId: String(schedule._id),
          pickupDate: new Date(Math.max(now.getTime(), new Date(schedule.nextRunAt).getTime())),
          pickupTimeSlot: schedule.pickupTimeSlot,
          address: schedule.address,
          city: schedule.city,
          district: schedule.district,
          instructions: schedule.instructions,
          latitude: schedule.latitude,
          longitude: schedule.longitude,
          deliveryArea: schedule.deliveryArea,
          totalParcels: 0,
          collectedParcels: 0,
        }], { session });

        await session.commitTransaction();
        created += 1;
        eventBus.publish({
          eventName: 'pickup.created',
          aggregateId: String((pickup as any)._id),
          aggregateType: 'pickup',
          payload: {
            merchantId: schedule.merchantId,
            customerId: schedule.customerId,
            pickupScheduleId: String(schedule._id),
          },
          occurredAt: new Date(),
        });
      } catch (error: any) {
        await session.abortTransaction().catch(() => undefined);
        logger.error(
          { error: error?.message, scheduleId: String(schedule._id) },
          'Recurring pickup creation failed',
        );
      } finally {
        session.endSession();
      }
    }
    return { created };
  }
}

export const pickupScheduleService = new PickupScheduleService();
