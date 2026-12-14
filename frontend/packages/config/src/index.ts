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

  // Default to the live API so every panel works even when a stale build or a
  // missing env file bakes the fallback in. Set API_URL/SOCKET_URL/UPLOAD_URL
  // (VITE_*/NEXT_PUBLIC_*) to override for local development.
  apiUrl: envVar('API_URL', 'https://lccg-main.onrender.com/api/v1'),
  socketUrl: envVar('SOCKET_URL', 'https://lccg.onrender.com'),
  uploadUrl: envVar('UPLOAD_URL', 'https://lccg.onrender.com/uploads'),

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
