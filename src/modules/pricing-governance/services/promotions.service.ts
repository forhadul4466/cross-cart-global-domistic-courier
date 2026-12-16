import { AuditLog, Promotion, PromotionRedemption } from '@dbmodels/models/index.js';
import { PricingHistory } from '@dbmodels/enterprise.models.js';
import { BadRequestError, ConflictError, NotFoundError } from '@core/errors/index.js';

export const PROMOTION_TYPES = ['PERCENTAGE', 'FIXED', 'FREE_DELIVERY'] as const;
export const PROMOTION_STATUSES = ['DRAFT', 'ACTIVE', 'PAUSED', 'EXPIRED'] as const;
export const PROMOTION_AUDIENCES = ['ALL', 'CUSTOMER', 'MERCHANT'] as const;
export const PROMOTION_TARGETS = ['DELIVERY_CHARGE', 'COD_FEE'] as const;

export interface PromotionContext {
  audience?: 'CUSTOMER' | 'MERCHANT' | 'SYSTEM';
  merchantId?: string;
  customerId?: string;
  zoneType?: string;
  serviceType?: string;
  deliveryCharge?: number;
  codFee?: number;
  orderValue?: number;
}

export interface PromotionEvaluation {
  valid: boolean;
  reason?: string;
  code: string;
  promotion?: any;
  discountAmount: number;
  appliesTo?: 'DELIVERY_CHARGE' | 'COD_FEE';
  baseAmount?: number;
}

const round2 = (value: number) => Math.round((Number(value) || 0) * 100) / 100;

function mapDoc(doc: any) {
  return { ...doc, id: doc?._id };
}

function normalizeCode(value: unknown): string {
  return String(value ?? '').trim().toUpperCase();
}

function parseDate(value: unknown): Date | undefined {
  if (!value) return undefined;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function normalizeList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => String(entry ?? '').trim().toUpperCase())
    .filter(Boolean);
}

export class PromotionsService {
  /** Validate the mutable fields shared by create and update. */
  private buildPayload(data: any, partial: boolean) {
    const payload: Record<string, any> = {};

    if (data.code !== undefined || !partial) {
      const code = normalizeCode(data.code);
      if (!/^[A-Z0-9_-]{3,32}$/.test(code)) {
        throw new BadRequestError('code must be 3-32 characters using A-Z, 0-9, underscore or dash');
      }
      payload.code = code;
    }

    if (data.name !== undefined || !partial) {
      const name = String(data.name || '').trim();
      if (!name) throw new BadRequestError('name is required');
      payload.name = name;
    }

    if (data.type !== undefined || !partial) {
      const type = String(data.type || '').toUpperCase();
      if (!PROMOTION_TYPES.includes(type as any)) throw new BadRequestError('Invalid promotion type');
      payload.type = type;
    }

    if (data.value !== undefined || !partial || payload.type === 'FIXED') {
      const value = Number(data.value);
      if (!Number.isFinite(value) || value < 0) throw new BadRequestError('value must be a non-negative number');
      if (payload.type === 'PERCENTAGE' && value > 100) throw new BadRequestError('percentage value cannot exceed 100');
      payload.value = round2(value);
    }

    if (data.appliesTo !== undefined || !partial) {
      const appliesTo = String(data.appliesTo || 'DELIVERY_CHARGE').toUpperCase();
      if (!PROMOTION_TARGETS.includes(appliesTo as any)) throw new BadRequestError('Invalid appliesTo target');
      payload.appliesTo = appliesTo;
    }

    if (data.audience !== undefined || !partial) {
      const audience = String(data.audience || 'ALL').toUpperCase();
      if (!PROMOTION_AUDIENCES.includes(audience as any)) throw new BadRequestError('Invalid audience');
      payload.audience = audience;
    }

    if (data.merchantId !== undefined) payload.merchantId = data.merchantId ? String(data.merchantId) : undefined;
    if (data.zoneTypes !== undefined) payload.zoneTypes = normalizeList(data.zoneTypes);
    if (data.serviceTypes !== undefined) payload.serviceTypes = normalizeList(data.serviceTypes);
    if (data.minOrderValue !== undefined) {
      const min = Number(data.minOrderValue);
      if (!Number.isFinite(min) || min < 0) throw new BadRequestError('minOrderValue must be a non-negative number');
      payload.minOrderValue = round2(min);
    }
    if (data.maxDiscount !== undefined) {
      const max = Number(data.maxDiscount);
      if (!Number.isFinite(max) || max < 0) throw new BadRequestError('maxDiscount must be a non-negative number');
      payload.maxDiscount = round2(max);
    }
    if (data.startsAt !== undefined) {
      const start = parseDate(data.startsAt);
      if (!start) throw new BadRequestError('startsAt must be a valid date');
      payload.startsAt = start;
    }
    if (data.endsAt !== undefined) {
      const end = parseDate(data.endsAt);
      if (!end) throw new BadRequestError('endsAt must be a valid date');
      payload.endsAt = end;
    }
    if (payload.startsAt && payload.endsAt && payload.endsAt.getTime() <= payload.startsAt.getTime()) {
      throw new BadRequestError('endsAt must be after startsAt');
    }

    if (data.totalUsageLimit !== undefined) {
      const limit = Number(data.totalUsageLimit);
      if (!Number.isInteger(limit) || limit < 1) throw new BadRequestError('totalUsageLimit must be a positive integer');
      payload.totalUsageLimit = limit;
    }
    if (data.perMerchantLimit !== undefined) {
      const limit = Number(data.perMerchantLimit);
      if (!Number.isInteger(limit) || limit < 1) throw new BadRequestError('perMerchantLimit must be a positive integer');
      payload.perMerchantLimit = limit;
    }

    return payload;
  }

  private async recordHistory(action: string, promotionId: string, before: any, after: any, actorId?: string) {
    try {
      await PricingHistory.create({
        ruleType: 'PROMOTION',
        ruleId: String(promotionId),
        action,
        before: before ? { ...before } : undefined,
        after: after ? { ...after } : undefined,
        changedBy: actorId,
      } as any);
      await AuditLog.create({
        action: `PROMOTION_${action}`,
        actorId,
        resourceType: 'promotion',
        resourceId: String(promotionId),
        details: JSON.stringify({ code: after?.code ?? before?.code }),
      } as any);
    } catch {
      // Promotion auditing must never block the commercial flow.
    }
  }

  async list(query: Record<string, any>) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const filter: Record<string, any> = {};
    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.type) filter.type = String(query.type).toUpperCase();
    if (query.merchantId) filter.merchantId = String(query.merchantId);
    if (query.search) {
      const search = String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { code: { $regex: search, $options: 'i' } },
        { name: { $regex: search, $options: 'i' } },
      ];
    }
    const [total, rows] = await Promise.all([
      Promotion.countDocuments(filter),
      Promotion.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    ]);
    return {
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

  async getById(id: string) {
    const promotion = await Promotion.findById(id).lean();
    if (!promotion) throw new NotFoundError('Promotion not found');
    return mapDoc(promotion);
  }

  async create(data: any, actorId?: string) {
    const payload = this.buildPayload(data, false);
    const existing = await Promotion.findOne({ code: payload.code }).lean();
    if (existing) throw new ConflictError('A promotion with this code already exists');
    const status = data.status ? String(data.status).toUpperCase() : 'DRAFT';
    if (!PROMOTION_STATUSES.includes(status as any)) throw new BadRequestError('Invalid promotion status');
    const created: any = await Promotion.create({
      ...payload,
      status: status as any,
      createdBy: actorId,
      updatedBy: actorId,
    });
    await this.recordHistory('CREATE', String(created._id), null, created.toObject(), actorId);
    return mapDoc(created.toObject());
  }

  async update(id: string, data: any, actorId?: string) {
    const promotion: any = await Promotion.findById(id);
    if (!promotion) throw new NotFoundError('Promotion not found');
    const before = promotion.toObject();
    const payload = this.buildPayload({ ...data, type: data.type ?? promotion.type }, true);
    if (payload.code && payload.code !== promotion.code) {
      const existing = await Promotion.findOne({ code: payload.code, _id: { $ne: id } }).lean();
      if (existing) throw new ConflictError('A promotion with this code already exists');
    }
    const nextStart = payload.startsAt ?? promotion.startsAt;
    const nextEnd = payload.endsAt ?? promotion.endsAt;
    if (nextStart && nextEnd && new Date(nextEnd).getTime() <= new Date(nextStart).getTime()) {
      throw new BadRequestError('endsAt must be after startsAt');
    }
    Object.assign(promotion, payload);
    promotion.updatedBy = actorId;
    await promotion.save();
    const after = promotion.toObject();
    await this.recordHistory('UPDATE', id, before, after, actorId);
    return mapDoc(after);
  }

  async changeStatus(id: string, data: any, actorId?: string) {
    const status = String(data.status || '').toUpperCase();
    if (!PROMOTION_STATUSES.includes(status as any)) throw new BadRequestError('Invalid promotion status');
    const promotion: any = await Promotion.findById(id);
    if (!promotion) throw new NotFoundError('Promotion not found');
    const before = promotion.toObject();
    promotion.status = status;
    promotion.updatedBy = actorId;
    await promotion.save();
    const after = promotion.toObject();
    await this.recordHistory('STATUS', id, before, after, actorId);
    return mapDoc(after);
  }

  /**
   * Evaluate a promotion against a quote or booking without consuming it.
   * Returns `valid: false` with a customer-safe reason instead of throwing so
   * checkout can show the message next to the code field.
   */
  async evaluate(code: string, context: PromotionContext): Promise<PromotionEvaluation> {
    const normalized = normalizeCode(code);
    if (!normalized) return { valid: false, reason: 'Enter a promotion code', code: normalized, discountAmount: 0 };
    const promotion: any = await Promotion.findOne({ code: normalized }).lean();
    if (!promotion) {
      return { valid: false, reason: 'Promotion code not found', code: normalized, discountAmount: 0 };
    }
    if (promotion.status !== 'ACTIVE') {
      return { valid: false, reason: 'This promotion is not active', code: normalized, discountAmount: 0 };
    }
    const now = Date.now();
    if (promotion.startsAt && new Date(promotion.startsAt).getTime() > now) {
      return { valid: false, reason: 'This promotion has not started yet', code: normalized, discountAmount: 0 };
    }
    if (promotion.endsAt && new Date(promotion.endsAt).getTime() < now) {
      return { valid: false, reason: 'This promotion has expired', code: normalized, discountAmount: 0 };
    }
    if (promotion.merchantId && promotion.merchantId !== context.merchantId) {
      return { valid: false, reason: 'This promotion is not available for this account', code: normalized, discountAmount: 0 };
    }
    if (promotion.audience === 'MERCHANT' && context.audience !== 'MERCHANT') {
      return { valid: false, reason: 'This promotion is only for merchant accounts', code: normalized, discountAmount: 0 };
    }
    if (promotion.audience === 'CUSTOMER' && context.audience !== 'CUSTOMER') {
      return { valid: false, reason: 'This promotion is only for customer accounts', code: normalized, discountAmount: 0 };
    }

    const zoneType = String(context.zoneType || '').toUpperCase();
    const zoneTypes = Array.isArray(promotion.zoneTypes) ? promotion.zoneTypes.map((z: any) => String(z).toUpperCase()) : [];
    if (zoneTypes.length > 0 && !zoneTypes.includes(zoneType)) {
      return { valid: false, reason: 'This promotion does not apply to this delivery zone', code: normalized, discountAmount: 0 };
    }
    const serviceTypes = Array.isArray(promotion.serviceTypes)
      ? promotion.serviceTypes.map((s: any) => String(s).toUpperCase())
      : [];
    const serviceType = String(context.serviceType || '').toUpperCase();
    if (serviceTypes.length > 0 && !serviceTypes.includes(serviceType)) {
      return { valid: false, reason: 'This promotion does not apply to this service', code: normalized, discountAmount: 0 };
    }

    const deliveryCharge = round2(Number(context.deliveryCharge) || 0);
    const codFee = round2(Number(context.codFee) || 0);
    const orderValue = context.orderValue != null ? Number(context.orderValue) : deliveryCharge + codFee;
    const minOrderValue = Number(promotion.minOrderValue) || 0;
    if (minOrderValue > 0 && orderValue < minOrderValue) {
      return {
        valid: false,
        reason: `This promotion needs an order of at least ${minOrderValue}`,
        code: normalized,
        discountAmount: 0,
      };
    }

    const baseAmount = promotion.appliesTo === 'COD_FEE' ? codFee : deliveryCharge;
    if (baseAmount <= 0) {
      return { valid: false, reason: 'This promotion has nothing to discount on this order', code: normalized, discountAmount: 0 };
    }

    let discount = 0;
    if (promotion.type === 'PERCENTAGE') discount = (baseAmount * (Number(promotion.value) || 0)) / 100;
    else if (promotion.type === 'FIXED') discount = Math.min(Number(promotion.value) || 0, baseAmount);
    else discount = baseAmount;

    const maxDiscount = Number(promotion.maxDiscount) || 0;
    if (maxDiscount > 0) discount = Math.min(discount, maxDiscount);
    discount = round2(Math.min(discount, baseAmount));

    const totalUsageLimit = Number(promotion.totalUsageLimit) || 0;
    if (totalUsageLimit > 0 && Number(promotion.usageCount) >= totalUsageLimit) {
      return { valid: false, reason: 'This promotion has reached its usage limit', code: normalized, discountAmount: 0 };
    }
    const perMerchantLimit = Number(promotion.perMerchantLimit) || 0;
    const redeemerId = context.merchantId || context.customerId;
    if (perMerchantLimit > 0 && redeemerId) {
      const used = await PromotionRedemption.countDocuments({
        promotionId: String(promotion._id),
        $or: [{ merchantId: redeemerId }, { customerId: redeemerId }],
      });
      if (used >= perMerchantLimit) {
        return { valid: false, reason: 'This promotion has already been used on this account', code: normalized, discountAmount: 0 };
      }
    }

    return {
      valid: true,
      code: normalized,
      promotion: mapDoc(promotion),
      discountAmount: discount,
      appliesTo: promotion.appliesTo,
      baseAmount,
    };
  }

  /**
   * Consume a promotion. Call inside the booking transaction so a failed
   * booking never burns a use. The guarded increment is atomic.
   */
  async redeem(
    evaluation: PromotionEvaluation,
    context: PromotionContext & { parcelId?: string },
    session?: any,
  ) {
    if (!evaluation.valid || !evaluation.promotion) return null;
    const promotionId = String(evaluation.promotion.id || evaluation.promotion._id);
    const updated: any = await Promotion.findOneAndUpdate(
      {
        _id: promotionId,
        $or: [
          { totalUsageLimit: { $exists: false } },
          { totalUsageLimit: null },
          { $expr: { $lt: ['$usageCount', '$totalUsageLimit'] } },
        ],
      },
      { $inc: { usageCount: 1 } },
      { new: true, session },
    );
    if (!updated) throw new BadRequestError('This promotion has reached its usage limit');

    const redemptionDoc = {
      promotionId,
      promotionCode: evaluation.code,
      merchantId: context.merchantId,
      customerId: context.customerId,
      parcelId: context.parcelId,
      discountAmount: evaluation.discountAmount,
    };
    const redemption: any = session
      ? (await PromotionRedemption.create([redemptionDoc], { session }))[0]
      : await PromotionRedemption.create(redemptionDoc);
    return mapDoc((redemption as any).toObject());
  }

  async listRedemptions(id: string, query: Record<string, any>) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const filter: Record<string, any> = { promotionId: id };
    if (query.merchantId) filter.merchantId = String(query.merchantId);
    const [total, rows] = await Promise.all([
      PromotionRedemption.countDocuments(filter),
      PromotionRedemption.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    ]);
    return {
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
}

export const promotionsService = new PromotionsService();

