import { afterEach, describe, expect, it, vi } from 'vitest';
import { MerchantPricing } from '../../../src/infrastructure/database/models/index';
import { ParcelService } from '../../../src/modules/parcel/services/parcel.service';
import { AddressService } from '../../../src/modules/address/services/address.service';

/**
 * Booking-side tests: charge selection must follow the verified zone, and the
 * destination helper must never mutate legacy free-text orders that the
 * resolver cannot confidently match.
 */

// The global-rule tier of the fallback chain reads the AudiencePricingRule
// collection. Unit tests run without a database connection, so the quote
// engine is mocked to its "no rule matched" fallback shape.
vi.mock('../../../src/modules/pricing/services/quote-engine.service', () => ({
  calculateQuote: vi.fn(async () => ({
    audience: 'MERCHANT',
    billableWeight: 1,
    actualWeight: 1,
    volumetricWeight: 0,
    basePrice: 60,
    weightCharge: 0,
    distanceCharge: 0,
    pickupFee: 0,
    deliveryFee: 0,
    remoteSurcharge: 0,
    fuelSurcharge: 0,
    discountAmount: 0,
    deliveryCharge: 60,
    codFee: 0,
    vatAmount: 3,
    vatPct: 5,
    totalCharge: 63,
    appliedRule: null,
    fallback: true,
    serviceMultiplier: 1,
  })),
}));

function fakeRule(rule: any) {
  const query: any = { lean: async () => rule };
  query.sort = () => query;
  return query;
}

describe('ParcelService charge selection', () => {
  afterEach(() => vi.restoreAllMocks());

  it('prefers the merchant rule matching the verified zone', async () => {
    const findOne = vi.spyOn(MerchantPricing, 'findOne').mockImplementation(((filter: any) => fakeRule(
      filter.zoneType === 'LOCAL'
        ? { basePrice: 60, additionalWeightPrice: 10, weightMax: 1, codFeePct: 1 }
        : { basePrice: 100, weightMax: 1 },
    )) as any);

    const service = new ParcelService();
    const charge = await (service as any).calculateCharge('merchant-1', 2, 1000, 0, 'LOCAL');

    expect(findOne).toHaveBeenCalledTimes(1);
    expect((findOne.mock.calls[0][0] as any).zoneType).toBe('LOCAL');
    expect(charge.deliveryCharge).toBe(70);
    expect(charge.codFee).toBe(10);
    expect(charge.totalCharge).toBe(84);
  });

  it('falls back to the merchant default rule when the zone has none', async () => {
    const findOne = vi.spyOn(MerchantPricing, 'findOne').mockImplementation(((filter: any) => fakeRule(
      filter.zoneType ? null : { basePrice: 120, weightMax: 3 },
    )) as any);

    const service = new ParcelService();
    const charge = await (service as any).calculateCharge('merchant-1', 2, 0, 0, 'OUT_OF_DIVISION');

    expect(findOne).toHaveBeenCalledTimes(2);
    expect((findOne.mock.calls[1][0] as any).zoneType).toBeUndefined();
    expect(charge.deliveryCharge).toBe(120);
  });

  it('keeps working for legacy calls without a verified zone', async () => {
    const findOne = vi.spyOn(MerchantPricing, 'findOne').mockImplementation((() => fakeRule(
      { basePrice: 80, codFeePct: 1.5, weightMax: 3 },
    )) as any);

    const service = new ParcelService();
    const charge = await (service as any).calculateCharge('merchant-1', 2, 500, 0);

    expect(findOne).toHaveBeenCalledTimes(1);
    expect((findOne.mock.calls[0][0] as any).zoneType).toBeUndefined();
    expect(charge.deliveryCharge).toBe(80);
    expect(charge.codFee).toBe(7.5);
    expect(charge.vatAmount).toBe(4.38);
    expect(charge.totalCharge).toBe(91.88);
  });

  it('falls back to the built-in zone default when the merchant has no pricing at all', async () => {
    vi.spyOn(MerchantPricing, 'findOne').mockImplementation((() => fakeRule(null)) as any);
    const service = new ParcelService();
    // Wallet-first booking requires a guaranteed charge: null is never allowed.
    const charge = await (service as any).calculateCharge('merchant-1', 1, 0, 0, 'LOCAL');

    expect(charge).not.toBeNull();
    expect(charge.pricingSource).toBe('BUILT_IN');
    // Built-in LOCAL rule: ৳60 up to 1 kg, no COD fee without collection,
    // 5% VAT → total 63.
    expect(charge.deliveryCharge).toBe(60);
    expect(charge.codFee).toBe(0);
    expect(charge.vatAmount).toBe(3);
    expect(charge.totalCharge).toBe(63);
  });
});

describe('ParcelService destination verification', () => {
  afterEach(() => vi.restoreAllMocks());

  const resolvedArea = {
    id: 'area-banani',
    areaId: 'area-banani',
    areaName: 'Banani TSO',
    thanaId: 'tha-gulshan',
    thanaName: 'Gulshan',
    upazilaId: 'upa-gulshan',
    upazilaName: 'Gulshan',
    districtId: 'dis-dhaka',
    districtName: 'Dhaka',
    divisionId: 'div-dhaka',
    divisionName: 'Dhaka',
    postalCode: '1213',
    postalCodes: ['1213'],
    zoneId: 'zone-city',
    zoneCode: 'DHAKA-CITY',
    zoneType: 'URBAN',
    deliveryAvailable: true,
    latitude: 23.79,
    longitude: 90.4,
    breadcrumb: 'Dhaka > Gulshan > Banani TSO',
    label: 'Dhaka, Dhaka, Gulshan, Banani TSO',
    isActive: true,
  };

  it('fills server-side ids and derives the pricing zone', async () => {
    vi.spyOn(AddressService.prototype, 'resolveParcelDestination').mockResolvedValue(resolvedArea as any);

    const service = new ParcelService();
    const data: any = {
      recipientAddress: 'SKS Tower, Banani',
      recipientCity: 'Old City',
      recipientDistrict: 'Old District',
      recipientDivision: 'Old Division',
      recipientPostalCode: '9999',
    };

    const result = await (service as any).resolveDeliveryDestination(data, { district: 'Dhaka', division: 'Dhaka' });

    expect(result?.pricingZoneType).toBe('LOCAL');
    expect(data.recipientAreaId).toBe('area-banani');
    expect(data.recipientThanaId).toBe('tha-gulshan');
    expect(data.recipientDistrictId).toBe('dis-dhaka');
    expect(data.recipientDivision).toBe('Dhaka');
    expect(data.recipientCity).toBe('Gulshan');
    expect(data.recipientPostalCode).toBe('1213');
    expect(data.recipientZoneCode).toBe('DHAKA-CITY');
    // The raw address is never rewritten.
    expect(data.recipientAddress).toBe('SKS Tower, Banani');
  });

  it('derives IN_DIVISION for another district in the same division', async () => {
    vi.spyOn(AddressService.prototype, 'resolveParcelDestination').mockResolvedValue({
      ...resolvedArea,
      districtName: 'Gazipur',
      districtId: 'dis-gazipur',
      zoneType: 'RURAL',
    } as any);

    const service = new ParcelService();
    const data: any = { recipientAddress: 'Board Bazar, Gazipur' };
    const result = await (service as any).resolveDeliveryDestination(data, { district: 'Dhaka', division: 'Dhaka' });
    expect(result?.pricingZoneType).toBe('IN_DIVISION');
  });

  it('leaves legacy free-text orders untouched when nothing resolves', async () => {
    vi.spyOn(AddressService.prototype, 'resolveParcelDestination').mockResolvedValue(null);

    const service = new ParcelService();
    const data: any = {
      recipientAddress: 'Legacy address',
      recipientCity: 'Legacy City',
      recipientDistrict: 'Legacy District',
      recipientDivision: 'Legacy Division',
    };
    const snapshot = { ...data };

    const result = await (service as any).resolveDeliveryDestination(data, undefined);
    expect(result).toBeNull();
    expect(data).toEqual(snapshot);
  });

  it('propagates a rejected explicit area', async () => {
    vi.spyOn(AddressService.prototype, 'resolveParcelDestination').mockRejectedValue(
      new Error('Delivery is not available for the selected area'),
    );

    const service = new ParcelService();
    await expect((service as any).resolveDeliveryDestination({ recipientAreaId: 'area-off' }, undefined))
      .rejects.toThrow(/not available/i);
  });
});
