import {
  listAreasQuerySchema,
  resolveAddressBulkSchema,
  resolveAddressSchema,
  searchAddressQuerySchema,
  suggestAddressQuerySchema,
} from '../../../src/modules/address/validators';

const validHints = { districtName: 'Dhaka', postalCode: '1213' };

describe('address validators', () => {
  it('requires a 2-300 character search query', () => {
    expect(searchAddressQuerySchema.safeParse({ q: 'a' }).success).toBe(false);
    expect(searchAddressQuerySchema.safeParse({ q: 'Banani' }).success).toBe(true);
    expect(searchAddressQuerySchema.safeParse({ q: 'x'.repeat(301) }).success).toBe(false);
  });

  it('caps suggestion limits at 25', () => {
    expect(searchAddressQuerySchema.safeParse({ q: 'Banani', limit: '25' }).success).toBe(true);
    expect(searchAddressQuerySchema.safeParse({ q: 'Banani', limit: '26' }).success).toBe(false);
  });

  it('validates resolve payloads and postal hints', () => {
    expect(resolveAddressSchema.safeParse({ address: 'Banani TSO, Dhaka', hints: validHints }).success).toBe(true);
    expect(resolveAddressSchema.safeParse({ address: 'ab' }).success).toBe(false);
    expect(resolveAddressSchema.safeParse({ address: 'Banani', hints: { postalCode: '12' } }).success).toBe(false);
    expect(resolveAddressSchema.safeParse({ address: 'Banani', hints: { latitude: 120 } }).success).toBe(false);
  });

  it('caps bulk resolution at 50 addresses', () => {
    const item = { address: 'Banani TSO, Dhaka 1213', hints: validHints };
    expect(resolveAddressBulkSchema.safeParse({ addresses: [item] }).success).toBe(true);
    expect(resolveAddressBulkSchema.safeParse({ addresses: Array.from({ length: 50 }, () => item) }).success).toBe(true);
    expect(resolveAddressBulkSchema.safeParse({ addresses: Array.from({ length: 51 }, () => item) }).success).toBe(false);
    expect(resolveAddressBulkSchema.safeParse({ addresses: [] }).success).toBe(false);
  });

  it('rejects malformed area filters', () => {
    expect(listAreasQuerySchema.safeParse({ postalCode: '12' }).success).toBe(false);
    expect(listAreasQuerySchema.safeParse({ postalCode: '1213', deliveryAvailable: 'true' }).success).toBe(true);
    expect(listAreasQuerySchema.safeParse({ deliveryAvailable: 'yes' }).success).toBe(false);
    expect(listAreasQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
  });

  it('validates suggestion filters and boolean flags', () => {
    expect(suggestAddressQuerySchema.safeParse({ q: 'Banani' }).success).toBe(true);
    expect(suggestAddressQuerySchema.safeParse({ q: 'Banani', deliveryAvailable: 'true', geocoding: 'false' }).success).toBe(true);
    expect(suggestAddressQuerySchema.safeParse({ q: 'B' }).success).toBe(false);
    expect(suggestAddressQuerySchema.safeParse({ q: 'Banani', postalCode: '12' }).success).toBe(false);
    expect(suggestAddressQuerySchema.safeParse({ q: 'Banani', deliveryAvailable: 'yes' }).success).toBe(false);
    expect(suggestAddressQuerySchema.safeParse({ q: 'Banani', limit: '26' }).success).toBe(false);
  });
});
