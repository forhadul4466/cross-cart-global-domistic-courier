import mongoose from 'mongoose';
import { RiderDeposit, RiderWallet, RiderWalletTransaction, Rider, Parcel, DeliveryAssignment } from '@dbmodels/models/index.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '@core/errors/index.js';
import { UserRole } from '@core/types/index.js';
import { eventBus } from '@core/infrastructure/event-bus/event-bus.js';
import { exceptionService } from '@modules/exceptions/services/exception.service.js';

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * COD is money the rider holds on behalf of the company. It is tracked in a
 * dedicated liability ledger (`RiderWallet.codBalance`), never in the rider's
 * earnings balance, so a rider cannot withdraw collected cash as income.
 */
export class CodService {
  /**
   * Riders may only record COD against their own rider profile; staff may
   * record on behalf of any rider.
   */
  private async assertRiderScope(riderId: string, actor: { id: string; role: string }): Promise<void> {
    if (actor.role === UserRole.RIDER) {
      const rider = await Rider.findOne({ userId: actor.id }).lean();
      if (!rider || String((rider as any)._id) !== String(riderId)) {
        throw new ForbiddenError('Riders may only record COD for themselves');
      }
    }
  }

  /**
   * Record a COD collection by a rider. This only increases the rider's cash
   * liability; it does not touch balance / totalEarned.
   */
  async collect(data: {
    riderId: string;
    parcelId: string;
    codAmount: number;
    depositMethod: string;
    notes?: string;
    latitude?: number;
    longitude?: number;
  }, actor: { id: string; role: string }) {
    await this.assertRiderScope(data.riderId, actor);

    const amount = Number(data.codAmount);
    if (!amount || amount <= 0) throw new BadRequestError('COD amount must be greater than 0');

    const parcel = await Parcel.findById(data.parcelId).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');

    // The parcel's own COD amount is authoritative — never trust the amount
    // posted by the rider.
    const expectedAmount = Number((parcel as any).codAmount || 0);
    if (expectedAmount <= 0) throw new BadRequestError('Parcel has no COD amount to collect');
    if (Math.abs(amount - expectedAmount) > 0.01) {
      throw new BadRequestError(`COD amount mismatch: expected ${expectedAmount}, received ${amount}`);
    }

    // A rider may only record COD for a parcel that has actually been
    // delivered — by them on a historical assignment, or while assigned to
    // them with the parcel already marked DELIVERED.
    const isAssigned = String((parcel as any).deliveryAssignedTo || '') === String(data.riderId);
    const deliveredByRider = await DeliveryAssignment.findOne({
      parcelId: data.parcelId,
      riderId: data.riderId,
      status: 'DELIVERED',
    }).select('_id').lean();
    const parcelDelivered = String((parcel as any).status) === 'DELIVERED';

    if (!(parcelDelivered || deliveredByRider)) {
      throw new ForbiddenError('COD can only be collected for a parcel that has been delivered');
    }
    if (!(isAssigned || deliveredByRider)) {
      throw new ForbiddenError('This parcel is not assigned to the rider');
    }

    if (['COLLECTED', 'DEPOSIT_PENDING', 'DEPOSITED', 'SETTLED'].includes(String((parcel as any).codStatus))) {
      throw new BadRequestError('COD has already been collected for this parcel');
    }

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      // Atomically stamp the parcel so a retry cannot double-collect.
      const claimedParcel = await Parcel.findOneAndUpdate(
        { _id: data.parcelId, codStatus: { $nin: ['COLLECTED', 'DEPOSIT_PENDING', 'DEPOSITED', 'SETTLED'] } },
        { $set: { codCollection: amount, codCollectedAt: new Date(), codStatus: 'COLLECTED' } },
        { new: true, session },
      ).lean();
      if (!claimedParcel) {
        throw new BadRequestError('COD has already been collected for this parcel');
      }

      const doc = await RiderDeposit.create([{
        depositNumber: `DEP-${Date.now()}-${Math.random().toString(36).substr(2, 4).toUpperCase()}`,
        riderId: data.riderId,
        amount,
        method: data.depositMethod,
        status: 'COLLECTED',
        depositedBy: actor.id,
        note: data.notes,
        parcelIds: [data.parcelId],
        collectedFrom: data.latitude && data.longitude ? `${data.latitude},${data.longitude}` : undefined,
      }], { session });

      const deposit = (doc[0] as any).toObject();

      // Liability, not income: increase codBalance only. The wallet is
      // upserted so a rider without a wallet row still gets their liability
      // and ledger entry — a missing wallet must never silently skip them.
      const wallet = await RiderWallet.findOneAndUpdate(
        { riderId: data.riderId },
        {
          $inc: { codBalance: amount },
          $set: { lastTransactionAt: new Date() },
          $setOnInsert: { riderId: data.riderId },
        },
        { new: true, session, upsert: true },
      ).lean();

      await RiderWalletTransaction.create([{
        walletId: (wallet as any)._id,
        type: 'COD_COLLECTED',
        amount,
        balanceAfter: Number((wallet as any).codBalance || 0),
        reference: deposit._id,
        description: `COD collected for parcel ${data.parcelId} (liability)`,
        status: 'COMPLETED',
      }], { session });

      await session.commitTransaction();
      return { ...deposit, id: deposit._id, codBalance: Number((wallet as any)?.codBalance || 0) };
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }
  }

  /**
   * Submit COD cash from rider to hub. The cash leaves the rider's hands, so
   * the liability is reduced here and the listed parcels move to DEPOSITED.
   */
  async deposit(data: {
    riderId: string;
    depositNumber?: string;
    amount: number;
    parcelIds: string[];
    method: string;
    hubId?: string;
    note?: string;
  }, actor: { id: string; role: string }) {
    await this.assertRiderScope(data.riderId, actor);

    const amount = Number(data.amount);
    if (!amount || amount <= 0) throw new BadRequestError('Deposit amount must be greater than 0');
    if (!Array.isArray(data.parcelIds) || data.parcelIds.length === 0) {
      throw new BadRequestError('parcelIds is required');
    }

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      const wallet = await RiderWallet.findOne({ riderId: data.riderId }).session(session);
      if (!wallet) throw new NotFoundError('Rider wallet not found');

      const outstanding = Number((wallet as any).codBalance || 0);
      if (amount > outstanding) {
        throw new BadRequestError(`Deposit exceeds outstanding COD balance (${outstanding})`);
      }

      // Every parcel must belong to this rider and still be COLLECTED.
      const parcels = await Parcel.find({ _id: { $in: data.parcelIds } }).session(session).lean();
      if (parcels.length !== data.parcelIds.length) {
        throw new NotFoundError('Some parcels were not found');
      }
      const deliveredAssignments = await DeliveryAssignment.find({
        parcelId: { $in: data.parcelIds },
        riderId: data.riderId,
        status: 'DELIVERED',
      }).session(session).select('parcelId').lean();
      const deliveredParcelIds = new Set(deliveredAssignments.map((a: any) => String(a.parcelId)));
      const codParcelIds: string[] = [];
      const chargeParcelIds: string[] = [];
      let codTotal = 0;
      let chargeTotal = 0;
      for (const parcel of parcels as any[]) {
        const chargeCollector = String(parcel.deliveryChargeCollectedBy || '');
        if (
          String(parcel.deliveryAssignedTo || '') !== String(data.riderId)
          && !deliveredParcelIds.has(String(parcel._id))
          && chargeCollector !== String(data.riderId)
        ) {
          throw new ForbiddenError(`Parcel ${parcel.trackingNumber || parcel._id} does not belong to this rider`);
        }
        const codReady = parcel.codStatus === 'COLLECTED';
        const chargeReady = parcel.deliveryChargeStatus === 'COLLECTED';
        if (!codReady && !chargeReady) {
          throw new BadRequestError(`Parcel ${parcel.trackingNumber || parcel._id} is not awaiting deposit`);
        }
        if (codReady) {
          codParcelIds.push(String(parcel._id));
          codTotal += Number(parcel.codCollection || 0);
        }
        if (chargeReady) {
          chargeParcelIds.push(String(parcel._id));
          chargeTotal += Number(parcel.deliveryChargeCollection || 0);
        }
      }
      const parcelTotal = round2(codTotal + chargeTotal);
      if (Math.abs(parcelTotal - amount) > 0.01) {
        // Business rule stays: reject the deposit. But alert operations and
        // accounts first so the discrepancy is investigated, not just retried.
        const details = { expected: parcelTotal, submitted: amount, parcelIds: data.parcelIds };
        await exceptionService.recordException({
          type: 'COD_MISMATCH',
          severity: 'HIGH',
          description: `Rider deposit amount (${amount}) does not match the collected COD + delivery-charge total (${parcelTotal})`,
          riderId: data.riderId,
          hubId: data.hubId,
          details,
          detectedBy: actor.id,
        });
        eventBus.publish({
          eventName: 'cod.mismatch',
          aggregateId: data.riderId,
          aggregateType: 'rider_deposit',
          payload: { riderId: data.riderId, hubId: data.hubId, ...details },
          occurredAt: new Date(),
        });
        throw new BadRequestError('Deposit amount does not match the selected parcels');
      }

      const doc = await RiderDeposit.create([{
        depositNumber: data.depositNumber || `DEP-${Date.now()}-${Math.random().toString(36).substr(2, 4).toUpperCase()}`,
        riderId: data.riderId,
        amount,
        codAmount: round2(codTotal),
        deliveryChargeAmount: round2(chargeTotal),
        method: data.method,
        parcelIds: data.parcelIds,
        hubId: data.hubId,
        status: 'SUBMITTED',
        depositedBy: actor.id,
        note: data.note,
      }], { session });
      const deposit = (doc[0] as any).toObject();

      if (codParcelIds.length > 0) {
        await Parcel.updateMany(
          { _id: { $in: codParcelIds }, codStatus: 'COLLECTED' },
          { $set: { codStatus: 'DEPOSIT_PENDING' } },
          { session },
        );
      }
      if (chargeParcelIds.length > 0) {
        await Parcel.updateMany(
          { _id: { $in: chargeParcelIds }, deliveryChargeStatus: 'COLLECTED' },
          { $set: { deliveryChargeStatus: 'DEPOSIT_PENDING', deliveryChargeDepositId: String(deposit._id) } },
          { session },
        );
      }

      const updated = await RiderWallet.findByIdAndUpdate(
        (wallet as any)._id,
        { $inc: { codBalance: -amount, codDeposited: amount }, $set: { lastTransactionAt: new Date() } },
        { new: true, session },
      ).lean();

      await RiderWalletTransaction.create([{
        walletId: (wallet as any)._id,
        type: 'COD_DEPOSITED',
        amount,
        balanceAfter: Number((updated as any).codBalance || 0),
        reference: deposit._id,
        description: `Cash deposited — COD and delivery charges (${data.method})`,
        status: 'COMPLETED',
      }], { session });

      await session.commitTransaction();

      eventBus.publish({
        eventName: 'cod.deposit_submitted',
        aggregateId: String(deposit._id),
        aggregateType: 'rider_deposit',
        payload: {
          depositId: deposit._id,
          riderId: data.riderId,
          hubId: data.hubId,
          amount,
          parcelIds: data.parcelIds,
        },
        occurredAt: new Date(),
      });

      return { ...deposit, id: deposit._id, codBalance: Number((updated as any).codBalance || 0) };
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }
  }

  /**
   * Verify a COD deposit (hub operator confirms the cash was received).
   */
  async verify(data: { depositId: string }, actor: { id: string; role: string }) {
    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      const updated = await RiderDeposit.findOneAndUpdate(
        { _id: data.depositId, status: 'SUBMITTED' },
        { $set: { status: 'VERIFIED', verifiedBy: actor.id, verifiedAt: new Date() } },
        { new: true, session },
      ).lean();
      if (!updated) {
        const exists = await RiderDeposit.findById(data.depositId).session(session).lean();
        throw exists
          ? new BadRequestError('Only submitted deposits can be verified')
          : new NotFoundError('Deposit not found');
      }

      // Cash has now been counted and accepted at the hub: the parcel COD is
      // officially deposited and becomes eligible for merchant settlement.
      await Parcel.updateMany(
        { _id: { $in: (updated as any).parcelIds || [] }, codStatus: 'DEPOSIT_PENDING' },
        { $set: { codStatus: 'DEPOSITED' } },
        { session },
      );
      // Delivery-charge cash deposited at the hub is company revenue. Mark the
      // parcel prepaid so settlement does not deduct the charge from COD again.
      await Parcel.updateMany(
        { _id: { $in: (updated as any).parcelIds || [] }, deliveryChargeStatus: 'DEPOSIT_PENDING' },
        {
          $set: {
            deliveryChargeStatus: 'DEPOSITED',
            deliveryChargeDepositedAt: new Date(),
            deliveryChargeDepositId: String((updated as any)._id),
            paymentStatus: 'PAID',
          },
        },
        { session },
      );

      await session.commitTransaction();

      eventBus.publish({
        eventName: 'cod.deposit_verified',
        aggregateId: String((updated as any)._id),
        aggregateType: 'rider_deposit',
        payload: {
          depositId: (updated as any)._id,
          riderId: (updated as any).riderId,
          amount: Number((updated as any).amount || 0),
        },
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

  /**
   * Approve a verified COD deposit (finance signs off on the reconciliation).
   */
  async approve(data: { depositId: string }, actor: { id: string; role: string }) {
    const updated = await RiderDeposit.findOneAndUpdate(
      { _id: data.depositId, status: 'VERIFIED' },
      { $set: { status: 'APPROVED', approvedBy: actor.id, approvedAt: new Date() } },
      { new: true },
    ).lean();
    if (!updated) {
      const exists = await RiderDeposit.findById(data.depositId).lean();
      if (!exists) throw new NotFoundError('Deposit not found');
      throw new BadRequestError('Only verified deposits can be approved');
    }
    return { ...updated, id: (updated as any)._id };
  }

  /**
   * Reject a cash handover that has been submitted but not yet approved. The
   * cash is assumed to be back with the rider, so the liability returns to
   * their wallet and the parcels return to the COLLECTED state. Rejection is
   * limited to SUBMITTED rows: a VERIFIED deposit has already moved the
   * parcels to DEPOSITED (settlement-eligible), so rejecting it would create
   * a phantom liability reversal.
   */
  async reject(data: { depositId: string; note?: string }, actor: { id: string; role: string }) {
    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      const updated = await RiderDeposit.findOneAndUpdate(
        { _id: data.depositId, status: 'SUBMITTED' },
        {
          $set: {
            status: 'REJECTED',
            rejectedBy: actor.id,
            rejectedAt: new Date(),
            note: data.note,
          },
        },
        { new: true, session },
      ).lean();
      if (!updated) {
        const exists = await RiderDeposit.findById(data.depositId).session(session).lean();
        throw exists
          ? new BadRequestError('Only submitted deposits can be rejected')
          : new NotFoundError('Deposit not found');
      }

      const amount = Number((updated as any).amount || 0);
      const parcelIds = (updated as any).parcelIds || [];

      await Parcel.updateMany(
        { _id: { $in: parcelIds }, codStatus: 'DEPOSIT_PENDING' },
        { $set: { codStatus: 'COLLECTED' } },
        { session },
      );
      await Parcel.updateMany(
        { _id: { $in: parcelIds }, deliveryChargeStatus: 'DEPOSIT_PENDING' },
        { $set: { deliveryChargeStatus: 'COLLECTED', deliveryChargeDepositId: null } },
        { session },
      );

      const wallet = await RiderWallet.findOneAndUpdate(
        { riderId: (updated as any).riderId },
        {
          $inc: { codBalance: amount, codDeposited: -amount },
          $set: { lastTransactionAt: new Date() },
        },
        { session, returnDocument: 'after' },
      ).lean();

      if (wallet) {
        await RiderWalletTransaction.create([{
          walletId: (wallet as any)._id,
          type: 'COD_DEPOSIT_REVERSED',
          amount,
          balanceAfter: Number((wallet as any).codBalance || 0),
          reference: (updated as any)._id,
          description: `COD deposit rejected${data.note ? `: ${data.note}` : ''}`,
          status: 'COMPLETED',
        }], { session });
      }

      await session.commitTransaction();

      eventBus.publish({
        eventName: 'cod.deposit_rejected',
        aggregateId: String((updated as any)._id),
        aggregateType: 'rider_deposit',
        payload: {
          depositId: (updated as any)._id,
          riderId: (updated as any).riderId,
          amount,
          note: data.note,
        },
        occurredAt: new Date(),
      });

      return { ...(updated as any), id: (updated as any)._id };
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }
  }

  /**
   * Get COD summary for a hub or rider.
   *
   * `totalCod`/`totalCount` cover the cash-handover ledger only: rows with
   * status COLLECTED are per-parcel bookkeeping rows from `collect()` and
   * are counted separately (`totalCollectedRows`) — including them in the
   * totals would double-count every collected taka once its handover row is
   * submitted.
   */
  async summary(query: { hubId?: string; riderId?: string; fromDate?: Date; toDate?: Date }) {
    const filter: any = {};
    if (query.hubId) filter.hubId = query.hubId;
    if (query.riderId) filter.riderId = query.riderId;
    if (query.fromDate || query.toDate) {
      filter.createdAt = {};
      if (query.fromDate) filter.createdAt.$gte = query.fromDate;
      if (query.toDate) filter.createdAt.$lte = query.toDate;
    }

    const [total, collectedRows, pending, verified, approved, outstandingAgg] = await Promise.all([
      // Cash-handover rows only: COLLECTED rows are still per-parcel
      // collection records whose amount is re-recorded on the SUBMITTED row.
      RiderDeposit.aggregate([
        { $match: { ...filter, status: { $ne: 'COLLECTED' } } },
        { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
      ]).exec() as any,
      RiderDeposit.countDocuments({ ...filter, status: 'COLLECTED' }),
      RiderDeposit.countDocuments({ ...filter, status: 'SUBMITTED' }),
      RiderDeposit.countDocuments({ ...filter, status: 'VERIFIED' }),
      RiderDeposit.countDocuments({ ...filter, status: 'APPROVED' }),
      query.riderId
        ? RiderWallet.aggregate([
            { $match: { riderId: query.riderId } },
            { $group: { _id: null, codBalance: { $sum: '$codBalance' }, codDeposited: { $sum: '$codDeposited' } } },
          ]).exec() as any
        : Promise.resolve([] as any),
    ]);

    return {
      totalCod: (total[0] as any)?.total || 0,
      totalCount: (total[0] as any)?.count || 0,
      totalCollectedRows: collectedRows,
      pending,
      verified,
      approved,
      outstandingCod: Number(((outstandingAgg as any[])[0] as any)?.codBalance || 0),
      totalDeposited: Number(((outstandingAgg as any[])[0] as any)?.codDeposited || 0),
    };
  }
}
