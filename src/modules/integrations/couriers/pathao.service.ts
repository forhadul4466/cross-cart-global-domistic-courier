import { integrationsConfig } from '@config/integrations.js';
import {
  Consignment,
  CourierAdapter,
  CourierBookingResult,
  CourierStatusResult,
  firstDefined,
} from './courier.adapter.js';
import { sandboxBooking, sandboxStatus } from './courier-sandbox.js';
import { ProviderHttpError, providerFetch, toNumber } from '../services/provider-http.js';

/**
 * Pathao adapter (server-side / merchant API).
 *
 * Known public flow (see also open merchant docs):
 *   1. POST {baseUrl}/issue-token/grant  — OAuth password grant using
 *      PATHAO_CLIENT_ID/SECRET + merchant USERNAME/PASSWORD → access_token.
 *   2. POST {baseUrl}/orders             — create consignment (Bearer token).
 *      Requires a numeric store id issued by Pathao (env PATHAO_STORE_ID).
 *   3. GET  {baseUrl}/orders/{consignment_id} — status lookups.
 *
 * TODO: numeric item_type / service_type codes and the exact request field
 * names are verified only against the docs snapshots we have; env keys
 * PATHAO_ITEM_TYPE / PATHAO_SERVICE_TYPE exist so they can be corrected
 * without a code change. Responses are stored raw on the courier link so any
 * drift is visible in the admin UI.
 */

const STATUS_MAP: Record<string, string> = {
  pending: 'BOOKED',
  pickup_pending: 'BOOKED',
  picked_up: 'IN_TRANSIT',
  on_the_way: 'IN_TRANSIT',
  in_transit: 'IN_TRANSIT',
  incourier_hub: 'IN_TRANSIT',
  incourier_transit: 'IN_TRANSIT',
  deleyed: 'IN_TRANSIT',
  delivered: 'DELIVERED',
  cancel_return: 'CANCELLED',
  cancelled: 'CANCELLED',
  canada: 'UNKNOWN', // known Pathao typo in API responses, keep at UNKNOWN
};

function cfg() {
  return integrationsConfig.couriers.pathao;
}

export function isConfigured(): boolean {
  const c = cfg();
  return Boolean(c.clientId && c.clientSecret && c.username && c.password && c.storeId);
}

let tokenCache: { token: string; expiresAt: number } | null = null;

async function fetchAccessToken(): Promise<string> {
  if (tokenCache && tokenCache.expiresAt > Date.now() + 30000) return tokenCache.token;
  const c = cfg();
  const json = await providerFetch(`${c.baseUrl}/issue-token/grant`, {
    method: 'POST',
    json: true,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: {
      client_id: c.clientId,
      client_secret: c.clientSecret,
      username: c.username,
      password: c.password,
      grant_type: 'password',
    },
    timeoutMs: integrationsConfig.import.requestTimeoutMs,
  });
  const token = String(json?.access_token || '');
  if (!token) throw new ProviderHttpError('Pathao token response had no access_token', 502, JSON.stringify(json).slice(0, 800));
  const expiresIn = toNumber(json?.expires_in, 3600);
  tokenCache = { token, expiresAt: Date.now() + expiresIn * 1000 };
  return token;
}

const pathaoAdapter: CourierAdapter = {
  name: 'PATHAO',
  isConfigured,
  async book(consignment: Consignment): Promise<CourierBookingResult> {
    if (!isConfigured()) return sandboxBooking('PATHAO', consignment);
    const c = cfg();
    const token = await fetchAccessToken();
    // Cod amount to collect; zero for prepaid parcels.
    const amount = Math.max(0, Math.round(Number(consignment.codAmount || 0)));
    const json = await providerFetch(`${c.baseUrl}/orders`, {
      method: 'POST',
      json: true,
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: {
        store_id: toNumber(c.storeId, 0),
        merchant_order_id: consignment.platformTrackingNumber,
        recipient_name: consignment.recipient.name,
        recipient_phone: consignment.recipient.phone,
        recipient_address: consignment.recipient.address,
        recipient_city: consignment.recipient.city || undefined,
        recipient_zone: undefined,
        recipient_area: undefined,
        item_description: consignment.itemDescription || undefined,
        item_quantity: Math.max(1, consignment.itemCount || 1),
        item_weight: consignment.weightKg || undefined,
        amount_to_collect: amount,
        service_type: c.serviceType,
        item_type: c.itemType,
      },
      timeoutMs: integrationsConfig.import.requestTimeoutMs,
    });
    const trackingCode = String(firstDefined(json, ['consignment_id', 'tracking_code', 'trackingId', 'id']) || '');
    if (!trackingCode) {
      throw new ProviderHttpError('Pathao booking response missing consignment id', 502, JSON.stringify(json).slice(0, 800));
    }
    return {
      trackingCode,
      status: STATUS_MAP[String(json?.status || '').toLowerCase()] || 'BOOKED',
      raw: json,
    };
  },

  async status(trackingCode: string): Promise<CourierStatusResult> {
    if (!isConfigured()) return sandboxStatus(trackingCode);
    const c = cfg();
    const token = await fetchAccessToken();
    const json = await providerFetch(`${c.baseUrl}/orders/${encodeURIComponent(trackingCode)}`, {
      headers: {
        'Authorization': `Bearer ${token}`,
        Accept: 'application/json',
      },
      timeoutMs: integrationsConfig.import.requestTimeoutMs,
    });
    const rawStatus = String(json?.status || '').toLowerCase();
    return {
      trackingCode: String(firstDefined(json, ['consignment_id', 'tracking_code']) || trackingCode),
      status: STATUS_MAP[rawStatus] || 'UNKNOWN',
      description: json?.order_status || rawStatus || undefined,
      raw: json,
    };
  },
};

export default pathaoAdapter;
