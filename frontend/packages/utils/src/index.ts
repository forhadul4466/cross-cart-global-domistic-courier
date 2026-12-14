import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { format, formatDistanceToNow, parseISO } from 'date-fns';
import { bn } from 'date-fns/locale';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(date: string | Date, fmt = 'dd MMM yyyy') {
  if (!date) return '-';
  const d = typeof date === 'string' ? parseISO(date) : date;
  return format(d, fmt);
}

export function formatDateTime(date: string | Date) {
  if (!date) return '-';
  const d = typeof date === 'string' ? parseISO(date) : date;
  return format(d, 'dd MMM yyyy, hh:mm a');
}

export function formatRelativeTime(date: string | Date) {
  if (!date) return '-';
  const d = typeof date === 'string' ? parseISO(date) : date;
  return formatDistanceToNow(d, { addSuffix: true });
}

export function formatCurrency(amount: number, currency = '৳') {
  if (amount == null) return '-';
  return `${currency} ${amount.toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatNumber(num: number): string {
  if (num >= 10000000) return `${(num / 10000000).toFixed(1)}Cr`;
  if (num >= 100000) return `${(num / 100000).toFixed(1)}L`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return num.toString();
}

export function generateTrackingUrl(trackingNumber: string) {
  return `https://track.crosscart.com.bd/${trackingNumber}`;
}

export function generateBarcodeSvg(trackingNumber: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg"><text>${trackingNumber}</text></svg>`;
}

export function parsePaginationParams(params: Record<string, any>) {
  return {
    page: params.page || 1,
    limit: params.limit || 20,
    sortBy: params.sortBy || 'createdAt',
    sortOrder: params.sortOrder || 'desc',
  };
}

export function buildQueryString(params: Record<string, any>): string {
  const filtered = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return new URLSearchParams(filtered.map(([k, v]) => [k, String(v)])).toString();
}

export function sanitizePhone(phone: string): string {
  return phone.replace(/[^0-9]/g, '').replace(/^88/, '');
}

export function validatePhone(phone: string): boolean {
  const cleaned = sanitizePhone(phone);
  return /^01[3-9]\d{8}$/.test(cleaned);
}

/** Manual payment proof: 4-64 characters of letters, digits, "-" or "_". Returns an error message, or null when valid. */
export function validateTransactionId(value: string): string | null {
  return /^[A-Za-z0-9_-]{4,64}$/.test(value.trim()) ? null : 'Transaction ID must be 4-64 letters, digits, - or _';
}

/**
 * Convert a Bangladesh phone number to the canonical `+8801XXXXXXXXX` form.
 * Accepts `+8801XXXXXXXXX`, `8801XXXXXXXXX`, `01XXXXXXXXX` (spaces/dashes allowed).
 * Returns an empty string when the input is not a valid BD mobile number.
 */
export function normalizeBdPhone(phone: string): string {
  if (!phone) return '';
  const cleaned = sanitizePhone(phone);
  if (!/^01[3-9]\d{8}$/.test(cleaned)) return '';
  return `+880${cleaned.slice(1)}`;
}

export function getInitials(name: string): string {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

export function truncate(str: string, length: number): string {
  if (str.length <= length) return str;
  return str.slice(0, length) + '...';
}

export function getStatusColor(status: string): string {
  const colors: Record<string, string> = {
    CREATED: 'blue', PICKUP_REQUESTED: 'yellow', PICKUP_ASSIGNED: 'orange',
    PICKED_UP: 'indigo', ARRIVED_HUB: 'purple', SORTED: 'cyan',
    DISPATCHED: 'teal', IN_TRANSIT: 'sky', ARRIVED_DESTINATION_HUB: 'violet',
    OUT_FOR_DELIVERY: 'amber', DELIVERED: 'emerald', FAILED_DELIVERY: 'red',
    RETURN_REQUESTED: 'pink', RETURNED: 'gray', CANCELLED: 'slate',
    ACTIVE: 'emerald', INACTIVE: 'gray', PENDING: 'yellow', VERIFIED: 'emerald',
    OPEN: 'blue', IN_PROGRESS: 'yellow', RESOLVED: 'emerald', CLOSED: 'gray',
    LOW: 'gray', MEDIUM: 'blue', HIGH: 'orange', URGENT: 'red',
  };
  return colors[status] || 'gray';
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** True when a coordinate pair is usable for display / geo-fencing. */
export function hasCoordinates(latitude?: number | null, longitude?: number | null): boolean {
  return (
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    !(latitude === 0 && longitude === 0)
  );
}

/**
 * Ask the browser for the current position (WGS84).
 * Rejects with a readable message when permission is denied or unavailable.
 */
export function getCurrentPosition(options?: PositionOptions): Promise<{ latitude: number; longitude: number; accuracy: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Geolocation is not supported by this browser'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: Math.round(pos.coords.accuracy),
      }),
      (err) => {
        const message =
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. Allow location access and try again.'
            : err.code === err.POSITION_UNAVAILABLE
              ? 'Your location could not be determined right now.'
              : 'Location request timed out. Please try again.';
        reject(new Error(message));
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0, ...options },
    );
  });
}

export function exportToCsv<T extends Record<string, any>>(data: T[], filename: string, columns: { key: keyof T; label: string }[]) {
  const header = columns.map((c) => `"${c.label}"`).join(',');
  const rows = data.map((item) => columns.map((c) => `"${item[c.key] ?? ''}"`).join(','));
  const csv = [header, ...rows].join('\n');
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, `${filename}.csv`);
}
