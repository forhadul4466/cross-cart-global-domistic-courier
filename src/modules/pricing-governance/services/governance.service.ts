import mongoose from 'mongoose';
import {
  AuditLog,
  Merchant,
  MerchantPricing,
  PricingChangeRequest,
  PricingVersion,
  User,
} from '@dbmodels/models/index.js';
import { AuthUser, UserRole } from '@core/types/index.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@core/errors/index.js';
import { parsePagination } from '@core/utils/helpers.js';

const ZONE_TYPES = ['LOCAL', 'IN_CITY', 'IN_DIVISION', 'OUT_OF_DIVISION'];
const CHANGE_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'];

const round2 = (value: number) => Math.round((Number(value) || 0) * 100) / 100;

function mapDoc(doc: any) {
  return { ...doc, id: doc?._id };
}

function normalizeRules(input: any, allowEmpty = false): Record<string, any>[] {
  if (!Array.isArray(input)) throw new BadRequestError('rules must be an array');
  if (input.length === 0 && !allowEmpty) throw new BadRequestError('rules must contain at least one price band');

  return input.map((rule: any, index: number) => {
    const label = `rules[${index}]`;
    const zoneType = String(rule?.zoneType ?? '').trim().toUpperCase();
    if (!ZONE_TYPES.includes(zoneType)) {
      throw new BadRequestError(`${label}.zoneType must be one of ${ZONE_TYPES.join(', ')}`);
    }
    const weightMin = Number(rule.weightMin);
    const weightMax = Number(rule.weightMax);
    const basePrice = Number(rule.basePrice);
    if (!Number.isFinite(weightMin) || weightMin < 0) throw new BadRequestError(`${label}.weightMin must be >= 0`);
    if (!Number.isFinite(weightMax) || weightMax < weightMin) {
      throw new BadRequestError(`${label}.weightMax must be >= weightMin`);
    }
    if (!Number.isFinite(basePrice) || basePrice < 0) throw new BadRequestError(`${label}.basePrice must be >= 0`);

    const normalized: Record<string, any> = {
      zoneType,
      weightMin: round2(weightMin),
      weightMax: round2(weightMax),
      basePrice: round2(basePrice),
      priority: Number.isFinite(Number(rule.priority)) ? Math.trunc(Number(rule.priority)) : 0,
    };
    if (rule.additionalWeightPrice !== undefined && rule.additionalWeightPrice !== null) {
      const value = Number(rule.additionalWeightPrice);
      if (!Number.isFinite(value) || value < 0) {
        throw new BadRequestError(`${label}.additionalWeightPrice must be >= 0`);
      }
      normalized.additionalWeightPrice = round2(value);
    }
    if (rule.codFeePct !== undefined && rule.codFeePct !== null) {
      const value = Number(rule.codFeePct);
      if (!Number.isFinite(value) || value < 0) throw new BadRequestError(`${label}.codFeePct must be >= 0`);
      normalized.codFeePct = round2(value);
    }
    return normalized;
  });
}

function snapshotRule(row: any) {
  return {
    zoneType: row.zoneType,
    weightMin: Number(row.weightMin) || 0,
    weightMax: Number(row.weightMax) || 0,
    basePrice: Number(row.basePrice) || 0,
    ...(row.additionalWeightPrice != null ? { additionalWeightPrice: Number(row.additionalWeightPrice) } : {}),
    ...(row.codFeePct != null ? { codFeePct: Number(row.codFeePct) } : {}),
    priority: Number(row.priority) || 0,
  };
}

/**
 * Governance around the merchant price list:
 *
 *  - manual overrides can be proposed by finance/operations and only applied
 *    after a commercial approver signs off,
 *  - every applied price list is versioned so a past tariff can be restored,
 *  - approved, rejected and withdrawn requests stay as an audit trail.
 *
 * Contract/rate-card rows stay owned by the contracts module; these methods
 * only touch `source != RATE_CARD` rows, so a manual change never disables a
 * negotiated contract tariff.
 */
export class PricingGovernanceService {
  async listChanges(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (query.merchantId) filter.merchantId = String(query.merchantId);
    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.requestedBy) filter.requestedBy = String(query.requestedBy);
    const [total, rows] = await Promise.all([
      PricingChangeRequest.countDocuments(filter),
      PricingChangeRequest.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    ]);

    const merchantIds = Array.from(new Set(rows.map((row: any) => String(row.merchantId))));
    const merchants = await Merchant.find({ _id: { $in: merchantIds } })
      .select('companyName phone')
      .lean();
    const merchantMap = new Map(merchants.map((merchant: any) => [String(merchant._id), merchant]));

    return {
      data: rows.map((row: any) => {
        const merchant: any = merchantMap.get(String(row.merchantId));
        return {
          ...mapDoc(row),
          merchant: merchant ? { id: String(merchant._id), companyName: merchant.companyName, phone: merchant.phone } : null,
        };
      }),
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

  async getChange(id: string) {
    const request = await PricingChangeRequest.findById(id).lean();
    if (!request) throw new NotFoundError('Pricing change request not found');
    const merchant: any = await Merchant.findById((request as any).merchantId).select('companyName phone').lean();
    return {
      ...mapDoc(request),
      merchant: merchant ? { id: String(merchant._id), companyName: merchant.companyName, phone: merchant.phone } : null,
    };
  }

  async createChange(data: any, actor: AuthUser) {
    const merchantId = String(data?.merchantId || '');
    if (!merchantId) throw new BadRequestError('merchantId is required');
    const merchant = await Merchant.findById(merchantId).select('companyName').lean();
    if (!merchant) throw new NotFoundError('Merchant not found');

    const rules = normalizeRules(data.rules);
    const pending = await PricingChangeRequest.findOne({ merchantId, status: 'PENDING' }).lean();
    if (pending) throw new ConflictError('A pending pricing change already exists for this merchant');

    const requester: any = await User.findById(actor.id).select('fullName').lean();
    const created: any = await PricingChangeRequest.create({
      merchantId,
      rules,
      reason: data.reason,
      requestedBy: actor.id,
      requestedByName: requester?.fullName,
    });
    await this.audit('PRICING_CHANGE_REQUESTED', actor.id, String(created._id), { merchantId, rules: rules.length });
    return { ...mapDoc(created.toObject()), merchant: { id: merchantId, companyName: (merchant as any).companyName } };
  }

  async approveChange(id: string, data: any, actor: AuthUser) {
    const request: any = await PricingChangeRequest.findById(id);
    if (!request) throw new NotFoundError('Pricing change request not found');
    if (request.status !== 'PENDING') throw new BadRequestError('Only a pending request can be approved');
    if (request.requestedBy === actor.id && actor.role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenError('You cannot approve your own pricing request');
    }

    const applied = await this.applyRules(String(request.merchantId), request.rules, {
      actorId: actor.id,
      source: 'APPROVAL',
      note: data?.reviewNote || `Approved request ${String(request._id)}`,
      changeRequestId: String(request._id),
    });

    request.status = 'APPROVED';
    request.reviewedBy = actor.id;
    request.reviewNote = data?.reviewNote;
    request.reviewedAt = new Date();
    request.appliedVersionId = applied.version.id;
    await request.save();

    await this.audit('PRICING_CHANGE_APPROVED', actor.id, id, {
      merchantId: request.merchantId,
      version: applied.version.version,
      rules: applied.rules.length,
    });
    return { request: mapDoc(request.toObject()), version: applied.version, rules: applied.rules };
  }

  async rejectChange(id: string, data: any, actor: AuthUser) {
    const request: any = await PricingChangeRequest.findById(id);
    if (!request) throw new NotFoundError('Pricing change request not found');
    if (request.status !== 'PENDING') throw new BadRequestError('Only a pending request can be rejected');
    const reviewNote = String(data?.reviewNote || '').trim();
    if (reviewNote.length < 3) throw new BadRequestError('reviewNote is required when rejecting a pricing change');

    request.status = 'REJECTED';
    request.reviewedBy = actor.id;
    request.reviewNote = reviewNote;
    request.reviewedAt = new Date();
    await request.save();
    await this.audit('PRICING_CHANGE_REJECTED', actor.id, id, {
      merchantId: request.merchantId,
      reviewNote,
    });
    return mapDoc(request.toObject());
  }

  async withdrawChange(id: string, data: any, actor: AuthUser) {
    const request: any = await PricingChangeRequest.findById(id);
    if (!request) throw new NotFoundError('Pricing change request not found');
    if (request.status !== 'PENDING') throw new BadRequestError('Only a pending request can be withdrawn');
    const canWithdraw =
      request.requestedBy === actor.id ||
      [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER].includes(actor.role as any);
    if (!canWithdraw) throw new ForbiddenError('Only the requester can withdraw this pricing change');

    request.status = 'WITHDRAWN';
    request.reviewedBy = actor.id;
    request.reviewNote = data?.reviewNote;
    request.reviewedAt = new Date();
    await request.save();
    await this.audit('PRICING_CHANGE_WITHDRAWN', actor.id, id, { merchantId: request.merchantId });
    return mapDoc(request.toObject());
  }

  async listVersions(merchantId: string, query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const merchant = await Merchant.findById(merchantId).select('companyName phone').lean();
    if (!merchant) throw new NotFoundError('Merchant not found');
    const filter: Record<string, any> = { merchantId };
    if (query.source) filter.source = String(query.source).toUpperCase();
    const [total, rows] = await Promise.all([
      PricingVersion.countDocuments(filter),
      PricingVersion.find(filter).sort({ version: -1 }).skip(skip).limit(limit).lean(),
    ]);
    return {
      merchant: { id: String((merchant as any)._id), companyName: (merchant as any).companyName, phone: (merchant as any).phone },
      data: rows.map(mapDoc),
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

  async getVersion(id: string) {
    const version = await PricingVersion.findById(id).lean();
    if (!version) throw new NotFoundError('Pricing version not found');
    const merchant: any = await Merchant.findById((version as any).merchantId)
      .select('companyName phone')
      .lean();
    return {
      ...mapDoc(version),
      merchant: merchant
        ? { id: String(merchant._id), companyName: merchant.companyName, phone: merchant.phone }
        : null,
    };
  }

  async restoreVersion(id: string, actor: AuthUser) {
    const version: any = await PricingVersion.findById(id).lean();
    if (!version) throw new NotFoundError('Pricing version not found');
    const applied = await this.applyRules(String(version.merchantId), version.rules || [], {
      actorId: actor.id,
      source: 'RESTORE',
      note: `Restored from version ${version.version}`,
      allowEmpty: true,
    });
    await this.audit('PRICING_VERSION_RESTORED', actor.id, id, {
      merchantId: version.merchantId,
      restoredVersion: version.version,
      newVersion: applied.version.version,
    });
    return applied;
  }

  /**
   * Shared write path for the direct admin editor, approved requests and
   * version restores. The whole replacement is transactional and writes a new
   * version row with the resulting manual price list.
   */
  async applyRules(
    merchantId: string,
    inputRules: any,
    options: {
      actorId?: string;
      source?: 'MANUAL' | 'APPROVAL' | 'RESTORE';
      note?: string;
      changeRequestId?: string;
      allowEmpty?: boolean;
    } = {},
  ) {
    const merchant = await Merchant.findById(merchantId).select('companyName').lean();
    if (!merchant) throw new NotFoundError('Merchant not found');
    const rules = normalizeRules(inputRules, options.allowEmpty === true);
    const source = options.source || 'MANUAL';
    const session = await mongoose.startSession();

    try {
      session.startTransaction();
      await MerchantPricing.updateMany(
        { merchantId, source: { $ne: 'RATE_CARD' } },
        { $set: { isActive: false } },
        { session },
      );

      const created = rules.length
        ? await MerchantPricing.create(
            rules.map((rule) => ({
              ...rule,
              merchantId,
              isActive: true,
              source: 'MANUAL',
            })),
            { session },
          )
        : [];
      const snapshot = (created as any[]).map((row: any) => snapshotRule(row.toObject ? row.toObject() : row));
      const version = await this.writeVersion(
        merchantId,
        source,
        snapshot,
        options.actorId,
        options.note,
        options.changeRequestId,
        session,
      );
      await session.commitTransaction();

      return {
        rules: (created as any[]).map((row: any) => mapDoc(row.toObject ? row.toObject() : row)),
        version,
      };
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }
  }

  private async writeVersion(
    merchantId: string,
    source: 'MANUAL' | 'APPROVAL' | 'RESTORE',
    rules: Record<string, any>[],
    actorId: string | undefined,
    note: string | undefined,
    changeRequestId: string | undefined,
    session: mongoose.ClientSession,
  ) {
    const latest: any = await PricingVersion.findOne({ merchantId })
      .sort({ version: -1 })
      .select('version')
      .session(session)
      .lean();
    const version = (Number(latest?.version) || 0) + 1;
    const [created] = await PricingVersion.create(
      [
        {
          merchantId,
          version,
          source,
          rules,
          note,
          createdBy: actorId,
          changeRequestId,
        },
      ],
      { session },
    );
    return mapDoc((created as any).toObject());
  }

  /** Append-only history for pricing governance, separate from version snapshots. */
  private async audit(action: string, actorId: string | undefined, resourceId: string, details: Record<string, unknown>) {
    try {
      await AuditLog.create({
        action,
        actorId,
        resourceType: 'merchant_pricing',
        resourceId: String(resourceId),
        details: JSON.stringify(details),
      } as any);
    } catch {
      // Audit must never break the commercial flow.
    }
  }
}

export const pricingGovernanceService = new PricingGovernanceService();
