import { encrypt } from '@core/security/encryption.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@core/errors/index.js';
import { AuthUser } from '@core/types/index.js';
import { parsePagination } from '@core/utils/helpers.js';
import { normalizeStoreUrl } from './provider-http.js';
import { logger } from '@infra/logger/logger.js';
import { integrationsConfig } from '@config/integrations.js';
import {
  IIntegrationConnection,
  IntegrationConnection,
  IntegrationProvider,
  SyncLog,
} from '../models/integrations.models.js';
import {
  assertConnectionAccess,
  importOrders,
  markSyncOutcome,
} from './integration.service.js';
import * as shopifyAdapter from './shopify.service.js';
import * as wooAdapter from './woocommerce.service.js';
import type { ProviderOrder } from './provider-order.js';

/**
 * Connection lifecycle + sync orchestration.
 *
 * `runSync(connection)` is intentionally a standalone service method so a
 * future cron scheduler can call it directly without going through HTTP.
 */

type FetchFn = (
  connection: IIntegrationConnection,
  lookbackDays: number,
  maxOrders: number,
) => Promise<{ orders: ProviderOrder[]; fetchedAt: Date }>;

const adapters: Record<string, FetchFn> = {
  [IntegrationProvider.SHOPIFY]: shopifyAdapter.fetchOrders,
  [IntegrationProvider.WOOCOMMERCE]: wooAdapter.fetchOrders,
};

function requireActorMerchant(user: AuthUser): string {
  if (!user?.merchantId) throw new ForbiddenError('Only merchant accounts can manage store connections');
  return String(user.merchantId);
}

function describeAdaptersOrder(): string {
  return Object.values(IntegrationProvider).join(' | ');
}

/** Connect a new storefront (persists one connection per provider+store URL). */
async function connect(input: {
  provider: string;
  storeUrl: string;
  accessToken: string;
  consumerSecret?: string;
  webhookSecret?: string;
}, user: AuthUser): Promise<IIntegrationConnection> {
  const merchantId = requireActorMerchant(user);
  const providerValue = String(input.provider || '').toUpperCase();

  if (!(Object.values(IntegrationProvider) as string[]).includes(providerValue)) {
    throw new BadRequestError(`Unsupported provider. Allowed: ${describeAdaptersOrder()}`);
  }
  const provider = providerValue as IntegrationProvider;
  // Store URL is normalized to https://host (no path, no trailing slash).
  const storeUrl = normalizeStoreUrl(input.storeUrl);
  if (!storeUrl) throw new BadRequestError('storeUrl is required');
  if (!input.accessToken) throw new BadRequestError('accessToken is required');

  const existing = await IntegrationConnection.findOne({
    merchantId, provider, storeUrl,
  } as any).lean();
  if (existing) {
    throw new ConflictError('A connection for this store already exists. Delete it first to replace credentials.');
  }

  const created = await IntegrationConnection.create({
    merchantId,
    provider,
    storeUrl,
    accessTokenEnc: encrypt(input.accessToken),
    accessTokenHint: `••••${String(input.accessToken).slice(-4)}`,
    ...(input.consumerSecret ? { consumerSecretEnc: encrypt(input.consumerSecret) } : {}),
    ...(input.webhookSecret ? { webhookSecret: input.webhookSecret } : {}),
    meta: {},
    status: 'CONNECTED',
  });
  return (created as any).toObject();
}

/** Public "GET /integrations" — strictly merchant-scoped. */
async function listOwn(user: AuthUser): Promise<IIntegrationConnection[]> {
  const merchantId: string | undefined = user?.merchantId;
  if (!merchantId) return [];
  const rows = await IntegrationConnection.find({ merchantId }).sort({ createdAt: -1 }).lean();
  return rows as unknown as IIntegrationConnection[];
}

/** Admin listing (ADMIN + SUPER_ADMIN). */
async function listAll(query: Record<string, any>): Promise<{
  data: IIntegrationConnection[];
  meta: { total: number; page: number; limit: number; totalPages: number; hasNext: boolean; hasPrev: boolean };
}> {
  const { page, limit, skip } = parsePagination(query);
  const filter: Record<string, any> = {};
  if (query.provider) filter.provider = String(query.provider).toUpperCase();
  if (query.merchantId) filter.merchantId = query.merchantId;
  if (query.status) filter.status = String(query.status).toUpperCase();

  const [data, total] = await Promise.all([
    IntegrationConnection.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    IntegrationConnection.countDocuments(filter),
  ]);
  return {
    data: data as any[],
    meta: {
      total, page, limit,
      totalPages: Math.ceil(total / limit),
      hasNext: page * limit < total, hasPrev: page > 1,
    },
  };
}

/** Load a connection by id and enforce ownership before anything else. */
async function getByIdForUser(id: string, user: AuthUser): Promise<IIntegrationConnection> {
  const connection = await IntegrationConnection.findById(id).lean();
  if (!connection) throw new NotFoundError('Connection not found');
  assertConnectionAccess(connection as IIntegrationConnection, user);
  return connection as unknown as IIntegrationConnection;
}

/** Disconnect. Merchants may only delete their own connections. */
async function remove(id: string, user: AuthUser): Promise<void> {
  const connection = await getByIdForUser(id, user);
  await IntegrationConnection.deleteOne({ _id: connection._id });
  await SyncLog.deleteMany({ connectionId: connection._id });
}

/**
 * Run a sync cycle: fetch provider orders updated since the last successful
 * sync, import them as parcels (dedup via SyncLog), then update the connection
 * bookkeeping. Safe to call from a cron: it serializes per connection with an
 * in-memory lock so two triggers can't interleave.
 */
async function runSync(connection: IIntegrationConnection): Promise<{
  imported: number; skipped: number; failed: number; errors: string[]; ok: boolean; error?: string;
}> {
  const adapter = adapters[connection.provider];
  if (!adapter) throw new BadRequestError(`No sync adapter for provider ${connection.provider}`);

  acquired(connection); // in-memory per connection
  try {
    try {
      const { orders, fetchedAt } = await adapter(
        connection,
        integrationsConfig.import.defaultLookbackDays,
        integrationsConfig.import.maxOrdersPerSync,
      );
      const result = await importOrders(connection, orders);
      await markSyncOutcome(connection, { ok: true, finishedAt: fetchedAt });
      logger.info({
        connectionId: connection._id, provider: connection.provider,
        imported: result.imported, skipped: result.skipped, failed: result.failed,
      }, 'Integration sync complete');
      return { ...result, ok: true };
    } catch (error: any) {
      const message = connection.provider === 'SHOPIFY'
        ? shopifyAdapter.describeError(error)
        : wooAdapter.describeError(error);
      await markSyncOutcome(connection, { ok: false, message });
      logger.warn({ connectionId: connection._id, provider: connection.provider, err: message }, 'Integration sync failed');
      // Structured failure (never an opaque HTTP 500): the caller — manual
      // trigger or future cron — can surface the provider error message.
      return { imported: 0, skipped: 0, failed: 0, errors: [message], ok: false, error: message };
    }
  } finally {
    release(connection);
  }
}

// Simple in-memory re-entrancy guards (single-process; a distributed lock can
// be layered on the queue infra later).
const locks = new Set<string>();
function acquired(connection: IIntegrationConnection): void {
  const key = String((connection as any)._id);
  if (locks.has(key)) throw new ConflictError('A sync is already running for this connection');
  locks.add(key);
}
function release(connection: IIntegrationConnection): void {
  locks.delete(String((connection as any)._id));
}

/** Paginated sync log listing for a connection the actor may read. */
async function listSyncLogs(connection: IIntegrationConnection, query: Record<string, any>): Promise<{
  data: any[];
  meta: { total: number; page: number; limit: number; totalPages: number; hasNext: boolean; hasPrev: boolean };
}> {
  const { page, limit, skip } = parsePagination(query);
  const filter: Record<string, any> = { connectionId: connection._id };
  if (query.status) filter.status = String(query.status).toUpperCase();

  const [data, total] = await Promise.all([
    SyncLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
      .select('_id orderId parcelId parcelTrackingNumber status message createdAt').lean(),
    SyncLog.countDocuments(filter),
  ]);
  return {
    data,
    meta: {
      total, page, limit,
      totalPages: Math.ceil(total / limit),
      hasNext: page * limit < total, hasPrev: page > 1,
    },
  };
}

export const integrationConnectionService = {
  connect,
  listOwn,
  listAll,
  getByIdForUser,
  remove,
  runSync,
  listSyncLogs,
};
