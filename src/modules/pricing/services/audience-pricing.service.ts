import { AudiencePricingRule, AuditLog } from '@dbmodels/models/index.js';
import { AuthUser } from '@core/types/index.js';
import { NotFoundError, BadRequestError } from '@core/errors/index.js';
import { escapeRegex, parsePagination } from '@core/utils/helpers.js';
import { calculateQuote, QuoteInput } from './quote-engine.service.js';

function mapDoc(doc: any) {
  return { ...doc, id: doc._id };
}

export interface Paginated<T> {
  data: T[];
  meta: { total: number; page: number; limit: number; totalPages: number; hasNext: boolean; hasPrev: boolean };
}

/**
 * CRUD + quote for the multi-audience pricing rules
 * (customer / merchant / hub-booking). Read access for admin, finance and
 * support roles; writes for admin + support/finance managers.
 */
export class AudiencePricingService {
  async list(query: Record<string, any>): Promise<Paginated<any>> {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (query.audience) filter.audience = String(query.audience).toUpperCase();
    if (query.scope) filter.scope = String(query.scope).toUpperCase();
    if (query.serviceType) filter.serviceType = String(query.serviceType).toUpperCase();
    if (query.isActive !== undefined && query.isActive !== '') {
      filter.isActive = String(query.isActive) === 'true';
    }
    if (query.search) filter.name = { $regex: escapeRegex(String(query.search)), $options: 'i' };

    const sort: Record<string, 1 | -1> = { priority: 1, createdAt: -1 };
    if (query.sortBy) sort[String(query.sortBy)] = String(query.sortOrder).toLowerCase() === 'desc' ? -1 : 1;

    const [total, rows] = await Promise.all([
      AudiencePricingRule.countDocuments(filter),
      AudiencePricingRule.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    ]);

    return {
      data: rows.map(mapDoc),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async getById(id: string) {
    const doc = await AudiencePricingRule.findById(id).lean();
    if (!doc) throw new NotFoundError('Pricing rule not found');
    return mapDoc(doc);
  }

  async create(data: any, actor: AuthUser) {
    const doc = await AudiencePricingRule.create({ ...data, createdBy: actor.id, updatedBy: actor.id });
    await this.audit('PRICING_RULE_CREATED', actor, (doc as any)._id, { name: data.name, audience: data.audience });
    return mapDoc((doc as any).toObject());
  }

  async update(id: string, data: any, actor: AuthUser) {
    const before = await AudiencePricingRule.findById(id).lean();
    if (!before) throw new NotFoundError('Pricing rule not found');

    const doc = await AudiencePricingRule.findByIdAndUpdate(
      id,
      { $set: { ...data, updatedBy: actor.id } },
      { returnDocument: 'after', runValidators: true },
    ).lean();

    await this.audit('PRICING_RULE_UPDATED', actor, id, {
      name: (doc as any)?.name,
      changed: Object.keys(data),
      before: this.snapshot(before),
      after: this.snapshot(doc),
    });
    return mapDoc(doc);
  }

  async toggle(id: string, isActive: boolean, actor: AuthUser) {
    const doc = await AudiencePricingRule.findByIdAndUpdate(
      id,
      { $set: { isActive, updatedBy: actor.id } },
      { returnDocument: 'after' },
    ).lean();
    if (!doc) throw new NotFoundError('Pricing rule not found');
    await this.audit('PRICING_RULE_TOGGLED', actor, id, { name: (doc as any).name, isActive });
    return mapDoc(doc);
  }

  async remove(id: string, actor: AuthUser) {
    const doc = await AudiencePricingRule.findByIdAndDelete(id).lean();
    if (!doc) throw new NotFoundError('Pricing rule not found');
    await this.audit('PRICING_RULE_DELETED', actor, id, { name: (doc as any).name, audience: (doc as any).audience });
    return mapDoc(doc);
  }

  /** Duplicate an existing rule (easy config: copy + tweak). */
  async duplicate(id: string, actor: AuthUser) {
    const source = await AudiencePricingRule.findById(id).lean();
    if (!source) throw new NotFoundError('Pricing rule not found');

    const copy = await AudiencePricingRule.create({
      ...(source as any).toObject(),
      _id: undefined,
      name: `${(source as any).name} (copy)`,
      isActive: false, // copied rules start inactive so nothing surprises pricing
      createdBy: actor.id,
      updatedBy: actor.id,
    });
    await this.audit('PRICING_RULE_CREATED', actor, (copy as any)._id, { duplicatedFrom: id });
    return mapDoc((copy as any).toObject());
  }

  /** Bulk toggle / priority update (easy config for large rule sets). */
  async bulkUpdate(ids: string[], patch: { isActive?: boolean; priority?: number }, actor: AuthUser) {
    if (!ids.length) throw new BadRequestError('No rule ids provided');
    const update: Record<string, any> = { updatedBy: actor.id };
    if (patch.isActive !== undefined) update.isActive = patch.isActive;
    if (patch.priority !== undefined) update.priority = patch.priority;

    const result = await AudiencePricingRule.updateMany({ _id: { $in: ids } }, { $set: update });
    await this.audit('PRICING_RULE_UPDATED', actor, 'bulk', { ids, patch, modified: result.modifiedCount });
    return { matched: result.matchedCount, modified: result.modifiedCount };
  }

  /** Live price preview — admins/support test a rule config before saving. */
  async preview(input: QuoteInput) {
    if (!input.audience) throw new BadRequestError('audience is required');
    if (!Number(input.weight) && Number(input.weight) !== 0) throw new BadRequestError('weight is required');
    return calculateQuote({ ...input, audience: String(input.audience).toUpperCase() as any });
  }

  /** Quote alias with the same engine. */
  async quote(input: QuoteInput) {
    return calculateQuote({ ...input, audience: String(input.audience || 'CUSTOMER').toUpperCase() as any });
  }

  private snapshot(doc: any) {
    if (!doc) return null;
    return {
      name: doc.name,
      audience: doc.audience,
      scope: doc.scope,
      scopeId: doc.scopeId,
      basePrice: doc.basePrice,
      perKgRate: doc.perKgRate,
      codFeePct: doc.codFeePct,
      minCharge: doc.minCharge,
      maxCharge: doc.maxCharge,
      vatPct: doc.vatPct,
      isActive: doc.isActive,
      priority: doc.priority,
    };
  }

  private async audit(action: string, actor: AuthUser, resourceId: string, details: Record<string, unknown>) {
    try {
      await AuditLog.create({
        action,
        actorId: actor.id,
        actorRole: actor.role,
        resourceType: 'pricing_rule',
        resourceId: String(resourceId),
        details: JSON.stringify(details),
      } as any);
    } catch {
      // audit must never break the pricing flow
    }
  }
}

export const audiencePricingService = new AudiencePricingService();
