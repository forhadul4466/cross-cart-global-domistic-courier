import { config } from '@config/index.js';
import { Division, District, Zone, ServicePoint } from '@dbmodels/models/index.js';

// ============================================
// GEOCODING SERVICE (Nominatim)
// ============================================

export interface GeocodeResult {
  lat: number;
  lng: number;
  displayName: string;
  display_name: string;
  type: string;
  class: string;
  division?: string;
  district?: string;
  upazila?: string;
}

export interface ReverseGeocodeResult {
  address: string;
  division?: string;
  district?: string;
  upazila?: string;
  lat: number;
  lng: number;
}

export class GeocodingService {
  private baseUrl: string;
  private userAgent: string;
  private cacheTtl: number;

  constructor() {
    this.baseUrl = config.maps.nominatimUrl;
    this.userAgent = config.maps.userAgent;
    this.cacheTtl = config.maps.geocodeCacheTtlSeconds;
  }

  /**
   * Nominatim tags the Bangladeshi administrative level differently
   * depending on the result type/region: the zila is usually `state_district`
   * or `district`, sometimes only `county`. Accept all three, in that order
   * of preference; the division always comes from `state`.
   */
  private mapNominatimAddress(address: any): { division?: string; district?: string; upazila?: string } {
    return {
      division: address?.state,
      district: address?.state_district || address?.district || address?.county,
      upazila: address?.suburb || address?.town,
    };
  }

  /**
   * Geocode an address string to coordinates using Nominatim.
   */
  async geocode(query: string, limit: number = 5): Promise<GeocodeResult[]> {
    const cacheKey = `maps:geocode:${query}`;

    // Try Redis cache first (if available)
    try {
      const cached = await this.getCache(cacheKey);
      if (cached) return cached as GeocodeResult[];
    } catch {
      // Redis not available, continue without cache
    }

    const url = `${this.baseUrl}/search?q=${encodeURIComponent(query)}&format=json&limit=${limit}&addressdetails=1&accept-language=bn`;

    const response = await fetch(url, {
      headers: { 'User-Agent': this.userAgent },
    });

    if (!response.ok) {
      throw new Error(`Nominatim geocoding failed: ${response.status}`);
    }

    const data = (await response.json()) as any[];
    const results: GeocodeResult[] = data.map((item) => ({
      lat: parseFloat(item.lat),
      lng: parseFloat(item.lon),
      displayName: item.display_name,
      display_name: item.display_name,
      type: item.type,
      class: item.class,
      ...this.mapNominatimAddress(item.address),
    }));

    // Cache results
    try {
      await this.setCache(cacheKey, results, this.cacheTtl);
    } catch { /* cache failures are non-fatal */ }

    return results;
  }

  /**
   * Reverse geocode coordinates to an address using Nominatim.
   */
  async reverseGeocode(lat: number, lng: number): Promise<ReverseGeocodeResult> {
    const cacheKey = `maps:reverse:${lat.toFixed(4)}:${lng.toFixed(4)}`;

    try {
      const cached = await this.getCache(cacheKey);
      if (cached) return cached as ReverseGeocodeResult;
    } catch { /* cache failures are non-fatal */ }

    const url = `${this.baseUrl}/reverse?lat=${lat}&lon=${lng}&format=json&addressdetails=1&accept-language=bn`;

    const response = await fetch(url, {
      headers: { 'User-Agent': this.userAgent },
    });

    if (!response.ok) {
      throw new Error(`Nominatim reverse geocoding failed: ${response.status}`);
    }

    const data = (await response.json()) as any;
    const result: ReverseGeocodeResult = {
      address: data.display_name || '',
      lat,
      lng,
      ...this.mapNominatimAddress(data.address),
    };

    try {
      await this.setCache(cacheKey, result, this.cacheTtl);
    } catch { /* cache failures are non-fatal */ }

    return result;
  }

  /**
   * Find divisions/districts near coordinates.
   */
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

  private async getCache(key: string): Promise<any | null> {
    // Dynamic import to avoid hard dependency on Redis
    try {
      const { getRedis } = await import('@infra/cache/redis.js');
      const redis = getRedis();
      if (redis && redis.status === 'ready') {
        const data = await redis.get(key);
        return data ? JSON.parse(data) : null;
      }
    } catch { /* cache failures are non-fatal */ }
    return null;
  }

  private async setCache(key: string, value: any, ttl: number): Promise<void> {
    try {
      const { getRedis } = await import('@infra/cache/redis.js');
      const redis = getRedis();
      if (redis && redis.status === 'ready') {
        await redis.setex(key, ttl, JSON.stringify(value));
      }
    } catch { /* cache failures are non-fatal */ }
  }
}
