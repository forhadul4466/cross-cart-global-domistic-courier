import { Merchant } from '@dbmodels/models/index.js';
import { BadRequestError, ForbiddenError } from '@core/errors/index.js';
import { AuthUser, UserRole } from '@core/types/index.js';
import { normalizeBdPhone, sanitizePhone } from '@core/utils/helpers.js';
import { ParcelService } from '@modules/parcel/services/parcel.service.js';
import { logger } from '@infra/logger/logger.js';
import { joinLines, toNumber } from './provider-http.js';
import {
  IIntegrationConnection,
  IntegrationConnection,
  IntegrationStatus,
  SyncLog,
  SyncLogStatus,
} from '../models/integrations.models.js';
import type { ProviderOrder } from './provider-order.js';

/**
 * Shared order import pipeline (used by both the Shopify and WooCommerce
 * adapters):
 *
 *   provider orders → per-order dedupe (SyncLog unique index) → real
 *   ParcelService.create (pricing, address resolution, tracking, outbox) →
 *   SyncLog records + connection status bookkeeping.
 */

const parcelService = new ParcelService();

/**
 * The parcel service requires an authenticated actor. Imports act as the
 * merchant itself — based on their merchantId, they pass the exact same
 * "verified + active" checks as if the merchant clicked through the UI.
 */
export function importActor(connection: IIntegrationConnection): AuthUser {
  return {
    id: connection.merchantId,
    role: UserRole.MERCHANT,
    merchantId: connection.merchantId,
    permissions: [],
  };
}

/**
 * Sender identity: the merchant profile, unless the connection carries a
 * default store id (connection.meta.defaultStoreId) that should send parcels.
 */
async function resolveSender(connection: IIntegrationConnection, data: any): Promise<void> {
  const merchant = await Merchant.findById(connection.merchantId).lean();
  if (!merchant) throw new BadRequestError('Merchant for this connection no longer exists');
  data.senderName = data.senderName || merchant.companyName || merchant.tradeName;
  data.senderPhone = data.senderPhone || merchant.phone;
  data.senderAddress = data.senderAddress || joinLines(merchant.address, merchant.city, merchant.district);
  const defaultStoreId = connection.meta?.defaultStoreId;
  if (defaultStoreId) data.storeId = defaultStoreId;
}

/** Collect as much of a phone number as we can; BD-normalized when possible. */
function mapPhone(raw: string | undefined | null): string {
  const value = String(raw || '').trim();
  if (!value) return '';
  const local = sanitizePhone(value);
  if (/^01[3-9]\d{8}$/.test(local)) return local;
  return normalizeBdPhone(value);
}

function buildParcelPayload(connection: IIntegrationConnection, order: ProviderOrder): any {
  const recipientAddress = joinLines(
    order.customer.address1,
    order.customer.address2,
    order.customer.city,
    order.customer.postalCode,
  ) || 'N/A';

  return {
    // merchantId is set explicitly (the actor is constructed for it anyway).
    merchantId: connection.merchantId,
    merchantOrderId: order.orderNumber || order.externalId,
    recipientName: order.customer.name || 'Unknown',
    recipientPhone: mapPhone(order.customer.phone),
    recipientAddress,
    recipientCity: order.customer.city || order.customer.province || undefined,
    recipientDistrict: order.customer.city || order.customer.province || undefined,
    recipientPostalCode: order.customer.postalCode || undefined,
    weight: toNumber(order.weightKg, 0),
    contents: order.items.length
      ? order.items.map((i) => `${i.quantity}x ${i.title}`).join(', ').slice(0, 500)
      : 'Storefront order',
    declaredValue: toNumber((order.raw as any)?.total_price ?? (order.raw as any)?.total, 0),
    codAmount: toNumber(order.codAmount, 0),
    deliveryNote: order.note || `Imported from ${connection.provider} order ${order.orderNumber}`,
    status: undefined, // ParcelService sets its own lifecycle status.
  };
}

/** Import a batch of provider orders; per-order failures never abort the batch. */
export async function importOrders(
  connection: IIntegrationConnection,
  orders: ProviderOrder[],
): Promise<{ imported: number; skipped: number; failed: number; errors: string[] }> {
  const actor = importActor(connection);
  const result = { imported: 0, skipped: 0, failed: 0, errors: [] as string[] };

  for (const order of orders) {
    try {
      // Dedupe: the SyncLog unique index (connectionId, orderId) is the
      // transactional gate — a duplicate insert means "already processed".
      const existing = await SyncLog.findOne({ connectionId: connection._id, orderId: order.externalId }).lean();
      if (existing && existing.status !== SyncLogStatus.FAILED) {
        result.skipped += 1;
        continue;
      }
      if (existing) {
        // A previously FAILED order is retried on later syncs.
        await SyncLog.deleteOne({ _id: existing._id });
      }

      if (!mapPhone(order.customer.phone)) {
        await SyncLog.create({
          connectionId: connection._id,
          merchantId: connection.merchantId,
          provider: connection.provider,
          orderId: order.externalId,
          status: SyncLogStatus.FAILED,
          message: 'Order has no usable recipient phone number',
        });
        result.failed += 1;
        result.errors.push(`${order.orderNumber}: no recipient phone`);
        continue;
      }

      const data = buildParcelPayload(connection, order);
      await resolveSender(connection, data);
      const parcel = await parcelService.create(data, actor);

      await SyncLog.create({
        connectionId: connection._id,
        merchantId: connection.merchantId,
        provider: connection.provider,
        orderId: order.externalId,
        parcelId: String((parcel as any).id || (parcel as any)._id || ''),
        parcelTrackingNumber: (parcel as any).trackingNumber,
        status: SyncLogStatus.IMPORTED,
        message: `Imported order ${order.orderNumber}`,
      });
      result.imported += 1;
    } catch (error: any) {
      // Duplicate key on the unique index = raced with another sync run.
      if (error?.code === 11000) {
        result.skipped += 1;
        continue;
      }
      result.failed += 1;
      const message = `${error?.message || 'unknown error'}`;
      result.errors.push(`${order.orderNumber}: ${message}`);
      await SyncLog.create({
        connectionId: connection._id,
        merchantId: connection.merchantId,
        provider: connection.provider,
        orderId: order.externalId,
        status: SyncLogStatus.FAILED,
        message: message.slice(0, 500),
      }).catch(() => undefined);
      logger.warn({
        connectionId: connection._id, provider: connection.provider,
        orderId: order.externalId, err: message,
      }, 'Order import failed');
    }
  }

  // Per-order failures do not abort the batch — the caller reports counts.
  return result;
}

/** Update a connection after a sync attempt (status/lastSyncAt/lastError). */
export async function markSyncOutcome(
  connection: IIntegrationConnection,
  outcome: { ok: boolean; message?: string; finishedAt?: Date },
): Promise<void> {
  if (outcome.ok) {
    await IntegrationConnection.updateOne(
      { _id: connection._id },
      {
        $set: {
          status: IntegrationStatus.CONNECTED,
          lastSyncAt: outcome.finishedAt || new Date(),
        },
        $unset: { lastError: 1 },
      },
    );
    return;
  }
  await IntegrationConnection.updateOne(
    { _id: connection._id },
    { $set: { status: IntegrationStatus.ERROR, lastError: (outcome.message || 'Unknown error').slice(0, 1000) } },
  );
}

/** Ownership guard for merchant-scoped connection access. */
export function assertConnectionAccess(
  connection: IIntegrationConnection,
  user: AuthUser,
): void {
  if (user.role === UserRole.SUPER_ADMIN || user.role === UserRole.ADMIN) return;
  if (!user.merchantId || String(connection.merchantId) !== String(user.merchantId)) {
    throw new ForbiddenError('Access denied to this connection');
  }
}

/** Ownership guard for merchant-scoped parcels (courier booking endpoints). */
export function assertParcelAccess(parcel: any, user: AuthUser): void {
  if (user.role === UserRole.SUPER_ADMIN || user.role === UserRole.ADMIN) return;
  if (!user.merchantId || String((parcel as any).merchantId) !== String(user.merchantId)) {
    throw new ForbiddenError('Access denied to this parcel');
  }
}
