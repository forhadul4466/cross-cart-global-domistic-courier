/**
 * Integration mode resolver. Pure: the result depends only on the env object it
 * is given, so it can run per request and be unit-tested without a database.
 *
 * Modes: LIVE (credentials present), SANDBOX (captured/mocked, always labelled),
 * LOCAL (uploads on disk), PUBLIC (keyless public map servers), MANUAL (payments,
 * never auto-live), DISABLED (sentry without a DSN). The table is documented in
 * docs/INTEGRATIONS.md; keep the two in sync.
 *
 * Providers read `config` once at boot, so env changes take effect after a
 * restart. This resolver reads `process.env` at call time, so the status
 * endpoint always reflects the env the process was started with.
 */

export const INTEGRATION_MODES = ['LIVE', 'SANDBOX', 'LOCAL', 'PUBLIC', 'MANUAL', 'DISABLED'] as const;
export type IntegrationMode = (typeof INTEGRATION_MODES)[number];

export const INTEGRATION_KEYS = [
  'sms',
  'email',
  'whatsapp',
  'push',
  'storage',
  'courier_pathao',
  'courier_steadfast',
  'courier_redx',
  'geocoding',
  'payments',
  'sentry',
] as const;
export type IntegrationKey = (typeof INTEGRATION_KEYS)[number];

export type IntegrationEnv = Readonly<Record<string, string | undefined>>;

export interface IntegrationReport {
  key: IntegrationKey;
  label: string;
  category: string;
  mode: IntegrationMode;
  /** True when the LIVE switch is complete (for payments: at least one manual payment method). */
  configured: boolean;
  requiredEnv: string[];
  missingEnv: string[];
  notes: string;
}

export type SmsRoute = 'twilio' | 'http' | 'sandbox';

interface Evaluation {
  configured: boolean;
  requiredEnv: string[];
  missingEnv: string[];
}

const TWILIO_ENV = ['SMS_API_KEY', 'SMS_API_SECRET', 'SMS_SENDER_ID'];
const HTTP_SMS_ENV = ['SMS_API_URL', 'SMS_API_KEY'];
const HTTP_SMS_REQUIRED = ['SMS_PROVIDER=http', ...HTTP_SMS_ENV];
const SMTP_ENV = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'];
const WHATSAPP_ENV = ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID'];
const FCM_V1_ENV = ['FCM_PROJECT_ID', 'FCM_CLIENT_EMAIL', 'FCM_PRIVATE_KEY'];
const CLOUDINARY_ENV = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'];
const PATHAO_ENV = ['PATHAO_CLIENT_ID', 'PATHAO_CLIENT_SECRET', 'PATHAO_USERNAME', 'PATHAO_PASSWORD', 'PATHAO_STORE_ID'];
const STEADFAST_ENV = ['STEADFAST_API_KEY', 'STEADFAST_API_SECRET'];
const REDX_ENV = ['REDX_API_TOKEN'];
const MANUAL_PAYMENT_NUMBERS = [
  'MANUAL_PAYMENT_BKASH_NUMBER',
  'MANUAL_PAYMENT_NAGAD_NUMBER',
  'MANUAL_PAYMENT_BANK_ACCOUNT_NO',
];

export const SANDBOX_OUTBOX_DEFAULT_RETENTION_DAYS = 14;
const SANDBOX_OUTBOX_MAX_RETENTION_DAYS = 3650;

function isSet(env: IntegrationEnv, name: string): boolean {
  return (env[name] ?? '').trim() !== '';
}

function equalsIgnoreCase(env: IntegrationEnv, name: string, expected: string): boolean {
  return (env[name] ?? '').trim().toLowerCase() === expected;
}

function allOf(env: IntegrationEnv, names: readonly string[]): Evaluation {
  const missingEnv = names.filter((name) => !isSet(env, name));
  return { configured: missingEnv.length === 0, requiredEnv: [...names], missingEnv };
}

function evaluateSms(env: IntegrationEnv): Evaluation {
  const twilio = allOf(env, TWILIO_ENV);
  if (twilio.configured) return twilio;
  const gateway = allOf(env, HTTP_SMS_ENV);
  if (equalsIgnoreCase(env, 'SMS_PROVIDER', 'http')) {
    if (gateway.configured) return { configured: true, requiredEnv: [...HTTP_SMS_REQUIRED], missingEnv: [] };
    return { configured: false, requiredEnv: [...HTTP_SMS_REQUIRED], missingEnv: gateway.missingEnv };
  }
  return twilio;
}

function evaluatePush(env: IntegrationEnv): Evaluation {
  const v1 = allOf(env, FCM_V1_ENV);
  if (v1.configured || isSet(env, 'FCM_SERVER_KEY')) {
    return { configured: true, requiredEnv: v1.requiredEnv, missingEnv: [] };
  }
  return v1;
}

function evaluateGeocoding(env: IntegrationEnv): Evaluation {
  const requiredEnv = ['GEOCODING_PROVIDER=google', 'GEOCODING_API_KEY'];
  const missingEnv: string[] = [];
  if (!equalsIgnoreCase(env, 'GEOCODING_PROVIDER', 'google')) missingEnv.push('GEOCODING_PROVIDER=google');
  if (!isSet(env, 'GEOCODING_API_KEY')) missingEnv.push('GEOCODING_API_KEY');
  return { configured: missingEnv.length === 0, requiredEnv, missingEnv };
}

function evaluatePayments(env: IntegrationEnv): Evaluation {
  const configured = MANUAL_PAYMENT_NUMBERS.some((name) => isSet(env, name));
  return {
    configured,
    requiredEnv: [...MANUAL_PAYMENT_NUMBERS],
    missingEnv: configured ? [] : [...MANUAL_PAYMENT_NUMBERS],
  };
}

interface Definition {
  label: string;
  category: string;
  /** Mode when the LIVE switch is complete. */
  live: IntegrationMode;
  /** Mode otherwise. */
  fallback: IntegrationMode;
  evaluate: (env: IntegrationEnv) => Evaluation;
  notes: string;
}

const DEFINITIONS: Record<IntegrationKey, Definition> = {
  sms: {
    label: 'SMS',
    category: 'messaging',
    live: 'LIVE',
    fallback: 'SANDBOX',
    evaluate: evaluateSms,
    notes:
      'Twilio when SMS_API_KEY, SMS_API_SECRET and SMS_SENDER_ID are set, or an HTTP gateway when SMS_PROVIDER=http with SMS_API_URL and SMS_API_KEY. Otherwise each SMS is stored in the sandbox outbox.',
  },
  email: {
    label: 'Email',
    category: 'messaging',
    live: 'LIVE',
    fallback: 'SANDBOX',
    evaluate: (env) => allOf(env, SMTP_ENV),
    notes: 'SMTP via Nodemailer when SMTP_HOST, SMTP_USER and SMTP_PASS are set. Otherwise emails are stored in the sandbox outbox.',
  },
  whatsapp: {
    label: 'WhatsApp',
    category: 'messaging',
    live: 'LIVE',
    fallback: 'SANDBOX',
    evaluate: (env) => allOf(env, WHATSAPP_ENV),
    notes: 'Meta WhatsApp Cloud API. Otherwise messages are stored in the sandbox outbox.',
  },
  push: {
    label: 'Push (FCM)',
    category: 'messaging',
    live: 'LIVE',
    fallback: 'SANDBOX',
    evaluate: evaluatePush,
    notes:
      'FCM HTTP v1 when FCM_PROJECT_ID, FCM_CLIENT_EMAIL and FCM_PRIVATE_KEY are set, or the legacy FCM_SERVER_KEY. In-app notifications work regardless.',
  },
  storage: {
    label: 'File uploads',
    category: 'storage',
    live: 'LIVE',
    fallback: 'LOCAL',
    evaluate: (env) => allOf(env, CLOUDINARY_ENV),
    notes:
      'Cloudinary when all three CLOUDINARY_* values are set. Otherwise files are written to UPLOAD_PATH and served at /uploads/:file.',
  },
  courier_pathao: {
    label: 'Pathao',
    category: 'courier',
    live: 'LIVE',
    fallback: 'SANDBOX',
    evaluate: (env) => allOf(env, PATHAO_ENV),
    notes: 'Pathao merchant API. Without credentials, bookings return mock SBX- consignments with simulated events.',
  },
  courier_steadfast: {
    label: 'Steadfast',
    category: 'courier',
    live: 'LIVE',
    fallback: 'SANDBOX',
    evaluate: (env) => allOf(env, STEADFAST_ENV),
    notes: 'Steadfast API. Without credentials, bookings return mock SBX- consignments with simulated events.',
  },
  courier_redx: {
    label: 'RedX',
    category: 'courier',
    live: 'LIVE',
    fallback: 'SANDBOX',
    evaluate: (env) => allOf(env, REDX_ENV),
    notes: 'RedX business API. Without credentials, bookings return mock SBX- consignments with simulated events.',
  },
  geocoding: {
    label: 'Maps / geocoding',
    category: 'maps',
    live: 'LIVE',
    fallback: 'PUBLIC',
    evaluate: evaluateGeocoding,
    notes:
      'Keyless public servers (OpenStreetMap tiles, OSRM routing, Nominatim search) need no key. Set GEOCODING_PROVIDER=google and GEOCODING_API_KEY for keyed geocoding.',
  },
  payments: {
    label: 'Payments',
    category: 'payments',
    live: 'MANUAL',
    fallback: 'MANUAL',
    evaluate: evaluatePayments,
    notes:
      'Manual only: payers send money outside the system and submit a transaction id. Finance approves. Nothing is credited automatically. Set at least one MANUAL_PAYMENT_* account number.',
  },
  sentry: {
    label: 'Error tracking',
    category: 'monitoring',
    live: 'LIVE',
    fallback: 'DISABLED',
    evaluate: (env) => allOf(env, ['SENTRY_DSN']),
    notes: 'Error tracking is enabled only when SENTRY_DSN is set.',
  },
};

export function resolveIntegrationReport(key: IntegrationKey, env: IntegrationEnv = process.env): IntegrationReport {
  const definition = DEFINITIONS[key];
  const evaluation = definition.evaluate(env);
  return {
    key,
    label: definition.label,
    category: definition.category,
    mode: evaluation.configured ? definition.live : definition.fallback,
    configured: evaluation.configured,
    requiredEnv: evaluation.requiredEnv,
    missingEnv: evaluation.missingEnv,
    notes: definition.notes,
  };
}

export function resolveIntegrationMode(key: IntegrationKey, env: IntegrationEnv = process.env): IntegrationMode {
  return resolveIntegrationReport(key, env).mode;
}

export function resolveIntegrationReports(env: IntegrationEnv = process.env): IntegrationReport[] {
  return INTEGRATION_KEYS.map((key) => resolveIntegrationReport(key, env));
}

/**
 * Which SMS adapter handles a send. Mirrors the sms evaluation above: any route
 * other than `sandbox` is LIVE. An explicit SMS_PROVIDER=http wins when its
 * gateway settings are complete; otherwise Twilio is used when its keys are set.
 */
export function resolveSmsRoute(env: IntegrationEnv = process.env): SmsRoute {
  if (equalsIgnoreCase(env, 'SMS_PROVIDER', 'http') && allOf(env, HTTP_SMS_ENV).configured) return 'http';
  if (allOf(env, TWILIO_ENV).configured) return 'twilio';
  return 'sandbox';
}

/** SANDBOX_OUTBOX_RETENTION_DAYS: whole days, minimum 1. Invalid values fall back to the default. */
export function resolveSandboxRetentionDays(env: IntegrationEnv = process.env): number {
  const raw = (env.SANDBOX_OUTBOX_RETENTION_DAYS ?? '').trim();
  const days = Number(raw);
  if (raw === '' || !Number.isInteger(days) || days < 1) return SANDBOX_OUTBOX_DEFAULT_RETENTION_DAYS;
  return Math.min(days, SANDBOX_OUTBOX_MAX_RETENTION_DAYS);
}
