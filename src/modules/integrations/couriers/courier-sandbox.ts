import crypto from 'crypto';
import type {
  Consignment,
  CourierBookingResult,
  CourierProviderName,
  CourierStatusResult,
} from './courier.adapter.js';

/**
 * Mock courier used when a partner's credentials are absent. The tracking code
 * carries the booking time (`SBX-<PTH|STF|RDX>-<epoch seconds, base36>-<6 hex>`),
 * so the simulated timeline needs no storage and stays stable across requests.
 */
const PREFIX: Record<CourierProviderName, string> = { PATHAO: 'PTH', STEADFAST: 'STF', REDX: 'RDX' };
const TRACKING_PATTERN = /^SBX-(PTH|STF|RDX)-([0-9A-Z]+)-[0-9A-F]{6}$/;

const TIMELINE = [
  { afterMinutes: 0, status: 'BOOKED', description: 'Consignment booked (sandbox)' },
  { afterMinutes: 2, status: 'IN_TRANSIT', description: 'Picked up and in transit (sandbox)' },
  { afterMinutes: 10, status: 'DELIVERED', description: 'Delivered (sandbox)' },
] as const;

export function sandboxTrackingCode(provider: CourierProviderName, bookedAt = Date.now()): string {
  const stamp = Math.floor(bookedAt / 1000).toString(36).toUpperCase();
  return `SBX-${PREFIX[provider]}-${stamp}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

export function sandboxBooking(
  provider: CourierProviderName,
  consignment: Consignment,
  now = Date.now(),
): CourierBookingResult {
  return {
    trackingCode: sandboxTrackingCode(provider, now),
    status: 'BOOKED',
    raw: {
      sandbox: true,
      provider,
      bookedAt: new Date(now).toISOString(),
      platformTrackingNumber: consignment.platformTrackingNumber,
    },
  };
}

export function sandboxStatus(trackingCode: string, now = Date.now()): CourierStatusResult {
  const match = TRACKING_PATTERN.exec(trackingCode);
  if (!match) {
    return { trackingCode, status: 'UNKNOWN', description: 'Unknown sandbox consignment', raw: { sandbox: true } };
  }

  const bookedAt = parseInt(match[2], 36) * 1000;
  const elapsedMinutes = (now - bookedAt) / 60_000;
  const events = TIMELINE.filter((step) => elapsedMinutes >= step.afterMinutes).map((step) => ({
    status: step.status,
    description: step.description,
    at: new Date(bookedAt + step.afterMinutes * 60_000).toISOString(),
  }));
  const latest = events[events.length - 1] ?? TIMELINE[0];

  return {
    trackingCode,
    status: latest.status,
    description: latest.description,
    raw: { sandbox: true, events },
  };
}
