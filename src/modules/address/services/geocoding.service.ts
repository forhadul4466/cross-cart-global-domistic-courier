import { config } from '@config/index.js';

/**
 * Backend-only geocoding adapter.
 *
 * Geocoding is optional and intentionally isolated behind this interface. The
 * external provider only gives us coordinates for a free-text address; the
 * coordinates are then matched to *our* delivery areas by the address service.
 * A provider response is never trusted as a courier zone by itself.
 */

export interface GeocodeResult {
  latitude: number;
  longitude: number;
  label?: string;
  provider: string;
}

export interface GeocodingProvider {
  readonly name: string;
  readonly enabled: boolean;
  geocode(address: string): Promise<GeocodeResult | null>;
}

export class GeocodingError extends Error {
  constructor(
    message: string,
    readonly code: 'TIMEOUT' | 'PROVIDER_ERROR' | 'NOT_CONFIGURED' | 'INVALID_RESPONSE',
  ) {
    super(message);
    this.name = 'GeocodingError';
  }
}

class DisabledGeocodingProvider implements GeocodingProvider {
  readonly name = 'none';
  readonly enabled = false;
  async geocode(): Promise<GeocodeResult | null> {
    return null;
  }
}

function withTimeout<T>(task: (signal: AbortSignal) => Promise<T>, timeoutMs: number): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return task(controller.signal).finally(() => clearTimeout(timer));
}

async function readJson(response: Response): Promise<any> {
  if (!response.ok) {
    throw new GeocodingError(`Geocoding provider returned ${response.status}`, 'PROVIDER_ERROR');
  }
  try {
    return await response.json();
  } catch {
    throw new GeocodingError('Geocoding provider returned invalid JSON', 'INVALID_RESPONSE');
  }
}

class NominatimProvider implements GeocodingProvider {
  readonly name = 'nominatim';
  readonly enabled = true;

  async geocode(address: string): Promise<GeocodeResult | null> {
    const base = config.geocoding.endpoint || config.maps.nominatimUrl;
    const url = new URL('/search', base);
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('limit', '1');
    url.searchParams.set('countrycodes', config.geocoding.region);
    url.searchParams.set('q', address);
    if (config.maps.nominatimEmail) url.searchParams.set('email', config.maps.nominatimEmail);

    const payload = await withTimeout(async (signal) => {
      try {
        return await readJson(await fetch(url, {
          signal,
          headers: {
            'User-Agent': config.maps.userAgent,
            Accept: 'application/json',
          },
        }));
      } catch (error: any) {
        if (error?.name === 'AbortError') throw new GeocodingError('Geocoding request timed out', 'TIMEOUT');
        if (error instanceof GeocodingError) throw error;
        throw new GeocodingError('Geocoding provider request failed', 'PROVIDER_ERROR');
      }
    }, config.geocoding.timeoutMs);

    const first = Array.isArray(payload) ? payload[0] : null;
    const latitude = Number(first?.lat);
    const longitude = Number(first?.lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
    return {
      latitude,
      longitude,
      label: first?.display_name,
      provider: this.name,
    };
  }
}

class GoogleGeocodingProvider implements GeocodingProvider {
  readonly name = 'google';
  readonly enabled = true;

  async geocode(address: string): Promise<GeocodeResult | null> {
    if (!config.geocoding.apiKey) {
      throw new GeocodingError('GEOCODING_API_KEY is not configured', 'NOT_CONFIGURED');
    }
    const base = config.geocoding.endpoint || 'https://maps.googleapis.com/maps/api/geocode/json';
    const url = new URL(base);
    url.searchParams.set('address', address);
    url.searchParams.set('region', config.geocoding.region);
    url.searchParams.set('key', config.geocoding.apiKey);

    const payload = await withTimeout(async (signal) => {
      try {
        return await readJson(await fetch(url, { signal, headers: { Accept: 'application/json' } }));
      } catch (error: any) {
        if (error?.name === 'AbortError') throw new GeocodingError('Geocoding request timed out', 'TIMEOUT');
        if (error instanceof GeocodingError) throw error;
        throw new GeocodingError('Geocoding provider request failed', 'PROVIDER_ERROR');
      }
    }, config.geocoding.timeoutMs);

    if (payload?.status && payload.status !== 'OK' && payload.status !== 'ZERO_RESULTS') {
      throw new GeocodingError(`Geocoding provider error: ${payload.status}`, 'PROVIDER_ERROR');
    }
    const first = payload?.results?.[0];
    const latitude = Number(first?.geometry?.location?.lat);
    const longitude = Number(first?.geometry?.location?.lng);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
    return {
      latitude,
      longitude,
      label: first?.formatted_address,
      provider: this.name,
    };
  }
}

let providerOverride: GeocodingProvider | null = null;

/** Test/DI hook: pass null to restore the environment-configured provider. */
export function setGeocodingProvider(provider: GeocodingProvider | null): void {
  providerOverride = provider;
}

export function getGeocodingProvider(): GeocodingProvider {
  if (providerOverride) return providerOverride;
  switch (config.geocoding.provider) {
    case 'nominatim':
      return new NominatimProvider();
    case 'google':
      return new GoogleGeocodingProvider();
    default:
      return new DisabledGeocodingProvider();
  }
}
