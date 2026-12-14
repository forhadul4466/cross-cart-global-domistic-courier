export function parsePagination(query: Record<string, any>): { page: number; limit: number; skip: number } {
  const page = Math.max(1, parseInt(query.page as string) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit as string) || 20));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
}

export function calculateDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function toRad(deg: number): number {
  return deg * (Math.PI / 180);
}

export function sanitizePhone(phone: string): string {
  return phone.replace(/[^0-9]/g, '').replace(/^88/, '');
}

/**
 * Canonical Bangladesh mobile form (`+8801XXXXXXXXX`).
 * Falls back to the trimmed input when it is not a valid BD mobile number.
 */
export function normalizeBdPhone(phone: string): string {
  const raw = (phone || '').trim();
  const local = sanitizePhone(raw);
  if (!/^01[3-9]\d{8}$/.test(local)) return raw;
  return `+880${local.slice(1)}`;
}

/**
 * Every spelling a user might have stored for the same BD number
 * (`+8801…`, `8801…`, `01…`), so lookups succeed regardless of format.
 */
export function phoneSearchVariants(phone: string): string[] {
  const raw = (phone || '').trim();
  const variants = new Set<string>();
  if (raw) variants.add(raw);
  const local = sanitizePhone(raw);
  if (/^01[3-9]\d{8}$/.test(local)) {
    variants.add(local);
    variants.add(`880${local.slice(1)}`);
    variants.add(`+880${local.slice(1)}`);
  }
  return [...variants];
}

/** Escape user input before embedding it in a $regex query (ReDoS/injection guard). */
export function escapeRegex(value: string): string {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function generateBarcode(trackingNumber: string): string {
  return `*${trackingNumber}*`;
}
