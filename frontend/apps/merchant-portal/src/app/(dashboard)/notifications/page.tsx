'use client';

import { useNotifications, useUnreadCount, useMarkNotificationRead, useMarkAllNotificationsRead, usePagination } from '@crosscart/hooks';
import { Pagination, Skeleton, toast } from '@crosscart/ui';
import { formatDistanceToNow } from 'date-fns';
import { Bell, Package, Wallet, Truck, TrendingUp, Ruler, CheckCheck, MailOpen } from 'lucide-react';
import { cn } from '@crosscart/utils';
import { useRouter } from 'next/navigation';

const TYPE_ICONS: Record<string, any> = {
  parcel: Package,
  pickup: Truck,
  wallet: Wallet,
  settlement: TrendingUp,
  rate: Ruler,
  delivery: Package,
  default: Bell,
};

const TYPE_STYLES: Record<string, string> = {
  parcel: 'bg-brand-50 text-brand-600',
  pickup: 'bg-violet-50 text-violet-600',
  wallet: 'bg-emerald-50 text-emerald-600',
  settlement: 'bg-amber-50 text-amber-600',
  rate: 'bg-cyan-50 text-cyan-600',
  delivery: 'bg-brand-50 text-brand-600',
  default: 'bg-ink-100 text-ink-600',
};

function resolveRoute(data?: Record<string, any>): string | null {
  if (!data) return null;
  const parcelId = data.parcelId || data.id;
  if (parcelId && (data.type === 'parcel' || data.type === 'delivery' || data.type === 'delivery_attempt' || !data.type)) {
    return `/parcels/${parcelId}`;
  }
  const pickupId = data.pickupId;
  if (pickupId) return `/pickups/${pickupId}`;
  const ticketId = data.ticketId;
  if (ticketId) return '/support';
  const trackingNumber = data.trackingNumber;
  if (trackingNumber && data.parcelId) return `/parcels/${data.parcelId}`;
  return null;
}

export default function NotificationsPage() {
  const router = useRouter();
  const { page, setPage } = usePagination(1, 20);
  const { data, isLoading } = useNotifications({ page, limit: 20 });
  const unread = useUnreadCount();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  const notifications = data?.data ?? [];
  const meta = data?.meta ?? { total: 0, totalPages: 1, page: 1, limit: 20 };

  const handleMarkAll = () => {
    markAllRead.mutate(undefined, {
      onSuccess: () => toast.success('All notifications marked as read'),
      onError: (err: any) => toast.error('Could not mark notifications', err?.response?.data?.message),
    });
  };

  const handleOpen = (n: any) => {
    if (n.status !== 'READ') markRead.mutate(n.id);
    const route = resolveRoute(n.data);
    if (route) router.push(route);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium text-brand-600">Notifications</p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink-900">Notifications</h1>
          <p className="mt-1 text-sm text-ink-500">
            {unread.data?.count ? `${unread.data.count} unread` : 'You are all caught up'}
          </p>
        </div>
        <button onClick={handleMarkAll} disabled={markAllRead.isPending || !unread.data?.count} className="mp-btn-primary">
          <CheckCheck className="h-4 w-4" />
          Mark All Read
        </button>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-20 w-full rounded-xl" />)}
        </div>
      ) : notifications.length === 0 ? (
        <div className="mp-card flex flex-col items-center justify-center py-16 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50">
            <MailOpen className="h-7 w-7 text-brand-500" />
          </div>
          <p className="mt-4 font-semibold text-ink-900">No notifications yet</p>
          <p className="mt-1 text-sm text-ink-500">Updates about your parcels and account will appear here.</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {notifications.map((n: any) => {
            const isUnread = n.status !== 'READ';
            const Icon = TYPE_ICONS[n.type] || TYPE_ICONS.default;
            const iconStyle = TYPE_STYLES[n.type] || TYPE_STYLES.default;
            return (
              <button
                key={n.id}
                onClick={() => handleOpen(n)}
                className={cn(
                  'mp-card flex w-full items-start gap-4 p-4 text-left transition-shadow hover:shadow-md',
                  isUnread && 'border-brand-200 bg-brand-50/30',
                )}
              >
                <div className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', iconStyle)}>
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-3">
                    <p className="truncate text-sm font-semibold text-ink-900">{n.title}</p>
                    {isUnread && <span className="h-2 w-2 shrink-0 rounded-full bg-brand-500" />}
                  </div>
                  <p className="mt-0.5 text-sm text-ink-600">{n.body}</p>
                  <p className="mt-1.5 text-xs text-ink-400">
                    {formatDistanceToNow(new Date(n.createdAt), { addSuffix: true })}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {meta.totalPages > 1 && (
        <Pagination
          page={meta.page}
          totalPages={meta.totalPages}
          onPageChange={setPage}
        />
      )}
    </div>
  );
}
