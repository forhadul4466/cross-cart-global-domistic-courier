import React, { useState } from 'react';
import { PageHeader, DataTable, Badge, Card, CardContent, Spinner, StatCard } from '@crosscart/ui';
import { useRiderCommissionReport } from '@crosscart/hooks';
import { ColumnDef } from '@tanstack/react-table';
import { DollarSign, TrendingUp, Percent, Package } from 'lucide-react';

interface RiderCommission {
  id: string;
  rider: { id: string; name?: string; phone?: string } | null;
  riderId: string;
  totalDeliveries: number;
  totalEarnings: number;
  commissionRate: number;
  commissionAmount: number;
  tips: number;
  netPayable: number;
  status: string;
}

export default function RiderCommissions() {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const { data, isLoading, isError, refetch } = useRiderCommissionReport({
    ...(fromDate ? { fromDate } : {}),
    ...(toDate ? { toDate } : {}),
  });

  const riders: RiderCommission[] = data?.riders ?? [];
  const summary = data?.summary ?? {};

  const columns: ColumnDef<RiderCommission>[] = [
    {
      header: 'Rider',
      accessorKey: 'rider.name',
      enableSorting: true,
      cell: ({ row }) => row.original.rider?.name || row.original.riderId || '—',
    },
    { header: 'Deliveries', accessorKey: 'totalDeliveries', enableSorting: true },
    {
      header: 'Total Earnings',
      accessorKey: 'totalEarnings',
      enableSorting: true,
      cell: ({ row }) => `৳${(row.original.totalEarnings ?? 0).toLocaleString()}`,
    },
    {
      header: 'Rate',
      accessorKey: 'commissionRate',
      cell: ({ row }) => <span className="font-medium">{row.original.commissionRate}%</span>,
    },
    {
      header: 'Commission',
      accessorKey: 'commissionAmount',
      enableSorting: true,
      cell: ({ row }) => <span className="font-medium text-purple-600">৳{(row.original.commissionAmount ?? 0).toLocaleString()}</span>,
    },
    {
      header: 'Net Payable',
      accessorKey: 'netPayable',
      enableSorting: true,
      cell: ({ row }) => <span className="font-semibold">৳{(row.original.netPayable ?? 0).toLocaleString()}</span>,
    },
    {
      header: 'Status',
      accessorKey: 'status',
      cell: ({ row }) => (
        <Badge className={row.original.status === 'PAID' ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'}>
          {row.original.status}
        </Badge>
      ),
    },
  ];

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Rider Commissions"
        subtitle="Rider commission breakdown and earnings from delivered parcels"
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Deliveries" value={summary.totalDeliveries ?? 0} icon={<Package className="h-5 w-5" />} />
        <StatCard label="Total Earnings" value={`৳${(summary.totalEarnings ?? 0).toLocaleString()}`} icon={<DollarSign className="h-5 w-5" />} />
        <StatCard label="Total Commission" value={`৳${(summary.totalCommission ?? 0).toLocaleString()}`} icon={<Percent className="h-5 w-5" />} />
        <StatCard label="Net Payable" value={`৳${(summary.totalNet ?? 0).toLocaleString()}`} icon={<TrendingUp className="h-5 w-5" />} />
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-end">
        <label className="block text-xs font-medium text-muted-foreground">
          From
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring" />
        </label>
        <label className="block text-xs font-medium text-muted-foreground">
          To
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring" />
        </label>
        {(fromDate || toDate) && (
          <button type="button" onClick={() => { setFromDate(''); setToDate(''); }}
            className="text-sm text-muted-foreground hover:text-foreground">Clear</button>
        )}
      </div>

      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={riders}
            isLoading={isLoading}
            isError={isError}
            onRetry={refetch}
            pageSize={20}
            emptyMessage="No rider commissions for this period"
          />
        </CardContent>
      </Card>
    </div>
  );
}
