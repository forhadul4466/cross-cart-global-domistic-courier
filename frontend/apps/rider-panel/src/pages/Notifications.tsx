import React from 'react';
import { useNotifications, useUnreadCount, useMarkNotificationRead, useMarkAllNotificationsRead, usePagination } from '@crosscart/hooks';
import { PageHeader, Card, Badge, Button, Spinner, toast } from '@crosscart/ui';
import { Bell, CheckCheck, Inbox } from 'lucide-react';
import { format } from 'date-fns';

const TYPE_COLORS: Record<string, string> = {
  SYSTEM: 'bg-muted text-foreground',
  DELIVERY: 'bg-green-100 text-green-800',
  PICKUP: 'bg-amber-100 text-amber-800',
  RETURN: 'bg-red-100 text-red-800',
  MANIFEST: 'bg-muted text-foreground',
  PAYMENT: 'bg-purple-100 text-purple-800',
};

export default function Notifications() {
  const { page, setPage, queryParams } = usePagination();
  const { data, isLoading } = useNotifications({ ...queryParams, limit: 20 });
  const { data: unread } = useUnreadCount();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  const items = data?.data ?? [];

  const handleRead = async (id: string) => {
    try {
      await markRead.mutateAsync(id);
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Failed to mark as read');
    }
  };

  const handleMarkAll = async () => {
    try {
      await markAllRead.mutateAsync();
      toast.success('All notifications marked as read');
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Failed');
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Notifications"
        subtitle="Delivery, pickup and payment updates"
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<CheckCheck className="h-4 w-4" />}
            onClick={handleMarkAll}
            disabled={(unread?.count ?? 0) === 0}
          >
            Mark All Read
          </Button>
        }
      />

      <Card className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-50">
            <Bell className="h-5 w-5 text-primary" />
          </div>
          <div>
            <p className="text-xs text-default-500">Unread notifications</p>
            <p className="text-2xl font-bold text-default-900">{unread?.count ?? 0}</p>
          </div>
        </div>
      </Card>

      <Card padding={false} className="overflow-hidden">
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-default-400">
            <Inbox className="mb-2 h-10 w-10" />
            <p className="text-sm">No notifications yet</p>
          </div>
        ) : (
          <ul className="divide-y divide-default-100">
            {items.map((n: any) => (
              <li
                key={n.id}
                onClick={() => n.status !== 'READ' && handleRead(n.id)}
                className={`flex items-start gap-3 px-4 py-3 transition-colors ${
                  n.status !== 'READ' ? 'cursor-pointer bg-primary-50/40 hover:bg-primary-50' : 'cursor-default'
                }`}
              >
                <span
                  className={`mt-0.5 flex-shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                    TYPE_COLORS[n.type] || 'bg-muted text-foreground'
                  }`}
                >
                  {n.type || 'SYSTEM'}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-default-900">{n.title}</p>
                  <p className="text-sm text-default-600">{n.body}</p>
                  <p className="mt-0.5 text-xs text-default-400">
                    {n.createdAt ? format(new Date(n.createdAt), 'MMM d, hh:mm a') : ''}
                  </p>
                </div>
                <span className="hidden flex-shrink-0 sm:inline-flex">
                  {n.status !== 'READ' ? <Badge variant="blue">New</Badge> : <Badge variant="gray">Read</Badge>}
                </span>
              </li>
            ))}
          </ul>
        )}

        {items.length > 0 && data?.meta && (
          <div className="flex items-center justify-between border-t border-default-100 px-4 py-3">
            <button
              disabled={!data.meta.hasPrev}
              onClick={() => setPage(page - 1)}
              className="text-sm font-medium text-primary disabled:opacity-40"
            >
              Previous
            </button>
            <span className="text-sm text-default-500">
              Page {data.meta.page} of {data.meta.totalPages}
            </span>
            <button
              disabled={!data.meta.hasNext}
              onClick={() => setPage(page + 1)}
              className="text-sm font-medium text-primary disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}
      </Card>
    </div>
  );
}
