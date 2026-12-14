import { integrationsConfig } from '@config/integrations.js';
import { decrypt } from '@core/security/encryption.js';
import type { IIntegrationConnection } from '../models/integrations.models.js';
import { ProviderHttpError, providerFetchWithHeaders, toNumber, joinLines } from './provider-http.js';
import { computeSince, type ProviderOrder } from './provider-order.js';

/**
 * WooCommerce REST API v3 adapter.
 *
 * Fetches orders modified since `connection.lastSyncAt` (the `after` filter
 * uses the order creation date; Woo has no stable `updated_after` filter on
 * the v3 `orders` endpoint — TODO: switch to WC filters once verified).
 * Authentication: HTTP Basic (consumer key / consumer secret), both stored
 * encrypted on the connection.
 */

function getCredentials(connection: IIntegrationConnection): { key: string; secret: string } {
  try {
    const key = decrypt(connection.accessTokenEnc);
    const secret = connection.consumerSecretEnc ? decrypt(connection.consumerSecretEnc) : '';
    if (!key || !secret) throw new Error('missing');
    return { key, secret };
  } catch {
    throw new Error('Stored WooCommerce credentials could not be decrypted. Reconnect the store.');
  }
}

function mapOrder(order: any): ProviderOrder | null {
  const externalId = String(order.id || '');
  if (!externalId) return null;

  const method = String(order.payment_method || '').toLowerCase();
  const isCod = method === 'cod' || method === 'cheque_cod' ||
    /cash[_ -]?on[_ -]?delivery/i.test(String(order.payment_method_title || ''));

  const shipping = order.shipping || {};
  const billing = order.billing || {};
  const name = joinLines(shipping.first_name || billing.first_name, shipping.last_name || billing.last_name)
    || 'Unknown';
  const addressLines = [
    shipping.address_1 || billing.address_1,
    shipping.address_2 || billing.address_2,
  ].filter((v) => String(v || '').trim());
  const items = (order.line_items || []).map((li: any) => ({
    title: String(li.name || 'Item'),
    quantity: toNumber(li.quantity, 1),
  }));
  const grams = toNumber(order.weight_total ?? order.weight, 0);

  return {
    externalId,
    orderNumber: String(order.number || externalId),
    placedAt: order.date_created ? new Date(order.date_created) : undefined,
    // COD collectible = the order total for cod orders, 0 for prepaid.
    codAmount: isCod ? toNumber(order.total, 0) : 0,
    customer: {
      name,
      phone: billing.phone || shipping.phone || undefined,
      altPhone: undefined,
      address1: addressLines.join(', ') || undefined,
      address2: undefined,
      city: shipping.city || billing.city || undefined,
      province: shipping.state || billing.state || undefined,
      postalCode: shipping.postcode || billing.postcode || undefined,
    },
    items,
    weightKg: grams ? grams / 1000 : undefined,
    note: order.customer_note || undefined,
    raw: order,
  };
}

export async function fetchOrders(
  connection: IIntegrationConnection,
  lookbackDays: number,
  maxOrders: number,
): Promise<{ orders: ProviderOrder[]; fetchedAt: Date }> {
  const { key, secret } = getCredentials(connection);
  const since = computeSince(connection, lookbackDays);
  const basic = Buffer.from(`${key}:${secret}`).toString('base64');
  const headers = {
    'Authorization': `Basic ${basic}`,
    'Accept': 'application/json',
  };

  const collected: ProviderOrder[] = [];
  const perPage = Math.min(50, Math.max(1, maxOrders));
  // Deterministic page sweep: `per_page` pages until either no more results
  // or the per-sync cap is reached.
  const maxPages = Math.ceil(maxOrders / perPage);
  for (let page = 1; page <= maxPages; page += 1) {
    const url = new URL(`${connection.storeUrl}/wp-json/wc/v3/orders`);
    url.searchParams.set('after', since.toISOString()); // created after
    url.searchParams.set('per_page', String(perPage));
    url.searchParams.set('page', String(page));
    url.searchParams.set('order', 'asc');
    url.searchParams.set('orderby', 'date');

    const { json } = await providerFetchWithHeaders(url.toString(), {
      headers,
      timeoutMs: integrationsConfig.import.requestTimeoutMs,
    });
    const orders = Array.isArray(json) ? json : [];
    if (orders.length === 0) break;
    for (const order of orders) {
      const mapped = mapOrder(order);
      if (mapped) collected.push(mapped);
      if (collected.length >= maxOrders) break;
    }
    if (collected.length >= maxOrders || orders.length < perPage) break;
  }

  return { orders: collected, fetchedAt: new Date() };
}

export function describeError(error: unknown): string {
  if (error instanceof ProviderHttpError) {
    return `WooCommerce API ${error.status}: ${(error.body || '').slice(0, 300) || error.message}`;
  }
  return (error as Error)?.message || 'Unknown WooCommerce error';
}
