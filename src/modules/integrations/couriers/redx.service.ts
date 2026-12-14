import { integrationsConfig } from '@config/integrations.js';
import {
  CourierAdapter,
  CourierBookingResult,
  CourierStatusResult,
  firstDefined,
} from './courier.adapter.js';
import { sandboxBooking, sandboxStatus } from './courier-sandbox.js';
import { ProviderHttpError, providerFetch } from '../services/provider-http.js';

/**
 * RedX adapter.
 *
 * Public knowledge about the RedX business API is limited and versioned
 * (v2 / v2.0_business). The flow implemented here is the commonly documented
 * one:
 *   Book:      POST {baseUrl}/merchant/parcel
 *              Authorization: Bearer <REDX_API_TOKEN>
 *   Track:     GET  {baseUrl}/merchant/parcel/{trackingId}
 *
 * DEFENSIVE CODING NOTICE — the exact request/response field names could not
 * be re-verified at implementation time, so:
 *   - the booking body includes both `codAmount`/`cod_amount` variants and a
 *     nested `consignment` shape providers accept;
 *   - the tracking code is extracted with firstDefined() over every known
 *     alias;
 *   - FULL raw responses are stored on the ParcelCourierLink so mismatches
 *     show up immediately in diagnostics instead of silently failing.
 * TODO: confirm the live RedX merchant API contract (endpoints + auth header
 * name) before enabling this provider in production.
 */

const STATUS_MAP: Record<string, string> = {
  picked_up: 'IN_TRANSIT',
  'picked-up': 'IN_TRANSIT',
  alloted_to_rider: 'IN_TRANSIT',
  in_transit: 'IN_TRANSIT',
  processing: 'BOOKED',
  pending: 'BOOKED',
  delivered: 'DELIVERED',
  returned: 'CANCELLED',
  cancelled: 'CANCELLED',
};

function cfg() {
  return integrationsConfig.couriers.redx;
}

export function isConfigured(): boolean {
  const c = cfg();
  return Boolean(c.apiToken);
}

/** Best-effort booking body for an API whose exact schema we could not confirm. */
function buildBookingBody(consignment: any) {
  const cod = Math.max(0, Math.round(Number(consignment.codAmount || 0)));
  const recipient = {
    name: consignment.recipient.name,
    phone: consignment.recipient.phone,
    address: consignment.recipient.address,
    city: consignment.recipient.city || undefined,
    district: consignment.recipient.district || undefined,
    postCode: consignment.recipient.postalCode || undefined,
  };
  return {
    idempotency_key: consignment.platformTrackingNumber,
    consignment: {
      recipient,
      cod,
      weight: consignment.weightKg || 0.5,
      note: consignment.Note || undefined,
      items: consignment.itemDescription || undefined,
    },
    // Flat aliases (some RedX endpoints accept the flat shape instead).
    recipient,
    cod,
    weight: consignment.weightKg || 0.5,
    merchant_invoice_id: consignment.merchantOrderId || consignment.platformTrackingNumber,
  };
}

const redxAdapter: CourierAdapter = {
  name: 'REDX',
  isConfigured,
  async book(consignment): Promise<CourierBookingResult> {
    if (!isConfigured()) return sandboxBooking('REDX', consignment);
    const c = cfg();
    const json = await providerFetch(`${c.baseUrl}/merchant/parcel`, {
      method: 'POST',
      json: true,
      headers: {
        'Authorization': `Bearer ${c.apiToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: buildBookingBody(consignment),
      timeoutMs: integrationsConfig.import.requestTimeoutMs,
    });
    const trackingCode = String(
      firstDefined(json, ['trackingId', 'tracking_id', 'trackingCode', 'consignment_id', 'parceId', 'parcel_id', 'id']) || '',
    );
    if (!trackingCode) {
      throw new ProviderHttpError('RedX booking response missing tracking code', 502, JSON.stringify(json).slice(0, 800));
    }
    const rawStatus = String(firstDefined(json, ['status', 'parcelStatus', 'state']) || '').toLowerCase();
    return {
      trackingCode,
      status: STATUS_MAP[rawStatus] || 'BOOKED',
      raw: json,
    };
  },

  async status(trackingCode: string): Promise<CourierStatusResult> {
    if (!isConfigured()) return sandboxStatus(trackingCode);
    const c = cfg();
    const json = await providerFetch(
      `${c.baseUrl}/merchant/parcel/${encodeURIComponent(trackingCode)}`,
      {
        headers: {
          'Authorization': `Bearer ${c.apiToken}`,
          Accept: 'application/json',
        },
        timeoutMs: integrationsConfig.import.requestTimeoutMs,
      },
    );
    const rawStatus = String(firstDefined(json, ['status', 'parcelStatus', 'state']) || '').toLowerCase();
    return {
      trackingCode,
      status: STATUS_MAP[rawStatus] || 'UNKNOWN',
      description: firstDefined(json, ['statusMessage', 'message', 'status_message']) || undefined,
      raw: json,
    };
  },
};

export default redxAdapter;
