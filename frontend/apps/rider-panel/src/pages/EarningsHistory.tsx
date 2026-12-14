import React from 'react';
import { useRiderEarnings, useRiderMe } from '@crosscart/hooks';
import { PageHeader, DataTable, Badge, StatCard, Spinner, EmptyState } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { DollarSign, TrendingUp, Calendar, Wallet } from 'lucide-react';
import { format, isSameMonth } from 'date-fns';

const columnHelper = createColumnHelper<any>();

const columns = [
  columnHelper.accessor('createdAt', {
    header: 'Date',
    cell: (info) => (info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy') : '—'),
  }),
  columnHelper.accessor('type', {
    header: 'Type',
    cell: (info) => (info.getValue() || 'Delivery')?.replace(/_/g, ' '),
  }),
  columnHelper.accessor('amount', {
    header: 'Earnings',
    cell: (info) => <span className="font-medium text-green-600">৳{Number(info.getValue() ?? 0).toLocaleString()}</span>,
  }),
  columnHelper.accessor('status', {
    header: 'Status',
    cell: (info) => {
      const status = info.getValue() || 'COMPLETED';
      return <Badge variant={status === 'PENDING' ? 'yellow' : 'green'}>{status.replace(/_/g, ' ')}</Badge>;
    },
  }),
];

export default function EarningsHistory() {
  const { data: rider } = useRiderMe();
  const { data, isLoading } = useRiderEarnings(rider?.id ?? '', { limit: 100 });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    );
  }

  const earnings = data?.data ?? [];
  const thisMonth = earnings.filter((e: any) => e.createdAt && isSameMonth(new Date(e.createdAt), new Date()));
  const thisMonthTotal = thisMonth.reduce((sum: number, e: any) => sum + (Number(e.amount) || 0), 0);
  const avgPerTrip = earnings.length > 0
    ? Math.round(earnings.reduce((sum: number, e: any) => sum + (Number(e.amount) || 0), 0) / earnings.length)
    : 0;
  const lastEarning = earnings.length > 0 ? earnings[0] : null;

  return (
    <div className="space-y-4">
      <PageHeader title="Earnings History" subtitle="Earnings and payout status" />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="This Month" value={`৳${thisMonthTotal.toLocaleString()}`} icon={<DollarSign className="h-5 w-5" />} />
        <StatCard label="Avg per Trip" value={`৳${avgPerTrip.toLocaleString()}`} icon={<TrendingUp className="h-5 w-5" />} />
        <StatCard
          label="Last Earning"
          value={lastEarning?.createdAt ? format(new Date(lastEarning.createdAt), 'MMM d') : '—'}
          icon={<Calendar className="h-5 w-5" />}
        />
      </div>

      <div className="space-y-3 md:hidden">
        {earnings.length === 0 ? (
          <EmptyState
            icon={<Wallet className="h-12 w-12" />}
            title="No earnings yet"
            description="Your delivery earnings will appear here."
          />
        ) : (
          earnings.map((e: any) => {
            const status = e.status || 'COMPLETED';
            return (
              <div key={e.id} className="rounded-2xl border border-default-100 bg-card p-4 shadow-sm">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-default-900">
                      {(e.type || 'Delivery').replace(/_/g, ' ')}
                    </p>
                    <p className="text-xs text-default-500">
                      {e.createdAt ? format(new Date(e.createdAt), 'MMM d, yyyy · hh:mm a') : '—'}
                    </p>
                  </div>
                  <Badge variant={status === 'PENDING' ? 'yellow' : 'green'}>{status.replace(/_/g, ' ')}</Badge>
                </div>
                <p className="mt-2 text-xl font-bold text-green-600">৳{Number(e.amount ?? 0).toLocaleString()}</p>
              </div>
            );
          })
        )}
      </div>

      <div className="hidden md:block">
        <DataTable columns={columns} data={earnings} emptyMessage="No earnings recorded yet" />
      </div>
    </div>
  );
}
