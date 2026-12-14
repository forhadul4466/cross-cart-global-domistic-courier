import {
  computeMerchantCharge,
  derivePricingZoneType,
} from '../../../src/modules/parcel/services/delivery-pricing';

describe('delivery-pricing', () => {
  describe('derivePricingZoneType', () => {
    it('uses the pickup district for LOCAL delivery', () => {
      expect(derivePricingZoneType({
        destinationDistrict: 'Dhaka',
        destinationDivision: 'Dhaka',
        originDistrict: 'Dhaka',
        originDivision: 'Dhaka',
      })).toBe('LOCAL');
    });

    it('treats a different district in the same division as IN_DIVISION', () => {
      expect(derivePricingZoneType({
        destinationDistrict: 'Gazipur',
        destinationDivision: 'Dhaka',
        originDistrict: 'Dhaka',
        originDivision: 'Dhaka',
        zoneType: 'SUBURBAN',
      })).toBe('IN_CITY');
    });

    it('treats a rural same-division area as IN_DIVISION', () => {
      expect(derivePricingZoneType({
        destinationDistrict: 'Kishoreganj',
        destinationDivision: 'Dhaka',
        originDistrict: 'Dhaka',
        originDivision: 'Dhaka',
      })).toBe('IN_DIVISION');
    });

    it('treats a different division as OUT_OF_DIVISION', () => {
      expect(derivePricingZoneType({
        destinationDistrict: 'Chattogram',
        destinationDivision: 'Chattogram',
        originDistrict: 'Dhaka',
        originDivision: 'Dhaka',
        zoneType: 'URBAN',
      })).toBe('OUT_OF_DIVISION');
    });

    it('forces OUT_OF_DIVISION when delivery is unavailable', () => {
      expect(derivePricingZoneType({
        destinationDistrict: 'Dhaka',
        destinationDivision: 'Dhaka',
        originDistrict: 'Dhaka',
        originDivision: 'Dhaka',
        deliveryAvailable: false,
      })).toBe('OUT_OF_DIVISION');
    });

    it('falls back to IN_DIVISION without a pickup origin', () => {
      expect(derivePricingZoneType({ destinationDivision: 'Sylhet' })).toBe('IN_DIVISION');
    });
  });

  describe('computeMerchantCharge', () => {
    it('keeps the legacy base + weight + COD + VAT formula', () => {
      const charge = computeMerchantCharge(
        { basePrice: 60, additionalWeightPrice: 10, weightMax: 1, codFeePct: 1 },
        2,
        1000,
      );

      expect(charge.effectiveWeight).toBe(2);
      expect(charge.deliveryCharge).toBe(70);
      expect(charge.codFee).toBe(10);
      expect(charge.vatAmount).toBe(4);
      expect(charge.totalCharge).toBe(84);
    });

    it('uses the larger of actual and volumetric weight', () => {
      const charge = computeMerchantCharge({ basePrice: 100, weightMax: 1 }, 0.5, 0, 2.4);
      expect(charge.effectiveWeight).toBe(2.4);
      expect(charge.deliveryCharge).toBe(100);
    });

    it('does not add a COD fee when there is no cash collection', () => {
      const charge = computeMerchantCharge({ basePrice: 50, weightMax: 5, codFeePct: 2 }, 1, 0);
      expect(charge.codFee).toBe(0);
      expect(charge.totalCharge).toBe(52.5);
    });

    it('rounds monetary values to two decimals', () => {
      const charge = computeMerchantCharge(
        { basePrice: 100.4, additionalWeightPrice: 3.333, weightMax: 1 },
        2,
        0,
      );
      expect(charge.deliveryCharge).toBe(103.73);
      expect(charge.vatAmount).toBe(5.19);
      expect(charge.totalCharge).toBe(108.92);
    });

    it('matches the legacy values for an in-range weight', () => {
      // This is the previous inline formula from ParcelService.calculateCharge.
      const legacy = (basePrice: number, codAmount: number, codFeePct: number) => {
        const deliveryCharge = basePrice;
        const codFee = codAmount > 0 ? (codAmount * codFeePct) / 100 : 0;
        const vatAmount = (deliveryCharge + codFee) * 0.05;
        return { deliveryCharge, codFee, vatAmount, totalCharge: deliveryCharge + codFee + vatAmount };
      };

      const charge = computeMerchantCharge({ basePrice: 80, codFeePct: 1.5, weightMax: 3 }, 2, 500);
      const expected = legacy(80, 500, 1.5);

      expect(charge.deliveryCharge).toBe(expected.deliveryCharge);
      expect(charge.codFee).toBe(expected.codFee);
      // Charges are stored rounded to two decimals, so VAT/total are rounded
      // versions of the legacy float values.
      expect(charge.vatAmount).toBe(4.38);
      expect(charge.vatAmount).toBeCloseTo(expected.vatAmount, 1);
      expect(charge.totalCharge).toBe(91.88);
      expect(charge.totalCharge).toBeCloseTo(expected.totalCharge, 1);
    });
  });
});
