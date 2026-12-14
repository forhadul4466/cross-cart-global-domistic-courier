/**
 * Delivery pricing helpers shared by parcel creation and unit tests.
 *
 * Merchant pricing rows are stored per `zoneType`
 * (LOCAL | IN_CITY | IN_DIVISION | OUT_OF_DIVISION). The booking flow derives
 * that value from the *verified* delivery area and the merchant's pickup store,
 * never from a free-text city name.
 */

export type PricingZoneType = 'LOCAL' | 'IN_CITY' | 'IN_DIVISION' | 'OUT_OF_DIVISION';

export interface MerchantChargeRule {
  basePrice: number;
  additionalWeightPrice?: number | null;
  codFeePct?: number | null;
  weightMin?: number | null;
  weightMax?: number | null;
}

export type PricingSource = 'MERCHANT_ZONE' | 'MERCHANT_DEFAULT' | 'GLOBAL_RULE' | 'BUILT_IN';

export interface MerchantCharge {
  effectiveWeight: number;
  deliveryCharge: number;
  codFee: number;
  vatAmount: number;
  totalCharge: number;
  /** Which tier of the fallback chain produced this charge (audit/visibility). */
  pricingSource: PricingSource;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

/**
 * Built-in last-resort pricing so a booking NEVER gets a null/zero charge.
 * Zone-aware defaults mirror typical Bangladeshi local-courier rates.
 */
export const BUILT_IN_PRICING: Record<PricingZoneType, MerchantChargeRule> = {
  LOCAL: { basePrice: 60, additionalWeightPrice: 10, weightMax: 1, codFeePct: 1 },
  IN_CITY: { basePrice: 70, additionalWeightPrice: 12, weightMax: 1, codFeePct: 1 },
  IN_DIVISION: { basePrice: 90, additionalWeightPrice: 15, weightMax: 1, codFeePct: 1.5 },
  OUT_OF_DIVISION: { basePrice: 120, additionalWeightPrice: 20, weightMax: 1, codFeePct: 1.5 },
};

/** Compute the guaranteed built-in charge when no configured rule matched. */
export function computeBuiltInCharge(
  weight: number,
  codAmount: number,
  volumeWeight = 0,
  zoneType?: string,
): MerchantCharge {
  const key: PricingZoneType = (['LOCAL', 'IN_CITY', 'IN_DIVISION', 'OUT_OF_DIVISION'] as PricingZoneType[])
    .includes(zoneType as PricingZoneType)
    ? (zoneType as PricingZoneType)
    : 'IN_DIVISION';
  const charge = computeMerchantCharge(BUILT_IN_PRICING[key], weight, codAmount, volumeWeight);
  return { ...charge, pricingSource: 'BUILT_IN' };
}

/**
 * Derive the merchant pricing bucket from the resolved area and the pickup
 * origin. Same district is LOCAL; a same-division urban area is IN_CITY;
 * any other same-division area is IN_DIVISION; everything else is
 * OUT_OF_DIVISION.
 */
export function derivePricingZoneType(input: {
  zoneType?: string | null;
  deliveryAvailable?: boolean | null;
  destinationDistrict?: string | null;
  destinationDivision?: string | null;
  originDistrict?: string | null;
  originDivision?: string | null;
}): PricingZoneType {
  const zoneType = String(input.zoneType || '').toUpperCase();
  if (input.deliveryAvailable === false || zoneType === 'REMOTE') return 'OUT_OF_DIVISION';

  const normalize = (value: unknown) => String(value ?? '').trim().toLowerCase();
  const destinationDistrict = normalize(input.destinationDistrict);
  const destinationDivision = normalize(input.destinationDivision);
  const originDistrict = normalize(input.originDistrict);
  const originDivision = normalize(input.originDivision);

  if (destinationDistrict && originDistrict && destinationDistrict === originDistrict) return 'LOCAL';
  if (destinationDivision && originDivision && destinationDivision !== originDivision) return 'OUT_OF_DIVISION';
  if (zoneType === 'URBAN' || zoneType === 'SUBURBAN') return 'IN_CITY';
  return 'IN_DIVISION';
}

/**
 * Calculate a merchant charge using the same formula as the legacy booking
 * flow: base price + extra weight + COD % + 5% VAT.
 */
export function computeMerchantCharge(
  rule: MerchantChargeRule,
  weight: number,
  codAmount: number,
  volumeWeight = 0,
): MerchantCharge {
  const effectiveWeight = Math.max(Number(weight) || 0, Number(volumeWeight) || 0);
  const basePrice = Number(rule.basePrice) || 0;
  const additionalWeightPrice = Number(rule.additionalWeightPrice) || 0;
  // An explicit weightMax of 0 is a real bracket boundary, not "unbounded":
  // only a null/undefined weightMax falls back to the effective weight.
  const coveredWeight = rule.weightMax != null ? Number(rule.weightMax) : effectiveWeight;
  const additionalWeight = effectiveWeight > coveredWeight ? effectiveWeight - coveredWeight : 0;
  const deliveryCharge = round2(basePrice + additionalWeight * additionalWeightPrice);
  const codFee = codAmount > 0 ? round2((codAmount * (Number(rule.codFeePct) || 0)) / 100) : 0;
  const vatAmount = round2((deliveryCharge + codFee) * 0.05);

  return {
    effectiveWeight,
    deliveryCharge,
    codFee,
    vatAmount,
    totalCharge: round2(deliveryCharge + codFee + vatAmount),
    pricingSource: 'MERCHANT_ZONE',
  };
}
