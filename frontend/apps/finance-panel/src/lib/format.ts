import { format } from 'date-fns';

/** Currency formatter that tolerates missing/stripped API fields. */
export function money(value: unknown): string {
  return `৳${Number(value ?? 0).toLocaleString('en-BD')}`;
}

/** Number formatter that tolerates missing/stripped API fields. */
export function number(value: unknown): string {
  return Number(value ?? 0).toLocaleString('en-BD');
}

/** Date formatter that never renders "Invalid Date". */
export function safeDate(value: unknown, pattern = 'MMM d, yyyy'): string {
  if (!value) return '—';
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return '—';
  return format(date, pattern);
}

/**
 * Older API builds only serialized the short settlement schema (`amount`,
 * `parcelCount`). Normalize both shapes for every finance page.
 */
export function settlementAmount(settlement: any): number {
  return Number(settlement?.netAmount ?? settlement?.amount ?? settlement?.netPayable ?? settlement?.total ?? 0);
}

export function settlementParcels(settlement: any): number {
  return Number(settlement?.totalParcels ?? settlement?.parcelCount ?? settlement?.parcels?.length ?? 0);
}

export function settlementCod(settlement: any): number {
  return Number(settlement?.totalCodAmount ?? settlement?.codAmount ?? 0);
}

export function merchantLabel(settlement: any): string {
  return (
    settlement?.merchant?.companyName ||
    settlement?.merchantName ||
    settlement?.merchantId ||
    '—'
  );
}

export function invoiceAmount(invoice: any): number {
  return Number(invoice?.totalAmount ?? invoice?.total ?? invoice?.subtotal ?? 0);
}
