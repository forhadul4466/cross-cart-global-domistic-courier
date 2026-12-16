import { AppError } from '@core/errors/index.js';
import { config } from '@config/index.js';

export function joinMapServiceUrl(baseUrl: string, path: string): string {
  const base = String(baseUrl || '').trim().replace(/\/+$/, '');
  const suffix = path.startsWith('/') ? path : `/${path}`;
  return `${base}${suffix}`;
}

interface FetchMapJsonOptions {
  service: string;
  timeoutMs?: number;
  headers?: Record<string, string>;
}

/**
 * Fetch JSON from a self-hosted map service with a hard timeout and consistent
 * AppError codes so routes never leak raw fetch/abort errors.
 */
export async function fetchMapJson(url: string, options: FetchMapJsonOptions): Promise<any> {
  const timeoutMs = Math.max(500, options.timeoutMs ?? config.maps.requestTimeoutMs);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': config.maps.userAgent,
        ...(config.maps.serviceKey ? { 'X-Map-Service-Key': config.maps.serviceKey } : {}),
        ...(options.headers ?? {}),
      },
    });
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new AppError(
        `${options.service} returned HTTP ${response.status}`,
        502,
        'MAP_UPSTREAM_ERROR',
        true,
        { upstreamStatus: [String(response.status)], ...(body ? { upstreamBody: [body.slice(0, 300)] } : {}) },
      );
    }
    try {
      return await response.json();
    } catch {
      throw new AppError(`${options.service} returned invalid JSON`, 502, 'MAP_INVALID_RESPONSE');
    }
  } catch (error: any) {
    if (error instanceof AppError) throw error;
    if (error?.name === 'AbortError' || error?.name === 'TimeoutError' || controller.signal.aborted) {
      throw new AppError(
        `${options.service} request timed out after ${timeoutMs}ms`,
        504,
        'MAP_TIMEOUT',
      );
    }
    throw new AppError(`${options.service} is unavailable`, 503, 'MAP_SERVICE_UNAVAILABLE');
  } finally {
    clearTimeout(timer);
  }
}
