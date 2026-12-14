import { PricingRule } from '@dbmodels/models/index.js';
import { BadRequestError, NotFoundError } from '@core/errors/index.js';
import { escapeRegex } from '@core/utils/helpers.js';

export interface Paginated<T> {
  data: T[];
  meta: { total: number; page: number; limit: number; totalPages: number; hasNext: boolean; hasPrev: boolean };
}

function mapDoc(doc: any) {
  return { ...doc, id: doc._id };
}

export class PricingService {
  async list(query: Record<string, any>): Promise<Paginated<any>> {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const filter: Record<string, any> = {};
    if (query.type) filter.type = query.type;
    if (query.isActive !== undefined && query.isActive !== '') filter.isActive = String(query.isActive) === 'true';
    if (query.search) filter.name = { $regex: escapeRegex(String(query.search)), $options: 'i' };

    const sort: Record<string, 1 | -1> = { priority: 1 };
    if (query.sortBy) sort[String(query.sortBy)] = String(query.sortOrder).toLowerCase() === 'desc' ? -1 : 1;

    const [total, rows] = await Promise.all([
      PricingRule.countDocuments(filter),
      PricingRule.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).lean(),
    ]);
    const totalPages = Math.ceil(total / limit);
    return {
      data: rows.map(mapDoc),
      meta: { total, page, limit, totalPages, hasNext: page < totalPages, hasPrev: page > 1 },
    };
  }

  async getById(id: string) {
    const doc = await PricingRule.findById(id).lean();
    if (!doc) throw new NotFoundError('Pricing rule not found');
    return mapDoc(doc);
  }

  async create(data: any) {
    const doc = await PricingRule.create(data);
    return mapDoc((doc as any).toObject());
  }

  async update(id: string, data: any) {
    const doc = await PricingRule.findByIdAndUpdate(id, { $set: data }, { returnDocument: 'after', runValidators: true }).lean();
    if (!doc) throw new NotFoundError('Pricing rule not found');
    return mapDoc(doc);
  }

  async remove(id: string) {
    const doc = await PricingRule.findByIdAndDelete(id).lean();
    if (!doc) throw new NotFoundError('Pricing rule not found');
    return mapDoc(doc);
  }

  async toggle(id: string, isActive: boolean) {
    const doc = await PricingRule.findByIdAndUpdate(id, { $set: { isActive } }, { returnDocument: 'after', runValidators: true }).lean();
    if (!doc) throw new NotFoundError('Pricing rule not found');
    return mapDoc(doc);
  }

  async quote(query: Record<string, any>) {
    const weight = Number(query.weight) || 0;
    const distance = Number(query.distance) || 0;
    const codAmount = Number(query.codAmount) || 0;
    const declaredValue = Number(query.declaredValue) || 0;
    const zone = query.zone ? String(query.zone) : '';

    const distanceRule = distance > 0
      ? await PricingRule.findOne({ type: 'DISTANCE', isActive: true }).sort({ priority: 1 }).lean()
      : null;
    const weightRule = await PricingRule.findOne({ type: 'WEIGHT', isActive: true }).sort({ priority: 1 }).lean();
    const codRule = await PricingRule.findOne({ type: 'COD', isActive: true }).sort({ priority: 1 }).lean();

    let weightCharge = 0;
    if (weightRule) {
      const units = Math.max(1, Math.ceil(weight));
      weightCharge = weightRule.baseRate + (units - 1) * (weightRule.perUnitRate || 0);
      if (weightCharge < weightRule.minCharge) weightCharge = weightRule.minCharge;
      if (weightRule.maxCharge != null && weightCharge > weightRule.maxCharge) weightCharge = weightRule.maxCharge;
      weightCharge = Math.round(weightCharge * 100) / 100;
    }

    let distanceCharge = 0;
    if (distanceRule) {
      const units = Math.max(1, Math.ceil(distance));
      distanceCharge = distanceRule.baseRate + (units - 1) * (distanceRule.perUnitRate || 0);
      if (distanceCharge < distanceRule.minCharge) distanceCharge = distanceRule.minCharge;
      if (distanceRule.maxCharge != null && distanceCharge > distanceRule.maxCharge) distanceCharge = distanceRule.maxCharge;
      distanceCharge = Math.round(distanceCharge * 100) / 100;
    }

    const deliveryCharge = Math.round((weightCharge + distanceCharge) * 100) / 100;

    let codFee = 0;
    if (codRule && codAmount > 0) {
      codFee = (codAmount * codRule.perUnitRate) / 100;
      if (codFee < codRule.minCharge) codFee = codRule.minCharge;
      if (codRule.maxCharge != null && codFee > codRule.maxCharge) codFee = codRule.maxCharge;
      codFee = Math.round(codFee * 100) / 100;
    }

    const vatAmount = Math.round((deliveryCharge + codFee) * 0.05 * 100) / 100;
    const totalCharge = Math.round((deliveryCharge + codFee + vatAmount) * 100) / 100;

    return {
      weight,
      distance,
      codAmount,
      declaredValue,
      zone,
      weightCharge,
      distanceCharge,
      deliveryCharge,
      codFee,
      vatAmount,
      totalCharge,
      appliedRules: {
        weight: weightRule ? { id: weightRule._id, name: weightRule.name, baseRate: weightRule.baseRate, perUnitRate: weightRule.perUnitRate } : null,
        distance: distanceRule ? { id: distanceRule._id, name: distanceRule.name, baseRate: distanceRule.baseRate, perUnitRate: distanceRule.perUnitRate } : null,
        cod: codRule ? { id: codRule._id, name: codRule.name, ratePct: codRule.perUnitRate } : null,
      },
    };
  }
}
