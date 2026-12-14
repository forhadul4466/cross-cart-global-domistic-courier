import { describe, expect, it } from 'vitest';
import { config } from '../../../src/config/index';
import { allowedCorsOrigins, corsOriginPolicy } from '../../../src/core/utils/cors';

describe('CORS origin policy', () => {
  it('always allows the released Vercel portals', () => {
    const origins = allowedCorsOrigins();
    expect(origins.has('https://ccl-customar.vercel.app')).toBe(true);
    expect(origins.has('https://ccl-tracking.vercel.app')).toBe(true);
    expect(origins.has('https://ccl-marketing.vercel.app')).toBe(true);
    expect(origins.has('https://ccl-admin-panel.vercel.app')).toBe(true);
    expect(origins.has('https://finance-panel-lake.vercel.app')).toBe(true);
    expect(origins.has('https://pickup-shop-panel.vercel.app')).toBe(true);
    expect(origins.has('https://locker-panel-nine.vercel.app')).toBe(true);
    expect(origins.has('https://support-panel-five.vercel.app')).toBe(true);
    expect(origins.has('https://operations-panel-three.vercel.app')).toBe(true);
  });

  it('allows listed Vercel origins in production and rejects unknown origins', () => {
    const previous = config.isProd;
    (config as any).isProd = true;
    try {
      const policy = corsOriginPolicy() as (
        origin: string | undefined,
        callback: (error: Error | null, allow?: boolean) => void,
      ) => void;
      const check = (origin: string) => {
        let allowed = false;
        policy(origin, (_error, value) => {
          allowed = Boolean(value);
        });
        return allowed;
      };
      expect(check('https://ccl-customar.vercel.app')).toBe(true);
      expect(check('https://ccl-admin-panel.vercel.app/')).toBe(true);
      expect(check('https://not-a-crosscart-app.vercel.app')).toBe(false);
    } finally {
      (config as any).isProd = previous;
    }
  });
});
