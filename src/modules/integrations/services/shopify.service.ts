import { integrationsConfig } from '@config/integrations.js';
import { decrypt } from '@core/security/encryption.js';
import type { IIntegrationConnection } from '../models/integrations.models.js';
import { ProviderHttpError, providerFetchWithHeaders, toNumber, joinLines } from './provider-http.js';
import { computeSince, type ProviderOrder } from './provider-order.js';

/**
 * Shopify REST Admin API adapter.
 *
 * Fetches orders updated since `connection.lastSyncAt` using cursor pagination
 * (the RFC-5988 `Link: <...>; rel="next"` response header). Credentials
 * (persistent Admin API access token) are stored encrypted on the connection.
 */

function getToken(connection: IIntegrationConnection): string {
  try {
    return decrypt(connection.accessTokenEnc);
  } catch {
    throw new Error('Stored Shopify access token could not be decrypted. Reconnect the store.');
  }
}

const COD_GATEWAYS = /(cod|cash[_ -]?on[_ -]?delivery|bdok|bkash|bikash|nagad|rocket|dbbl)/i;

/**
 * A Shopify order is treated as COD when it is still unpaid and any gateway
 * name looks like cash-on-delivery / a local BD payment gateway. This is a
 * heuristic — TODO: allow merchants to configure the accepted gateway list
 * per connection (connection.meta.codGateways).
 */
function isCodOrder(order: any): boolean {
  const gateways: string[] = [...(order.payment_gateway_names || [])];
  if (order.gateway) gateways.push(String(order.gateway));
  const looksCod = gateways.some((g) => COD_GATEWAYS.test(String(g || '')));
  const unpaid = String(order.financial_status || '').toLowerCase() !== 'paid';
  return looksCod && unpaid;
}

function mapOrder(order: any): ProviderOrder | null {
  const externalId = String(order.id || '');
  if (!externalId) return null;
  const shipping = order.shipping_address || order.customer?.default_address || {};
  const customer = order.customer || {};
  const name = joinLines(shipping.first_name || customer.first_name, shipping.last_name || customer.last_name)
    || shipping.name || customer.name || customer.first_name || 'Unknown';
  const cod = isCodOrder(order);
  const items = (order.line_items || []).map((li: any) => ({
    title: String(li.title || li.name || 'Item'),
    quantity: toNumber(li.quantity, 1),
  }));
  const grams = toNumber(order.total_weight, 0);
  return {
    externalId,
    orderNumber: String(order.name || order.order_number || externalId),
    placedAt: order.created_at ? new Date(order.created_at) : undefined,
    codAmount: cod ? toNumber(order.current_total_price ?? order.total_price, 0) : 0,
    customer: {
      name,
      phone: shipping.phone || customer.phone || undefined,
      altPhone: order.phone || undefined,
      address1: joinLines(shipping.address1, shipping.address2) || undefined,
      address2: shipping.company || undefined,
      city: shipping.city || undefined,
      province: shipping.province_name || shipping.province || undefined,
      postalCode: shipping.zip || undefined,
    },
    items,
    weightKg: grams ? grams / 1000 : undefined,
    note: order.note || undefined,
    raw: order,
  };
}

/** Extract the next page from the Shopify `Link` response header. */
function nextPageUrl(fromUrl: URL, headers: Map<string, string>): string | null {
  const link = headers.get('link');
  if (!link) return null;
  const match = link.match(/<([^>]+)>;\s*rel="next"/);
  if (!match) return null;
  const next = new URL(match[1], fromUrl.origin);
  return next.toString();
}

export async function fetchOrders(
  connection: IIntegrationConnection,
  lookbackDays: number,
  maxOrders: number,
): Promise<{ orders: ProviderOrder[]; fetchedAt: Date }> {
  const token = getToken(connection);
  const since = computeSince(connection, lookbackDays);
  const collected: ProviderOrder[] = [];
  const headers = {
    'X-Shopify-Access-Token': token,
    'Accept': 'application/json',
  };

  let url: string | null = null;
  const first = new URL(`${connection.storeUrl}/admin/api/${integrationsConfig.shopify.apiVersion}/orders.json`);
  first.searchParams.set('status', 'any');
  first.searchParams.set('limit', '250');
  first.searchParams.set('order', 'updated_at asc');
  first.searchParams.set('updated_at_min', since.toISOString());
  url = first.toString();

  while (url && collected.length < maxOrders) {
    const { json, headers: responseHeaders } = await providerFetchWithHeaders(url, {
      headers,
      timeoutMs: integrationsConfig.import.requestTimeoutMs,
    });
    const orders = Array.isArray(json?.orders) ? json.orders : [];
    for (const order of orders) {
      const mapped = mapOrder(order);
      if (mapped) collected.push(mapped);
      if (collected.length >= maxOrders) break;
    }
    url = collected.length < maxOrders ? nextPageUrl(first, responseHeaders) : null;
  }

  return { orders: collected, fetchedAt: new Date() };
}

export function describeError(error: unknown): string {
  if (error instanceof ProviderHttpError) {
    return `Shopify API ${error.status}: ${(error.body || '').slice(0, 300) || error.message}`;
  }
  return (error as Error)?.message || 'Unknown Shopify error';
}
