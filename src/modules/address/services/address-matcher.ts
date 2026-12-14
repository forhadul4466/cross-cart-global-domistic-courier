/**
 * Pure address-matching helpers.
 *
 * The courier address hierarchy is small (a few thousand areas), so matching is
 * deliberately deterministic and explainable instead of relying on a search
 * engine. Keeping the scoring here (no Mongoose imports) makes it easy to unit
 * test and safe to reuse from the resolver, the suggestion endpoint and the
 * parcel booking flow.
 */

export interface AddressNode {
  id: string;
  name: string;
  nameBn?: string;
}

/** One Area plus its resolved parent chain. */
export interface AddressAreaRecord {
  id: string;
  name: string;
  nameBn?: string;
  aliases?: string[];
  postalCodes?: string[];
  latitude?: number | null;
  longitude?: number | null;
  isActive?: boolean;
  deliveryAvailable?: boolean;
  zoneId?: string | null;
  thana: AddressNode;
  upazila: AddressNode;
  district: AddressNode;
  division: AddressNode;
}

export interface AddressHints {
  divisionName?: string | null;
  districtName?: string | null;
  thanaName?: string | null;
  upazilaName?: string | null;
  areaName?: string | null;
  postalCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

export type AddressMatchedOn =
  | 'area'
  | 'alias'
  | 'postal'
  | 'thana'
  | 'upazila'
  | 'district'
  | 'division'
  | 'geocoding';

export interface RankedAddressCandidate extends AddressAreaRecord {
  score: number;
  confidence: number;
  matchedOn: AddressMatchedOn;
  matchedTerms: string[];
  exactAreaMatch: boolean;
}

export type AddressResolutionStatus = 'confident' | 'ambiguous' | 'not_found';

export interface AddressMatchDecision {
  status: AddressResolutionStatus;
  best: RankedAddressCandidate | null;
  candidates: RankedAddressCandidate[];
  margin: number;
}

const STOP_WORDS = new Set([
  'house', 'road', 'street', 'lane', 'flat', 'floor', 'plot', 'holding',
  'block', 'sector', 'near', 'opposite', 'beside', 'behind', 'bangladesh', 'bd',
  'post', 'code', 'po', 'ps', 'the', 'and',
]);

/** Lowercase, strip punctuation and collapse whitespace (Bangla preserved). */
export function normalizeAddress(value: unknown): string {
  return String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/[’'`]/g, '')
    // \p{M} keeps Bangla vowel signs/virama, which are combining marks rather
    // than letters; without it "বনানী" would be reduced to "বনন".
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function addressTokens(value: unknown): string[] {
  return normalizeAddress(value)
    .split(' ')
    .filter((token) => token.length >= 2 || /^\d+$/.test(token));
}

export function distinctiveTokens(value: unknown): string[] {
  return addressTokens(value).filter((token) => token.length >= 3 && !STOP_WORDS.has(token));
}

/** Bangladeshi postal codes are four digits between 1000 and 9999. */
export function normalizePostalCode(value: unknown): string | null {
  const raw = String(value ?? '').trim();
  if (!/^\d{4}$/.test(raw)) return null;
  const number = Number(raw);
  return number >= 1000 && number <= 9999 ? raw : null;
}

export function extractPostalCodes(value: unknown): string[] {
  const matches = String(value ?? '').match(/\b\d{4}\b/g) || [];
  return [...new Set(matches.filter((code) => normalizePostalCode(code)))];
}

function phraseIn(haystack: string, phrase: unknown): boolean {
  const needle = normalizeAddress(phrase);
  if (needle.length < 2) return false;
  return ` ${haystack} `.includes(` ${needle} `);
}

function matchedTokens(addressTokenSet: Set<string>, values: unknown[], minLength = 3): string[] {
  const hits = new Set<string>();
  for (const value of values) {
    for (const token of distinctiveTokens(value)) {
      if (token.length >= minLength && addressTokenSet.has(token)) hits.add(token);
    }
  }
  return [...hits];
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

/**
 * Score every candidate area against the typed address.
 * Higher is better; unrelated candidates end up at 0.
 */
export function rankAddressCandidates(
  rawAddress: string,
  areas: AddressAreaRecord[],
  hints: AddressHints = {},
  limit = 8,
): RankedAddressCandidate[] {
  const address = normalizeAddress(rawAddress);
  if (address.length < 2) return [];

  const tokens = new Set(addressTokens(address));
  const postals = extractPostalCodes(rawAddress);
  const hintPostal = normalizePostalCode(hints.postalCode);
  const hintDistrict = normalizeAddress(hints.districtName);
  const hintDivision = normalizeAddress(hints.divisionName);
  const hintThana = normalizeAddress(hints.thanaName || hints.upazilaName);

  const ranked: RankedAddressCandidate[] = [];

  for (const area of areas) {
    if (area.isActive === false) continue;

    let score = 0;
    let matchedOn: AddressMatchedOn = 'area';
    const matchedTerms: string[] = [];

    const areaNameHit = phraseIn(address, area.name);
    const areaNameBnHit = area.nameBn ? phraseIn(address, area.nameBn) : false;
    const aliasPhraseHits = (area.aliases || []).filter((alias) => phraseIn(address, alias));
    const areaTokenHits = matchedTokens(tokens, [area.name, area.nameBn, ...(area.aliases || [])]);
    const areaPostalCodes = (area.postalCodes || []).map(String);
    const postalHits = postals.filter((code) => areaPostalCodes.includes(code));

    if (areaNameHit || areaNameBnHit) {
      score += 60;
      matchedOn = 'area';
      matchedTerms.push(area.name);
    } else if (aliasPhraseHits.length) {
      score += 48;
      matchedOn = 'alias';
      matchedTerms.push(aliasPhraseHits[0]);
    }

    score += Math.min(areaTokenHits.length * 6, 18);
    matchedTerms.push(...areaTokenHits);

    if (postalHits.length) {
      score += 30;
      if (!areaNameHit && !aliasPhraseHits.length) matchedOn = 'postal';
      matchedTerms.push(...postalHits);
    } else if (hintPostal && areaPostalCodes.includes(hintPostal)) {
      score += 22;
    } else if (hintPostal && areaPostalCodes.length) {
      // A conflicting postal code is a strong negative signal.
      score -= 22;
    }

    const thanaHit = phraseIn(address, area.thana.name) || phraseIn(address, area.thana.nameBn);
    const upazilaHit = phraseIn(address, area.upazila.name) || phraseIn(address, area.upazila.nameBn);
    const districtHit = phraseIn(address, area.district.name) || phraseIn(address, area.district.nameBn);
    const divisionHit = phraseIn(address, area.division.name) || phraseIn(address, area.division.nameBn);

    if (thanaHit) {
      score += 22;
      if (score === 22) matchedOn = 'thana';
      matchedTerms.push(area.thana.name);
    } else {
      const thanaTokenHits = matchedTokens(tokens, [area.thana.name, area.thana.nameBn]);
      score += Math.min(thanaTokenHits.length * 4, 8);
      matchedTerms.push(...thanaTokenHits);
    }

    if (upazilaHit) {
      score += 14;
      if (score === 14) matchedOn = 'upazila';
      matchedTerms.push(area.upazila.name);
    }

    if (districtHit) {
      score += 18;
      if (score === 18) matchedOn = 'district';
      matchedTerms.push(area.district.name);
    } else {
      const districtHits = matchedTokens(tokens, [area.district.name, area.district.nameBn]);
      score += Math.min(districtHits.length * 4, 8);
      matchedTerms.push(...districtHits);
    }

    if (divisionHit) {
      score += 8;
      if (score === 8) matchedOn = 'division';
      matchedTerms.push(area.division.name);
    }

    if (hintDistrict) {
      const areaDistrict = normalizeAddress(area.district.name);
      const areaDistrictBn = normalizeAddress(area.district.nameBn);
      const areaUpazila = normalizeAddress(area.upazila.name);
      const areaUpazilaBn = normalizeAddress(area.upazila.nameBn);
      if (areaDistrict === hintDistrict || areaDistrictBn === hintDistrict) score += 12;
      else if (areaUpazila === hintDistrict || areaUpazilaBn === hintDistrict) score += 4;
      else score -= 28;
    }

    if (hintDivision) {
      const areaDivision = normalizeAddress(area.division.name);
      const areaDivisionBn = normalizeAddress(area.division.nameBn);
      if (areaDivision === hintDivision || areaDivisionBn === hintDivision) score += 8;
      else score -= 16;
    }

    if (hintThana) {
      const areaThana = normalizeAddress(area.thana.name);
      const areaThanaBn = normalizeAddress(area.thana.nameBn);
      const areaUpazila = normalizeAddress(area.upazila.name);
      const areaUpazilaBn = normalizeAddress(area.upazila.nameBn);
      if (
        areaThana === hintThana ||
        areaThanaBn === hintThana ||
        areaUpazila === hintThana ||
        areaUpazilaBn === hintThana
      ) {
        score += 10;
      }
    }

    // Only areas that share some locality signal are valid candidates.
    const hasLocalitySignal =
      areaNameHit ||
      areaNameBnHit ||
      aliasPhraseHits.length > 0 ||
      areaTokenHits.length > 0 ||
      postalHits.length > 0;
    if (!hasLocalitySignal) continue;
    if (score <= 0) continue;

    const exactAreaMatch = areaNameHit || areaNameBnHit;
    const rounded = Math.round(score * 100) / 100;
    ranked.push({
      ...area,
      score: rounded,
      confidence: Math.min(1, Math.round(((rounded + (exactAreaMatch ? 12 : 0)) / 100) * 100) / 100),
      matchedOn,
      matchedTerms: [...new Set(matchedTerms.filter(Boolean))],
      exactAreaMatch,
    });
  }

  ranked.sort(
    (a, b) =>
      b.score - a.score ||
      Number(b.exactAreaMatch) - Number(a.exactAreaMatch) ||
      a.name.localeCompare(b.name),
  );

  return ranked.slice(0, Math.max(1, Math.min(limit, 25)));
}

/**
 * Decide whether the top match is safe to auto-select.
 * A unique, clearly-ahead winner is required; near ties stay ambiguous so the
 * merchant is asked to choose instead of silently booking the wrong area.
 */
export function decideAddressMatch(
  ranked: RankedAddressCandidate[],
  options: { minScore?: number; minMargin?: number } = {},
): AddressMatchDecision {
  const minScore = options.minScore ?? 34;
  const minMargin = options.minMargin ?? 12;
  const best = ranked[0] || null;
  if (!best || best.score < minScore) {
    return { status: 'not_found', best: null, candidates: ranked, margin: 0 };
  }

  const second = ranked[1] || null;
  const margin = second ? Math.round((best.score - second.score) * 100) / 100 : best.score;
  const status: AddressResolutionStatus = !second || margin >= minMargin ? 'confident' : 'ambiguous';
  return { status, best, candidates: ranked, margin };
}

/** Nearest area to a verified geocoding coordinate (only areas with coordinates). */
export function findNearestArea(
  latitude: number,
  longitude: number,
  areas: AddressAreaRecord[],
  maxDistanceKm = 20,
): { area: AddressAreaRecord; distanceKm: number } | null {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

  let nearest: { area: AddressAreaRecord; distanceKm: number } | null = null;
  for (const area of areas) {
    if (area.isActive === false) continue;
    if (typeof area.latitude !== 'number' || typeof area.longitude !== 'number') continue;
    const distanceKm = haversineKm(latitude, longitude, area.latitude, area.longitude);
    if (!nearest || distanceKm < nearest.distanceKm) nearest = { area, distanceKm };
  }

  if (!nearest || nearest.distanceKm > maxDistanceKm) return null;
  return { area: nearest.area, distanceKm: Math.round(nearest.distanceKm * 100) / 100 };
}

/** Human-readable breadcrumb for the selected area, e.g. Dhaka > Mohakhali DOHS > Mohakhali DOHS. */
export function formatBreadcrumb(area: AddressAreaRecord): string {
  const parts = [
    area.division?.name,
    area.district?.name,
    area.thana?.name,
    area.name,
  ].filter(Boolean);
  // Collapse consecutive duplicates (Dhaka > Dhaka > ... is not useful).
  const unique: string[] = [];
  for (const part of parts) {
    if (unique[unique.length - 1] !== part) unique.push(String(part));
  }
  return unique.join(' > ');
}
