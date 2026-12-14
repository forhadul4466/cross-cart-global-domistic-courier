/**
 * Rider commission engine — weight-bracket rules with a booking-time
 * snapshot and hub-receive confirmation.
 *
 * Lifecycle:
 *   1. BOOKING: the applicable weight bracket for pickup + delivery is
 *      resolved and the amounts are snapshotted onto the parcel
 *      (`riderPickupCommission`, `riderDeliveryCommission`, COD %). Rules
 *      can change later without affecting already-booked parcels.
 *   2. HUB RECEIVE: the first successful inbound scan locks the snapshot
 *      (`riderCommissionStatus: CONFIRMED`) — this is the amount the
 *      delivering rider will be paid.
 *   3. DELIVERY / PICKUP COMPLETION: the snapshot pays out as a rider
 *      earning (`EARNED`); overrides are blocked from this point.
 *
 * Admin / Super Admin / Support manage the rules and can override a
 * parcel's fixed commission with a mandatory audited reason while the
 * parcel is still PENDING or CONFIRMED.
 */
import { Parcel, RiderCommissionRule } from '@dbmodels/models/index.js';
import { AuthUser, AuditAction } from '@core/types/index.js';
import { BadRequestError, NotFoundError } from '@core/errors/index.js';
import { auditService } from '@core/audit/audit.service.js';
import { parsePagination, escapeRegex } from '@core/utils/helpers.js';
import { logger } from '@infra/logger/logger.js';

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface CommissionSnapshot {
  pickupCommission: number;
  deliveryCommission: number;
  codCommissionPct: number;
  pickupRuleId?: string;
  deliveryRuleId?: string;
}

export class RiderCommissionService {
  /** Active rules for a task type, best-priority first. */
  private async activeRules(taskType: 'PICKUP' | 'DELIVERY') {
    return (await RiderCommissionRule.find({ taskType, isActive: true })
      .sort({ priority: 1, weightMin: 1 })
      .lean()) as unknown as any[];
  }

  /** Best matching active rule for a billable weight. */
  async findRuleForWeight(taskType: 'PICKUP' | 'DELIVERY', weight: number): Promise<any | null> {
    const rules = await this.activeRules(taskType);
    return (
      rules.find(
        (r: any) =>
          Number(r.weightMin) <= weight &&
          (r.weightMax == null || Number(r.weightMax) >= weight),
      ) || null
    );
  }

  /** Amount for one rule + weight: base + perKg above the bracket start. */
  private amountForRule(rule: any, weight: number): number {
    const base = Number(rule?.baseAmount) || 0;
    const perKg = Number(rule?.perKgAmount) || 0;
    const extraKg = Math.max(0, weight - Number(rule?.weightMin || 0));
    return round2(base + extraKg * perKg);
  }

  /**
   * Booking-time snapshot. Never throws — a missing rule simply means no
   * commission for that task (booking must never fail because of it).
   */
  async computeSnapshot(input: {
    weight: number;
    volumeWeight?: number;
  }): Promise<CommissionSnapshot | null> {
    const billableWeight = Math.max(0, Number(input.weight) || 0, Math.ceil(Number(input.volumeWeight) || 0));
    let snapshot: CommissionSnapshot | null = null;
    try {
      const [pickupRule, deliveryRule] = await Promise.all([
        this.findRuleForWeight('PICKUP', billableWeight),
        this.findRuleForWeight('DELIVERY', billableWeight),
      ]);
      if (!pickupRule && !deliveryRule) return null;

      snapshot = {
        pickupCommission: pickupRule ? this.amountForRule(pickupRule, billableWeight) : 0,
        deliveryCommission: deliveryRule ? this.amountForRule(deliveryRule, billableWeight) : 0,
        codCommissionPct: deliveryRule?.codCommissionPct != null ? Number(deliveryRule.codCommissionPct) : 0,
        pickupRuleId: pickupRule ? String(pickupRule._id) : undefined,
        deliveryRuleId: deliveryRule ? String(deliveryRule._id) : undefined,
      };
    } catch {
      return null;
    }
    return snapshot;
  }

  /**
   * Lock the snapshot when parcels are received at a hub. Idempotent:
   * EARNED parcels are untouched, already-CONFIRMED parcels stay as they
   * are (their override history is preserved). Bulk variant for hub batch
   * scans; runs inside the caller's transaction when a session is given.
   */
  async confirmManyOnHubReceive(parcelIds: string[], session?: any): Promise<number> {
    if (!parcelIds.length) return 0;
    try {
      const res = await Parcel.updateMany(
        {
          _id: { $in: parcelIds },
          riderCommissionStatus: 'PENDING',
          $or: [
            { riderDeliveryCommission: { $gt: 0 } },
            { riderPickupCommission: { $gt: 0 } },
          ],
        },
        { $set: { riderCommissionStatus: 'CONFIRMED' } },
        session ? { session } : undefined,
      );
      return Number(res?.modifiedCount || 0);
    } catch (error: any) {
      // Commission locking must never break the hub scan flow — but a silent
      // failure would leave commissions PENDING forever (duplicate scans
      // won't re-confirm), so it is logged for ops instead of swallowed.
      logger.warn(
        { err: error?.message ?? error, count: parcelIds.length },
        'Rider commission hub-receive lock failed',
      );
      return 0;
    }
  }

  /** Resolve a parcel by id OR tracking number. */
  private async findParcel(query: string, select: string) {
    return Parcel.findOne({ $or: [{ _id: query }, { trackingNumber: query }] })
      .select(select)
      .lean();
  }

  /** Parcel commission view for staff: snapshot + status + override history. */
  async getParcelCommission(parcelId: string) {
    const parcel = await this.findParcel(
      parcelId,
      'trackingNumber status weight volumeWeight codAmount codStatus ' +
      'riderPickupCommission riderDeliveryCommission riderCodCommissionPct ' +
      'riderPickupCommissionRuleId riderDeliveryCommissionRuleId ' +
      'riderCommissionStatus riderCommissionOverride destinationHubId currentHubId',
    );
    if (!parcel) throw new NotFoundError('Parcel not found');

    const p = parcel as any;
    const rules = await RiderCommissionRule.find({
      _id: {
        $in: [p.riderPickupCommissionRuleId, p.riderDeliveryCommissionRuleId].filter(Boolean),
      },
    }).lean();

    const ruleMap: Record<string, any> = {};
    for (const r of rules as any[]) ruleMap[String(r._id)] = { ...r, id: r._id };

    return {
      parcelId: String(p._id),
      trackingNumber: p.trackingNumber,
      status: p.status,
      weight: p.weight,
      volumeWeight: p.volumeWeight,
      codAmount: p.codAmount,
      codStatus: p.codStatus,
      pickupCommission: round2(Number(p.riderPickupCommission || 0)),
      deliveryCommission: round2(Number(p.riderDeliveryCommission || 0)),
      codCommissionPct: Number(p.riderCodCommissionPct || 0),
      commissionStatus: p.riderCommissionStatus || 'PENDING',
      override: p.riderCommissionOverride || null,
      rules: {
        pickup: ruleMap[String(p.riderPickupCommissionRuleId)] || null,
        delivery: ruleMap[String(p.riderDeliveryCommissionRuleId)] || null,
      },
      currentHubId: p.currentHubId,
      destinationHubId: p.destinationHubId,
    };
  }

  /**
   * Staff override of the fixed delivery commission (Admin / Super Admin /
   * Support / Finance). Blocked once the commission is EARNED — completed
   * financial transactions are never rewritten.
   */
  async overrideParcelCommission(
    parcelId: string,
    data: { amount: number; reason: string },
    actor: AuthUser,
  ) {
    const amount = round2(Math.abs(Number(data.amount)));
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestError('Commission amount must be greater than 0');
    }
    if (!data.reason || String(data.reason).trim().length < 3) {
      throw new BadRequestError('A reason is required to override a rider commission');
    }

    const parcel = await this.findParcel(
      parcelId,
      'trackingNumber riderDeliveryCommission riderCommissionStatus riderCommissionOverride',
    );
    if (!parcel) throw new NotFoundError('Parcel not found');

    const p = parcel as any;
    if (p.riderCommissionStatus === 'EARNED') {
      throw new BadRequestError(
        `Parcel ${p.trackingNumber} commission was already paid to the rider and cannot be changed`,
      );
    }

    const previousAmount = round2(Number(p.riderDeliveryCommission || 0));
    const override = {
      amount,
      previousAmount,
      by: actor.id,
      reason: String(data.reason).trim(),
      at: new Date(),
    };

    // Guarded claim so a concurrent delivery confirm cannot race the
    // override: the update only applies while the commission is not EARNED.
    const updated = await Parcel.findOneAndUpdate(
      { _id: (parcel as any)._id, riderCommissionStatus: { $ne: 'EARNED' } },
      {
        $set: {
          riderDeliveryCommission: amount,
          riderCommissionStatus: 'CONFIRMED',
          riderCommissionOverride: override,
        },
      },
      { returnDocument: 'after' },
    ).lean();

    if (!updated) {
      throw new BadRequestError('The commission was already paid out and cannot be changed');
    }

    await auditService.record({
      action: AuditAction.WALLET_ADJUSTED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'parcel_rider_commission',
      resourceId: String((parcel as any)._id),
      details: {
        trackingNumber: p.trackingNumber,
        previousAmount,
        newAmount: amount,
        reason: override.reason,
      },
    });

    return {
      parcelId: String((parcel as any)._id),
      trackingNumber: p.trackingNumber,
      previousAmount,
      amount,
      reason: override.reason,
      commissionStatus: 'CONFIRMED',
    };
  }

  // ---------------- Rule management (admin / support / finance) ----------------

  async listRules(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (query.taskType) filter.taskType = String(query.taskType).toUpperCase();
    if (query.isActive !== undefined && query.isActive !== '') {
      filter.isActive = query.isActive === 'true';
    }
    if (query.search) {
      const term = escapeRegex(String(query.search));
      filter.name = { $regex: term, $options: 'i' };
    }

    const [data, total] = await Promise.all([
      RiderCommissionRule.find(filter).sort({ taskType: 1, weightMin: 1, priority: 1 }).skip(skip).limit(limit).lean(),
      RiderCommissionRule.countDocuments(filter),
    ]);

    return {
      data: data.map((r: any) => ({ ...r, id: r._id })),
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
   * Overlapping active brackets are ambiguous — reject them so the booking
   * snapshot always picks one deterministic rule.
   */
  private async assertNoOverlap(
    taskType: 'PICKUP' | 'DELIVERY',
    weightMin: number,
    weightMax: number | null,
    excludeId?: string,
  ): Promise<void> {
    const newMax = weightMax == null ? Number.MAX_SAFE_INTEGER : weightMax;
    const filter: Record<string, any> = {
      taskType,
      isActive: true,
      // existing bracket starts at/below the new end…
      weightMin: { $lte: newMax },
      // …and ends at/above the new start (or never ends).
      $or: [{ weightMax: null }, { weightMax: { $gte: weightMin } }],
    };
    if (excludeId) filter._id = { $ne: excludeId };
    const overlap = await RiderCommissionRule.findOne(filter).lean();
    if (overlap) {
      throw new BadRequestError(
        `An active ${taskType} rule already covers this weight range (${(overlap as any).name})`,
      );
    }
  }

  async createRule(
    data: {
      name: string;
      taskType: 'PICKUP' | 'DELIVERY';
      weightMin?: number;
      weightMax?: number | null;
      baseAmount: number;
      perKgAmount?: number;
      codCommissionPct?: number;
      remoteBonus?: number;
      priority?: number;
    },
    actor: AuthUser,
  ) {
    if (!data.name || !data.taskType || !['PICKUP', 'DELIVERY'].includes(data.taskType)) {
      throw new BadRequestError('name and taskType (PICKUP | DELIVERY) are required');
    }
    if (data.baseAmount == null || Number(data.baseAmount) < 0) {
      throw new BadRequestError('baseAmount must be a non-negative amount');
    }
    const weightMin = Number(data.weightMin ?? 0);
    const weightMax = data.weightMax == null ? null : Number(data.weightMax);
    if (weightMax != null && weightMax < weightMin) {
      throw new BadRequestError('weightMax cannot be lower than weightMin');
    }
    await this.assertNoOverlap(data.taskType, weightMin, weightMax);

    const doc = await RiderCommissionRule.create({
      name: data.name,
      taskType: data.taskType,
      weightMin,
      weightMax,
      baseAmount: Number(data.baseAmount),
      perKgAmount: data.perKgAmount != null ? Number(data.perKgAmount) : undefined,
      codCommissionPct: data.codCommissionPct != null ? Number(data.codCommissionPct) : undefined,
      remoteBonus: data.remoteBonus != null ? Number(data.remoteBonus) : undefined,
      priority: data.priority ?? 0,
      isActive: true,
      createdBy: actor.id,
    });
    const r = (doc as any).toObject();

    await auditService.record({
      action: AuditAction.SETTINGS_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'rider_commission_rule',
      resourceId: String(r._id),
      details: { created: true, name: data.name, taskType: data.taskType, baseAmount: data.baseAmount },
    });

    return { ...r, id: r._id };
  }

  async updateRule(
    id: string,
    data: {
      name?: string;
      weightMin?: number;
      weightMax?: number | null;
      baseAmount?: number;
      perKgAmount?: number;
      codCommissionPct?: number;
      remoteBonus?: number;
      priority?: number;
      isActive?: boolean;
    },
    actor: AuthUser,
  ) {
    const rule = await RiderCommissionRule.findById(id).lean();
    if (!rule) throw new NotFoundError('Rider commission rule not found');

    const patch: Record<string, any> = {};
    for (const field of ['name', 'perKgAmount', 'codCommissionPct', 'remoteBonus', 'priority']) {
      if ((data as any)[field] !== undefined) patch[field] = (data as any)[field];
    }
    if (data.baseAmount !== undefined) {
      if (Number(data.baseAmount) < 0) throw new BadRequestError('baseAmount must be non-negative');
      patch.baseAmount = Number(data.baseAmount);
    }
    if (data.weightMin !== undefined) patch.weightMin = Number(data.weightMin);
    if (data.weightMax !== undefined) patch.weightMax = data.weightMax == null ? null : Number(data.weightMax);
    if (data.isActive !== undefined) patch.isActive = data.isActive === true;
    patch.updatedBy = actor.id;

    // Weight-bound or activation changes must not create an ambiguous
    // overlap with another active bracket of the same task type.
    const boundsChanged =
      patch.weightMin !== undefined || patch.weightMax !== undefined || patch.isActive === true;
    if (boundsChanged) {
      await this.assertNoOverlap(
        (rule as any).taskType,
        patch.weightMin ?? Number((rule as any).weightMin ?? 0),
        patch.weightMax !== undefined ? patch.weightMax : ((rule as any).weightMax ?? null),
        id,
      );
    }

    const updated = await RiderCommissionRule.findByIdAndUpdate(
      id, { $set: patch }, { returnDocument: 'after' },
    ).lean();

    await auditService.record({
      action: AuditAction.SETTINGS_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'rider_commission_rule',
      resourceId: id,
      details: { updated: true, patch },
    });

    return { ...(updated as any), id: (updated as any)._id };
  }

  async toggleRule(id: string, actor: AuthUser) {
    const rule = await RiderCommissionRule.findById(id).lean();
    if (!rule) throw new NotFoundError('Rider commission rule not found');
    const updated = await RiderCommissionRule.findByIdAndUpdate(
      id,
      { $set: { isActive: !((rule as any).isActive), updatedBy: actor.id } },
      { returnDocument: 'after' },
    ).lean();

    await auditService.record({
      action: AuditAction.SETTINGS_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'rider_commission_rule',
      resourceId: id,
      details: { toggled: true, isActive: (updated as any).isActive },
    });

    return { ...(updated as any), id: (updated as any)._id };
  }

  async removeRule(id: string, actor: AuthUser) {
    const rule = await RiderCommissionRule.findById(id).lean();
    if (!rule) throw new NotFoundError('Rider commission rule not found');
    // Active rules stay in use by the booking snapshot — deactivate first.
    if ((rule as any).isActive) {
      throw new BadRequestError('Deactivate the rule before deleting it');
    }
    await RiderCommissionRule.findByIdAndDelete(id);
    await auditService.record({
      action: AuditAction.SETTINGS_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'rider_commission_rule',
      resourceId: id,
      details: { deleted: true, name: (rule as any).name },
    });
    return { id, deleted: true };
  }
}

export const riderCommissionService = new RiderCommissionService();
