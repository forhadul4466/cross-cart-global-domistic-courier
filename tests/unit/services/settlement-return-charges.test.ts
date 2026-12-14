import { describe, it, expect } from 'vitest';
import {
  computeNetPayable,
  computePreviousSettlementPeriod,
} from '../../../src/modules/settlement/services/settlement.service';

describe('settlement return-charge math', () => {
  const base = { grossCod: 1000, deliveryCharges: 100, codFees: 10, vat: 15, refunds: 75 };

  it('computes net payable without return charges or adjustments', () => {
    expect(computeNetPayable(base)).toBe(800);
  });

  it('deducts authorized return charges from the payable amount', () => {
    expect(computeNetPayable({ ...base, returnCharges: 60 })).toBe(740);
  });

  it('treats missing return charges as zero (legacy behaviour preserved)', () => {
    expect(computeNetPayable({ ...base, returnCharges: undefined })).toBe(800);
  });

  it('credits positive adjustments and debits negative ones', () => {
    expect(computeNetPayable({ ...base, adjustments: 25 })).toBe(825);
    expect(computeNetPayable({ ...base, adjustments: -25 })).toBe(775);
  });

  it('accepts an adjustments list and sums it', () => {
    expect(computeNetPayable({ ...base, adjustments: [{ amount: 50 }, { amount: -20 }] })).toBe(830);
  });

  it('combines return charges and adjustments', () => {
    expect(
      computeNetPayable({ ...base, returnCharges: 60, adjustments: [{ amount: 10, reason: 'bonus' }] }),
    ).toBe(750);
  });

  it('rounds to two decimals', () => {
    expect(
      computeNetPayable({ grossCod: 33.333, deliveryCharges: 0, codFees: 0, vat: 0, refunds: 0 }),
    ).toBe(33.33);
  });

  it('tolerates missing fields', () => {
    expect(computeNetPayable({} as any)).toBe(0);
  });
});

describe('settlement cycle periods (Asia/Dhaka, UTC+6)', () => {
  it('computes the previous Dhaka day for DAILY cycles', () => {
    // 2026-11-16 08:00 Dhaka → previous day is Nov 15 (Dhaka).
    const now = new Date('2026-11-16T02:00:00.000Z');
    const period = computePreviousSettlementPeriod('DAILY', now);
    expect(period.cycle).toBe('DAILY');
    expect(period.periodStart.toISOString()).toBe('2026-11-14T18:00:00.000Z'); // Nov 15 00:00 Dhaka
    expect(period.periodEnd.toISOString()).toBe('2026-11-15T17:59:59.999Z'); // Nov 15 23:59:59.999 Dhaka
  });

  it('computes the previous Mon–Sun week for WEEKLY cycles', () => {
    // 2026-11-11 is a Wednesday; previous week is Mon Nov 2 → Sun Nov 8 (Dhaka).
    const now = new Date('2026-11-11T05:00:00.000Z');
    const period = computePreviousSettlementPeriod('WEEKLY', now);
    expect(period.cycle).toBe('WEEKLY');
    expect(period.periodStart.toISOString()).toBe('2026-11-01T18:00:00.000Z'); // Mon Nov 2 00:00 Dhaka
    expect(period.periodEnd.toISOString()).toBe('2026-11-08T17:59:59.999Z'); // Sun Nov 8 23:59:59.999 Dhaka
  });

  it('computes the previous calendar month for MONTHLY cycles', () => {
    const now = new Date('2026-03-15T10:00:00.000Z');
    const period = computePreviousSettlementPeriod('MONTHLY', now);
    expect(period.cycle).toBe('MONTHLY');
    expect(period.periodStart.toISOString()).toBe('2026-01-31T18:00:00.000Z'); // Feb 1 00:00 Dhaka
    expect(period.periodEnd.toISOString()).toBe('2026-02-28T17:59:59.999Z'); // Feb 28 23:59:59.999 Dhaka
  });

  it('falls back to MONTHLY for unknown cadences', () => {
    const now = new Date('2026-03-15T10:00:00.000Z');
    expect(computePreviousSettlementPeriod('SOMETIMES', now).cycle).toBe('MONTHLY');
  });
});
