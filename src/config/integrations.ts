/**
 * Configuration for third-party integrations (order import + courier partners).
 *
 * All credentials are OPTIONAL: when a provider is not configured its adapter
 * throws a clear "not configured" error instead of ever sending malformed
 * requests. Nothing here is hard-coded into the main `config` object in
 * `index.ts` so this file stays an additive, conflict-free addition for the
 * integrations module only.
 */

function optional(name: string, fallback = ''): string {
  return process.env[name] || fallback;
}

export const integrationsConfig = {
  /** Shopify REST Admin API version used for the orders.json endpoint. */
  shopify: {
    apiVersion: process.env.SHOPIFY_API_VERSION || '2024-07',
  },

  /** Order-import tunables. */
  import: {
    /** First sync window when a connection has never been synced. */
    defaultLookbackDays: parseInt(process.env.IMPORT_LOOKBACK_DAYS || '30', 10),
    /** Hard cap per sync run so a first import cannot explode. */
    maxOrdersPerSync: parseInt(process.env.IMPORT_MAX_ORDERS_PER_SYNC || '100', 10),
    /** Per-request timeout for provider HTTP calls (ms). */
    requestTimeoutMs: parseInt(process.env.INTEGRATION_TIMEOUT_MS || '15000', 10),
  },

  couriers: {
    pathao: {
      clientId: optional('PATHAO_CLIENT_ID'),
      clientSecret: optional('PATHAO_CLIENT_SECRET'),
      username: optional('PATHAO_USERNAME'),
      password: optional('PATHAO_PASSWORD'),
      baseUrl: optional('PATHAO_BASE_URL', 'https://api.pathao.pub/v1/serverside'),
      /**
       * Pathao server-side API requires a pre-approved store id value that
       * Pathao assigns to the platform account (numeric, kept as a string).
       */
      storeId: optional('PATHAO_STORE_ID'),
      /**
       * Pathao numeric item/service type codes are-provider-specific rubrics;
       * defaults follow the widely used "parcel (2) / regular delivery (48)"
       * values and can be overridden without a code change.
       * TODO: confirm the current matrix on the merchant portal.
       */
      itemType: optional('PATHAO_ITEM_TYPE', '2'),
      serviceType: optional('PATHAO_SERVICE_TYPE', '48'),
    },
    steadfast: {
      apiKey: optional('STEADFAST_API_KEY'),
      apiSecret: optional('STEADFAST_API_SECRET'),
      baseUrl: optional('STEADFAST_BASE_URL', 'https://backoffice.steadfast.com.bd/api'),
    },
    redx: {
      apiToken: optional('REDX_API_TOKEN'),
      baseUrl: optional('REDX_BASE_URL', 'https://api.redx.com.bd/v2.0_business'),
    },
  },
} as const;

export type IntegrationsConfig = typeof integrationsConfig;
