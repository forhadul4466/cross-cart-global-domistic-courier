import { config } from '@config/index.js';
import { getRedis } from '@infra/cache/redis.js';
import { AddressLocation } from '@dbmodels/tracking.models.js';
import { fetchMapJson, joinMapServiceUrl } from './map-http.js';

// ============================================
// GEOCODING SERVICE (self-hosted Nominatim)
// ============================================

export interface GeocodeAddressComponents {
  country?: string;
  countryCode?: string;
  division?: string;
  district?: string;
  upazila?: string;
  thana?: string;
  union?: string;
  city?: string;
  town?: string;
  village?: string;
  road?: string;
  neighbourhood?: string;
  suburb?: string;
  postcode?: string;
  [key: string]: any;
}

export interface GeocodeResult {
  lat: number;
  lng: number;
  latitude: number;
  longitude: number;
  displayName: string;
  display_name: string;
  formattedAddress: string;
  placeId?: string;
  osmType?: string;
  osmId?: string;
  type: string;
  class: string;
  importance?: number;
  boundingbox?: string[];
  division?: string;
  district?: string;
  upazila?: string;
  postalCode?: string;
  country?: string;
  road?: string;
  addressComponents?: GeocodeAddressComponents;
}

export interface ReverseGeocodeResult {
  address: string;
  formattedAddress: string;
  displayName: string;
  division?: string;
  district?: string;
  upazila?: string;
  postalCode?: string;
  country?: string;
  road?: string;
  lat: number;
  lng: number;
  latitude: number;
  longitude: number;
  placeId?: string;
  addressComponents: GeocodeAddressComponents;
}

export interface SearchOptions {
  /** Optional bias point for nearby autocomplete ordering. */
  lat?: number;
  lng?: number;
  /** Explicit viewbox: west,north,east,south. */
  viewbox?: string;
  bounded?: boolean;
}

function parseAddress(address: Record<string, any> | undefined): GeocodeAddressComponents {
  const source = address ?? {};
  const district =
    source.state_district || source.district || source.county || source.city_district || undefined;
  const upazila =
    source.upazila || source.suburb || source.town || source.city_district || source.village || undefined;
  return {
    ...source,
    country: source.country,
    countryCode: source.country_code,
    division: source.state || source.region || undefined,
    district,
    upazila,
    thana: source.suburb || source.city_district || undefined,
    union: source.union || undefined,
    city: source.city || source.municipality || undefined,
    town: source.town || undefined,
    village: source.village || undefined,
    road: source.road || source.pedestrian || source.footway || undefined,
    neighbourhood: source.neighbourhood || undefined,
    suburb: source.suburb || undefined,
    postcode: source.postcode || undefined,
  };
}

function pickAddressComponents(item: any): {
  components: GeocodeAddressComponents;
  division?: string;
  district?: string;
  upazila?: string;
  postalCode?: string;
  country?: string;
  road?: string;
} {
  const components = parseAddress(item?.address);
  const postalCode = components.postcode || item?.postcode || undefined;
  const district = components.district || item?.county || item?.state_district || undefined;
  const upazila = components.upazila || item?.suburb || item?.town || undefined;
  return {
    components,
    division: components.division || item?.state || undefined,
    district,
    upazila,
    postalCode,
    country: components.country || item?.address?.country || 'Bangladesh',
    road: components.road || item?.road || undefined,
  };
}

export class GeocodingService {
  private baseUrl: string;
  private userAgent: string;
  private cacheTtl: number;
  private timeoutMs: number;

  constructor() {
    this.baseUrl = config.maps.nominatimUrl;
    this.userAgent = config.maps.userAgent;
    this.cacheTtl = config.maps.geocodeCacheTtlSeconds;
    this.timeoutMs = config.maps.requestTimeoutMs;
  }

  private async request(url: string, service: string): Promise<any> {
    return fetchMapJson(url, {
      service,
      timeoutMs: this.timeoutMs,
      headers: {
        'User-Agent': this.userAgent,
        'Accept-Language': 'en,bn',
      },
    });
  }

  private buildQueryParams(limit: number, options?: SearchOptions): URLSearchParams {
    const params = new URLSearchParams();
    params.set('format', 'jsonv2');
    params.set('addressdetails', '1');
    params.set('limit', String(Math.max(1, Math.min(20, limit))));
    params.set('countrycodes', config.maps.countryCode || 'bd');
    params.set('accept-language', 'en,bn');
    if (config.maps.nominatimEmail) params.set('email', config.maps.nominatimEmail);
    if (options?.viewbox) {
      params.set('viewbox', options.viewbox);
      params.set('bounded', options.bounded ? '1' : '0');
    } else if (Number.isFinite(options?.lat) && Number.isFinite(options?.lng)) {
      const lat = Number(options!.lat);
      const lng = Number(options!.lng);
      params.set('viewbox', `${lng - 0.5},${lat + 0.5},${lng + 0.5},${lat - 0.5}`);
      params.set('bounded', '0');
    }
    if (options?.lat === undefined && options?.lng === undefined) params.set('dedupe', '1');
    return params;
  }

  private async cacheGet<T>(key: string): Promise<T | null> {
    try {
      const redis = getRedis();
      if (redis.status === 'ready') {
        const raw = await redis.get(key);
        if (raw) return JSON.parse(raw) as T;
      }
    } catch {
      // Cache failures are non-fatal.
    }
    return null;
  }

  private async cacheSet(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    try {
      const redis = getRedis();
      if (redis.status === 'ready') {
        await redis.setex(key, ttlSeconds, JSON.stringify(value));
      }
    } catch {
      // Cache failures are non-fatal.
    }
  }

  private async persistAddressLocation(input: {
    formattedAddress: string;
    latitude: number;
    longitude: number;
    country?: string;
    division?: string;
    district?: string;
    upazila?: string;
    postalCode?: string;
    addressComponents?: GeocodeAddressComponents;
    providerPlaceId?: string;
  }): Promise<void> {
    try {
      await AddressLocation.findOneAndUpdate(
        { latitude: input.latitude, longitude: input.longitude },
        {
          $set: {
            formattedAddress: input.formattedAddress,
            latitude: input.latitude,
            longitude: input.longitude,
            location: { type: 'Point', coordinates: [input.longitude, input.latitude] },
            country: input.country || 'Bangladesh',
            division: input.division ?? null,
            district: input.district ?? null,
            upazila: input.upazila ?? null,
            postalCode: input.postalCode ?? null,
            addressComponents: input.addressComponents ?? {},
            provider: 'nominatim',
            providerPlaceId: input.providerPlaceId ?? null,
          },
        },
        { upsert: true, returnDocument: 'after' },
      ).catch(() => undefined);
    } catch {
      // Address cache write must never break geocoding responses.
    }
  }

  /**
   * Search a Bangladesh address using self-hosted Nominatim.
   * Returns [] for empty/queries without matches; throws AppError on upstream errors.
   */
  async searchPlaces(
    query: string,
    limit: number = 5,
    options?: SearchOptions,
  ): Promise<GeocodeResult[]> {
    const normalized = String(query ?? '').trim();
    if (!normalized) return [];
    const boundedLimit = Math.max(1, Math.min(20, Number(limit) || 5));
    const cacheKey = `maps:search:${config.maps.countryCode}:${boundedLimit}:${options?.lat ?? ''}:${options?.lng ?? ''}:${options?.viewbox ?? ''}:${normalized.toLowerCase()}`;

    const cached = await this.cacheGet<GeocodeResult[]>(cacheKey);
    if (cached) return cached;

    const params = this.buildQueryParams(boundedLimit, options);
    params.set('q', normalized);
    const url = `${joinMapServiceUrl(this.baseUrl, '/search')}?${params.toString()}`;
    const payload = await this.request(url, 'Nominatim search');

    if (payload?.error) return [];
    const rows = Array.isArray(payload) ? payload : [];
    const results: GeocodeResult[] = [];
    for (const item of rows) {
      const lat = Number(item?.lat);
      const lng = Number(item?.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      if (lat < -90 || lat > 90 || lng < -180 || lng > 180) continue;
      const parts = pickAddressComponents(item);
      const displayName = String(item?.display_name || item?.name || normalized);
      results.push({
        lat,
        lng,
        latitude: lat,
        longitude: lng,
        displayName,
        display_name: displayName,
        formattedAddress: displayName,
        placeId:
          item?.osm_type && item?.osm_id ? `${item.osm_type}:${item.osm_id}` : undefined,
        osmType: item?.osm_type,
        osmId: item?.osm_id !== undefined ? String(item.osm_id) : undefined,
        type: String(item?.type || ''),
        class: String(item?.class || item?.category || ''),
        importance: Number.isFinite(Number(item?.importance)) ? Number(item.importance) : undefined,
        boundingbox: Array.isArray(item?.boundingbox) ? item.boundingbox : undefined,
        division: parts.division,
        district: parts.district,
        upazila: parts.upazila,
        postalCode: parts.postalCode,
        country: parts.country,
        road: parts.road,
        addressComponents: parts.components,
      });
    }

    await this.cacheSet(cacheKey, results, this.cacheTtl);
    if (results[0]) {
      const top = results[0];
      await this.persistAddressLocation({
        formattedAddress: top.formattedAddress,
        latitude: Math.round(top.lat * 1e6) / 1e6,
        longitude: Math.round(top.lng * 1e6) / 1e6,
        country: top.country,
        division: top.division,
        district: top.district,
        upazila: top.upazila,
        postalCode: top.postalCode,
        addressComponents: top.addressComponents,
        providerPlaceId: top.placeId,
      });
    }
    return results;
  }

  /** Backwards-compatible alias used by existing mobile/web clients. */
  async geocode(query: string, limit: number = 5, options?: SearchOptions): Promise<GeocodeResult[]> {
    return this.searchPlaces(query, limit, options);
  }

  /** Reverse geocode coordinates into a structured Bangladesh address. */
  async reverseGeocode(lat: number, lng: number): Promise<ReverseGeocodeResult> {
    const latitude = Number(lat);
    const longitude = Number(lng);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      throw new Error('Invalid coordinates');
    }
    const cacheKey = `maps:reverse:${latitude.toFixed(4)}:${longitude.toFixed(4)}`;
    const cached = await this.cacheGet<ReverseGeocodeResult>(cacheKey);
    if (cached) return cached;

    const params = new URLSearchParams({
      format: 'jsonv2',
      lat: String(latitude),
      lon: String(longitude),
      addressdetails: '1',
      zoom: '18',
      'accept-language': 'en,bn',
    });
    if (config.maps.nominatimEmail) params.set('email', config.maps.nominatimEmail);
    const url = `${joinMapServiceUrl(this.baseUrl, '/reverse')}?${params.toString()}`;
    const data = await this.request(url, 'Nominatim reverse');

    if (data?.error) {
      return {
        address: '',
        formattedAddress: '',
        displayName: '',
        lat: latitude,
        lng: longitude,
        latitude,
        longitude,
        addressComponents: {},
      };
    }
    const parts = pickAddressComponents(data);
    const displayName = String(data?.display_name || data?.name || '');
    const result: ReverseGeocodeResult = {
      address: displayName,
      formattedAddress: displayName,
      displayName,
      lat: latitude,
      lng: longitude,
      latitude,
      longitude,
      division: parts.division,
      district: parts.district,
      upazila: parts.upazila,
      postalCode: parts.postalCode,
      country: parts.country,
      road: parts.road,
      placeId: data?.osm_type && data?.osm_id ? `${data.osm_type}:${data.osm_id}` : undefined,
      addressComponents: parts.components,
    };

    await this.cacheSet(cacheKey, result, this.cacheTtl);
    const roundedLat = Math.round(latitude * 1e6) / 1e6;
    const roundedLng = Math.round(longitude * 1e6) / 1e6;
    await this.persistAddressLocation({
      formattedAddress: displayName || `${roundedLat}, ${roundedLng}`,
      latitude: roundedLat,
      longitude: roundedLng,
      country: parts.country,
      division: parts.division,
      district: parts.district,
      upazila: parts.upazila,
      postalCode: parts.postalCode,
      addressComponents: parts.components,
      providerPlaceId: result.placeId,
    });
    return result;
  }

  async findNearbyDivision(lat: number, lng: number): Promise<{
    division: string;
    district: string;
    upazila?: string;
  }> {
    const result = await this.reverseGeocode(lat, lng);
    return {
      division: result.division || '',
      district: result.district || '',
      upazila: result.upazila,
    };
  }
}
