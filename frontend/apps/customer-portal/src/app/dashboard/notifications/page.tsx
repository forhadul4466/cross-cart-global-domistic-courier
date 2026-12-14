'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useNotifications, useUnreadCount, useMarkNotificationRead, useMarkAllNotificationsRead, usePagination } from '@crosscart/hooks';
import { Bell, Package, Truck, Wallet, Star, CheckCheck, Loader2 } from 'lucide-react';
import { formatRelativeTime } from '@crosscart/utils';
import { cn } from '@crosscart/utils';

const TYPE_ICONS: Record<string, any> = {
  parcel: Package,
  delivery: Truck,
  pickup: Truck,
  wallet: Wallet,
  settlement: Wallet,
  feedback: Star,
  default: Bell,
};

const TYPE_STYLES: Record<string, string> = {
  parcel: 'bg-pn-50 text-pn-600',
  delivery: 'bg-emerald-50 text-emerald-600',
  pickup: 'bg-violet-50 text-violet-600',
  wallet: 'bg-amber-50 text-amber-600',
  settlement: 'bg-amber-50 text-amber-600',
  feedback: 'bg-cyan-50 text-cyan-600',
  default: 'bg-warm-100 text-warm-600',
};

/** Resolve where a notification should take the customer when clicked. */
function resolveRoute(data?: Record<string, any>): string | null {
  if (!data) return null;
  if (data.parcelId) return `/dashboard/parcels/${data.parcelId}`;
  if (data.trackingNumber) return `/track/${data.trackingNumber}`;
  if (data.pickupId) return '/dashboard/parcels';
  return null;
}

export default function NotificationsPage() {
  const router = useRouter();
  const { page, setPage } = usePagination(1, 20);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const { data, isLoading } = useNotifications({ page, limit: 20, ...(unreadOnly ? { unreadOnly: true } : {}) });
  const unread = useUnreadCount();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  const notifications = data?.data ?? [];
  const meta = data?.meta ?? { total: 0, totalPages: 1, page: 1, limit: 20 };

  const handleOpen = (n: any) => {
    // Opening a notification implicitly reads it.
    if (!n.readAt && n.status !== 'READ') {
      markRead.mutate(n.id);
    }
    const route = resolveRoute(n.data);
    if (route) router.push(route);
  };

  const handleMarkAll = () => {
    markAllRead.mutate(undefined, {
      onSuccess: () => unread.refetch(),
    });
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-warm-900 tracking-tight">Notifications</h1>
          <p className="text-sm text-warm-400 mt-1">
            Delivery updates, wallet activity and feedback requests for your parcels.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => { setUnreadOnly((v) => !v); setPage(1); }}
            className={cn('pn-btn-secondary', unreadOnly && 'bg-pn-50 text-pn-700 border-pn-200')}
          >
            {unreadOnly ? 'Showing unread' : 'All'}
          </button>
          <button
            onClick={handleMarkAll}
            className="pn-btn-secondary"
            disabled={markAllRead.isPending || !(unread.data as any)?.count}
          >
            {markAllRead.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCheck className="h-4 w-4" />}
            Mark all read
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-8 w-8 animate-spin text-pn-600" />
        </div>
      ) : notifications.length === 0 ? (
        <div className="pn-card p-10 text-center">
          <Bell className="h-10 w-10 text-warm-300 mx-auto mb-3" />
          <p className="text-sm text-warm-400">
            {unreadOnly ? 'No unread notifications.' : 'No notifications yet — they will appear as your parcels move.'}
          </p>
        </div>
      ) : (
        <div className="pn-card divide-y divide-warm-100 overflow-hidden">
          {notifications.map((n: any) => {
            const typeKey = String(n.type || '').split('.')[0] || 'default';
            const Icon = TYPE_ICONS[typeKey] ?? TYPE_ICONS.default;
            const isUnread = !n.readAt && n.status !== 'READ';
            const route = resolveRoute(n.data);
            return (
              <button
                key={n.id}
                onClick={() => handleOpen(n)}
                className={cn(
                  'flex w-full items-start gap-4 px-5 py-4 text-left transition-colors hover:bg-warm-50',
                  isUnread && 'bg-pn-50/40',
                )}
              >
                <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', TYPE_STYLES[typeKey] ?? TYPE_STYLES.default)}>
                  <Icon className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-warm-900">{n.title}</span>
                    {isUnread && <span className="h-2 w-2 shrink-0 rounded-full bg-pn-500" />}
                  </span>
                  <span className="mt-0.5 block text-sm text-warm-400">{n.body}</span>
                  <span className="mt-1 block text-xs text-warm-300">
                    {n.createdAt ? formatRelativeTime(n.createdAt) : ''}
                    {route ? ' · tap to view' : ''}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {(meta.totalPages ?? 1) > 1 && (
        <div className="flex items-center justify-between">
          <button className="pn-btn-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <span className="text-xs text-warm-400">Page {meta.page} of {meta.totalPages}</span>
          <button className="pn-btn-secondary" disabled={page >= (meta.totalPages ?? 1)} onClick={() => setPage(page + 1)}>
            Next
          </button>
        </div>
      )}
    </div>
  );
}
