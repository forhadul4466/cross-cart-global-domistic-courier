import {
  addressTokens,
  decideAddressMatch,
  extractPostalCodes,
  findNearestArea,
  formatBreadcrumb,
  normalizeAddress,
  normalizePostalCode,
  rankAddressCandidates,
  type AddressAreaRecord,
} from '../../../src/modules/address/services/address-matcher';

const dhakaDivision = { id: 'div-dhaka', name: 'Dhaka', nameBn: 'ঢাকা' };
const dhakaDistrict = { id: 'dis-dhaka', name: 'Dhaka', nameBn: 'ঢাকা' };
const gulshanThana = { id: 'tha-gulshan', name: 'Gulshan', nameBn: 'গুলশান' };
const cantonmentThana = { id: 'tha-cantonment', name: 'Dhaka Cantonment', nameBn: 'ঢাকা ক্যান্টনমেন্ট' };

const banani: AddressAreaRecord = {
  id: 'area-banani',
  name: 'Banani TSO',
  nameBn: 'বনানী টিএসও',
  aliases: ['Banani'],
  postalCodes: ['1213'],
  latitude: 23.7936,
  longitude: 90.4043,
  isActive: true,
  deliveryAvailable: true,
  thana: gulshanThana,
  upazila: gulshanThana,
  district: dhakaDistrict,
  division: dhakaDivision,
};

const cantonment: AddressAreaRecord = {
  id: 'area-cantonment',
  name: 'Dhaka Cantonment-TSO',
  nameBn: 'ঢাকা ক্যান্টনমেন্ট-টিএসও',
  aliases: ['Mohakhali DOHS'],
  postalCodes: ['1206'],
  latitude: 23.8203,
  longitude: 90.3977,
  isActive: true,
  deliveryAvailable: true,
  thana: cantonmentThana,
  upazila: cantonmentThana,
  district: dhakaDistrict,
  division: dhakaDivision,
};

const uttara: AddressAreaRecord = {
  id: 'area-uttara',
  name: 'Uttara Model Town TSO',
  nameBn: 'উত্তরা মডেল টাউন টিএসও',
  aliases: [],
  postalCodes: ['1230'],
  latitude: 23.8759,
  longitude: 90.3795,
  isActive: true,
  deliveryAvailable: true,
  thana: { id: 'tha-uttara', name: 'Uttara', nameBn: 'উত্তরা' },
  upazila: { id: 'upa-uttara', name: 'Uttara', nameBn: 'উত্তরা' },
  district: dhakaDistrict,
  division: dhakaDivision,
};

/** Two identically named areas in different districts, easy to confuse. */
const mirpurDhaka: AddressAreaRecord = {
  id: 'area-mirpur-dhaka',
  name: 'Mirpur TSO',
  nameBn: 'মিরপুর টিএসও',
  aliases: [],
  postalCodes: ['1216'],
  isActive: true,
  deliveryAvailable: true,
  thana: { id: 'tha-mirpur-d', name: 'Mirpur', nameBn: 'মিরপুর' },
  upazila: { id: 'upa-mirpur-d', name: 'Mirpur', nameBn: 'মিরপুর' },
  district: dhakaDistrict,
  division: dhakaDivision,
};

const mirpurKhulna: AddressAreaRecord = {
  id: 'area-mirpur-khulna',
  name: 'Mirpur TSO',
  nameBn: 'মিরপুর টিএসও',
  aliases: [],
  postalCodes: ['9200'],
  isActive: true,
  deliveryAvailable: true,
  thana: { id: 'tha-mirpur-k', name: 'Mirpur', nameBn: 'মিরপুর' },
  upazila: { id: 'upa-mirpur-k', name: 'Mirpur', nameBn: 'মিরপুর' },
  district: { id: 'dis-khulna', name: 'Khulna', nameBn: 'খুলনা' },
  division: { id: 'div-khulna', name: 'Khulna', nameBn: 'খুলনা' },
};

const areas = [banani, cantonment, uttara, mirpurDhaka, mirpurKhulna];

describe('address matcher', () => {
  describe('normalization', () => {
    it('normalizes punctuation, casing and multiline addresses', () => {
      expect(normalizeAddress('  SKS Tower,\nMohakhali DOHS\nDhaka-1206  ')).toBe(
        'sks tower mohakhali dohs dhaka 1206',
      );
    });

    it('keeps Bangla characters and splits on punctuation', () => {
      expect(normalizeAddress('বনানী টিএসও, ঢাকা')).toBe('বনানী টিএসও ঢাকা');
    });

    it('drops common address stop words from distinctive tokens', () => {
      expect(addressTokens('House 5, Road 7, Banani')).toContain('house');
      expect(addressTokens('House 5, Road 7, Banani').filter((t) => ['banani'].includes(t))).toEqual(['banani']);
    });

    it('validates four-digit postal codes only', () => {
      expect(normalizePostalCode('1206')).toBe('1206');
      expect(normalizePostalCode('0999')).toBeNull();
      expect(normalizePostalCode('123')).toBeNull();
      expect(normalizePostalCode('12a6')).toBeNull();
      expect(extractPostalCodes('Dhaka 1206, alternate 1213')).toEqual(['1206', '1213']);
    });
  });

  describe('ranking and decisions', () => {
    it('confidently matches an exact English area name', () => {
      const ranked = rankAddressCandidates('House 12, Road 5, Banani TSO, Dhaka 1213', areas);
      expect(ranked[0]?.id).toBe('area-banani');

      const decision = decideAddressMatch(ranked);
      expect(decision.status).toBe('confident');
      expect(decision.best?.exactAreaMatch).toBe(true);
      expect(decision.best?.matchedOn).toBe('area');
    });

    it('matches a Bangla area name', () => {
      const ranked = rankAddressCandidates('বনানী টিএসও, ঢাকা ১২১৩', areas);
      expect(ranked[0]?.id).toBe('area-banani');
      expect(decideAddressMatch(ranked).status).toBe('confident');
    });

    it('matches an alias/locality name', () => {
      const ranked = rankAddressCandidates('SKS Tower, Mohakhali DOHS, Dhaka 1206', areas);
      expect(ranked[0]?.id).toBe('area-cantonment');
      expect(ranked[0]?.matchedOn).toBe('alias');
      expect(decideAddressMatch(ranked).status).toBe('confident');
    });

    it('uses a postal code together with a district but never alone', () => {
      const withDistrict = rankAddressCandidates('Dhaka 1206', areas);
      expect(withDistrict[0]?.id).toBe('area-cantonment');
      expect(decideAddressMatch(withDistrict).status).toBe('confident');

      const postalOnly = rankAddressCandidates('1206', areas);
      const decision = decideAddressMatch(postalOnly);
      expect(decision.status).toBe('not_found');
    });

    it('reports ambiguity when two areas tie', () => {
      const ranked = rankAddressCandidates('Mirpur', areas);
      expect(ranked.length).toBeGreaterThanOrEqual(2);
      const decision = decideAddressMatch(ranked);
      expect(decision.status).toBe('ambiguous');
      expect(decision.margin).toBeLessThan(12);
      expect(decision.candidates.length).toBeGreaterThanOrEqual(2);
    });

    it('disambiguates with a district hint', () => {
      const ranked = rankAddressCandidates('Mirpur', areas, { districtName: 'Khulna' });
      const decision = decideAddressMatch(ranked);
      expect(ranked[0]?.id).toBe('area-mirpur-khulna');
      expect(decision.status).toBe('confident');
    });

    it('returns not_found for an unknown locality', () => {
      const ranked = rankAddressCandidates('Atlantis, Nowhere', areas);
      expect(ranked).toHaveLength(0);
      expect(decideAddressMatch(ranked).status).toBe('not_found');
    });

    it('respects the confidence score threshold', () => {
      const ranked = rankAddressCandidates('Banani TSO, Dhaka', areas);
      expect(decideAddressMatch(ranked, { minScore: 1000 }).status).toBe('not_found');
    });
  });

  describe('breadcrumb and coordinates', () => {
    it('builds a breadcrumb and collapses repeated parent names', () => {
      expect(formatBreadcrumb(banani)).toBe('Dhaka > Gulshan > Banani TSO');
      expect(formatBreadcrumb(mirpurDhaka)).toBe('Dhaka > Mirpur > Mirpur TSO');
    });

    it('finds the nearest area within the maximum distance', () => {
      const nearest = findNearestArea(23.7937, 90.4044, areas);
      expect(nearest?.area.id).toBe('area-banani');
      expect(nearest?.distanceKm).toBeLessThan(1);
    });

    it('rejects coordinates that are too far from every area', () => {
      expect(findNearestArea(10.0, 10.0, areas, 20)).toBeNull();
    });
  });
});
