/**
 * Courier partner adapter contract (Pathao / Steadfast / RedX).
 *
 * A booking is built by the platform from a platform parcel; adapters only
 * translate it into the provider's API call. Adapters NEVER mutate parcels.
 */

export const COURIER_PROVIDERS = {
  PATHAO: 'PATHAO',
  STEADFAST: 'STEADFAST',
  REDX: 'REDX',
} as const;
export type CourierProviderName = (typeof COURIER_PROVIDERS)[keyof typeof COURIER_PROVIDERS];

/** Platform-shaped consignment, provider agnostic. */
export interface Consignment {
  platformTrackingNumber: string;
  merchantOrderId?: string;
  recipient: {
    name: string;
    phone: string;
    address: string;
    city?: string;
    district?: string;
    postalCode?: string;
  };
  /** Cash to collect from the customer on delivery (0 = prepaid/no COD). */
  codAmount: number;
  /** Package weight in kilograms. */
  weightKg: number;
  Note?: string;
  itemCount: number;
  itemDescription?: string;
}

export interface CourierBookingResult {
  trackingCode: string;
  /** Provider status string normalized onto our CourierLinkStatus values. */
  status: string;
  raw: Record<string, any>;
}

export interface CourierStatusResult {
  trackingCode: string;
  status: string;
  description?: string;
  raw: Record<string, any>;
}

export interface CourierAdapter {
  name: CourierProviderName;
  /** True when the required env credentials are present. */
  isConfigured(): boolean;
  book(consignment: Consignment): Promise<CourierBookingResult>;
  status(trackingCode: string): Promise<CourierStatusResult>;
  /**
   * Optional inbound-webhook parsing hook: given provider webhook headers and
   * body produce an update for our link record, or null when the payload is
   * not recognised. Adapters that have no webhook contract simply omit this.
   */
  parseWebhook?(
    headers: Record<string, string | string[] | undefined>,
    body: any,
  ): { trackingCode: string; status: string; description?: string } | null;
}

/** Thrown by adapters when credentials are absent (route layer maps to 400). */
export class CourierNotConfiguredError extends Error {
  public readonly envKeys: string[];

  constructor(provider: string, envKeys: string[]) {
    super(`${provider} is not configured. Missing environment keys: ${envKeys.join(', ')}`);
    this.envKeys = envKeys;
    Object.setPrototypeOf(this, CourierNotConfiguredError.prototype);
  }
}

/** Defensive key extraction over uncertain provider payload shapes. */
export function firstDefined(payload: any, keys: string[]): any {
  for (const key of keys) {
    const value = payload?.[key];
    if (value !== undefined && value !== null && value !== '') return value;
  }
  // One nested look (e.g. payload.consignment.tracking_code).
  for (const key of keys) {
    for (const nested of Object.values(payload || {})) {
      if (nested && typeof nested === 'object') {
        const value = (nested as any)[key];
        if (value !== undefined && value !== null && value !== '') return value;
      }
    }
  }
  return undefined;
}
