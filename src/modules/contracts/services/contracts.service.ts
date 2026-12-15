import {
  AuditLog,
  CrmActivity,
  Invoice,
  Merchant,
  MerchantContract,
  MerchantPricing,
  Parcel,
  RateCard,
  User,
} from '@dbmodels/models/index.js';
import { AuthUser } from '@core/types/index.js';
import { BadRequestError, NotFoundError } from '@core/errors/index.js';
import { escapeRegex, parsePagination } from '@core/utils/helpers.js';
import { NotificationService } from '@modules/notification/services/notification.service.js';

const CONTRACT_STATUSES = ['DRAFT', 'PENDING_SIGNATURE', 'ACTIVE', 'EXPIRED', 'TERMINATED'];
const PAYMENT_TERMS = ['PREPAID', 'NET_7', 'NET_15', 'NET_30', 'NET_45', 'NET_60'];
const BILLING_CYCLES = ['WEEKLY', 'MONTHLY'];
const RATE_CARD_STATUSES = ['DRAFT', 'ACTIVE', 'ARCHIVED'];
const ZONE_TYPES = ['LOCAL', 'IN_CITY', 'IN_DIVISION', 'OUT_OF_DIVISION'];
const CRM_TYPES = ['CALL', 'EMAIL', 'MEETING', 'NOTE', 'COMPLAINT', 'FOLLOW_UP'];
const UNPAID_INVOICE_STATUSES = ['PENDING', 'SENT', 'OVERDUE'];

const round2 = (value: number) => Math.round((Number(value) || 0) * 100) / 100;

function toDate(value: any): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function mapDoc(doc: any) {
  return { ...doc, id: doc?._id };
}

function paginationMeta(total: number, page: number, limit: number) {
  return {
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
    hasNext: page * limit < total,
    hasPrev: page > 1,
  };
}

export interface CreditCheck {
  allowed: boolean;
  reason?: string;
  contractId?: string;
  creditLimit: number;
  exposure: number;
  available: number;
  utilizationPct: number;
  onHold: boolean;
}

/**
 * Merchant contracts, commercial credit control and CRM history.
 *
 * Credit exposure = unpaid invoices + credit-booked parcel charges that have
 * not been billed yet (in-flight parcels plus deliveries after the last
 * invoice period). The calculation is intentionally conservative: a booking
 * can never exceed the approved limit because the estimated charge is checked
 * against the available amount before the parcel row is written.
 */
export class ContractsService {
  // ---------------------------------------------------------------- contracts

  async listContracts(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};

    if (query.merchantId) filter.merchantId = String(query.merchantId);
    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.paymentTerms) filter.paymentTerms = String(query.paymentTerms).toUpperCase();
    if (query.search) {
      const term = escapeRegex(String(query.search).trim());
      const merchants = await Merchant.find({ companyName: { $regex: term, $options: 'i' } })
        .select('_id')
        .limit(200)
        .lean();
      filter.$or = [
        { contractNumber: { $regex: term, $options: 'i' } },
        { title: { $regex: term, $options: 'i' } },
        { merchantId: { $in: merchants.map((row: any) => String(row._id)) } },
      ];
    }

    const expiringDays = Number(query.expiringDays);
    if (Number.isFinite(expiringDays) && expiringDays > 0) {
      const now = new Date();
      filter.status = 'ACTIVE';
      filter.endDate = { $gte: now, $lte: new Date(now.getTime() + expiringDays * 86_400_000) };
    }

    const [total, rows] = await Promise.all([
      MerchantContract.countDocuments(filter),
      MerchantContract.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    ]);

    return { data: await this.hydrateContracts(rows as any[]), meta: paginationMeta(total, page, limit) };
  }

  async listMyContracts(actor: AuthUser, query: Record<string, any>) {
    if (!actor.merchantId) throw new NotFoundError('Merchant profile not found');
    return this.listContracts({ ...query, merchantId: actor.merchantId });
  }

  private async hydrateContracts(rows: any[]) {
    const merchantIds = [...new Set(rows.map((row) => String(row.merchantId || '')).filter(Boolean))];
    const rateCardIds = [...new Set(rows.map((row) => String(row.rateCardId || '')).filter(Boolean))];
    const [merchants, rateCards] = await Promise.all([
      Merchant.find({ _id: { $in: merchantIds } }).select('companyName phone email verificationStatus isActive creditHold').lean(),
      RateCard.find({ _id: { $in: rateCardIds } }).select('name status').lean(),
    ]);
    const merchantMap = new Map(merchants.map((row: any) => [String(row._id), row]));
    const rateCardMap = new Map(rateCards.map((row: any) => [String(row._id), row]));

    return rows.map((row) => ({
      ...mapDoc(row),
      merchant: merchantMap.get(String(row.merchantId))
        ? { ...merchantMap.get(String(row.merchantId)), id: row.merchantId }
        : null,
      rateCard: rateCardMap.get(String(row.rateCardId || ''))
        ? { ...rateCardMap.get(String(row.rateCardId)), id: row.rateCardId }
        : null,
    }));
  }

  async getContract(id: string) {
    const row = await MerchantContract.findById(id).lean();
    if (!row) throw new NotFoundError('Contract not found');
    const [contract] = await this.hydrateContracts([row as any]);
    const credit = await this.creditSummary(String((row as any).merchantId));
    return { contract, credit };
  }

  async createContract(data: any, actor: AuthUser) {
    const merchantId = String(data?.merchantId || '').trim();
    if (!merchantId) throw new BadRequestError('merchantId is required');
    const merchant = await Merchant.findOne({ _id: merchantId, deletedAt: null }).lean();
    if (!merchant) throw new BadRequestError('Merchant not found');

    const payload = await this.buildContractPayload(data, false);
    const contractNumber = String(data.contractNumber || '').trim() || this.generateContractNumber();
    const duplicate = await MerchantContract.findOne({ contractNumber }).lean();
    if (duplicate) throw new BadRequestError('A contract with this contract number already exists');
    if (payload.rateCardId) await this.requireRateCard(payload.rateCardId);

    const doc = await MerchantContract.create({
      ...payload,
      contractNumber,
      merchantId,
      createdBy: actor.id,
      updatedBy: actor.id,
    });

    if (doc.status === 'ACTIVE') {
      await this.syncPricingFromPrimary(String(doc.merchantId), actor);
    }
    await this.audit('MERCHANT_CONTRACT_CREATED', actor, String(doc._id), {
      merchantId,
      contractNumber,
      creditLimit: doc.creditLimit,
      paymentTerms: doc.paymentTerms,
    });
    return this.getContract(String(doc._id));
  }

  async updateContract(id: string, data: any, actor: AuthUser) {
    const existing = await MerchantContract.findById(id);
    if (!existing) throw new NotFoundError('Contract not found');
    const payload = await this.buildContractPayload(data, true);
    if (payload.rateCardId) await this.requireRateCard(payload.rateCardId);

    Object.assign(existing, payload);
    existing.updatedBy = actor.id;
    if (
      existing.startDate &&
      existing.endDate &&
      existing.endDate.getTime() <= existing.startDate.getTime()
    ) {
      throw new BadRequestError('endDate must be after startDate');
    }
    await existing.save();

    await this.syncPricingFromPrimary(String(existing.merchantId), actor);
    await this.audit('MERCHANT_CONTRACT_UPDATED', actor, id, {
      merchantId: existing.merchantId,
      changed: Object.keys(payload),
    });
    return this.getContract(id);
  }

  async changeContractStatus(id: string, data: any, actor: AuthUser) {
    const contract = await MerchantContract.findById(id);
    if (!contract) throw new NotFoundError('Contract not found');

    const status = String(data?.status || '').toUpperCase();
    if (!CONTRACT_STATUSES.includes(status)) {
      throw new BadRequestError(`status must be one of ${CONTRACT_STATUSES.join(', ')}`);
    }
    if (status === 'ACTIVE' && contract.endDate && contract.endDate.getTime() < Date.now()) {
      throw new BadRequestError('The contract end date is in the past; renew or extend it before activating');
    }
    if (status === 'TERMINATED') {
      contract.terminatedAt = new Date();
      contract.terminationReason = data?.reason || contract.terminationReason;
    }
    contract.status = status as any;
    if (status === 'ACTIVE' && !contract.signedAt) contract.signedAt = new Date();
    contract.updatedBy = actor.id;
    await contract.save();

    await this.syncPricingFromPrimary(String(contract.merchantId), actor);
    await this.audit('MERCHANT_CONTRACT_STATUS_CHANGED', actor, id, {
      merchantId: contract.merchantId,
      status,
      reason: data?.reason,
    });
    return this.getContract(id);
  }

  async renewContract(id: string, data: any, actor: AuthUser) {
    const contract = await MerchantContract.findById(id);
    if (!contract) throw new NotFoundError('Contract not found');
    if (contract.status === 'TERMINATED') throw new BadRequestError('A terminated contract cannot be renewed');

    const endDate = toDate(data?.endDate);
    if (!endDate) throw new BadRequestError('endDate is required');
    const startDate = toDate(data?.startDate) || contract.startDate;
    if (endDate.getTime() <= (contract.endDate || contract.startDate).getTime()) {
      throw new BadRequestError('The new end date must be after the current end date');
    }

    contract.startDate = startDate;
    contract.endDate = endDate;
    contract.status = 'ACTIVE';
    contract.terminatedAt = undefined;
    contract.terminationReason = undefined;
    contract.signedAt = contract.signedAt || new Date();
    contract.updatedBy = actor.id;
    if (data?.creditLimit !== undefined) contract.creditLimit = Math.max(0, Number(data.creditLimit) || 0);
    if (data?.paymentTerms) {
      const terms = String(data.paymentTerms).toUpperCase();
      if (!PAYMENT_TERMS.includes(terms)) throw new BadRequestError('Invalid payment terms');
      contract.paymentTerms = terms as any;
    }
    await contract.save();

    await this.syncPricingFromPrimary(String(contract.merchantId), actor);
    await this.audit('MERCHANT_CONTRACT_RENEWED', actor, id, { merchantId: contract.merchantId, endDate });
    return this.getContract(id);
  }

  private async buildContractPayload(data: any, partial: boolean) {
    const payload: Record<string, any> = {};
    const set = (key: string, value: any) => {
      if (value !== undefined) payload[key] = value;
    };

    if (data.title !== undefined || !partial) {
      const title = String(data.title || '').trim();
      if (!title) throw new BadRequestError('title is required');
      payload.title = title;
    }
    if (data.status !== undefined) {
      const status = String(data.status).toUpperCase();
      if (!CONTRACT_STATUSES.includes(status)) throw new BadRequestError('Invalid contract status');
      payload.status = status;
    }
    if (data.startDate !== undefined || !partial) {
      const startDate = toDate(data.startDate) || new Date();
      payload.startDate = startDate;
    }
    if (data.endDate !== undefined) {
      const endDate = toDate(data.endDate);
      if (!endDate) throw new BadRequestError('endDate must be a valid date');
      payload.endDate = endDate;
    }
    if (payload.startDate && payload.endDate && payload.endDate.getTime() <= payload.startDate.getTime()) {
      throw new BadRequestError('endDate must be after startDate');
    }
    if (data.paymentTerms !== undefined) {
      const terms = String(data.paymentTerms).toUpperCase();
      if (!PAYMENT_TERMS.includes(terms)) throw new BadRequestError(`paymentTerms must be one of ${PAYMENT_TERMS.join(', ')}`);
      payload.paymentTerms = terms;
    }
    if (data.billingCycle !== undefined) {
      const cycle = String(data.billingCycle).toUpperCase();
      if (!BILLING_CYCLES.includes(cycle)) throw new BadRequestError('billingCycle must be WEEKLY or MONTHLY');
      payload.billingCycle = cycle;
    }
    if (data.creditLimit !== undefined) {
      const creditLimit = Number(data.creditLimit);
      if (!Number.isFinite(creditLimit) || creditLimit < 0) throw new BadRequestError('creditLimit must be zero or more');
      payload.creditLimit = round2(creditLimit);
    }
    if (data.volumeCommitment !== undefined) {
      const volume = Number(data.volumeCommitment);
      if (!Number.isFinite(volume) || volume < 0) throw new BadRequestError('volumeCommitment must be zero or more');
      payload.volumeCommitment = volume;
    }
    if (data.discountPct !== undefined) {
      const discount = Number(data.discountPct);
      if (!Number.isFinite(discount) || discount < 0 || discount > 100) {
        throw new BadRequestError('discountPct must be between 0 and 100');
      }
      payload.discountPct = discount;
    }
    if (data.rateCardId !== undefined) payload.rateCardId = data.rateCardId || undefined;
    set('autoRenew', data.autoRenew);
    set('documentUrl', data.documentUrl);
    set('notes', data.notes);
    set('signedAt', toDate(data.signedAt));
    set('signedBy', data.signedBy);
    return payload;
  }

  private generateContractNumber() {
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
    return `CTR-${date}-${suffix}`;
  }

  private async requireRateCard(id: string) {
    const card = await RateCard.findById(id).lean();
    if (!card) throw new BadRequestError('Rate card not found');
    if ((card as any).status === 'ARCHIVED') throw new BadRequestError('An archived rate card cannot be assigned');
    return card;
  }

  /**
   * Sync the primary active contract's rate card into `MerchantPricing` so the
   * existing quote and booking engines pick it up without a second pricing
   * path. The latest active contract wins; older active contracts can keep
   * their own terms but only the primary tariff is applied. A contract or card
   * discount is applied to the band prices, with `minCharge` as a floor.
   */
  private async syncPricingFromPrimary(merchantId: string, actor: AuthUser) {
    const contract: any = await this.primaryContract(merchantId);
    if (!contract || !contract.rateCardId) {
      await this.clearRateCardPricing(merchantId);
      return;
    }
    const card: any = await RateCard.findById(contract.rateCardId).lean();
    if (!card || card.status !== 'ACTIVE') {
      await this.clearRateCardPricing(merchantId);
      return;
    }

    const discountPct = Math.max(0, Math.min(100, Number(card.discountPct ?? contract.discountPct ?? 0)));
    const factor = 1 - discountPct / 100;
    const minCharge = Number(card.minCharge) > 0 ? Number(card.minCharge) : 0;

    const rules = (Array.isArray(card.rules) ? card.rules : [])
      .filter(
        (rule: any) =>
          rule &&
          rule.zoneType &&
          ZONE_TYPES.includes(String(rule.zoneType).toUpperCase()) &&
          Number(rule.weightMax) >= Number(rule.weightMin),
      )
      .map((rule: any) => ({
        merchantId: String(contract.merchantId),
        zoneType: String(rule.zoneType).toUpperCase(),
        weightMin: Math.max(0, Number(rule.weightMin) || 0),
        weightMax: Math.max(0, Number(rule.weightMax) || 0),
        basePrice: round2(Math.max(Number(rule.basePrice) * factor, minCharge)),
        additionalWeightPrice:
          rule.additionalWeightPrice != null ? round2(Number(rule.additionalWeightPrice) * factor) : undefined,
        codFeePct: rule.codFeePct != null ? Number(rule.codFeePct) : undefined,
        priority: rule.priority != null ? Number(rule.priority) : 0,
        isActive: true,
        source: 'RATE_CARD' as const,
        rateCardId: String(card._id),
      }));
    if (!rules.length) {
      await this.clearRateCardPricing(merchantId);
      return;
    }

    // Replace only the contract-sourced tariff; manual merchant pricing is
    // preserved and becomes active again if the contract later ends.
    await MerchantPricing.deleteMany({ merchantId: contract.merchantId, source: 'RATE_CARD' });
    await MerchantPricing.insertMany(rules);
    await this.audit('RATE_CARD_APPLIED', actor, String(contract._id), {
      merchantId: contract.merchantId,
      rateCardId: contract.rateCardId,
      rules: rules.length,
      discountPct,
    });
  }

  private async clearRateCardPricing(merchantId: string) {
    await MerchantPricing.deleteMany({ merchantId, source: 'RATE_CARD' });
  }

  /** Re-apply or clear a card on every active contract that references it. */
  private async resyncRateCard(cardId: string, actor: AuthUser) {
    const merchantIds: string[] = await MerchantContract.distinct('merchantId', {
      rateCardId: cardId,
      status: 'ACTIVE',
    });
    for (const merchantId of merchantIds) {
      await this.syncPricingFromPrimary(String(merchantId), actor);
    }
  }

  // ------------------------------------------------------------- rate cards

  async listRateCards(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.search) filter.name = { $regex: escapeRegex(String(query.search)), $options: 'i' };
    const [total, rows] = await Promise.all([
      RateCard.countDocuments(filter),
      RateCard.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    ]);
    return {
      data: rows.map((row: any) => ({
        ...mapDoc(row),
        totalRules: Array.isArray(row.rules) ? row.rules.length : 0,
      })),
      meta: paginationMeta(total, page, limit),
    };
  }

  async getRateCard(id: string) {
    const card = await RateCard.findById(id).lean();
    if (!card) throw new NotFoundError('Rate card not found');
    return mapDoc(card);
  }

  async createRateCard(data: any, actor: AuthUser) {
    const payload = this.buildRateCardPayload(data, false);
    const doc = await RateCard.create({ ...payload, createdBy: actor.id, updatedBy: actor.id });
    await this.audit('RATE_CARD_CREATED', actor, String(doc._id), { name: doc.name, rules: doc.rules?.length || 0 });
    return mapDoc((doc as any).toObject());
  }

  async updateRateCard(id: string, data: any, actor: AuthUser) {
    const card = await RateCard.findById(id);
    if (!card) throw new NotFoundError('Rate card not found');
    Object.assign(card, this.buildRateCardPayload(data, true));
    card.updatedBy = actor.id;
    await card.save();
    await this.resyncRateCard(id, actor);
    await this.audit('RATE_CARD_UPDATED', actor, id, { name: card.name, changed: Object.keys(data || {}) });
    return mapDoc((card as any).toObject());
  }

  async archiveRateCard(id: string, actor: AuthUser) {
    const card = await RateCard.findById(id);
    if (!card) throw new NotFoundError('Rate card not found');
    card.status = 'ARCHIVED';
    card.updatedBy = actor.id;
    await card.save();
    await this.resyncRateCard(id, actor);
    await this.audit('RATE_CARD_ARCHIVED', actor, id, { name: card.name });
    return mapDoc((card as any).toObject());
  }

  async duplicateRateCard(id: string, actor: AuthUser) {
    const source = await RateCard.findById(id).lean();
    if (!source) throw new NotFoundError('Rate card not found');
    const copy = await RateCard.create({
      ...(source as any),
      _id: undefined,
      name: `${(source as any).name} (copy)`,
      status: 'DRAFT',
      createdBy: actor.id,
      updatedBy: actor.id,
    });
    await this.audit('RATE_CARD_CREATED', actor, String(copy._id), { duplicatedFrom: id });
    return mapDoc((copy as any).toObject());
  }

  private buildRateCardPayload(data: any, partial: boolean) {
    const payload: Record<string, any> = {};
    if (data.name !== undefined || !partial) {
      const name = String(data.name || '').trim();
      if (!name) throw new BadRequestError('name is required');
      payload.name = name;
    }
    if (data.status !== undefined) {
      const status = String(data.status).toUpperCase();
      if (!RATE_CARD_STATUSES.includes(status)) throw new BadRequestError('Invalid rate card status');
      payload.status = status;
    }
    if (data.description !== undefined) payload.description = data.description;
    if (data.currency !== undefined) payload.currency = String(data.currency || 'BDT').toUpperCase();
    if (data.effectiveFrom !== undefined) payload.effectiveFrom = toDate(data.effectiveFrom);
    if (data.effectiveTo !== undefined) payload.effectiveTo = toDate(data.effectiveTo);
    if (data.discountPct !== undefined) {
      const discount = Number(data.discountPct);
      if (!Number.isFinite(discount) || discount < 0 || discount > 100) {
        throw new BadRequestError('discountPct must be between 0 and 100');
      }
      payload.discountPct = discount;
    }
    if (data.minCharge !== undefined) {
      const minCharge = Number(data.minCharge);
      if (!Number.isFinite(minCharge) || minCharge < 0) throw new BadRequestError('minCharge must be zero or more');
      payload.minCharge = round2(minCharge);
    }
    if (data.rules !== undefined) {
      if (!Array.isArray(data.rules)) throw new BadRequestError('rules must be an array');
      payload.rules = data.rules.map((rule: any) => {
        const zoneType = String(rule?.zoneType || '').toUpperCase();
        if (!ZONE_TYPES.includes(zoneType)) {
          throw new BadRequestError(`Each rule needs a zoneType of ${ZONE_TYPES.join(', ')}`);
        }
        const weightMin = Number(rule.weightMin ?? 0);
        const weightMax = Number(rule.weightMax);
        const basePrice = Number(rule.basePrice);
        if (!Number.isFinite(weightMax) || weightMax < weightMin) {
          throw new BadRequestError('Each rule needs weightMax greater than or equal to weightMin');
        }
        if (!Number.isFinite(basePrice) || basePrice < 0) throw new BadRequestError('Each rule needs a valid basePrice');
        return {
          zoneType,
          weightMin,
          weightMax,
          basePrice: round2(basePrice),
          additionalWeightPrice:
            rule.additionalWeightPrice != null ? round2(Number(rule.additionalWeightPrice)) : undefined,
          codFeePct: rule.codFeePct != null ? Number(rule.codFeePct) : undefined,
          priority: rule.priority != null ? Number(rule.priority) : 0,
        };
      });
    }
    return payload;
  }

  // ------------------------------------------------------------ credit control

  private async primaryContract(merchantId: string) {
    return MerchantContract.findOne({ merchantId, status: 'ACTIVE' })
      .sort({ startDate: -1, createdAt: -1 })
      .lean();
  }

  async creditSummary(merchantId: string) {
    const [merchant, contract] = await Promise.all([
      Merchant.findOne({ _id: merchantId, deletedAt: null }).select('companyName creditHold creditHoldReason codLimit').lean(),
      this.primaryContract(merchantId),
    ]);
    if (!merchant) throw new NotFoundError('Merchant not found');

    const lastInvoice = await Invoice.findOne({ merchantId, status: { $nin: ['CANCELLED'] } })
      .sort({ periodEnd: -1 })
      .select('periodEnd')
      .lean();

    const [invoiceAgg, unbilledAgg] = await Promise.all([
      Invoice.aggregate([
        {
          $match: {
            merchantId,
            status: { $in: UNPAID_INVOICE_STATUSES },
          },
        },
        { $group: { _id: null, total: { $sum: '$totalAmount' }, count: { $sum: 1 } } },
      ]),
      this.unbilledCreditAggregate(merchantId, contract, lastInvoice),
    ]);

    const outstandingInvoices = round2(invoiceAgg[0]?.total || 0);
    const invoiceCount = Number(invoiceAgg[0]?.count || 0);
    const unbilledCredit = round2(unbilledAgg.total || 0);
    const exposure = round2(outstandingInvoices + unbilledCredit);
    const creditLimit = round2((contract as any)?.creditLimit || 0);
    const onHold = Boolean((merchant as any).creditHold);
    const available = creditLimit > 0 ? round2(Math.max(0, creditLimit - exposure)) : 0;
    const utilizationPct = creditLimit > 0 ? round2((exposure / creditLimit) * 100) : 0;

    let status = 'OK';
    if (onHold) status = 'HOLD';
    else if (creditLimit > 0 && exposure >= creditLimit) status = 'OVER_LIMIT';
    else if (creditLimit > 0 && utilizationPct >= 80) status = 'NEAR_LIMIT';
    else if (!contract || contract.paymentTerms === 'PREPAID') status = 'PREPAID';

    return {
      merchantId,
      companyName: (merchant as any).companyName,
      contract: contract ? mapDoc(contract) : null,
      creditLimit,
      outstandingInvoices,
      invoiceCount,
      unbilledCredit,
      exposure,
      available,
      utilizationPct,
      onHold,
      creditHoldReason: (merchant as any).creditHoldReason || null,
      status,
      paymentTerms: (contract as any)?.paymentTerms || 'PREPAID',
      billingCycle: (contract as any)?.billingCycle || null,
    };
  }

  private async unbilledCreditAggregate(merchantId: string, contract: any, lastInvoice: any) {
    const match: Record<string, any> = {
      merchantId,
      paymentMethod: 'CREDIT',
      paymentStatus: { $ne: 'PAID' },
    };
    const conditions: Record<string, any>[] = [{ status: { $ne: 'DELIVERED' } }];
    if (lastInvoice?.periodEnd) {
      conditions.push({ deliveredAt: { $gt: lastInvoice.periodEnd } });
    } else if (contract?.startDate) {
      conditions.push({ createdAt: { $gte: contract.startDate } });
    }
    match.$or = conditions;

    const rows = await Parcel.aggregate([
      { $match: match },
      { $group: { _id: null, total: { $sum: '$totalCharge' }, count: { $sum: 1 } } },
    ]);
    return { total: rows[0]?.total || 0, count: rows[0]?.count || 0 };
  }

  /**
   * Booking gate used by the parcel service for `paymentMethod=CREDIT`.
   * Never throws for a commercial denial; the caller turns `allowed: false`
   * into a clear 400 so the booking transaction rolls back.
   */
  async checkCredit(merchantId: string, amount: number): Promise<CreditCheck> {
    const summary = await this.creditSummary(merchantId);
    const base = {
      contractId: summary.contract ? String(summary.contract.id || summary.contract._id) : undefined,
      creditLimit: summary.creditLimit,
      exposure: summary.exposure,
      available: summary.available,
      utilizationPct: summary.utilizationPct,
      onHold: summary.onHold,
    };
    if (!summary.contract || summary.contract.status !== 'ACTIVE') {
      return { ...base, allowed: false, reason: 'No active merchant contract with credit terms' };
    }
    if (summary.paymentTerms === 'PREPAID' || summary.creditLimit <= 0) {
      return { ...base, allowed: false, reason: 'The active contract is prepaid and has no credit limit' };
    }
    if (summary.contract.endDate && new Date(summary.contract.endDate).getTime() < Date.now()) {
      return { ...base, allowed: false, reason: 'The active contract has expired' };
    }
    if (summary.onHold) {
      return { ...base, allowed: false, reason: summary.creditHoldReason || 'The account is on credit hold' };
    }
    if (Number(amount) > summary.available) {
      return {
        ...base,
        allowed: false,
        reason: `Credit limit exceeded: charge ৳${round2(Number(amount))}, available ৳${summary.available}`,
      };
    }
    return { ...base, allowed: true };
  }

  async setCreditHold(merchantId: string, data: any, actor: AuthUser) {
    const merchant = await Merchant.findOne({ _id: merchantId, deletedAt: null });
    if (!merchant) throw new NotFoundError('Merchant not found');
    const hold = Boolean(data?.hold);
    merchant.creditHold = hold;
    merchant.creditHoldReason = hold ? String(data?.reason || 'Credit hold applied by finance') : undefined;
    await merchant.save();
    await this.audit('MERCHANT_CREDIT_HOLD_CHANGED', actor, merchantId, {
      hold,
      reason: merchant.creditHoldReason,
    });
    if (hold) await this.notifyMerchant(merchantId, 'CREDIT_HOLD', 'Account placed on credit hold', merchant.creditHoldReason);
    return this.creditSummary(merchantId);
  }

  async creditStats() {
    const now = new Date();
    const in30 = new Date(now.getTime() + 30 * 86_400_000);
    const [totalContracts, activeContracts, expiringSoon, onHold, limits, overdue] = await Promise.all([
      MerchantContract.countDocuments({}),
      MerchantContract.countDocuments({ status: 'ACTIVE' }),
      MerchantContract.countDocuments({ status: 'ACTIVE', endDate: { $gte: now, $lte: in30 } }),
      Merchant.countDocuments({ creditHold: true, deletedAt: null }),
      MerchantContract.aggregate([
        { $match: { status: 'ACTIVE' } },
        { $group: { _id: null, total: { $sum: '$creditLimit' } } },
      ]),
      Invoice.aggregate([
        { $match: { status: { $in: UNPAID_INVOICE_STATUSES } } },
        { $group: { _id: null, total: { $sum: '$totalAmount' }, count: { $sum: 1 } } },
      ]),
    ]);
    return {
      totalContracts,
      activeContracts,
      expiringSoon,
      onCreditHold: onHold,
      totalCreditLimit: round2(limits[0]?.total || 0),
      outstandingInvoices: round2(overdue[0]?.total || 0),
      outstandingInvoiceCount: Number(overdue[0]?.count || 0),
    };
  }

  // ------------------------------------------------------------------- CRM

  async listCrmActivities(merchantId: string, query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { merchantId };
    if (query.type) filter.type = String(query.type).toUpperCase();
    if (query.followUp === 'true') filter.followUpAt = { $gte: new Date() };
    const [total, rows] = await Promise.all([
      CrmActivity.countDocuments(filter as any),
      CrmActivity.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    ]);
    return {
      data: rows.map((row: any) => mapDoc(row)),
      meta: paginationMeta(total, page, limit),
    };
  }

  async createCrmActivity(merchantId: string, data: any, actor: AuthUser) {
    const merchant = await Merchant.findOne({ _id: merchantId, deletedAt: null }).select('_id').lean();
    if (!merchant) throw new NotFoundError('Merchant not found');
    const subject = String(data?.subject || '').trim();
    if (!subject) throw new BadRequestError('subject is required');
    const type = String(data?.type || 'NOTE').toUpperCase();
    if (!CRM_TYPES.includes(type)) throw new BadRequestError(`type must be one of ${CRM_TYPES.join(', ')}`);

    const doc = await CrmActivity.create({
      merchantId,
      type: type as any,
      subject,
      body: data?.body,
      outcome: data?.outcome,
      contactName: data?.contactName,
      contactPhone: data?.contactPhone,
      followUpAt: toDate(data?.followUpAt),
      createdBy: actor.id,
      updatedBy: actor.id,
    });
    return mapDoc((doc as any).toObject());
  }

  async updateCrmActivity(id: string, data: any, actor: AuthUser) {
    const doc = await CrmActivity.findById(id);
    if (!doc) throw new NotFoundError('CRM activity not found');
    if (data?.type !== undefined) {
      const type = String(data.type).toUpperCase();
      if (!CRM_TYPES.includes(type)) throw new BadRequestError('Invalid CRM activity type');
      doc.type = type as any;
    }
    if (data?.subject !== undefined) {
      const subject = String(data.subject || '').trim();
      if (!subject) throw new BadRequestError('subject is required');
      doc.subject = subject;
    }
    if (data?.body !== undefined) doc.body = data.body;
    if (data?.outcome !== undefined) doc.outcome = data.outcome;
    if (data?.contactName !== undefined) doc.contactName = data.contactName;
    if (data?.contactPhone !== undefined) doc.contactPhone = data.contactPhone;
    if (data?.followUpAt !== undefined) doc.followUpAt = toDate(data.followUpAt);
    doc.updatedBy = actor.id;
    await doc.save();
    return mapDoc((doc as any).toObject());
  }

  async deleteCrmActivity(id: string, actor: AuthUser) {
    const doc = await CrmActivity.findByIdAndDelete(id).lean();
    if (!doc) throw new NotFoundError('CRM activity not found');
    await this.audit('CRM_ACTIVITY_DELETED', actor, id, { merchantId: (doc as any).merchantId });
    return { removed: true };
  }

  // --------------------------------------------------------------- helpers

  private async notifyMerchant(merchantId: string, type: string, title: string, body?: string) {
    try {
      const owner = await User.findOne({ merchantId, role: 'MERCHANT', deletedAt: null }).select('_id').lean();
      if (!owner) return;
      const notificationService = new NotificationService();
      await notificationService.send({
        userId: String((owner as any)._id),
        type,
        title,
        body: body || title,
        data: { merchantId },
      });
    } catch {
      // Notifications are best effort and must never fail a contract change.
    }
  }

  private async audit(action: string, actor: AuthUser, resourceId: string, details: Record<string, unknown>) {
    try {
      await AuditLog.create({
        action,
        actorId: actor.id,
        actorRole: actor.role,
        resourceType: 'merchant_contract',
        resourceId: String(resourceId),
        details: JSON.stringify(details),
      } as any);
    } catch {
      // Audit must never break the commercial flow.
    }
  }
}

export const contractsService = new ContractsService();
