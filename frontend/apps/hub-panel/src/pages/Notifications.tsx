import React, { useState } from 'react';
import { useNotifications, useUnreadCount, useMarkNotificationRead, useMarkAllNotificationsRead, usePagination } from '@crosscart/hooks';
import { PageHeader, Card, Badge, Button, toast } from '@crosscart/ui';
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

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        subtitle="Updates and alerts for your hub"
        actions={
          <Button variant="primary" icon={<CheckCheck className="h-4 w-4" />} onClick={handleMarkAll} disabled={(unread?.count ?? 0) === 0}>
            Mark All Read
          </Button>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-4 md:col-span-1">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Unread</p>
              <p className="text-2xl font-bold text-primary">{unread?.count ?? 0}</p>
            </div>
            <Bell className="h-6 w-6 text-primary" />
          </div>
        </Card>
      </div>

      <Card padding={false}>
        {isLoading ? (
          <div className="py-12 text-center text-sm text-muted-foreground">Loading notifications...</div>
        ) : items.length === 0 ? (
          <div className="py-16 flex flex-col items-center text-muted-foreground">
            <Inbox className="h-10 w-10 mb-2" />
            <p className="text-sm">No notifications yet</p>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {items.map((n: any) => (
              <li
                key={n.id}
                onClick={() => n.status !== 'READ' && handleRead(n.id)}
                className={`px-4 py-3 flex items-start gap-3 transition-colors ${n.status !== 'READ' ? 'bg-muted/50 cursor-pointer hover:bg-accent' : 'cursor-default'}`}
              >
                <div className={`mt-0.5 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${TYPE_COLORS[n.type] || 'bg-muted text-foreground'}`}>
                  {n.type || 'SYSTEM'}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground">{n.title}</p>
                  <p className="text-sm text-muted-foreground">{n.body}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{format(new Date(n.createdAt), 'MMM d, hh:mm a')}</p>
                </div>
                {n.status !== 'READ' ? <Badge variant="blue">New</Badge> : <Badge variant="gray">Read</Badge>}
              </li>
            ))}
          </ul>
        )}
        {items.length > 0 && data?.meta && (
          <div className="flex items-center justify-between px-4 py-3 border-t">
            <button
              disabled={!data.meta.hasPrev}
              onClick={() => setPage(page - 1)}
              className="text-sm text-primary disabled:opacity-40"
            >
              Previous
            </button>
            <span className="text-sm text-muted-foreground">Page {data.meta.page} of {data.meta.totalPages}</span>
            <button
              disabled={!data.meta.hasNext}
              onClick={() => setPage(page + 1)}
              className="text-sm text-primary disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}
      </Card>
    </div>
  );
}
