import { Parcel, MerchantPricing, PricingRule } from '@dbmodels/models/index.js';
import { BadRequestError } from '@core/errors/index.js';
import { getRedis } from '@infra/cache/redis.js';
import { ParcelStatus } from '@core/types/index.js';

export class RateEngine {
  /**
   * Calculate delivery charge for a shipment.
   *
   * Algorithm (priority):
   *  1. Merchant-specific pricing (`merchant_pricing`) when `merchantId` present.
   *  2. Global `pricing_rules` matching zone/weight/service type.
   *  3. Fallback: weight-based default.
   */
  async calculateQuote(data: {
    merchantId?: string;
    originDivision?: string;
    originDistrict?: string;
    destinationDivision?: string;
    destinationDistrict?: string;
    destinationUpazila?: string;
    destinationArea?: string;
    postalCode?: string;
    weight: number;
    length?: number;
    width?: number;
    height?: number;
    serviceType?: string;
    codAmount?: number;
    parcelType?: string;
  }): Promise<RateQuote> {
    const weight = Number(data.weight) || 0;
    const volWeight = this.calcVolumetricWeight(data.length || 0, data.width || 0, data.height || 0);
    const billableWeight = Math.max(weight, volWeight);

    let zoneType = 'NATIONWIDE';
    if (data.postalCode) {
      const postal = await this.lookupPostalZone(data.postalCode);
      if (postal) zoneType = postal.zoneType;
    } else if (data.destinationDistrict) {
      const z = await this.resolveZoneForAddress(data);
      if (z) zoneType = z.type;
    }

    const serviceMultiplier = this.getServiceMultiplier(data.serviceType || 'STANDARD');

    let baseRate = 80;
    let perKgRate = 25;
    let codFeePct = 1.5;
    let minCharge = 60;

    // Merchant-specific pricing takes precedence
    if (data.merchantId) {
      const mp = await MerchantPricing.findOne({
        merchantId: data.merchantId,
        isActive: true,
        weightMin: { $lte: billableWeight },
        weightMax: { $gte: billableWeight },
      }).sort({ source: -1, priority: 1 }).lean();
      if (mp) {
        const p = mp as any;
        baseRate = p.basePrice;
        perKgRate = p.additionalWeightPrice || 0;
        codFeePct = p.codFeePct || 0;
        const coveredWeight = p.weightMax || billableWeight;
        const additional = billableWeight > coveredWeight ? billableWeight - coveredWeight : 0;
        const deliveryCharge = baseRate + additional * perKgRate;
        const codFee = data.codAmount ? (data.codAmount * codFeePct) / 100 : 0;
        const vat = (deliveryCharge + codFee) * 0.05;
        return this.buildQuote(deliveryCharge, codFee, vat, zoneType, billableWeight, weight, volWeight, data);
      }
    }

    // Global pricing rules
    const rule = await this.findMatchingRule(zoneType, billableWeight, data.serviceType || 'STANDARD');
    if (rule) {
      const r = rule as any;
      baseRate = r.baseRate;
      perKgRate = r.perUnitRate || 0;
      minCharge = r.minCharge || 0;
      const additional = billableWeight > 1 ? (billableWeight - 1) * (r.perUnitRate || 0) : 0;
      const deliveryCharge = Math.max(baseRate + additional, minCharge);
      const codFee = data.codAmount ? (data.codAmount * codFeePct) / 100 : 0;
      const vat = (deliveryCharge + codFee) * 0.05;
      return this.buildQuote(deliveryCharge, codFee, vat, zoneType, billableWeight, weight, volWeight, data);
    }

    // Fallback: weight-based
    const deliveryCharge = Math.max(60 + billableWeight * 25, minCharge);
    const codFee = data.codAmount ? (data.codAmount * codFeePct) / 100 : 0;
    const vat = (deliveryCharge + codFee) * 0.05;
    return this.buildQuote(deliveryCharge, codFee, vat, zoneType, billableWeight, weight, volWeight, data);
  }

  private async lookupPostalZone(code: string): Promise<{ zoneType: string } | null> {
    const key = `rate:postal:${code}`;
    const cached = await getRedis().get(key);
    if (cached) return JSON.parse(cached);
    const models = await import('@dbmodels/models/index.js');
    const pc = await models.PostalCode.findOne({ code, isActive: { $ne: false } }).lean();
    if (!pc) return null;

    // A postal code is not the zone id: resolve the matching zone through the
    // postal/area/thana/district arrays configured on the Zone document.
    const zones = await models.Zone.find({ isActive: { $ne: false } }).sort({ priority: 1 }).lean();
    const zone = (zones as any[]).find((item) =>
      (item.postalCodes || []).map(String).includes(String(code)) ||
      (pc.areaId && (item.areaIds || []).map(String).includes(String(pc.areaId))) ||
      (pc.thanaId && (item.thanaIds || []).map(String).includes(String(pc.thanaId))) ||
      (pc.districtId && (item.districtIds || []).map(String).includes(String(pc.districtId))) ||
      (pc.divisionId && (item.divisionIds || []).map(String).includes(String(pc.divisionId))),
    );

    const result = { zoneType: (zone as any)?.type || 'NATIONWIDE' };
    await getRedis().setex(key, 3600, JSON.stringify(result));
    return result;
  }

  private async resolveZoneForAddress(data: any) {
    const { destinationDivision, destinationDistrict, destinationUpazila, destinationArea, postalCode } = data;
    const zones = await (await import('@dbmodels/models/index.js')).Zone.find({ isActive: true }).lean();
    for (const z of zones as any[]) {
      if (postalCode && z.postalCodes?.includes(postalCode)) return { type: z.type };
      if (destinationArea && z.areaIds?.includes(destinationArea)) return { type: z.type };
      if (destinationUpazila && z.upazilaIds?.includes(destinationUpazila)) return { type: z.type };
      if (destinationDistrict && z.districtIds?.includes(destinationDistrict)) return { type: z.type };
      if (destinationDivision && z.divisionIds?.includes(destinationDivision)) return { type: z.type };
    }
    return null;
  }

  private async findMatchingRule(zoneType: string, weight: number, serviceType: string) {
    return (await (await import('@dbmodels/models/index.js')).PricingRule.find({
      isActive: true,
      type: 'WEIGHT',
      zones: zoneType,
      weightMin: { $lte: weight },
      weightMax: { $gte: weight },
    }).sort({ priority: 1 }).lean()).pop() as any;
  }

  private getServiceMultiplier(serviceType: string): number {
    switch (serviceType) {
      case 'EXPRESS': return 1.5;
      case 'SAME_DAY': return 2.0;
      case 'NEXT_DAY': return 1.25;
      case 'ECONOMY': return 0.8;
      default: return 1.0;
    }
  }

  private calcVolumetricWeight(length: number, width: number, height: number): number {
    if (!length || !width || !height) return 0;
    return Math.ceil((length * width * height) / 5000);
  }

  private buildQuote(
    deliveryCharge: number,
    codFee: number,
    vat: number,
    zoneType: string,
    billableWeight: number,
    actualWeight: number,
    volWeight: number,
    data: any,
  ): RateQuote {
    return {
      zoneType,
      billableWeight,
      actualWeight,
      volumetricWeight: volWeight,
      serviceType: data.serviceType || 'STANDARD',
      parcelType: data.parcelType || 'SMALL_BOX',
      deliveryCharge: Math.round(deliveryCharge * 100) / 100,
      codFee: Math.round(codFee * 100) / 100,
      vatAmount: Math.round(vat * 100) / 100,
      totalCharge: Math.round((deliveryCharge + codFee + vat) * 100) / 100,
    };
  }
}

export interface RateQuote {
  zoneType: string;
  billableWeight: number;
  actualWeight: number;
  volumetricWeight: number;
  serviceType: string;
  parcelType: string;
  deliveryCharge: number;
  codFee: number;
  vatAmount: number;
  totalCharge: number;
}