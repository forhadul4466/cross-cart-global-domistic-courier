import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useMyDeliveries } from '@crosscart/hooks';
import { PageHeader, DataTable, Badge, Spinner, EmptyState } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { format } from 'date-fns';
import { Package } from 'lucide-react';

const columnHelper = createColumnHelper<any>();

const statusColor: Record<string, string> = {
  DELIVERED: 'green',
  FAILED: 'red',
  FAILED_DELIVERY: 'red',
  CANCELLED: 'gray',
  RETURNED: 'yellow',
};

const columns = [
  columnHelper.accessor('trackingNumber', {
    header: 'Tracking #',
    cell: (info) => info.getValue() || (info.row.original.parcel?.trackingNumber) || info.row.original.id || '—',
  }),
  columnHelper.accessor('recipientName', {
    header: 'Recipient',
    cell: (info) => info.getValue() || info.row.original.recipient || info.row.original.parcel?.recipientName || '—',
  }),
  columnHelper.accessor('recipientAddress', {
    header: 'Address',
    cell: (info) => info.getValue() || info.row.original.parcel?.recipientAddress || '—',
  }),
  columnHelper.accessor('deliveredAt', {
    header: 'Date',
    cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy') : '—',
  }),
  columnHelper.accessor('status', {
    header: 'Status',
    cell: (info) => <Badge variant={(statusColor[info.getValue()] || 'gray') as any}>{info.getValue()?.replace(/_/g, ' ')}</Badge>,
  }),
  columnHelper.accessor('earnings', {
    header: 'Earnings',
    cell: (info) => {
      const raw = info.getValue();
      if (raw == null) return <span className="text-muted-foreground">—</span>;
      return <span className="font-medium text-green-600">৳{Number(raw).toLocaleString()}</span>;
    },
  }),
];

export default function DeliveryHistory() {
  const navigate = useNavigate();
  const { data, isLoading } = useMyDeliveries({ limit: 100 });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    );
  }

  const deliveries = (data?.data ?? []).filter(
    (d: any) => !['ASSIGNED', 'IN_TRANSIT'].includes(d.status),
  );

  return (
    <div className="space-y-4">
      <PageHeader title="Delivery History" subtitle="Past delivery records" />

      <div className="space-y-3 md:hidden">
        {deliveries.length === 0 ? (
          <EmptyState
            icon={<Package className="h-12 w-12" />}
            title="No delivered parcels"
            description="Completed deliveries will appear here."
          />
        ) : (
          deliveries.map((d: any) => {
            const tracking = d.trackingNumber || d.parcel?.trackingNumber || d.id;
            const recipient = d.recipientName || d.recipient || d.parcel?.recipientName || 'Recipient';
            const address = d.recipientAddress || d.parcel?.recipientAddress || 'No address';
            const date = d.deliveredAt || d.createdAt ? format(new Date(d.deliveredAt || d.createdAt), 'MMM d, yyyy') : '—';
            const rawEarning = d.earnings ?? d.parcel?.riderEarning;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => navigate(`/deliveries/${d.id}`)}
                className="w-full rounded-2xl border border-default-100 bg-card p-4 text-left shadow-sm transition-colors hover:bg-default-50"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-default-900">{tracking}</p>
                    <p className="truncate text-sm text-default-500">{recipient}</p>
                  </div>
                  <Badge variant={(statusColor[d.status] || 'gray') as any}>
                    {d.status?.replace(/_/g, ' ') || '—'}
                  </Badge>
                </div>
                <p className="mt-2 line-clamp-2 text-sm text-default-500">{address}</p>
                <div className="mt-3 flex items-center justify-between text-xs text-default-500">
                  <span>{date}</span>
                  <span className="text-sm font-semibold text-green-600">
                    {rawEarning == null ? '—' : `৳${Number(rawEarning).toLocaleString()}`}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>

      <div className="hidden md:block">
        <DataTable columns={columns} data={deliveries} emptyMessage="No delivered parcels found" />
      </div>
    </div>
  );
}
