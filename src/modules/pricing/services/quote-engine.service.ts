import { AudiencePricingRule, SystemConfig } from '@dbmodels/models/index.js';

/**
 * Unified multi-audience quote engine.
 *
 * Resolution order (first match wins):
 *   1. audience + scopeId match (merchant / hub / specific customer)
 *   2. audience zone rule (rule.zones contains the destination zone)
 *   3. audience GLOBAL rule
 *   4. built-in fallback (never returns a null charge)
 *
 * Every rule carries the full price stack: base + per-kg + per-km + COD% +
 * pickup/delivery fees + remote/fuel surcharges + min/max clamp + VAT%.
 */

export const DEFAULT_SERVICE_MULTIPLIER: Record<string, number> = {
  STANDARD: 1,
  EXPRESS: 1.5,
  SAME_DAY: 2,
  NEXT_DAY: 1.25,
  ECONOMY: 0.8,
};

export interface QuoteInput {
  audience: 'CUSTOMER' | 'MERCHANT' | 'HUB_BOOKING';
  merchantId?: string;
  hubId?: string;
  userId?: string;
  zone?: string;
  weight: number;
  length?: number;
  width?: number;
  height?: number;
  distance?: number;
  codAmount?: number;
  serviceType?: string;
  /** Zone classification (URBAN / SUBURBAN / RURAL / REMOTE). Used for the
   * remote-area surcharge when the zone code itself has no "REMOTE" marker. */
  zoneType?: string;
}

export interface QuoteBreakdown {
  audience: string;
  billableWeight: number;
  actualWeight: number;
  volumetricWeight: number;
  basePrice: number;
  weightCharge: number;
  distanceCharge: number;
  pickupFee: number;
  deliveryFee: number;
  remoteSurcharge: number;
  fuelSurcharge: number;
  discountAmount: number;
  deliveryCharge: number;
  codFee: number;
  vatAmount: number;
  vatPct: number;
  totalCharge: number;
  appliedRule: { id: string; name: string; scope: string; scopeId?: string } | null;
  fallback: boolean;
  serviceMultiplier: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Volumetric weight (l×w×h / 5000), standard courier divisor. */
export function calcVolumetricWeight(length?: number, width?: number, height?: number): number {
  if (!length || !width || !height) return 0;
  return Math.ceil((Number(length) * Number(width) * Number(height)) / 5000);
}

/** Read the configurable VAT% from SystemConfig (default 5). */
export async function getVatPct(): Promise<number> {
  try {
    const doc = await SystemConfig.findOne({ key: 'VAT_PCT' }).lean();
    const value = doc ? Number((doc as any).value) : NaN;
    return Number.isFinite(value) && value >= 0 ? value : 5;
  } catch {
    return 5;
  }
}

/** Pick the best matching active rule for the input. */
export async function findMatchingRule(input: QuoteInput): Promise<any | null> {
  const now = new Date();
  const serviceType = input.serviceType || 'STANDARD';

  const baseFilter: Record<string, any> = {
    audience: input.audience,
    isActive: true,
    weightMin: { $lte: input.weight },
    weightMax: { $gte: input.weight },
    $or: [
      { effectiveFrom: null },
      { effectiveFrom: { $exists: false } },
      { effectiveFrom: { $lte: now } },
    ],
  };

  // effectiveTo only blocks when set and in the past
  const rules = await AudiencePricingRule.find({
    ...baseFilter,
    $and: [
      {
        $or: [
          { effectiveTo: null },
          { effectiveTo: { $exists: false } },
          { effectiveTo: { $gte: now } },
        ],
      },
    ],
  }).sort({ priority: 1, createdAt: 1 }).lean();

  if (!rules.length) return null;

  const serviceMatch = (r: any) => r.serviceType === serviceType || r.serviceType === 'STANDARD';

  // 1. scopeId match (merchant / hub / specific customer)
  const scopeId = input.merchantId || input.hubId || input.userId;
  if (scopeId) {
    const scoped = rules.find((r: any) => r.scopeId === String(scopeId) && serviceMatch(r));
    if (scoped) return scoped;
  }

  // 2. zone match
  if (input.zone) {
    const zoneRule = rules.find(
      (r: any) => Array.isArray(r.zones) && r.zones.includes(String(input.zone)) && serviceMatch(r),
    );
    if (zoneRule) return zoneRule;
  }

  // 3. GLOBAL fallback within the audience
  const globalRule = rules.find((r: any) => (r.scope === 'GLOBAL' || !r.scopeId) && serviceMatch(r));
  if (globalRule) return globalRule;

  // 4. any active rule for the audience (service mismatch better than nothing)
  return rules[0];
}

/** Compute a full price breakdown for any audience. */
export async function calculateQuote(input: QuoteInput): Promise<QuoteBreakdown> {
  const actualWeight = Math.max(0, Number(input.weight) || 0);
  const volumetricWeight = calcVolumetricWeight(input.length, input.width, input.height);
  const billableWeight = Math.max(1, Math.ceil(Math.max(actualWeight, volumetricWeight)));
  const distance = Math.max(0, Number(input.distance) || 0);
  const codAmount = Math.max(0, Number(input.codAmount) || 0);

  const rule = await findMatchingRule({ ...input, weight: billableWeight });

  if (!rule) {
    // Built-in fallback: never a null charge.
    const base = 60;
    const weightCharge = 25 * billableWeight;
    const deliveryCharge = base + weightCharge;
    const codFee = codAmount > 0 ? round2((codAmount * 2) / 100) : 0;
    const vatPct = await getVatPct();
    const vatAmount = round2(((deliveryCharge + codFee) * vatPct) / 100);
    return {
      audience: input.audience,
      billableWeight,
      actualWeight,
      volumetricWeight,
      basePrice: base,
      weightCharge: round2(weightCharge),
      distanceCharge: 0,
      pickupFee: 0,
      deliveryFee: 0,
      remoteSurcharge: 0,
      fuelSurcharge: 0,
      discountAmount: 0,
      deliveryCharge: round2(deliveryCharge),
      codFee,
      vatAmount,
      vatPct,
      totalCharge: round2(deliveryCharge + codFee + vatAmount),
      appliedRule: null,
      fallback: true,
      serviceMultiplier: 1,
    };
  }

  const multiplier = DEFAULT_SERVICE_MULTIPLIER[rule.serviceType] ?? 1;

  const basePrice = Number(rule.basePrice) || 0;
  const weightCharge = (Number(rule.perKgRate) || 0) * billableWeight;
  const distanceCharge = distance > 0 ? (Number(rule.perKmRate) || 0) * distance : 0;
  const pickupFee = Number(rule.pickupFee) || 0;
  const deliveryFee = Number(rule.deliveryFee) || 0;
  const isRemoteZone =
    String(input.zoneType || '').toUpperCase() === 'REMOTE' ||
    (!!input.zone && String(input.zone).toUpperCase().includes('REMOTE'));
  const remoteSurcharge = isRemoteZone ? Number(rule.remoteSurcharge) || 0 : 0;
  const fuelSurcharge = Number(rule.fuelSurcharge) || 0;

  let subtotal = (basePrice + weightCharge + distanceCharge) * multiplier + pickupFee + deliveryFee + remoteSurcharge + fuelSurcharge;

  // Min / max clamp
  if (rule.minCharge && subtotal < Number(rule.minCharge)) subtotal = Number(rule.minCharge);
  if (rule.maxCharge != null && subtotal > Number(rule.maxCharge)) subtotal = Number(rule.maxCharge);

  // Discount
  const discountAmount = rule.discountPct > 0 ? round2((subtotal * Number(rule.discountPct)) / 100) : 0;
  const deliveryCharge = round2(subtotal - discountAmount);

  // COD fee
  let codFee = 0;
  if (codAmount > 0 && rule.codFeePct > 0) {
    codFee = round2((codAmount * Number(rule.codFeePct)) / 100);
    if (rule.codFeeMin && codFee < Number(rule.codFeeMin)) codFee = Number(rule.codFeeMin);
    if (rule.codFeeMax != null && codFee > Number(rule.codFeeMax)) codFee = Number(rule.codFeeMax);
  }

  // VAT on delivery + COD
  const vatPct = rule.vatPct != null ? Number(rule.vatPct) : await getVatPct();
  const vatAmount = round2(((deliveryCharge + codFee) * vatPct) / 100);

  const totalCharge = round2(deliveryCharge + codFee + vatAmount);

  return {
    audience: input.audience,
    billableWeight,
    actualWeight,
    volumetricWeight,
    basePrice,
    weightCharge: round2(weightCharge),
    distanceCharge: round2(distanceCharge),
    pickupFee,
    deliveryFee,
    remoteSurcharge,
    fuelSurcharge,
    discountAmount,
    deliveryCharge,
    codFee,
    vatAmount,
    vatPct,
    totalCharge,
    appliedRule: { id: rule._id, name: rule.name, scope: rule.scope, scopeId: rule.scopeId },
    fallback: false,
    serviceMultiplier: multiplier,
  };
}
