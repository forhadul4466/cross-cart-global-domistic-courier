'use client';

import { useMemo, useState } from 'react';
import { StatCard, DataTable, EmptyState, toast } from '@crosscart/ui';
import { formatCurrency, formatDate } from '@crosscart/utils';
import { useAuth } from '@crosscart/auth';
import { useMerchantInvoices, usePagination } from '@crosscart/hooks';
import { FileText, Receipt, Clock, CheckCircle2 } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';

const STATUS_STYLES: Record<string, string> = {
  PENDING: 'bg-amber-50 text-amber-700 border border-amber-200',
  ISSUED: 'bg-muted text-primary border border-border',
  PAID: 'bg-green-50 text-green-700 border border-green-200',
  OVERDUE: 'bg-red-50 text-red-700 border border-red-200',
  VOID: 'bg-ink-100 text-ink-600',
  CANCELLED: 'bg-ink-100 text-ink-600',
};

const FILTERS = ['ALL', 'PENDING', 'PAID', 'OVERDUE'] as const;

export default function InvoicesPage() {
  const user = useAuth((s) => s.user);
  const merchantId = user?.merchantId || '';
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('ALL');

  const { queryParams, setPage, setFilters } = usePagination(1, 10);
  const { data: invoices, isLoading, isError, refetch } = useMerchantInvoices(merchantId, queryParams);

  const exportInvoices = () => {
    const rows = invoices?.data ?? [];
    if (rows.length === 0) {
      toast.info('No invoices to export');
      return;
    }
    const headers = ['Invoice #', 'Period Start', 'Period End', 'Type', 'Total', 'Status'];
    const lines = [headers.join(',')].concat(
      rows.map((invoice: any) => [
        invoice.invoiceNumber,
        invoice.periodStart ? formatDate(invoice.periodStart) : '',
        invoice.periodEnd ? formatDate(invoice.periodEnd) : '',
        invoice.type || 'MONTHLY',
        invoice.totalAmount ?? 0,
        invoice.status,
      ].map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',')),
    );
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `invoices-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const columns: ColumnDef<any>[] = useMemo(() => [
    {
      header: 'Invoice #',
      accessorKey: 'invoiceNumber',
      cell: ({ row }) => <span className="font-mono text-sm font-medium text-brand-600">{row.original.invoiceNumber}</span>,
    },
    {
      header: 'Period',
      accessorKey: 'periodStart',
      cell: ({ row }) => (
        <span className="text-sm text-ink-600">{formatDate(row.original.periodStart)} - {formatDate(row.original.periodEnd)}</span>
      ),
    },
    {
      header: 'Type',
      accessorKey: 'type',
      cell: ({ row }) => (
        <span className="mp-badge bg-ink-100 text-ink-600">{row.original.type || 'MONTHLY'}</span>
      ),
    },
    {
      header: 'Total',
      accessorKey: 'totalAmount',
      cell: ({ row }) => <span className="text-sm font-semibold text-ink-900">{formatCurrency(row.original.totalAmount)}</span>,
    },
    {
      header: 'Status',
      accessorKey: 'status',
      cell: ({ row }) => (
        <span className={`mp-badge ${STATUS_STYLES[row.original.status] || 'bg-ink-100 text-ink-600'}`}>{row.original.status}</span>
      ),
    },
    {
      header: 'Due Date',
      accessorKey: 'dueDate',
      cell: ({ row }) => <span className="text-sm text-ink-500">{row.original.dueDate ? formatDate(row.original.dueDate) : '-'}</span>,
    },
    {
      header: 'Issued',
      accessorKey: 'createdAt',
      cell: ({ row }) => <span className="text-sm text-ink-500">{formatDate(row.original.createdAt)}</span>,
    },
  ], []);

  const rows = invoices?.data || [];
  const totalAmount = rows.reduce((s: number, r: any) => s + (Number(r.totalAmount) || 0), 0);
  const pendingAmount = rows.reduce((s: number, r: any) => s + (r.status !== 'PAID' ? Number(r.totalAmount) || 0 : 0), 0);
  const paidCount = rows.filter((r: any) => r.status === 'PAID').length;

  const handleFilter = (f: (typeof FILTERS)[number]) => {
    setFilter(f);
    setPage(1);
    if (f === 'ALL') setFilters({});
    else setFilters({ status: f });
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-brand-600">Finance</p>
        <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink-900">Invoices</h1>
        <p className="mt-1 text-sm text-ink-500">Review the invoices generated for your delivered parcels.</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Invoices (this page)"
          value={isLoading ? '-' : String(rows.length)}
          icon={<Receipt className="h-5 w-5" />}
        />
        <StatCard
          label="Amount (this page)"
          value={isLoading ? '-' : formatCurrency(totalAmount)}
          icon={<FileText className="h-5 w-5" />}
        />
        <StatCard
          label="Outstanding (this page)"
          value={isLoading ? '-' : formatCurrency(pendingAmount)}
          icon={<Clock className="h-5 w-5" />}
        />
        <StatCard
          label="Paid (this page)"
          value={isLoading ? '-' : String(paidCount)}
          icon={<CheckCircle2 className="h-5 w-5" />}
        />
      </div>

      <div className="mp-card overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-ink-100 p-5 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-base font-semibold text-ink-900">All Invoices</h3>
          <div className="flex flex-wrap items-center gap-2">
            {FILTERS.map((f) => (
              <button
                key={f}
                onClick={() => handleFilter(f)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  filter === f ? 'bg-brand-600 text-white shadow-sm shadow-brand-600/30' : 'bg-ink-100 text-ink-600 hover:bg-ink-200'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>
        <DataTable
          columns={columns}
          data={rows}
          isLoading={isLoading}
          isError={isError}
          onRetry={() => refetch()}
          total={invoices?.meta?.total}
          page={invoices?.meta?.page || 1}
          onPageChange={setPage}
          pageSize={10}
          onExport={exportInvoices}
          emptyMessage="No invoices yet. Invoices are generated from your delivered parcels."
        />
      </div>

      {!isLoading && rows.length === 0 && (
        <EmptyState
          title="No invoices"
          description="Once your parcels are delivered, invoices will appear here automatically."
        />
      )}
    </div>
  );
}
