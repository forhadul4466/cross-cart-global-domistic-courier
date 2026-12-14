'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { StatusBadge, DataTable } from '@crosscart/ui';
import { usePickups, usePagination } from '@crosscart/hooks';
import { useQueryClient } from '@tanstack/react-query';
import { formatDate } from '@crosscart/utils';
import { Plus, ExternalLink, Clock } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';
import { useMerchantVerification } from '@/components/useMerchantVerification';
import { PendingApprovalBanner } from '@/components/PendingApprovalBanner';

export default function PickupsPage() {
  const { queryParams, setPage, setFilters } = usePagination();
  const { isVerified, status } = useMerchantVerification();

  const { data, isLoading, isError, refetch } = usePickups(queryParams);

  const handleSearch = (query: string) => {
    setFilters(query ? { search: query } : {});
    setPage(1);
  };

  const columns: ColumnDef<any>[] = useMemo(() => [
    {
      header: 'Pickup ID',
      accessorKey: 'id',
      cell: ({ row }) => <span className="font-mono text-sm font-medium text-brand-600">#{(row.original.requestNumber || row.original.id || '').slice(0, 8)}</span>,
    },
    {
      header: 'Address',
      accessorKey: 'address',
      cell: ({ row }) => (
        <div>
          <p className="text-sm text-ink-900">{row.original.address}</p>
          <p className="text-xs text-ink-500">{row.original.city}, {row.original.district}</p>
        </div>
      ),
    },
    {
      header: 'Parcels',
      accessorKey: 'totalParcels',
      cell: ({ row }) => (
        <div>
          <span className="text-sm font-medium text-ink-900">{row.original.totalParcels ?? row.original.parcelCount ?? 1}</span>
          {typeof row.original.collectedParcels === 'number' && row.original.collectedParcels > 0 && (
            <p className="text-xs text-ink-500">{row.original.collectedParcels} collected</p>
          )}
        </div>
      ),
    },
    {
      header: 'Status',
      accessorKey: 'status',
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    },
    {
      header: 'Scheduled',
      accessorKey: 'pickupDate',
      cell: ({ row }) => <span className="text-sm text-ink-500">{formatDate(row.original.pickupDate ?? row.original.scheduledAt)}</span>,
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
        <Link href={`/pickups/${row.original.id}`} className="mp-btn-ghost !px-3 !py-1.5 text-xs">
          View <ExternalLink className="h-3.5 w-3.5" />
        </Link>
      ),
    },
  ], []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium text-brand-600">Pickups</p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink-900">Pickup Requests</h1>
          <p className="mt-1 text-sm text-ink-500">Manage parcel pickups from your location.</p>
        </div>
        {isVerified ? (
          <Link href="/pickups/schedule" className="mp-btn-primary">
            <Plus className="h-4 w-4" /> Request Pickup
          </Link>
        ) : (
          <div className="flex cursor-not-allowed items-center gap-2 rounded-xl bg-ink-100 px-4 py-2.5 text-sm font-semibold text-ink-400">
            <Clock className="h-4 w-4" /> Request Pickup
          </div>
        )}
      </div>

      <PendingApprovalBanner status={status} />

      <div className="mp-card overflow-hidden">
        <DataTable
          columns={columns}
          data={data?.data || []}
          isLoading={isLoading}
          isError={isError}
          onRetry={refetch}
          total={data?.meta?.total}
          page={data?.meta?.page || 1}
          onPageChange={setPage}
          pageSize={20}
          searchable
          searchPlaceholder="Search by request #, city or contact..."
          onSearch={handleSearch}
          emptyMessage="No pickup requests found."
        />
      </div>
    </div>
  );
}
