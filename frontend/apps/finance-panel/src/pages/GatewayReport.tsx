import React, { useMemo, useState } from 'react';
import { useGatewayReport } from '@crosscart/hooks';
import { PageHeader, Card, CardContent, DataTable, StatCard, Badge } from '@crosscart/ui';
import { ColumnDef } from '@tanstack/react-table';
import { CreditCard, Percent, TrendingDown, Wallet } from 'lucide-react';
import { money, safeDate } from '../lib/format';

interface MethodRow {
  method: string;
  count: number;
  gross: number;
  fees: number;
  net: number;
}

interface PaymentRow {
  id: string;
  paymentNumber: string;
  amount: number;
  gatewayFee?: number;
  netAmount?: number;
  method: string;
  status: string;
  gatewayTransactionId?: string;
  completedAt?: string;
}

export default function GatewayReport() {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const { data, isLoading, isError, refetch } = useGatewayReport({
    ...(fromDate ? { fromDate } : {}),
    ...(toDate ? { toDate } : {}),
  });

  const summary = data?.summary ?? {};
  const methods: MethodRow[] = data?.byMethod ?? [];
  const payments: PaymentRow[] = useMemo(() => data?.payments ?? [], [data]);

  const methodColumns: ColumnDef<MethodRow>[] = [
    { header: 'Method', accessorKey: 'method', cell: ({ row }) => <Badge variant="gray">{row.original.method.replace(/_/g, ' ')}</Badge> },
    { header: 'Payments', accessorKey: 'count' },
    { header: 'Gross', accessorKey: 'gross', cell: ({ row }) => money(row.original.gross) },
    { header: 'Gateway fees', accessorKey: 'fees', cell: ({ row }) => <span className="text-red-600">{money(row.original.fees)}</span> },
    { header: 'Net', accessorKey: 'net', cell: ({ row }) => <span className="font-semibold text-green-700">{money(row.original.net)}</span> },
  ];

  const paymentColumns: ColumnDef<PaymentRow>[] = [
    { header: 'Payment #', accessorKey: 'paymentNumber', cell: ({ row }) => <span className="font-mono text-xs">{row.original.paymentNumber}</span> },
    { header: 'Method', accessorKey: 'method' },
    { header: 'Gross', accessorKey: 'amount', cell: ({ row }) => money(row.original.amount) },
    { header: 'Fee', accessorKey: 'gatewayFee', cell: ({ row }) => money(row.original.gatewayFee || 0) },
    { header: 'Net', accessorKey: 'netAmount', cell: ({ row }) => money(row.original.netAmount ?? row.original.amount) },
    { header: 'Gateway txn', accessorKey: 'gatewayTransactionId', cell: ({ row }) => <span className="font-mono text-[11px]">{row.original.gatewayTransactionId || '—'}</span> },
    { header: 'Completed', accessorKey: 'completedAt', cell: ({ row }) => safeDate(row.original.completedAt, 'MMM d, yyyy HH:mm') },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Gateway Fees & Net Settlement" subtitle="Gross collections, gateway fees and net received by method" />

      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-end">
        <label className="block text-xs font-medium text-muted-foreground">
          From
          <input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} className="mt-1 block w-full rounded-lg border border-border px-3 py-2 text-sm" />
        </label>
        <label className="block text-xs font-medium text-muted-foreground">
          To
          <input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} className="mt-1 block w-full rounded-lg border border-border px-3 py-2 text-sm" />
        </label>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Completed Payments" value={summary.count ?? 0} icon={<CreditCard className="h-5 w-5" />} />
        <StatCard label="Gross Collected" value={money(summary.gross ?? 0)} icon={<Wallet className="h-5 w-5" />} />
        <StatCard label="Gateway Fees" value={money(summary.fees ?? 0)} icon={<Percent className="h-5 w-5" />} />
        <StatCard label="Net Received" value={money(summary.net ?? 0)} icon={<TrendingDown className="h-5 w-5" />} />
      </div>

      <Card>
        <CardContent>
          <h3 className="mb-3 font-semibold">By payment method</h3>
          <DataTable columns={methodColumns} data={methods} isLoading={isLoading} isError={isError} onRetry={refetch} pageSize={10} emptyMessage="No completed payments in this period" />
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <h3 className="mb-3 font-semibold">Completed payments</h3>
          <DataTable columns={paymentColumns} data={payments} isLoading={isLoading} isError={isError} onRetry={refetch} pageSize={20} emptyMessage="No completed payments in this period" />
        </CardContent>
      </Card>
    </div>
  );
}
