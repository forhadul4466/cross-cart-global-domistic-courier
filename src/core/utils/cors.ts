import { config } from '@config/index.js';

type OriginCallback = (err: Error | null, allow?: boolean) => void;
type OriginResolver = (origin: string | undefined, callback: OriginCallback) => void;

/**
 * Production browser apps deployed on Vercel. These are kept in code as a
 * baseline so a missing/partial CORS_ORIGINS environment variable cannot break
 * a released portal. Additional origins can still be supplied through
 * CORS_ORIGINS (for custom domains, preview deployments, etc.).
 */
const DEFAULT_WEB_ORIGINS = [
  'https://ccl-customar.vercel.app',
  'https://ccl-tracking.vercel.app',
  'https://ccl-marketing.vercel.app',
  'https://ccl-admin-panel.vercel.app',
  'https://finance-panel-lake.vercel.app',
  'https://pickup-shop-panel.vercel.app',
  'https://locker-panel-nine.vercel.app',
  'https://support-panel-five.vercel.app',
  'https://operations-panel-three.vercel.app',
] as const;

function publicOrigin(): string | null {
  try {
    return new URL(config.publicBaseUrl).origin;
  } catch {
    return null;
  }
}

/**
 * Origins always allowed: the deployment's own frontend (PUBLIC_BASE_URL),
 * plus anything explicitly listed in CORS_ORIGINS.
 */
export function allowedCorsOrigins(): Set<string> {
  const origins = new Set<string>([
    ...DEFAULT_WEB_ORIGINS,
    ...config.cors.origins.map((origin) => origin.replace(/\/$/, '')),
  ]);
  const own = publicOrigin();
  if (own) origins.add(own.replace(/\/$/, ''));
  return origins;
}

/**
 * Origin resolver shared by @fastify/cors and Socket.IO:
 * - Development with no CORS_ORIGINS configured: reflect any origin (the ten
 *   frontend apps run on assorted localhost ports).
 * - Otherwise: allow only CORS_ORIGINS + the PUBLIC_BASE_URL origin.
 * - Non-browser clients (no Origin header) are always allowed.
 */
export function corsOriginPolicy(): boolean | OriginResolver {
  const explicit = new Set(config.cors.origins);
  const allowed = allowedCorsOrigins();

  const enforce = config.isProd || explicit.size > 0;
  if (!enforce) return true;

  return (origin, callback) => {
    if (!origin) {
      callback(null, true);
      return;
    }
    callback(null, allowed.has(origin.replace(/\/$/, '')));
  };
}
