import { HubBooking, Hub, User } from '@dbmodels/models/index.js';
import { AuthUser, UserRole } from '@core/types/index.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '@core/errors/index.js';
import { parsePagination } from '@core/utils/helpers.js';
import { calculateQuote } from '@modules/pricing/services/quote-engine.service.js';
import { walletService, WALLET_TXN_TYPES } from '@modules/wallet/services/wallet.service.js';
import mongoose from 'mongoose';

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Hub-scoped staff (manager / operator), who are pinned to their own hub. */
const isHubStaff = (actor: AuthUser | undefined): boolean =>
  !!actor && [UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role as UserRole);

function mapDoc(doc: any) {
  return { ...doc, id: doc._id };
}

// Locker size multipliers applied on top of the HUB_BOOKING base price.
const LOCKER_MULTIPLIER: Record<string, number> = { SMALL: 0.8, MEDIUM: 1, LARGE: 1.5 };

export interface HubBookingInput {
  hubId: string;
  slotDate: string; // YYYY-MM-DD
  slotTime: string; // HH:mm
  lockerSize?: string;
  parcelCount?: number;
  paymentMethod?: 'WALLET' | 'CASH' | 'ONLINE';
  notes?: string;
}

/**
 * Hub drop-off bookings: a customer reserves a time slot (and optionally a
 * locker) at a hub. Price comes from the HUB_BOOKING audience pricing rules.
 */
export class HubBookingService {
  /** Price a booking without creating it. */
  async quote(input: { hubId: string; lockerSize?: string; parcelCount?: number }) {
    const hub = await Hub.findById(input.hubId).lean();
    if (!hub) throw new NotFoundError('Hub not found');

    const parcelCount = Math.max(1, Number(input.parcelCount) || 1);
    const lockerSize = String(input.lockerSize || 'MEDIUM').toUpperCase();

    const breakdown = await calculateQuote({
      audience: 'HUB_BOOKING',
      hubId: String(input.hubId),
      zone: (hub as any).district || (hub as any).city || '',
      weight: parcelCount, // weight column doubles as unit count for bookings
      serviceType: 'STANDARD',
    });

    const multiplier = LOCKER_MULTIPLIER[lockerSize] ?? 1;
    const basePrice = round2(breakdown.deliveryCharge * multiplier);
    const bookingFee = round2(breakdown.codFee);
    const totalCharge = round2(basePrice + bookingFee + breakdown.vatAmount);

    return {
      hubId: String(input.hubId),
      hubName: (hub as any).name,
      lockerSize,
      parcelCount,
      basePrice,
      bookingFee,
      vatAmount: breakdown.vatAmount,
      totalCharge,
      appliedRule: breakdown.appliedRule,
      fallback: breakdown.fallback,
    };
  }

  /** Create a booking; pays from the wallet when paymentMethod = WALLET. */
  async create(userId: string, input: HubBookingInput) {
    const priced = await this.quote(input);
    const paymentMethod = String(input.paymentMethod || 'WALLET').toUpperCase() as 'WALLET' | 'CASH' | 'ONLINE';

    const bookingNumber = `HB-${Date.now()}-${Math.random().toString(36).substr(2, 5).toUpperCase()}`;
    const paidViaWallet = paymentMethod === 'WALLET';

    if (paidViaWallet) {
      // Debit first (throws on insufficient balance) then record the booking.
      await walletService.debit(userId, priced.totalCharge, WALLET_TXN_TYPES.PAYMENT_DEDUCT, {
        referenceType: 'BOOKING',
        referenceId: bookingNumber,
        description: `Hub booking ${bookingNumber} at ${priced.hubName}`,
      });
    }

    const doc = await HubBooking.create({
      bookingNumber,
      userId,
      hubId: input.hubId,
      slotDate: String(input.slotDate),
      slotTime: String(input.slotTime),
      lockerSize: priced.lockerSize,
      parcelCount: priced.parcelCount,
      basePrice: priced.basePrice,
      bookingFee: priced.bookingFee,
      totalCharge: priced.totalCharge,
      paymentMethod,
      status: paidViaWallet ? 'CONFIRMED' : 'PENDING',
      paidViaWallet,
      notes: input.notes,
    });

    return { ...mapDoc((doc as any).toObject()), pricing: priced };
  }

  /** The customer's own bookings. */
  async listMine(userId: string, query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { userId };
    if (query.status) filter.status = String(query.status).toUpperCase();

    const [rows, total] = await Promise.all([
      HubBooking.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      HubBooking.countDocuments(filter),
    ]);
    const hubIds = [...new Set(rows.map((row: any) => String(row.hubId)).filter(Boolean))];
    const hubs = hubIds.length
      ? await Hub.find({ _id: { $in: hubIds } })
          .select('name address city district latitude longitude')
          .lean()
      : [];
    const hubMap = new Map(hubs.map((hub: any) => [String(hub._id), hub]));

    return {
      data: rows.map((row: any) => {
        const hub = hubMap.get(String(row.hubId));
        return {
          ...mapDoc(row),
          hub: hub ? { ...hub, id: (hub as any)._id } : null,
          hubName: (hub as any)?.name ?? row.hubName ?? null,
        };
      }),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  /** Cancel an own booking; refunds wallet payments atomically. */
  async cancel(userId: string, id: string) {
    const booking = await HubBooking.findOne({ _id: id, userId }).lean();
    if (!booking) throw new NotFoundError('Booking not found');
    const b = booking as any;
    if (['COMPLETED', 'CANCELLED'].includes(b.status)) {
      throw new BadRequestError(`Booking is already ${b.status.toLowerCase()}`);
    }

    // Claim the booking and credit the wallet refund in ONE transaction: the
    // previous status-flip-then-credit sequence could leave a cancelled
    // booking without its refund when the credit failed (or double-refund a
    // concurrently cancelled booking).
    const session = await mongoose.startSession();
    let refunded = false;
    try {
      session.startTransaction();

      const claimed = await HubBooking.findOneAndUpdate(
        { _id: id, status: { $nin: ['COMPLETED', 'CANCELLED'] } },
        { $set: { status: 'CANCELLED', cancelledAt: new Date() } },
        { session, returnDocument: 'after' },
      );
      if (!claimed) throw new BadRequestError('Booking is already cancelled or completed');

      if (b.paidViaWallet) {
        await walletService.credit(userId, b.totalCharge, WALLET_TXN_TYPES.REFUND, {
          referenceType: 'BOOKING',
          referenceId: id,
          description: `Refund for cancelled hub booking ${b.bookingNumber}`,
        }, session);
        refunded = true;
      }

      await session.commitTransaction();
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }

    return { id, bookingNumber: b.bookingNumber, status: 'CANCELLED', refunded, amount: refunded ? b.totalCharge : 0 };
  }

  // ---------------- Staff ----------------

  /** All bookings (admin / hub staff / support). Hub staff only see their own hub. */
  async listAll(query: Record<string, any>, actor: AuthUser) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (query.hubId) filter.hubId = String(query.hubId);
    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.userId) filter.userId = String(query.userId);
    // Hub staff are pinned to their own hub (same scoping pattern as the hub
    // list endpoints): a hub manager/operator can never inspect another
    // hub's bookings, even with a forged hubId query param.
    if (isHubStaff(actor) && actor.hubId) {
      filter.hubId = String(actor.hubId);
    }

    const [rows, total] = await Promise.all([
      HubBooking.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      HubBooking.countDocuments(filter),
    ]);
    const userIds = [...new Set(rows.map((row: any) => String(row.userId)).filter(Boolean))];
    const hubIds = [...new Set(rows.map((row: any) => String(row.hubId)).filter(Boolean))];
    const [users, hubs] = await Promise.all([
      userIds.length
        ? User.find({ _id: { $in: userIds } }).select('fullName phone email').lean()
        : [],
      hubIds.length
        ? Hub.find({ _id: { $in: hubIds } }).select('name address city district latitude longitude').lean()
        : [],
    ]);
    const userMap = new Map(users.map((user: any) => [String(user._id), user]));
    const hubMap = new Map(hubs.map((hub: any) => [String(hub._id), hub]));

    return {
      data: rows.map((row: any) => {
        const customer = userMap.get(String(row.userId));
        const hub = hubMap.get(String(row.hubId));
        return {
          ...mapDoc(row),
          hub: hub ? { ...hub, id: (hub as any)._id } : null,
          hubName: (hub as any)?.name ?? row.hubName ?? null,
          customer: customer
            ? {
                id: String((customer as any)._id),
                fullName: (customer as any).fullName,
                phone: (customer as any).phone,
                email: (customer as any).email,
              }
            : null,
        };
      }),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  /** Mark a booking completed (hub staff scan-in). */
  async complete(id: string, actor?: AuthUser) {
    const booking = await HubBooking.findById(id).lean();
    if (!booking) throw new NotFoundError('Booking not found');
    if ((booking as any).status === 'CANCELLED') throw new BadRequestError('Booking was cancelled');
    // Hub staff may only complete bookings at their own hub.
    if (actor && isHubStaff(actor) && actor.hubId
      && String(actor.hubId) !== String((booking as any).hubId)) {
      throw new ForbiddenError('Access denied to this booking');
    }
    const doc = await HubBooking.findByIdAndUpdate(id, { $set: { status: 'COMPLETED' } }, { returnDocument: 'after' }).lean();
    return mapDoc(doc);
  }
}

export const hubBookingService = new HubBookingService();
