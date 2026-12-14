import React, { useState } from 'react';
import { PageHeader, DataTable, Badge, Card, CardContent, Spinner, StatCard } from '@crosscart/ui';
import { useMerchantCommissionReport } from '@crosscart/hooks';
import { ColumnDef } from '@tanstack/react-table';
import { DollarSign, TrendingUp, Percent, Package } from 'lucide-react';

interface MerchantCommission {
  id: string;
  merchant: { id: string; companyName?: string; phone?: string } | null;
  merchantId: string;
  totalDeliveries: number;
  totalRevenue: number;
  commissionRate: number;
  commissionAmount: number;
  netEarnings: number;
  status: string;
}

export default function MerchantCommissions() {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const { data, isLoading, isError, refetch } = useMerchantCommissionReport({
    ...(fromDate ? { fromDate } : {}),
    ...(toDate ? { toDate } : {}),
  });

  const merchants: MerchantCommission[] = data?.merchants ?? [];
  const summary = data?.summary ?? {};

  const columns: ColumnDef<MerchantCommission>[] = [
    {
      header: 'Merchant',
      accessorKey: 'merchant.companyName',
      enableSorting: true,
      cell: ({ row }) => row.original.merchant?.companyName || row.original.merchantId || '—',
    },
    { header: 'Deliveries', accessorKey: 'totalDeliveries', enableSorting: true },
    {
      header: 'Total Revenue',
      accessorKey: 'totalRevenue',
      enableSorting: true,
      cell: ({ row }) => `৳${(row.original.totalRevenue ?? 0).toLocaleString()}`,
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
      cell: ({ row }) => <span className="font-medium text-primary">৳{(row.original.commissionAmount ?? 0).toLocaleString()}</span>,
    },
    {
      header: 'Net Earnings',
      accessorKey: 'netEarnings',
      enableSorting: true,
      cell: ({ row }) => `৳${(row.original.netEarnings ?? 0).toLocaleString()}`,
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
        title="Merchant Commissions"
        subtitle="Merchant commission breakdown and earnings from delivered parcels"
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Deliveries" value={summary.totalDeliveries ?? 0} icon={<Package className="h-5 w-5" />} />
        <StatCard label="Total Revenue" value={`৳${(summary.totalRevenue ?? 0).toLocaleString()}`} icon={<DollarSign className="h-5 w-5" />} />
        <StatCard label="Total Commission" value={`৳${(summary.totalCommission ?? 0).toLocaleString()}`} icon={<Percent className="h-5 w-5" />} />
        <StatCard label="Net Earnings" value={`৳${(summary.totalNet ?? 0).toLocaleString()}`} icon={<TrendingUp className="h-5 w-5" />} />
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
            data={merchants}
            isLoading={isLoading}
            isError={isError}
            onRetry={refetch}
            pageSize={20}
            emptyMessage="No merchant commissions for this period"
          />
        </CardContent>
      </Card>
    </div>
  );
}
