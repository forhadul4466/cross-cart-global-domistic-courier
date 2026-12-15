/**
 * Live production entry points.
 *
 * All browser/API traffic goes through the Render load balancer. WebSocket
 * upgrades and uploaded files are pinned to one backing service because the
 * gateway proxies HTTP requests across the fleet and uploads live on local
 * disk on each backend.
 */
const LIVE_GATEWAY_ORIGIN = 'https://cross-cart-local-load-balancer.onrender.com';
const LIVE_DIRECT_ORIGIN = 'https://cross-cart-global-domistic-courier-j9zn.onrender.com';
const RETIRED_LCCG_HOSTS = new Set([
  'lccg.onrender.com',
  'lccg-1.onrender.com',
  'lccg-2.onrender.com',
  'lccg-3.onrender.com',
  'lccg-4.onrender.com',
  'lccg-5.onrender.com',
  'lccg-main.onrender.com',
]);

function migrateRetiredHost(value: string, targetOrigin: string): string {
  try {
    const parsed = new URL(value);
    if (!RETIRED_LCCG_HOSTS.has(parsed.hostname.toLowerCase())) return value;
    return `${targetOrigin}${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return value;
  }
}

const envVar = (key: string, fallback: string): string => {
  if (typeof process !== 'undefined' && process.env?.['NEXT_PUBLIC_' + key]) {
    return process.env['NEXT_PUBLIC_' + key] as string;
  }
  try {
    const v = (import.meta as Record<string, any>).env?.['VITE_' + key];
    if (typeof v === 'string') return v;
  } catch {}
  return fallback;
};

export const config = {
  appName: 'Cross Cart Bangladesh',
  companyName: 'Cross Cart Bangladesh Ltd.',
  supportEmail: 'support@crosscart.com.bd',
  supportPhone: '09612-123456',

  // Default to the live load-balanced API so every panel works even when a
  // stale build or a missing env file bakes the fallback in. Older builds may
  // still inject a retired lccg*.onrender.com env value; migrate it to the
  // live gateway so the bundle never calls a dead host. Set API_URL/SOCKET_URL/
  // UPLOAD_URL (VITE_*/NEXT_PUBLIC_*) to override for local development.
  apiUrl: migrateRetiredHost(
    envVar('API_URL', `${LIVE_GATEWAY_ORIGIN}/api/v1`),
    LIVE_GATEWAY_ORIGIN
  ),
  socketUrl: migrateRetiredHost(
    envVar('SOCKET_URL', LIVE_DIRECT_ORIGIN),
    LIVE_DIRECT_ORIGIN
  ),
  uploadUrl: migrateRetiredHost(
    envVar('UPLOAD_URL', `${LIVE_DIRECT_ORIGIN}/uploads`),
    LIVE_DIRECT_ORIGIN
  ),

  trackingBaseUrl: envVar('TRACKING_BASE_URL', 'https://track.crosscart.com.bd'),
  merchantPortalUrl: envVar('MERCHANT_PORTAL_URL', 'https://merchant.crosscart.com.bd'),
  customerPortalUrl: envVar('CUSTOMER_PORTAL_URL', 'https://customer.crosscart.com.bd'),
  lockerPanelUrl: envVar('LOCKER_PANEL_URL', 'https://locker.crosscart.com.bd'),

  pagination: {
    defaultPageSize: 20,
    pageSizeOptions: [10, 20, 50, 100],
  },

  map: {
    defaultCenter: { lat: 23.8103, lng: 90.4125 }, // Dhaka
    defaultZoom: 12,
  },

  upload: {
    maxFileSize: 10 * 1024 * 1024,
    allowedImageTypes: ['image/jpeg', 'image/png', 'image/webp'],
    allowedDocumentTypes: ['application/pdf', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/csv'],
  },

  featureFlags: {
    lockerEnabled: true,
    whatsappEnabled: false,
    bulkImportEnabled: true,
    realtimeTracking: true,
    advancedAnalytics: true,
  },

  districts: [
    'Dhaka', 'Gazipur', 'Narayanganj', 'Chittagong', 'Comilla',
    'Khulna', 'Rajshahi', 'Sylhet', 'Barisal', 'Rangpur',
    'Mymensingh', 'Bogra', 'Jessore', 'Cox\'s Bazar', 'Tangail',
  ],

  deliveryCharges: {
    insideDhaka: 60,
    outsideDhaka: 100,
    codFeePercent: 1,
  },
} as const;

export type AppConfig = typeof config;
