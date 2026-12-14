'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { StatusBadge, DataTable } from '@crosscart/ui';
import { useParcels, usePagination } from '@crosscart/hooks';
import { formatDate, formatCurrency } from '@crosscart/utils';
import { Plus, ExternalLink, Printer, Clock, RotateCcw } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';
import { useMerchantVerification } from '@/components/useMerchantVerification';
import { PendingApprovalBanner } from '@/components/PendingApprovalBanner';

const PARCEL_STATUSES = [
  'CREATED',
  'PICKUP_REQUESTED',
  'PICKUP_ASSIGNED',
  'PICKED_UP',
  'ARRIVED_HUB',
  'SORTED',
  'DISPATCHED',
  'IN_TRANSIT',
  'ARRIVED_DESTINATION_HUB',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'FAILED_DELIVERY',
  'RETURN_REQUESTED',
  'RETURNED',
  'CANCELLED',
];

const PRIORITY_STYLES: Record<string, string> = {
  STANDARD: 'bg-ink-100 text-ink-600',
  EXPRESS: 'bg-amber-50 text-amber-700 border border-amber-200',
  SAME_DAY: 'bg-red-50 text-red-700 border border-red-200',
  SCHEDULED: 'bg-purple-50 text-purple-700 border border-purple-200',
};

function PriorityBadge({ priority }: { priority: string }) {
  const cls = PRIORITY_STYLES[priority] || 'bg-ink-100 text-ink-600';
  return <span className={`mp-badge ${cls}`}>{priority}</span>;
}

export default function ParcelsPage() {
  const router = useRouter();
  const { queryParams, setPage } = usePagination(1, 20);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const { isVerified, status } = useMerchantVerification();

  const hasFilters = Boolean(statusFilter || fromDate || toDate);

  const params = useMemo(() => ({
    ...queryParams,
    ...(search ? { search } : {}),
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(fromDate ? { fromDate } : {}),
    ...(toDate ? { toDate } : {}),
  }), [queryParams, search, statusFilter, fromDate, toDate]);

  const clearFilters = () => {
    setStatusFilter('');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  const { data, isLoading } = useParcels(params);

  const columns: ColumnDef<any>[] = useMemo(() => [
    {
      header: 'Tracking #',
      accessorKey: 'trackingNumber',
      cell: ({ row }) => (
        <Link href={`/parcels/${row.original.id}`} className="font-mono text-sm font-medium text-brand-600 hover:text-brand-700">
          {row.original.trackingNumber}
        </Link>
      ),
    },
    {
      header: 'Recipient',
      accessorKey: 'recipientName',
      cell: ({ row }) => (
        <div>
          <p className="text-sm font-medium text-ink-900">{row.original.recipientName}</p>
          <p className="text-xs text-ink-500">{row.original.recipientPhone}</p>
        </div>
      ),
    },
    {
      header: 'Destination',
      accessorKey: 'recipientCity',
      cell: ({ row }) => (
        <span className="text-sm text-ink-600">{row.original.recipientCity}, {row.original.recipientDistrict}</span>
      ),
    },
    {
      header: 'Status',
      accessorKey: 'status',
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    },
    {
      header: 'COD',
      accessorKey: 'codAmount',
      cell: ({ row }) => <span className="text-sm font-medium text-ink-900">{formatCurrency(row.original.codAmount)}</span>,
    },
    {
      header: 'Priority',
      accessorKey: 'priority',
      cell: ({ row }) => <PriorityBadge priority={row.original.priority} />,
    },
    {
      header: 'Created',
      accessorKey: 'createdAt',
      cell: ({ row }) => <span className="text-sm text-ink-500">{formatDate(row.original.createdAt)}</span>,
    },
    {
      header: '',
      id: 'actions',
      cell: ({ row }) => (
        <Link href={`/parcels/${row.original.id}`} className="mp-btn-ghost !px-3 !py-1.5 text-xs">
          View <ExternalLink className="h-3.5 w-3.5" />
        </Link>
      ),
    },
  ], []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium text-brand-600">Parcels</p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink-900">My Parcels</h1>
          <p className="mt-1 text-sm text-ink-500">View and manage all your shipments.</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/parcels/labels/bulk" className="mp-btn-secondary">
            <Printer className="h-4 w-4" /> Print Labels
          </Link>
          {isVerified ? (
            <Link href="/parcels/create" className="mp-btn-primary">
              <Plus className="h-4 w-4" /> Create Parcel
            </Link>
          ) : (
            <div className="flex cursor-not-allowed items-center gap-2 rounded-xl bg-ink-100 px-4 py-2.5 text-sm font-semibold text-ink-400">
              <Clock className="h-4 w-4" /> Create Parcel
            </div>
          )}
        </div>
      </div>

      <PendingApprovalBanner status={status} />

      <div className="mp-card flex flex-col gap-3 p-4 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label className="mp-label">Status</label>
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="mp-input"
          >
            <option value="">All Statuses</option>
            {PARCEL_STATUSES.map((s) => (
              <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
            ))}
          </select>
        </div>
        <div className="flex-1">
          <label className="mp-label">From</label>
          <input type="date" value={fromDate} onChange={(e) => { setFromDate(e.target.value); setPage(1); }} className="mp-input" />
        </div>
        <div className="flex-1">
          <label className="mp-label">To</label>
          <input type="date" value={toDate} onChange={(e) => { setToDate(e.target.value); setPage(1); }} className="mp-input" />
        </div>
        {hasFilters && (
          <button onClick={clearFilters} className="mp-btn-secondary">
            <RotateCcw className="h-4 w-4" /> Reset
          </button>
        )}
      </div>

      <div className="mp-card overflow-hidden">
        <DataTable
          columns={columns}
          data={data?.data || []}
          isLoading={isLoading}
          total={data?.meta?.total}
          page={data?.meta?.page || 1}
          onPageChange={setPage}
          pageSize={20}
          searchable
          searchPlaceholder="Search by tracking number or recipient..."
          onSearch={(q) => { setSearch(q); setPage(1); }}
          onRowClick={(row) => router.push(`/parcels/${row.id}`)}
          emptyMessage="No parcels found. Create your first parcel to get started."
        />
      </div>
    </div>
  );
}
