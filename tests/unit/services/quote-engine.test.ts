/**
 * Unit Tests for the Unified Multi-Audience Quote Engine
 *
 * Audience resolution order, service-type multipliers, VAT, min/max clamps,
 * COD fee bounds and the never-null built-in fallback.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---- Mock the mongoose models the engine touches ----
let ruleFind: any = vi.fn();
const configFindOne = vi.fn();

vi.mock('@dbmodels/models/index.js', () => ({
  AudiencePricingRule: { find: (...args: any[]) => ruleFind(...args) },
  SystemConfig: { findOne: (...args: any[]) => configFindOne(...args) },
}));

import {
  calculateQuote,
  findMatchingRule,
  calcVolumetricWeight,
  getVatPct,
  DEFAULT_SERVICE_MULTIPLIER,
} from '../../../src/modules/pricing/services/quote-engine.service';

/** Build a chainable .sort().lean() mock returning the given rules. */
function rulesReturning(rules: any[]) {
  return vi.fn().mockReturnValue({
    sort: vi.fn().mockReturnValue({
      lean: vi.fn().mockResolvedValue(rules),
    }),
  });
}

function makeRule(overrides: Partial<any> = {}) {
  return {
    _id: 'rule-1',
    audience: 'CUSTOMER',
    name: 'Default customer rule',
    scope: 'GLOBAL',
    scopeId: undefined,
    zones: [],
    serviceType: 'STANDARD',
    weightMin: 0,
    weightMax: 9999,
    basePrice: 60,
    perKgRate: 20,
    perKmRate: 0,
    codFeePct: 2,
    codFeeMin: 10,
    codFeeMax: undefined,
    pickupFee: 0,
    deliveryFee: 0,
    remoteSurcharge: 0,
    fuelSurcharge: 0,
    minCharge: 0,
    maxCharge: undefined,
    vatPct: 5,
    discountPct: 0,
    isActive: true,
    ...overrides,
  };
}

describe('calcVolumetricWeight', () => {
  it('computes l*w*h/5000 rounded up', () => {
    expect(calcVolumetricWeight(30, 20, 10)).toBe(2); // ceil(1.2)
    expect(calcVolumetricWeight(10, 10, 10)).toBe(1); // ceil(0.2)
  });

  it('returns 0 when any dimension is missing', () => {
    expect(calcVolumetricWeight(0, 20, 10)).toBe(0);
    expect(calcVolumetricWeight(undefined, 20, 10)).toBe(0);
    expect(calcVolumetricWeight(30, undefined, 10)).toBe(0);
  });
});

describe('getVatPct', () => {
  beforeEach(() => vi.clearAllMocks());

  it('reads VAT_PCT from SystemConfig', async () => {
    configFindOne.mockReturnValue({ lean: vi.fn().mockResolvedValue({ key: 'VAT_PCT', value: '7.5' }) });
    expect(await getVatPct()).toBe(7.5);
  });

  it('falls back to 5 when the config is missing', async () => {
    configFindOne.mockReturnValue({ lean: vi.fn().mockResolvedValue(null) });
    expect(await getVatPct()).toBe(5);
  });

  it('falls back to 5 when the stored value is garbage', async () => {
    configFindOne.mockReturnValue({ lean: vi.fn().mockResolvedValue({ key: 'VAT_PCT', value: 'abc' }) });
    expect(await getVatPct()).toBe(5);
  });
});

describe('DEFAULT_SERVICE_MULTIPLIER', () => {
  it('has the expected multipliers', () => {
    expect(DEFAULT_SERVICE_MULTIPLIER.STANDARD).toBe(1);
    expect(DEFAULT_SERVICE_MULTIPLIER.EXPRESS).toBe(1.5);
    expect(DEFAULT_SERVICE_MULTIPLIER.SAME_DAY).toBe(2);
    expect(DEFAULT_SERVICE_MULTIPLIER.NEXT_DAY).toBe(1.25);
    expect(DEFAULT_SERVICE_MULTIPLIER.ECONOMY).toBe(0.8);
  });
});

describe('findMatchingRule', () => {
  beforeEach(() => vi.clearAllMocks());

  it('prefers a scopeId match over zone and global', async () => {
    const globalRule = makeRule({ _id: 'global' });
    const scopedRule = makeRule({ _id: 'scoped', scope: 'MERCHANT', scopeId: 'M1' });
    ruleFind = rulesReturning([globalRule, scopedRule]) as any;

    const matched = await findMatchingRule({ audience: 'MERCHANT', merchantId: 'M1', weight: 1 });
    expect(matched?._id).toBe('scoped');
  });
});

describe('calculateQuote', () => {
  beforeEach(() => vi.clearAllMocks());

  it('never returns a null charge: built-in fallback applies when no rule matches', async () => {
    ruleFind = rulesReturning([]) as any;
    configFindOne.mockReturnValue({ lean: vi.fn().mockResolvedValue(null) });

    const quote = await calculateQuote({ audience: 'CUSTOMER', weight: 2 });
    expect(quote.fallback).toBe(true);
    expect(quote.appliedRule).toBeNull();
    expect(quote.totalCharge).toBeGreaterThan(0);
  });

  it('computes base + weight + COD fee + VAT from a matching rule', async () => {
    ruleFind = rulesReturning([makeRule()]) as any;

    // billableWeight = ceil(max(2, 0)) = 2
    // subtotal = (60 + 20*2) * 1 = 100
    // codFee = 1000 * 2% = 20
    // vat = (100 + 20) * 5% = 6
    // total = 100 + 20 + 6 = 126
    const quote = await calculateQuote({ audience: 'CUSTOMER', weight: 2, codAmount: 1000 });

    expect(quote.fallback).toBe(false);
    expect(quote.appliedRule?.id).toBe('rule-1');
    expect(quote.deliveryCharge).toBe(100);
    expect(quote.codFee).toBe(20);
    expect(quote.vatAmount).toBe(6);
    expect(quote.totalCharge).toBe(126);
  });

  it('applies the EXPRESS service multiplier to the base+weight subtotal', async () => {
    ruleFind = rulesReturning([makeRule({ serviceType: 'EXPRESS' })]) as any;

    // subtotal = (60 + 20*1) * 1.5 = 120
    const quote = await calculateQuote({ audience: 'CUSTOMER', weight: 1, serviceType: 'EXPRESS' });

    expect(quote.serviceMultiplier).toBe(1.5);
    expect(quote.deliveryCharge).toBe(120);
    expect(quote.vatAmount).toBe(6); // 120 * 5%
  });

  it('clamps to minCharge when the computed subtotal is below it', async () => {
    ruleFind = rulesReturning([makeRule({ basePrice: 10, perKgRate: 1, minCharge: 50 })]) as any;

    const quote = await calculateQuote({ audience: 'CUSTOMER', weight: 1 });
    expect(quote.deliveryCharge).toBe(50);
  });

  it('clamps to maxCharge when the computed subtotal exceeds it', async () => {
    ruleFind = rulesReturning([makeRule({ basePrice: 1000, perKgRate: 100, maxCharge: 300 })]) as any;

    const quote = await calculateQuote({ audience: 'CUSTOMER', weight: 5 });
    expect(quote.deliveryCharge).toBe(300);
  });

  it('applies discountPct before VAT', async () => {
    ruleFind = rulesReturning([makeRule({ basePrice: 100, perKgRate: 0, codFeePct: 0, discountPct: 10 })]) as any;

    // subtotal 100 → discount 10 → delivery 90 → vat 4.5 → total 94.5
    const quote = await calculateQuote({ audience: 'CUSTOMER', weight: 1 });
    expect(quote.discountAmount).toBe(10);
    expect(quote.deliveryCharge).toBe(90);
    expect(quote.totalCharge).toBeCloseTo(94.5, 2);
  });

  it('enforces codFeeMin / codFeeMax bounds', async () => {
    ruleFind = rulesReturning([
      makeRule({ basePrice: 100, perKgRate: 0, codFeePct: 2, codFeeMin: 50, codFeeMax: 80 }),
    ]) as any;

    // 2% of 1000 = 20 → below min → 50
    const low = await calculateQuote({ audience: 'CUSTOMER', weight: 1, codAmount: 1000 });
    expect(low.codFee).toBe(50);

    // 2% of 100000 = 2000 → above max → 80
    const high = await calculateQuote({ audience: 'CUSTOMER', weight: 1, codAmount: 100000 });
    expect(high.codFee).toBe(80);
  });

  it('uses volumetric weight when it exceeds the actual weight', async () => {
    ruleFind = rulesReturning([makeRule({ basePrice: 0, perKgRate: 10, codFeePct: 0 })]) as any;

    // 40×40×40 / 5000 = ceil(12.8) = 13 > 3kg actual
    const quote = await calculateQuote({ audience: 'CUSTOMER', weight: 3, length: 40, width: 40, height: 40 });
    expect(quote.volumetricWeight).toBe(13);
    expect(quote.billableWeight).toBe(13);
    expect(quote.deliveryCharge).toBe(130);
  });

  it('applies remoteSurcharge only for REMOTE zones', async () => {
    ruleFind = rulesReturning([makeRule({ basePrice: 100, perKgRate: 0, remoteSurcharge: 40 })]) as any;

    const remote = await calculateQuote({ audience: 'CUSTOMER', weight: 1, zone: 'REMOTE_HILLY' });
    expect(remote.remoteSurcharge).toBe(40);

    const normal = await calculateQuote({ audience: 'CUSTOMER', weight: 1, zone: 'Dhaka' });
    expect(normal.remoteSurcharge).toBe(0);
  });
});
