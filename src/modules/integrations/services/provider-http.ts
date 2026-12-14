/**
 * Shared HTTP + formatting helpers for provider/adapter calls (Node >=20
 * global fetch, AbortController timeout — same pattern as the geocoding
 * services elsewhere in the repo).
 */

export class ProviderHttpError extends Error {
  public readonly status: number;
  public readonly body: string;

  constructor(message: string, status: number, body: string) {
    super(message);
    this.status = status;
    this.body = body;
    Object.setPrototypeOf(this, ProviderHttpError.prototype);
  }
}

export async function providerFetch(
  url: string,
  init: {
    method?: string;
    headers?: Record<string, string>;
    body?: any;
    timeoutMs?: number;
    /** When the body is sent as JSON, set true and it will be stringified. */
    json?: boolean;
  },
): Promise<any> {
  const timeoutMs = init.timeoutMs || 15000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetch(url, {
      method: init.method || 'GET',
      headers: init.headers,
      signal: controller.signal,
      body: init.body === undefined
        ? undefined
        : (init.json ? JSON.stringify(init.body) : init.body),
    });
  } catch (error: any) {
    clearTimeout(timer);
    if (error?.name === 'AbortError') {
      throw new ProviderHttpError('Provider request timed out', 504, '');
    }
    throw new ProviderHttpError(`Provider request failed: ${error?.message || 'network error'}`, 502, '');
  }

  const text = await response.text().catch(() => '');
  clearTimeout(timer);
if (!response.ok) {
  throw new ProviderHttpError(
    `Provider returned ${response.status}`,
    response.status,
    text.slice(0, 2000),
  );
}
let payload: any = null;
try {
  payload = text ? JSON.parse(text) : null;
} catch {
  payload = text;
}
return payload;
}

/**
 * Same as providerFetch but also returns selected response headers (needed for
 * Shopify RFC-5988 Link-header cursor pagination).
 */
export async function providerFetchWithHeaders(
  url: string,
  init: Parameters<typeof providerFetch>[1],
): Promise<{ json: any; headers: Map<string, string> }> {
  const timeoutMs = init?.timeoutMs || 15000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetch(url, {
      method: init?.method || 'GET',
      headers: init?.headers,
      signal: controller.signal,
      body: init?.body === undefined
        ? undefined
        : (init?.json ? JSON.stringify(init.body) : init.body),
    });
  } catch (error: any) {
    clearTimeout(timer);
    if (error?.name === 'AbortError') {
      throw new ProviderHttpError('Provider request timed out', 504, '');
    }
    throw new ProviderHttpError(`Provider request failed: ${error?.message || 'network error'}`, 502, '');
  }
  const text = await response.text().catch(() => '');
  clearTimeout(timer);
  if (!response.ok) {
    throw new ProviderHttpError(
      `Provider returned ${response.status}`,
      response.status,
      text.slice(0, 2000),
    );
  }
  let payload: any = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }
  const headers = new Map<string, string>();
  response.headers.forEach((value, key) => headers.set(key.toLowerCase(), value));
  return { json: payload, headers };
}

export function normalizeStoreUrl(input: string): string {
  let value = String(input || '').trim().replace(/\/+$/, '');
  if (!value) return '';
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  return value;
}

/** Safe "coerce to finite number or fallback" helper for provider fields. */
export function toNumber(value: any, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function joinLines(...parts: Array<string | undefined | null>): string {
  return parts.filter((p) => String(p || '').trim()).join(', ').trim();
}
