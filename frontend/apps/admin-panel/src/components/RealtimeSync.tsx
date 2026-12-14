import { useSocket, useSocketEvent } from '@crosscart/socket';
import { useRealtimeNotifications, useRealtimeParcels, useRealtimeDashboard } from '@crosscart/hooks';
import { toast } from '@crosscart/ui';

const EVENT_TOASTS: Record<string, { title: string; body: string }> = {
  'parcel.created': { title: 'Parcel created', body: 'A new parcel is awaiting pickup.' },
  'parcel.pickedup': { title: 'Parcel picked up', body: 'A parcel has been picked up.' },
  'parcel.delivered': { title: 'Parcel delivered', body: 'A parcel has been delivered.' },
  'parcel.cancelled': { title: 'Parcel cancelled', body: 'A parcel has been cancelled.' },
  'parcel.returned': { title: 'Parcel returned', body: 'A parcel has been returned to merchant.' },
  'pickup.assigned': { title: 'Pickup assigned', body: 'A rider has been assigned to a pickup.' },
  'return.assigned': { title: 'Return assigned', body: 'A rider has been assigned to a return.' },
  'payment.completed': { title: 'Payment completed', body: 'A merchant payment has been completed.' },
};

function showToast(event: string, data: any) {
  const payload = data?.payload ?? data;
  const meta = EVENT_TOASTS[event];
  if (!meta) return;
  const tracking = payload?.trackingNumber;
  toast.success(`${meta.title}${tracking ? ` — ${tracking}` : ''}: ${meta.body}`);
}

export function RealtimeSync() {
  useSocket();
  useRealtimeNotifications();
  useRealtimeParcels();
  useRealtimeDashboard();

  useSocketEvent('parcel.created', (data) => showToast('parcel.created', data));
  useSocketEvent('parcel.pickedup', (data) => showToast('parcel.pickedup', data));
  useSocketEvent('parcel.delivered', (data) => showToast('parcel.delivered', data));
  useSocketEvent('parcel.cancelled', (data) => showToast('parcel.cancelled', data));
  useSocketEvent('parcel.returned', (data) => showToast('parcel.returned', data));
  useSocketEvent('pickup.assigned', (data) => showToast('pickup.assigned', data));
  useSocketEvent('return.assigned', (data) => showToast('return.assigned', data));
  useSocketEvent('payment.completed', (data) => showToast('payment.completed', data));

  useSocketEvent('support.ticket.created', () => {
    toast.info('New support ticket created');
  });

  return null;
}
