import 'dotenv/config';

/**
 * Central configuration.
 * Secrets are NEVER hard-coded: production must provide them via environment
 * variables; development falls back to clearly-marked `dev-*` placeholders.
 */
function required(name: string, devFallback: string): string {
  const value = process.env[name];
  if (value) return value;
  if ((process.env.NODE_ENV || 'development') === 'production') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return devFallback;
}

function optional(name: string, fallback = ''): string {
  return process.env[name] || fallback;
}

const isProd = process.env.NODE_ENV === 'production';

/**
 * Upstash exposes REST credentials (URL + token). The application talks to
 * Redis over TCP (ioredis + BullMQ), so derive the TLS/TCP connection string
 * from them: `rediss://default:<token>@<endpoint>:6379`.
 * Returns '' when the credentials are missing/invalid so the normal
 * REDIS_URL fallback (and optional-Redis degradation) still applies.
 */
function upstashTcpUrl(): string {
  const restUrl = process.env.UPSTASH_REDIS_REST_URL;
  const restToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!restUrl || !restToken) return '';
  try {
    const host = new URL(restUrl).hostname;
    if (!host) return '';
    return `rediss://default:${encodeURIComponent(restToken)}@${host}:6379`;
  } catch {
    return '';
  }
}

export const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isDev: (process.env.NODE_ENV || 'development') === 'development',
  isProd,
  port: parseInt(process.env.PORT || '4000', 10),
  host: process.env.HOST || '0.0.0.0',

  database: {
    // Spec-standard name MONGODB_URI, legacy name DATABASE_URL.
    // No default: the special value "memory" must be opted into explicitly
    // (dev/tests). A missing URL now fails with a clear error instead of
    // silently attempting the in-memory fallback in a deployed environment.
    url: optional('MONGODB_URI', optional('DATABASE_URL', '')),
  },

  redis: {
    // Redis is OPTIONAL. When unreachable the app degrades gracefully:
    // caching is skipped and queued jobs are processed inline.
    // When UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN are set, the
    // Upstash TLS/TCP endpoint is derived from them and takes precedence.
    url: upstashTcpUrl() || optional('REDIS_URL', 'redis://127.0.0.1:6379'),
    host: optional('REDIS_HOST', '127.0.0.1'),
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    password: optional('REDIS_PASSWORD', ''),
  },

  jwt: {
    accessSecret: required('JWT_ACCESS_SECRET', 'dev-access-secret-change-me-0123456789'),
    refreshSecret: required('JWT_REFRESH_SECRET', 'dev-refresh-secret-change-me-0123456789'),
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  },

  otp: {
    length: parseInt(process.env.OTP_LENGTH || '6', 10),
    expirySeconds: parseInt(process.env.OTP_EXPIRY_SECONDS || '300', 10),
    maxAttempts: parseInt(process.env.OTP_MAX_ATTEMPTS || '5', 10),
  },

  awb: {
    prefix: process.env.AWB_PREFIX || 'CC',
    sequenceLength: parseInt(process.env.AWB_SEQUENCE_LENGTH || '6', 10),
    startingSequence: parseInt(process.env.AWB_STARTING_SEQUENCE || '1', 10),
  },

  rateLimit: {
    max: parseInt(process.env.RATE_LIMIT_MAX || '300', 10),
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '60000', 10),
    apiMax: parseInt(process.env.API_RATE_LIMIT_MAX || '60', 10),
    apiWindowMs: parseInt(process.env.API_RATE_LIMIT_WINDOW_MS || '60000', 10),
  },

  upload: {
    maxFileSize: parseInt(process.env.MAX_FILE_SIZE || '26214400', 10),
    path: process.env.UPLOAD_PATH || './uploads',
    /** Public API origin for LOCAL upload links. Only the origin is used (a /api/v1 suffix is ignored). */
    publicApiUrl: optional('PUBLIC_API_URL'),
  },

  cloudinary: {
    cloudName: optional('CLOUDINARY_CLOUD_NAME'),
    apiKey: optional('CLOUDINARY_API_KEY'),
    apiSecret: optional('CLOUDINARY_API_SECRET'),
  },

  sms: {
    provider: process.env.SMS_PROVIDER || 'console',
    apiKey: optional('SMS_API_KEY'),
    apiSecret: optional('SMS_API_SECRET'),
    senderId: optional('SMS_SENDER_ID'),
    apiUrl: optional('SMS_API_URL'),
  },

  whatsapp: {
    provider: process.env.WHATSAPP_PROVIDER || 'console',
    apiUrl: optional('WHATSAPP_API_URL', 'https://graph.facebook.com/v19.0'),
    phoneNumberId: optional('WHATSAPP_PHONE_NUMBER_ID'),
    accessToken: optional('WHATSAPP_ACCESS_TOKEN'),
  },

  push: {
    provider: process.env.PUSH_PROVIDER || 'console',
    vapidPublicKey: optional('VAPID_PUBLIC_KEY'),
    vapidPrivateKey: optional('VAPID_PRIVATE_KEY'),
    /** Legacy FCM server key (deprecated by Google; kept as a fallback). */
    serverKey: optional('FCM_SERVER_KEY'),
    /** FCM HTTP v1 service-account credentials (preferred). */
    projectId: optional('FCM_PROJECT_ID'),
    clientEmail: optional('FCM_CLIENT_EMAIL'),
    privateKey: optional('FCM_PRIVATE_KEY'),
  },

  smtp: {
    host: optional('SMTP_HOST'),
    port: parseInt(process.env.SMTP_PORT || '587', 10),
    user: optional('SMTP_USER'),
    pass: optional('SMTP_PASS'),
    from: process.env.EMAIL_FROM || 'Cross Cart Bangladesh <noreply@crosscart.local>',
  },

  encryption: {
    key: required('ENCRYPTION_KEY', 'dev-encryption-key-32-chars-long!!'),
  },

  /**
   * Map configuration is provider-independent (spec §33/§35/§36).
   * Defaults are free OpenStreetMap stack endpoints; swap via env for a
   * self-hosted tile server / Nominatim / OSRM deployment.
   */
  maps: {
    tileUrl: process.env.MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    /**
     * MapLibre style JSON for the self-hosted TileServer GL (Map VPS).
     * Empty string means "not configured"; clients gracefully fall back to
     * the backend /maps/config response or a coordinate list.
     */
    styleUrl: process.env.MAP_STYLE_URL || '',
    styleDarkUrl: process.env.MAP_STYLE_DARK_URL || '',
    tileAttribution:
      process.env.MAP_TILE_ATTRIBUTION || '&copy; OpenStreetMap contributors',
    /** New names take precedence; legacy OSRM_URL / NOMINATIM_URL still work. */
    osrmUrl:
      process.env.MAP_OSRM_URL || process.env.OSRM_URL || 'https://router.project-osrm.org',
    nominatimUrl:
      process.env.MAP_NOMINATIM_URL ||
      process.env.NOMINATIM_URL ||
      'https://nominatim.openstreetmap.org',
    nominatimEmail: optional('NOMINATIM_EMAIL'),
    userAgent: process.env.MAP_USER_AGENT || 'CrossCartBD/1.0 (courier platform)',
    geocodeCacheTtlSeconds: parseInt(process.env.GEOCODE_CACHE_TTL || '86400', 10),
    requestTimeoutMs: parseInt(process.env.MAP_REQUEST_TIMEOUT || '8000', 10),
    countryCode: (process.env.MAP_COUNTRY_CODE || 'bd').toLowerCase(),
    /** Optional shared secret validated by the Map VPS Nginx proxy. */
    serviceKey: optional('MAP_SERVICE_KEY'),
  },

  /**
   * Rider live GPS tracking. Intervals/thresholds are shared with the mobile
   * app through GET /api/v1/maps/config so battery/accuracy policy stays
   * centrally configurable.
   */
  tracking: {
    updateIntervalMs: parseInt(
      process.env.RIDER_LOCATION_UPDATE_INTERVAL ||
        process.env.GPS_ACTIVE_INTERVAL_MS ||
        '15000',
      10,
    ),
    distanceThresholdM: parseInt(
      process.env.RIDER_LOCATION_DISTANCE_THRESHOLD || '10',
      10,
    ),
    retentionDays: Math.max(
      1,
      parseInt(process.env.RIDER_LOCATION_RETENTION_DAYS || '30', 10),
    ),
    archiveEnabled:
      (process.env.RIDER_LOCATION_ARCHIVE_ENABLED || 'true').toLowerCase() !== 'false',
    staleAfterSeconds: Math.max(
      15,
      parseInt(process.env.RIDER_LOCATION_STALE_AFTER_SECONDS || '120', 10),
    ),
    minWriteIntervalMs: Math.max(
      0,
      parseInt(process.env.RIDER_LOCATION_MIN_WRITE_INTERVAL_MS || '1000', 10),
    ),
    maxAccuracyMeters: Math.max(
      5,
      parseInt(process.env.RIDER_LOCATION_MAX_ACCURACY_METERS || '150', 10),
    ),
  },

  /**
   * Optional geocoding adapter. Disabled by default (`none`) so address
   * resolution never depends on a paid third-party service. Supported:
   * `nominatim` (free, no key, requires a sensible User-Agent) and `google`
   * (GEOCODING_API_KEY). Keys stay on the backend only.
   */
  geocoding: {
    provider: (process.env.GEOCODING_PROVIDER || 'none').toLowerCase(),
    apiKey: optional('GEOCODING_API_KEY'),
    endpoint: optional('GEOCODING_ENDPOINT'),
    timeoutMs: parseInt(process.env.GEOCODING_TIMEOUT_MS || '2500', 10),
    region: process.env.GEOCODING_REGION || 'bd',
  },

  gps: {
    activeIntervalMs: parseInt(process.env.GPS_ACTIVE_INTERVAL_MS || '20000', 10),
    idleIntervalMs: parseInt(process.env.GPS_IDLE_INTERVAL_MS || '180000', 10),
    batchLimit: parseInt(process.env.GPS_BATCH_LIMIT || '500', 10),
  },

  sla: {
    maxDeliveryAttempts: parseInt(process.env.MAX_DELIVERY_ATTEMPTS || '3', 10),
    volumetricDivisor: parseInt(process.env.VOLUMETRIC_DIVISOR || '5000', 10),
  },

  webhook: {
    timeoutMs: parseInt(process.env.WEBHOOK_TIMEOUT_MS || '5000', 10),
    maxRetries: parseInt(process.env.WEBHOOK_MAX_RETRIES || '3', 10),
  },

  payment: {
    // HMAC-SHA256 secret for inbound payment-gateway webhooks. Gateways must
    // send the hex digest of HMAC(rawBody, secret) in the `x-signature` header.
    // Empty = webhooks are refused (no gateway is live yet).
    webhookSecret: optional('PAYMENT_WEBHOOK_SECRET'),
    // Dev-only: re-enables execute / execute-own. Real payments are manual.
    sandbox: process.env.PAYMENT_SANDBOX === 'true',
    allowSandboxInProd: process.env.ALLOW_SANDBOX_PAYMENTS_IN_PROD === 'true',
  },

  manualPayment: {
    bkashNumber: optional('MANUAL_PAYMENT_BKASH_NUMBER'),
    bkashName: optional('MANUAL_PAYMENT_BKASH_NAME'),
    nagadNumber: optional('MANUAL_PAYMENT_NAGAD_NUMBER'),
    nagadName: optional('MANUAL_PAYMENT_NAGAD_NAME'),
    bankName: optional('MANUAL_PAYMENT_BANK_NAME'),
    bankAccountName: optional('MANUAL_PAYMENT_BANK_ACCOUNT_NAME'),
    bankAccountNo: optional('MANUAL_PAYMENT_BANK_ACCOUNT_NO'),
    bankBranch: optional('MANUAL_PAYMENT_BANK_BRANCH'),
    note: optional('MANUAL_PAYMENT_NOTE'),
  },

  appConfig: {
    minVersion: optional('APP_MIN_VERSION', '1.0.0'),
    latestVersion: optional('APP_LATEST_VERSION'),
    forceUpdate: process.env.APP_FORCE_UPDATE === 'true',
    maintenance: process.env.APP_MAINTENANCE === 'true',
    maintenanceMessage: optional('APP_MAINTENANCE_MESSAGE'),
    supportPhone: optional('SUPPORT_PHONE'),
    supportEmail: optional('SUPPORT_EMAIL'),
  },

  locker: {
    // While true, locker fees/COD are recorded but never block drop-off or
    // pickup. Set LOCKER_PAYMENT_DUMMY=false to enforce the sandbox/real
    // payment state before a locker action.
    paymentDummyMode: process.env.LOCKER_PAYMENT_DUMMY !== 'false',
    // Sandbox payment link (dev only): the public page can be completed without
    // proof or approval. Off by default; the hosted page takes manual proof.
    paymentSandbox: process.env.LOCKER_PAYMENT_SANDBOX === 'true',
    // Optional override for the hosted payment page. Empty = PUBLIC_BASE_URL +
    // /locker-pay.
    paymentLinkBaseUrl: optional('LOCKER_PAYMENT_LINK_BASE_URL'),
  },

  cors: {
    // Explicit browser-origin allowlist, comma-separated (e.g.
    // "https://app.example.com,https://admin.example.com"). The origin of
    // PUBLIC_BASE_URL is always allowed. In development, when this is empty,
    // any origin is reflected so the local frontend apps keep working.
    origins: optional('CORS_ORIGINS')
      .split(',')
      .map((origin: string) => origin.trim().replace(/\/$/, ''))
      .filter(Boolean),
  },

  publicBaseUrl: process.env.PUBLIC_BASE_URL || 'http://localhost:3000',

  api: {
    versions: ['v1', 'v2'],
    defaultVersion: process.env.API_DEFAULT_VERSION || 'v1',
    prefix: process.env.API_PREFIX || '/api',
  },

  monitoring: {
    sentryDsn: optional('SENTRY_DSN'),
    apmServerUrl: optional('APM_SERVER_URL'),
    // Optional bearer token for /metrics. When set, scrapers must send
    // `Authorization: Bearer <token>` (or `X-Metrics-Token`).
    metricsToken: optional('METRICS_TOKEN'),
  },

  features: {
    lockerEnabled: process.env.FEATURE_LOCKER_ENABLED === 'true',
    whatsappEnabled: process.env.FEATURE_WHATSAPP_ENABLED === 'true',
    bulkImportEnabled: process.env.FEATURE_BULK_IMPORT_ENABLED !== 'false',
  },

  /**
   * Mobile client bootstrap values. `GET /app/config` returns these defaults
   * and lets operations override them through public SystemConfig keys
   * (minAppVersion, latestAppVersion, forceUpdate, maintenanceMode, ...).
   */
  mobile: {
    minVersion: process.env.MOBILE_MIN_VERSION || '1.0.0',
    latestVersion: process.env.MOBILE_LATEST_VERSION || '1.0.0',
    supportPhone: process.env.SUPPORT_PHONE || '09612-123456',
    supportEmail: process.env.SUPPORT_EMAIL || 'support@crosscart.com.bd',
  },
} as const;

if (config.nodeEnv === 'production' && config.payment.sandbox && !config.payment.allowSandboxInProd) {
  throw new Error(
    'PAYMENT_SANDBOX=true is not allowed when NODE_ENV=production. Unset PAYMENT_SANDBOX, or set ALLOW_SANDBOX_PAYMENTS_IN_PROD=true for a controlled demo.',
  );
}

export type Config = typeof config;
