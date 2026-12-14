'use client';

import { useSocket, useSocketEvent } from '@crosscart/socket';
import { useRealtimeNotifications, useRealtimeParcels } from '@crosscart/hooks';
import { toast } from '@crosscart/ui';

const EVENT_TOASTS: Record<string, { title: string; body: string }> = {
  'parcel.created': { title: 'Parcel created', body: 'A new parcel is awaiting pickup.' },
  'parcel.pickedup': { title: 'Parcel picked up', body: 'Your parcel has been picked up by the rider.' },
  'parcel.delivered': { title: 'Parcel delivered', body: 'Your parcel has been delivered successfully.' },
  'parcel.cancelled': { title: 'Parcel cancelled', body: 'A parcel has been cancelled.' },
  'parcel.returned': { title: 'Parcel returned', body: 'A parcel has been returned to you.' },
};

function showToast(event: string, data: any) {
  const payload = data?.payload ?? data;
  const tracking = payload?.trackingNumber;
  const meta = EVENT_TOASTS[event];
  if (!meta) return;
  toast.success(`${meta.title}${tracking ? ` — ${tracking}` : ''}: ${meta.body}`);
}

export function RealtimeSync() {
  useSocket();
  useRealtimeNotifications();
  useRealtimeParcels();

  useSocketEvent('parcel.created', (data) => showToast('parcel.created', data));
  useSocketEvent('parcel.pickedup', (data) => showToast('parcel.pickedup', data));
  useSocketEvent('parcel.delivered', (data) => showToast('parcel.delivered', data));
  useSocketEvent('parcel.cancelled', (data) => showToast('parcel.cancelled', data));
  useSocketEvent('parcel.returned', (data) => showToast('parcel.returned', data));

  return null;
}
