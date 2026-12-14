export const STATUS_META: Record<string, { label: string; dot: string; badge: string }> = {
  CREATED: { label: 'Order Created', dot: 'bg-sky-500', badge: 'bg-sky-50 text-sky-700 border-sky-200' },
  PICKUP_REQUESTED: { label: 'Pickup Requested', dot: 'bg-sky-500', badge: 'bg-sky-50 text-sky-700 border-sky-200' },
  PICKUP_ASSIGNED: { label: 'Rider Assigned', dot: 'bg-sky-500', badge: 'bg-sky-50 text-sky-700 border-sky-200' },
  PICKED_UP: { label: 'Picked Up', dot: 'bg-sky-500', badge: 'bg-sky-50 text-sky-700 border-sky-200' },
  ARRIVED_HUB: { label: 'Arrived at Hub', dot: 'bg-primary-600', badge: 'bg-primary-50 text-primary-700 border-primary-200' },
  SORTED: { label: 'Sorted', dot: 'bg-primary-600', badge: 'bg-primary-50 text-primary-700 border-primary-200' },
  DISPATCHED: { label: 'Dispatched', dot: 'bg-primary-600', badge: 'bg-primary-50 text-primary-700 border-primary-200' },
  IN_TRANSIT: { label: 'In Transit', dot: 'bg-primary-600', badge: 'bg-primary-50 text-primary-700 border-primary-200' },
  ARRIVED_DESTINATION_HUB: { label: 'Arrived at Destination', dot: 'bg-primary-600', badge: 'bg-primary-50 text-primary-700 border-primary-200' },
  OUT_FOR_DELIVERY: { label: 'Out for Delivery', dot: 'bg-amber-500', badge: 'bg-amber-50 text-amber-700 border-amber-200' },
  DELIVERED: { label: 'Delivered', dot: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  FAILED_DELIVERY: { label: 'Delivery Failed', dot: 'bg-red-500', badge: 'bg-red-50 text-red-700 border-red-200' },
  RETURN_REQUESTED: { label: 'Return Requested', dot: 'bg-amber-500', badge: 'bg-amber-50 text-amber-700 border-amber-200' },
  RETURNED: { label: 'Returned to Sender', dot: 'bg-slate-500', badge: 'bg-slate-100 text-slate-700 border-slate-200' },
  CANCELLED: { label: 'Cancelled', dot: 'bg-slate-500', badge: 'bg-slate-100 text-slate-700 border-slate-200' },
};

export function statusLabel(status: string): string {
  return STATUS_META[status]?.label || status.replace(/_/g, ' ');
}
