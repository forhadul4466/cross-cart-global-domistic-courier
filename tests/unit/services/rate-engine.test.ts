/**
 * Unit Tests for Rate Engine Service
 */

import { RateEngine } from '../../../src/modules/pricing/services/rate-engine.service';

describe('RateEngine', () => {
  let engine: RateEngine;

  beforeEach(() => {
    engine = new RateEngine();
  });

  describe('calculateVolumetricWeight', () => {
    it('should calculate volumetric weight correctly', () => {
      const result = (engine as any).calcVolumetricWeight(30, 20, 10);
      expect(result).toBe(2); // ceil((30*20*10)/5000) = ceil(1.2) = 2
    });

    it('should return 0 for missing dimensions', () => {
      const result = (engine as any).calcVolumetricWeight(0, 20, 10);
      expect(result).toBe(0);
    });
  });

  describe('getServiceMultiplier', () => {
    it('should return correct multipliers', () => {
      expect((engine as any).getServiceMultiplier('STANDARD')).toBe(1.0);
      expect((engine as any).getServiceMultiplier('EXPRESS')).toBe(1.5);
      expect((engine as any).getServiceMultiplier('SAME_DAY')).toBe(2.0);
      expect((engine as any).getServiceMultiplier('NEXT_DAY')).toBe(1.25);
      expect((engine as any).getServiceMultiplier('ECONOMY')).toBe(0.8);
    });
  });

  describe('buildQuote', () => {
    it('should build a valid rate quote', () => {
      // calculateQuote computes VAT as (deliveryCharge + codFee) * 0.05
      const vat = (100 + 5) * 0.05; // 5.25
      const quote = (engine as any).buildQuote(
        100, 5, vat, 'DHAKA_INSIDE', 2, 1.5, 1.2, { serviceType: 'STANDARD' }
      );
      expect(quote.zoneType).toBe('DHAKA_INSIDE');
      expect(quote.deliveryCharge).toBe(100);
      expect(quote.codFee).toBe(5);
      expect(quote.vatAmount).toBe(5.25);
      expect(quote.totalCharge).toBeCloseTo(110.25, 2);
    });
  });
});
