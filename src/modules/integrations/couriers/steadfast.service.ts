import { integrationsConfig } from '@config/integrations.js';
import {
  Consignment,
  CourierAdapter,
  CourierBookingResult,
  CourierStatusResult,
  firstDefined,
} from './courier.adapter.js';
import { sandboxBooking, sandboxStatus } from './courier-sandbox.js';
import { ProviderHttpError, providerFetch } from '../services/provider-http.js';

/**
 * Steadfast adapter.
 *
 * Known public flow:
 *   Book:      POST {baseUrl}/v1/create_order (form-urlencoded)
 *              headers: Api-Key: <STEADFAST_API_KEY>, Api-Secret: <STEADFAST_API_SECRET>
 *              fields:  invoice, recipient_name, recipient_phone,
 *                       recipient_address, cod_amount, note
 *   Track:     GET {baseUrl}/v1/status_by_trackingcode/{tracking_code}
 *              (there are also status_by_invoice / status_by_consignments
 *              variants — not used here).
 *
 * TODO: the response envelope (`consignment: { tracking_code, status, ... }`)
 * comes from the widely used community docs; raw payloads are persisted on the
 * courier link so drift is visible instead of silently mis-mapped.
 */

const STATUS_MAP: Record<string, string> = {
  pending: 'BOOKED',
  picked_up: 'IN_TRANSIT',
  on_the_way: 'IN_TRANSIT',
  in_transit: 'IN_TRANSIT',
  delivered: 'DELIVERED',
  returned: 'CANCELLED',
  cancelled: 'CANCELLED',
};

function cfg() {
  return integrationsConfig.couriers.steadfast;
}

export function isConfigured(): boolean {
  const c = cfg();
  return Boolean(c.apiKey && c.apiSecret);
}

const steadfastAdapter: CourierAdapter = {
  name: 'STEADFAST',
  isConfigured,
  async book(consignment: Consignment): Promise<CourierBookingResult> {
    if (!isConfigured()) return sandboxBooking('STEADFAST', consignment);
    const c = cfg();

    // Steadfast's create_order endpoint is form-encoded, not JSON.
    const form = new URLSearchParams();
    form.set('invoice', consignment.merchantOrderId || consignment.platformTrackingNumber);
    form.set('recipient_name', consignment.recipient.name);
    form.set('recipient_phone', consignment.recipient.phone);
    form.set('recipient_address', consignment.recipient.address);
    form.set('cod_amount', String(Math.max(0, Math.round(Number(consignment.codAmount || 0)))));
    form.set('note', consignment.Note || '');

    const json = await providerFetch(`${c.baseUrl}/v1/create_order`, {
      method: 'POST',
      headers: {
        'Api-Key': c.apiKey,
        'Api-Secret': c.apiSecret,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: form.toString(),
      timeoutMs: integrationsConfig.import.requestTimeoutMs,
    });

    const trackingCode = String(
      firstDefined(json, ['tracking_code', 'consignmentId', 'consignment_id', 'id']) || '',
    );
    if (!trackingCode) {
      throw new ProviderHttpError('Steadfast booking response missing tracking code', 502, JSON.stringify(json).slice(0, 800));
    }
    return {
      trackingCode,
      status: STATUS_MAP[String(json?.consignment?.status || json?.status || '').toLowerCase()] || 'BOOKED',
      raw: json,
    };
  },

  async status(trackingCode: string): Promise<CourierStatusResult> {
    if (!isConfigured()) return sandboxStatus(trackingCode);
    const c = cfg();
    const json = await providerFetch(
      `${c.baseUrl}/v1/status_by_trackingcode/${encodeURIComponent(trackingCode)}`,
      {
        headers: {
          'Api-Key': c.apiKey,
          'Api-Secret': c.apiSecret,
          Accept: 'application/json',
        },
        timeoutMs: integrationsConfig.import.requestTimeoutMs,
      },
    );
    const rawStatus = String(json?.consignment?.status || json?.status || '').toLowerCase();
    return {
      trackingCode: String(firstDefined(json, ['tracking_code', 'trackingCode']) || trackingCode),
      status: STATUS_MAP[rawStatus] || 'UNKNOWN',
      description: json?.consignment?.delivery_time || undefined,
      raw: json,
    };
  },
};

export default steadfastAdapter;
