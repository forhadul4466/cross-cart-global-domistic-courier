/**
 * Unit tests for the integration mode resolver. Every row of the mode table in
 * docs/INTEGRATIONS.md is checked with its LIVE env present and absent.
 */

import {
  INTEGRATION_KEYS,
  resolveIntegrationMode,
  resolveIntegrationReport,
  resolveIntegrationReports,
  resolveSandboxRetentionDays,
  resolveSmsRoute,
  type IntegrationEnv,
  type IntegrationKey,
  type IntegrationMode,
} from '../../../src/core/infrastructure/sandbox/integration-mode';

const SMS_TWILIO: IntegrationEnv = {
  SMS_API_KEY: 'AC_test_sid',
  SMS_API_SECRET: 'test_auth_token',
  SMS_SENDER_ID: '+8801700000000',
};
const SMS_HTTP: IntegrationEnv = {
  SMS_PROVIDER: 'http',
  SMS_API_URL: 'https://gateway.example.test/send',
  SMS_API_KEY: 'gateway-key',
};
const SMTP: IntegrationEnv = { SMTP_HOST: 'smtp.example.test', SMTP_USER: 'mailer', SMTP_PASS: 'pass' };
const WHATSAPP: IntegrationEnv = { WHATSAPP_ACCESS_TOKEN: 'token', WHATSAPP_PHONE_NUMBER_ID: '1234567890' };
const FCM_V1: IntegrationEnv = {
  FCM_PROJECT_ID: 'demo-project',
  FCM_CLIENT_EMAIL: 'svc@demo-project.iam.gserviceaccount.com',
  FCM_PRIVATE_KEY: 'key',
};
const CLOUDINARY: IntegrationEnv = {
  CLOUDINARY_CLOUD_NAME: 'demo',
  CLOUDINARY_API_KEY: 'key',
  CLOUDINARY_API_SECRET: 'secret',
};
const PATHAO: IntegrationEnv = {
  PATHAO_CLIENT_ID: 'client',
  PATHAO_CLIENT_SECRET: 'secret',
  PATHAO_USERNAME: 'user',
  PATHAO_PASSWORD: 'pass',
  PATHAO_STORE_ID: '42',
};
const STEADFAST: IntegrationEnv = { STEADFAST_API_KEY: 'key', STEADFAST_API_SECRET: 'secret' };
const REDX: IntegrationEnv = { REDX_API_TOKEN: 'token' };
const GOOGLE_GEOCODING: IntegrationEnv = { GEOCODING_PROVIDER: 'google', GEOCODING_API_KEY: 'key' };
const MANUAL_PAYMENTS: IntegrationEnv = { MANUAL_PAYMENT_BKASH_NUMBER: '01700000000' };
const SENTRY: IntegrationEnv = { SENTRY_DSN: 'https://public@sentry.example.test/1' };

const ALL_PRESENT: IntegrationEnv = {
  ...SMS_TWILIO,
  ...SMTP,
  ...WHATSAPP,
  ...FCM_V1,
  ...CLOUDINARY,
  ...PATHAO,
  ...STEADFAST,
  ...REDX,
  ...GOOGLE_GEOCODING,
  ...MANUAL_PAYMENTS,
  ...SENTRY,
};

/** Table rows: [key, mode when LIVE env is present, env that completes LIVE, mode when absent]. */
const TABLE: Array<[IntegrationKey, IntegrationMode, IntegrationEnv, IntegrationMode]> = [
  ['sms', 'LIVE', SMS_TWILIO, 'SANDBOX'],
  ['sms', 'LIVE', SMS_HTTP, 'SANDBOX'],
  ['email', 'LIVE', SMTP, 'SANDBOX'],
  ['whatsapp', 'LIVE', WHATSAPP, 'SANDBOX'],
  ['push', 'LIVE', FCM_V1, 'SANDBOX'],
  ['storage', 'LIVE', CLOUDINARY, 'LOCAL'],
  ['courier_pathao', 'LIVE', PATHAO, 'SANDBOX'],
  ['courier_steadfast', 'LIVE', STEADFAST, 'SANDBOX'],
  ['courier_redx', 'LIVE', REDX, 'SANDBOX'],
  ['geocoding', 'LIVE', GOOGLE_GEOCODING, 'PUBLIC'],
  ['payments', 'MANUAL', MANUAL_PAYMENTS, 'MANUAL'],
  ['sentry', 'LIVE', SENTRY, 'DISABLED'],
];

describe('integration mode table: env present vs absent', () => {
  it.each(TABLE)('%s is %s when its LIVE env is present', (key, liveMode, presentEnv) => {
    expect(resolveIntegrationMode(key, presentEnv)).toBe(liveMode);
    const report = resolveIntegrationReport(key, presentEnv);
    expect(report.configured).toBe(true);
    expect(report.missingEnv).toEqual([]);
  });

  it.each(TABLE)('%s falls back when its LIVE env is absent', (key, _liveMode, _presentEnv, fallbackMode) => {
    expect(resolveIntegrationMode(key, {})).toBe(fallbackMode);
    const report = resolveIntegrationReport(key, {});
    expect(report.configured).toBe(false);
    expect(report.missingEnv.length).toBeGreaterThan(0);
  });

  it('keeps payments MANUAL even with every credential present', () => {
    expect(resolveIntegrationMode('payments', ALL_PRESENT)).toBe('MANUAL');
    expect(resolveIntegrationMode('payments', {})).toBe('MANUAL');
  });
});

describe('sms', () => {
  it('uses Twilio when SMS_API_KEY, SMS_API_SECRET and SMS_SENDER_ID are set', () => {
    expect(resolveIntegrationMode('sms', SMS_TWILIO)).toBe('LIVE');
    expect(resolveSmsRoute(SMS_TWILIO)).toBe('twilio');
  });

  it('reports the missing sender id when Twilio is otherwise complete', () => {
    const env = { SMS_API_KEY: 'AC', SMS_API_SECRET: 'token' };
    expect(resolveIntegrationMode('sms', env)).toBe('SANDBOX');
    expect(resolveIntegrationReport('sms', env).missingEnv).toEqual(['SMS_SENDER_ID']);
    expect(resolveSmsRoute(env)).toBe('sandbox');
  });

  it('uses the HTTP gateway only when SMS_PROVIDER=http is set', () => {
    expect(resolveIntegrationMode('sms', SMS_HTTP)).toBe('LIVE');
    expect(resolveSmsRoute(SMS_HTTP)).toBe('http');

    const withoutSelector = { SMS_API_URL: SMS_HTTP.SMS_API_URL, SMS_API_KEY: SMS_HTTP.SMS_API_KEY };
    expect(resolveIntegrationMode('sms', withoutSelector)).toBe('SANDBOX');
    expect(resolveSmsRoute(withoutSelector)).toBe('sandbox');
  });

  it('lists the HTTP gateway requirements when SMS_PROVIDER=http is incomplete', () => {
    const env = { SMS_PROVIDER: 'http', SMS_API_KEY: 'gateway-key' };
    const report = resolveIntegrationReport('sms', env);
    expect(report.mode).toBe('SANDBOX');
    expect(report.requiredEnv).toEqual(['SMS_PROVIDER=http', 'SMS_API_URL', 'SMS_API_KEY']);
    expect(report.missingEnv).toEqual(['SMS_API_URL']);
  });

  it('treats legacy SMS_PROVIDER=console as SANDBOX', () => {
    expect(resolveIntegrationMode('sms', { SMS_PROVIDER: 'console' })).toBe('SANDBOX');
    expect(resolveSmsRoute({ SMS_PROVIDER: 'console' })).toBe('sandbox');
  });

  it('prefers the explicitly selected HTTP gateway when both paths are complete', () => {
    const env = { ...SMS_TWILIO, ...SMS_HTTP };
    expect(resolveSmsRoute(env)).toBe('http');
    expect(resolveIntegrationMode('sms', env)).toBe('LIVE');
  });

  it('treats whitespace-only values as absent', () => {
    expect(resolveIntegrationMode('sms', { ...SMS_TWILIO, SMS_API_SECRET: '   ' })).toBe('SANDBOX');
  });
});

describe('push and storage details', () => {
  it('accepts the legacy FCM_SERVER_KEY as LIVE', () => {
    expect(resolveIntegrationMode('push', { FCM_SERVER_KEY: 'legacy' })).toBe('LIVE');
  });

  it('does not treat a VAPID public key as an FCM credential', () => {
    expect(resolveIntegrationMode('push', { VAPID_PUBLIC_KEY: 'BPublicKey' })).toBe('SANDBOX');
  });

  it('lists the FCM v1 variables as missing when the service account is incomplete', () => {
    const report = resolveIntegrationReport('push', { FCM_PROJECT_ID: 'demo', FCM_CLIENT_EMAIL: 'svc@demo' });
    expect(report.mode).toBe('SANDBOX');
    expect(report.missingEnv).toEqual(['FCM_PRIVATE_KEY']);
  });

  it('keeps storage LOCAL when only some Cloudinary variables are set', () => {
    const report = resolveIntegrationReport('storage', { CLOUDINARY_CLOUD_NAME: 'demo' });
    expect(report.mode).toBe('LOCAL');
    expect(report.missingEnv).toEqual(['CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']);
  });
});

describe('geocoding', () => {
  it('stays PUBLIC for keyless providers even when a key is set', () => {
    expect(resolveIntegrationMode('geocoding', { GEOCODING_PROVIDER: 'nominatim', GEOCODING_API_KEY: 'k' })).toBe(
      'PUBLIC',
    );
  });

  it('stays PUBLIC when Google is selected without a key', () => {
    const report = resolveIntegrationReport('geocoding', { GEOCODING_PROVIDER: 'google' });
    expect(report.mode).toBe('PUBLIC');
    expect(report.missingEnv).toEqual(['GEOCODING_API_KEY']);
  });

  it('is PUBLIC by default (GEOCODING_PROVIDER=none)', () => {
    expect(resolveIntegrationMode('geocoding', { GEOCODING_PROVIDER: 'none' })).toBe('PUBLIC');
  });
});

describe('payments', () => {
  it('is configured when any manual payment account number is set', () => {
    expect(resolveIntegrationReport('payments', { MANUAL_PAYMENT_NAGAD_NUMBER: '01800000000' }).configured).toBe(true);
    expect(resolveIntegrationReport('payments', { MANUAL_PAYMENT_BANK_ACCOUNT_NO: '123' }).configured).toBe(true);
  });

  it('lists every account number as missing when none is set', () => {
    expect(resolveIntegrationReport('payments', {}).missingEnv).toEqual([
      'MANUAL_PAYMENT_BKASH_NUMBER',
      'MANUAL_PAYMENT_NAGAD_NUMBER',
      'MANUAL_PAYMENT_BANK_ACCOUNT_NO',
    ]);
  });
});

describe('resolveIntegrationReports', () => {
  it('returns every key once, in table order, with the response fields', () => {
    const reports = resolveIntegrationReports(ALL_PRESENT);
    expect(reports.map((report) => report.key)).toEqual([...INTEGRATION_KEYS]);
    expect(new Set(reports.map((report) => report.key)).size).toBe(INTEGRATION_KEYS.length);
    for (const report of reports) {
      expect(report.label.length).toBeGreaterThan(0);
      expect(report.category.length).toBeGreaterThan(0);
      expect(report.notes.length).toBeGreaterThan(0);
      expect(Array.isArray(report.requiredEnv)).toBe(true);
      expect(Array.isArray(report.missingEnv)).toBe(true);
    }
  });

  it('marks every key LIVE-ready when all credentials are present', () => {
    const modes = Object.fromEntries(resolveIntegrationReports(ALL_PRESENT).map((r) => [r.key, r.mode]));
    expect(modes).toEqual({
      sms: 'LIVE',
      email: 'LIVE',
      whatsapp: 'LIVE',
      push: 'LIVE',
      storage: 'LIVE',
      courier_pathao: 'LIVE',
      courier_steadfast: 'LIVE',
      courier_redx: 'LIVE',
      geocoding: 'LIVE',
      payments: 'MANUAL',
      sentry: 'LIVE',
    });
  });

  it('reads process.env at call time when no env is passed', () => {
    const saved = process.env.SENTRY_DSN;
    try {
      delete process.env.SENTRY_DSN;
      expect(resolveIntegrationMode('sentry')).toBe('DISABLED');
      process.env.SENTRY_DSN = 'https://public@sentry.example.test/1';
      expect(resolveIntegrationMode('sentry')).toBe('LIVE');
    } finally {
      if (saved === undefined) delete process.env.SENTRY_DSN;
      else process.env.SENTRY_DSN = saved;
    }
  });
});

describe('resolveSandboxRetentionDays', () => {
  it('defaults to 14 days', () => {
    expect(resolveSandboxRetentionDays({})).toBe(14);
  });

  it('accepts whole days', () => {
    expect(resolveSandboxRetentionDays({ SANDBOX_OUTBOX_RETENTION_DAYS: '7' })).toBe(7);
    expect(resolveSandboxRetentionDays({ SANDBOX_OUTBOX_RETENTION_DAYS: ' 30 ' })).toBe(30);
  });

  it('falls back to 14 for invalid values', () => {
    for (const value of ['', 'abc', '0', '-3', '1.5']) {
      expect(resolveSandboxRetentionDays({ SANDBOX_OUTBOX_RETENTION_DAYS: value })).toBe(14);
    }
  });
});
