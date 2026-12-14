import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

/**
 * Resolver tests. The address service reads the whole hierarchy once, so the
 * Mongoose models are replaced with a tiny in-memory store and the geocoding
 * provider is injected through its public test hook.
 */

const store = vi.hoisted(() => ({
  divisions: [] as any[],
  districts: [] as any[],
  upazilas: [] as any[],
  thanas: [] as any[],
  areas: [] as any[],
  postalCodes: [] as any[],
  zones: [] as any[],
}));

vi.mock('@dbmodels/models/index.js', () => {
  const query = (value: any[]) => {
    const q: any = { lean: async () => value };
    q.sort = () => q;
    q.limit = () => q;
    q.select = () => q;
    return q;
  };
  const model = (key: keyof typeof store) => ({ find: () => query(store[key]) });
  return {
    Division: model('divisions'),
    District: model('districts'),
    Upazila: model('upazilas'),
    Thana: model('thanas'),
    Area: model('areas'),
    PostalCode: model('postalCodes'),
    Zone: model('zones'),
    ServicePoint: { find: () => query([]) },
    Holiday: { find: () => query([]) },
    WorkingHoursConfig: { find: () => query([]) },
  };
});

vi.mock('@infra/cache/redis.js', () => ({
  getRedis: () => ({ del: vi.fn(), get: vi.fn(), setex: vi.fn() }),
}));

import { AddressService } from '../../../src/modules/address/services/address.service';
import { GeocodingError, setGeocodingProvider } from '../../../src/modules/address/services/geocoding.service';

const dhakaDivision = { _id: 'div-dhaka', name: 'Dhaka', nameBn: 'ঢাকা', isActive: true };
const dhakaDistrict = {
  _id: 'dis-dhaka',
  divisionId: 'div-dhaka',
  name: 'Dhaka',
  nameBn: 'ঢাকা',
  isActive: true,
};
const gulshanUpazila = {
  _id: 'upa-gulshan',
  districtId: 'dis-dhaka',
  name: 'Gulshan',
  nameBn: 'গুলশান',
  isActive: true,
};
const gulshanThana = {
  _id: 'tha-gulshan',
  upazilaId: 'upa-gulshan',
  name: 'Gulshan',
  nameBn: 'গুলশান',
  isActive: true,
};
const cantonmentUpazila = {
  _id: 'upa-cantonment',
  districtId: 'dis-dhaka',
  name: 'Dhaka Cantonment',
  nameBn: 'ঢাকা ক্যান্টনমেন্ট',
  isActive: true,
};
const cantonmentThana = {
  _id: 'tha-cantonment',
  upazilaId: 'upa-cantonment',
  name: 'Dhaka Cantonment',
  nameBn: 'ঢাকা ক্যান্টনমেন্ট',
  isActive: true,
};
const mirpurDhakaUpazila = {
  _id: 'upa-mirpur-dhaka',
  districtId: 'dis-dhaka',
  name: 'Mirpur',
  nameBn: 'মিরপুর',
  isActive: true,
};
const mirpurDhakaThana = {
  _id: 'tha-mirpur-dhaka',
  upazilaId: 'upa-mirpur-dhaka',
  name: 'Mirpur',
  nameBn: 'মিরপুর',
  isActive: true,
};
const khulnaDivision = { _id: 'div-khulna', name: 'Khulna', nameBn: 'খুলনা', isActive: true };
const khulnaDistrict = {
  _id: 'dis-khulna',
  divisionId: 'div-khulna',
  name: 'Khulna',
  nameBn: 'খুলনা',
  isActive: true,
};
const mirpurKhulnaUpazila = {
  _id: 'upa-mirpur-khulna',
  districtId: 'dis-khulna',
  name: 'Mirpur',
  nameBn: 'মিরপুর',
  isActive: true,
};
const mirpurKhulnaThana = {
  _id: 'tha-mirpur-khulna',
  upazilaId: 'upa-mirpur-khulna',
  name: 'Mirpur',
  nameBn: 'মিরপুর',
  isActive: true,
};

function seed() {
  store.divisions.splice(0, store.divisions.length, dhakaDivision, khulnaDivision);
  store.districts.splice(0, store.districts.length, dhakaDistrict, khulnaDistrict);
  store.upazilas.splice(
    0,
    store.upazilas.length,
    gulshanUpazila,
    cantonmentUpazila,
    mirpurDhakaUpazila,
    mirpurKhulnaUpazila,
  );
  store.thanas.splice(
    0,
    store.thanas.length,
    gulshanThana,
    cantonmentThana,
    mirpurDhakaThana,
    mirpurKhulnaThana,
  );
  store.areas.splice(
    0,
    store.areas.length,
    {
      _id: 'area-banani',
      thanaId: 'tha-gulshan',
      name: 'Banani TSO',
      nameBn: 'বনানী টিএসও',
      aliases: ['Banani'],
      postalCodes: ['1213'],
      latitude: 23.7936,
      longitude: 90.4043,
      isActive: true,
      deliveryAvailable: true,
    },
    {
      _id: 'area-cantonment',
      thanaId: 'tha-cantonment',
      name: 'Dhaka Cantonment-TSO',
      nameBn: 'ঢাকা ক্যান্টনমেন্ট-টিএসও',
      aliases: ['Mohakhali DOHS'],
      postalCodes: ['1206'],
      isActive: true,
      deliveryAvailable: true,
    },
    {
      _id: 'area-undeliverable',
      thanaId: 'tha-cantonment',
      name: 'Off Network',
      nameBn: 'অফ নেটওয়ার্ক',
      aliases: [],
      postalCodes: ['1300'],
      isActive: true,
      deliveryAvailable: false,
    },
    {
      _id: 'area-inactive',
      thanaId: 'tha-cantonment',
      name: 'Old Closed Area',
      nameBn: 'পুরনো',
      aliases: [],
      postalCodes: ['1301'],
      isActive: false,
      deliveryAvailable: true,
    },
    {
      _id: 'area-mirpur-dhaka',
      thanaId: 'tha-mirpur-dhaka',
      name: 'Mirpur TSO',
      nameBn: 'মিরপুর টিএসও',
      aliases: [],
      postalCodes: ['1216'],
      isActive: true,
      deliveryAvailable: true,
    },
    {
      _id: 'area-mirpur-khulna',
      thanaId: 'tha-mirpur-khulna',
      name: 'Mirpur TSO',
      nameBn: 'মিরপুর টিএসও',
      aliases: [],
      postalCodes: ['9200'],
      isActive: true,
      deliveryAvailable: true,
    },
  );
  store.postalCodes.splice(
    0,
    store.postalCodes.length,
    {
      _id: 'pc-1213',
      code: '1213',
      areaId: 'area-banani',
      thanaId: 'tha-gulshan',
      districtId: 'dis-dhaka',
      divisionId: 'div-dhaka',
      officeName: 'Banani TSO',
      officeNameBn: 'বনানী টিএসও',
      isActive: true,
    },
    {
      _id: 'pc-1206',
      code: '1206',
      areaId: 'area-cantonment',
      thanaId: 'tha-cantonment',
      districtId: 'dis-dhaka',
      divisionId: 'div-dhaka',
      officeName: 'Dhaka Cantonment TSO',
      officeNameBn: 'ঢাকা ক্যান্টনমেন্ট টিএসও',
      isActive: true,
    },
  );
  store.zones.splice(0, store.zones.length, {
    _id: 'zone-city',
    code: 'DHAKA-CITY',
    name: 'Dhaka City',
    type: 'URBAN',
    priority: 0,
    isActive: true,
    postalCodes: ['1213', '1206'],
    areaIds: [],
    thanaIds: [],
    upazilaIds: [],
    districtIds: [],
    divisionIds: [],
  });
}

describe('AddressService resolution', () => {
  let service: AddressService;

  beforeEach(() => {
    seed();
    vi.clearAllMocks();
    setGeocodingProvider(null);
    service = new AddressService();
  });

  afterEach(() => {
    setGeocodingProvider(null);
  });

  it('confidently resolves an English address and attaches the zone', async () => {
    const result = await service.resolveAddress('House 12, Road 5, Banani TSO, Dhaka 1213');

    expect(result.status).toBe('confident');
    expect(result.confident).toBe(true);
    expect(result.source).toBe('local');
    expect(result.match?.areaId).toBe('area-banani');
    expect(result.match?.breadcrumb).toBe('Dhaka > Gulshan > Banani TSO');
    expect(result.match?.zoneCode).toBe('DHAKA-CITY');
    expect(result.match?.zoneType).toBe('URBAN');
    expect(result.postalCode).toBe('1213');
    expect(result.invalidPostalCode).toBe(false);
  });

  it('resolves a Bangla address', async () => {
    const result = await service.resolveAddress('বনানী টিএসও, ঢাকা');
    expect(result.status).toBe('confident');
    expect(result.match?.areaId).toBe('area-banani');
  });

  it('resolves an alias and keeps the raw query intact', async () => {
    const query = 'SKS Tower, Mohakhali DOHS, Dhaka 1206';
    const result = await service.resolveAddress(query);
    expect(result.status).toBe('confident');
    expect(result.match?.areaId).toBe('area-cantonment');
    expect(result.query).toBe(query);
    expect(result.match?.matchedOn).toBe('alias');
  });

  it('returns candidates instead of auto-selecting an ambiguous match', async () => {
    const aliasOnly = await service.resolveAddress('Mohakhali DOHS');
    expect(aliasOnly.match?.areaId).toBe('area-cantonment');

    const ambiguous = await service.resolveAddress('Mirpur');
    expect(ambiguous.match).toBeNull();
    expect(ambiguous.status).toBe('ambiguous');
    expect(ambiguous.candidates.length).toBeGreaterThanOrEqual(2);
  });

  it('returns not_found for unknown text when geocoding is disabled', async () => {
    const result = await service.resolveAddress('Atlantis, Nowhere');
    expect(result.status).toBe('not_found');
    expect(result.match).toBeNull();
    expect(result.source).toBe('none');
    expect(result.geocodingError).toBeUndefined();
  });

  it('does not auto-select from a postal code alone', async () => {
    const result = await service.resolveAddress('1206');
    expect(result.status).toBe('not_found');
    expect(result.match).toBeNull();
    expect(result.invalidPostalCode).toBe(false);
  });

  it('flags postal codes that are not in the dataset', async () => {
    const result = await service.resolveAddress('Banani TSO, Dhaka 9999');
    expect(result.invalidPostalCode).toBe(true);
    expect(result.match?.areaId).toBe('area-banani');
  });

  it('falls back to geocoding coordinates and maps them to an internal area', async () => {
    setGeocodingProvider({
      name: 'test',
      enabled: true,
      geocode: async () => ({ latitude: 23.79361, longitude: 90.40431, provider: 'test' }),
    });

    const result = await service.resolveAddress('Somewhere with no local match');
    expect(result.source).toBe('geocoding');
    expect(result.status).toBe('confident');
    expect(result.match?.areaId).toBe('area-banani');
    expect(result.match?.matchedOn).toBe('geocoding');
  });

  it('surfaces a geocoding timeout without failing the request', async () => {
    setGeocodingProvider({
      name: 'test',
      enabled: true,
      geocode: async () => {
        throw new GeocodingError('timed out', 'TIMEOUT');
      },
    });

    const result = await service.resolveAddress('Unmatched address text');
    expect(result.status).toBe('not_found');
    expect(result.geocodingError).toBe('TIMEOUT');
    expect(result.match).toBeNull();
  });

  it('surfaces provider failures as a code', async () => {
    setGeocodingProvider({
      name: 'test',
      enabled: true,
      geocode: async () => {
        throw new GeocodingError('boom', 'PROVIDER_ERROR');
      },
    });

    const result = await service.resolveAddress('Another unmatched address');
    expect(result.geocodingError).toBe('PROVIDER_ERROR');
  });

  it('resolves addresses in bulk', async () => {
    const results = await service.resolveAddressBulk([
      { address: 'Banani TSO, Dhaka 1213' },
      { address: 'Atlantis, Nowhere' },
    ]);
    expect(results).toHaveLength(2);
    expect(results[0].status).toBe('confident');
    expect(results[1].status).toBe('not_found');
  });

  it('caches the hierarchy index between resolutions', async () => {
    // vi.mock models are plain closures, so count calls on the real Area mock.
    const models = await import('@dbmodels/models/index.js');
    const findSpy = vi.spyOn(models.Area, 'find');

    await service.resolveAddress('Banani TSO, Dhaka 1213');
    await service.resolveAddress('Banani, Dhaka');
    expect(findSpy).toHaveBeenCalledTimes(1);
  });
});

describe('AddressService suggestions', () => {
  let service: AddressService;

  beforeEach(() => {
    seed();
    setGeocodingProvider(null);
    service = new AddressService();
  });

  afterEach(() => {
    setGeocodingProvider(null);
  });

  it('returns address suggestions with postal code and availability filters', async () => {
    const result = await service.suggestAddress('Banani', { limit: 10, deliveryAvailable: true });

    expect(result.count).toBeGreaterThan(0);
    const banani = result.suggestions.find((row: any) => row.areaId === 'area-banani');
    expect(banani?.postalCode).toBe('1213');
    expect(result.suggestions.every((row: any) => row.deliveryAvailable !== false)).toBe(true);
    expect(result.source).toBe('local');
  });

  it('returns an empty payload for a query that is too short', async () => {
    const result = await service.suggestAddress('B', { limit: 5 });
    expect(result.suggestions).toEqual([]);
    expect(result.source).toBe('none');
  });
});

describe('AddressService destination verification', () => {
  let service: AddressService;

  beforeEach(() => {
    seed();
    setGeocodingProvider(null);
    service = new AddressService();
  });

  afterEach(() => {
    setGeocodingProvider(null);
  });

  it('accepts an explicitly supplied deliverable area', async () => {
    const resolved = await service.resolveParcelDestination({ areaId: 'area-banani' });
    expect(resolved?.areaId).toBe('area-banani');
    expect(resolved?.thanaId).toBe('tha-gulshan');
    expect(resolved?.districtId).toBe('dis-dhaka');
  });

  it('rejects an inactive area', async () => {
    await expect(service.resolveParcelDestination({ areaId: 'area-inactive' }))
      .rejects.toThrow(/inactive/i);
  });

  it('rejects an area where delivery is not available', async () => {
    await expect(service.resolveParcelDestination({ areaId: 'area-undeliverable' }))
      .rejects.toThrow(/not available/i);
  });

  it('auto-resolves a confident typed address', async () => {
    const resolved = await service.resolveParcelDestination({
      address: 'House 12, Road 5, Banani TSO, Dhaka 1213',
    });
    expect(resolved?.areaId).toBe('area-banani');
  });

  it('uses a unique thana for legacy partial chains', async () => {
    const resolved = await service.resolveParcelDestination({ thanaId: 'tha-gulshan' });
    expect(resolved?.areaId).toBe('area-banani');
  });

  it('returns null when a legacy address cannot be resolved', async () => {
    const resolved = await service.resolveParcelDestination({ address: 'Atlantis, Nowhere' });
    expect(resolved).toBeNull();
  });
});
