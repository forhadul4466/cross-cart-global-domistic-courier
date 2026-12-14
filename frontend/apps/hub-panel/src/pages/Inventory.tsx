import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useCurrentUser, useHubStats, useParcels, usePagination, useDebounce } from '@crosscart/hooks';
import { DataTable, Button, PageHeader, Card, StatusBadge, toast } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { Package, RefreshCw, Warehouse } from 'lucide-react';
import { format, differenceInDays } from 'date-fns';
import { useActiveHubId } from '../hooks/useActiveHub';
import HubScopeRequired from '../components/HubScopeRequired';
import { ParcelDetailButton } from '../components/ParcelDetail';

const columnHelper = createColumnHelper<any>();

const columns = [
  columnHelper.accessor('trackingNumber', { header: 'Tracking #', cell: (info) => (
    <span className="font-mono text-sm font-medium text-primary">{info.getValue()}</span>
  )}),
  columnHelper.accessor('merchant.companyName', { header: 'Merchant', cell: (info) => {
    const row = info.row.original;
    return row.merchant?.companyName || row.senderName || '—';
  } }),
  columnHelper.accessor('recipientName', { header: 'Recipient' }),
  columnHelper.accessor('recipientCity', { header: 'Destination' }),
  columnHelper.accessor('weight', { header: 'Weight', cell: (info) => `${info.getValue()} kg` }),
  columnHelper.accessor('codAmount', { header: 'COD', cell: (info) => `৳${info.getValue()?.toLocaleString() || '0'}` }),
  columnHelper.accessor('status', { header: 'Status', cell: (info) => <StatusBadge status={info.getValue()} /> }),
  columnHelper.accessor('createdAt', {
    header: 'Arrived',
    cell: (info) => {
      const d = new Date(info.getValue());
      const days = differenceInDays(new Date(), d);
      return (
        <div>
          <p className="text-sm text-foreground">{format(d, 'MMM d, yyyy')}</p>
          <p className={`text-xs ${days > 3 ? 'text-red-500 font-semibold' : 'text-muted-foreground'}`}>{days} days</p>
        </div>
      );
    },
  }),
  columnHelper.display({ header: 'Actions', cell: (info) => <ParcelDetailButton parcelId={info.row.original.id} /> }),
];

export default function Inventory() {
  const queryClient = useQueryClient();
  const user = useCurrentUser();
  const hubId = useActiveHubId();
  const { page, setPage, queryParams } = usePagination();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const debouncedSearch = useDebounce(search);
  const { data: stats } = useHubStats(hubId);
  const { data, isLoading } = useParcels({
    ...queryParams,
    statuses: 'ARRIVED_HUB,ARRIVED_DESTINATION_HUB,SORTED,RETURN_REQUESTED',
    search: debouncedSearch || undefined,
    include: 'merchant',
    hubId: hubId || undefined,
    ...(statusFilter ? { status: statusFilter } : {}),
  });

  // No hub context — admins pick a hub, hub staff must be assigned first.
  if (!hubId) {
    return (
      <div className="space-y-6">
        <PageHeader title="Inventory" subtitle="Parcels currently held at this hub" />
        <HubScopeRequired />
      </div>
    );
  }

  const capacity = Number(stats?.hub?.capacity) || 0;
  const utilization = capacity > 0 ? Math.min(100, Math.round(((stats?.currentOnHand ?? 0) / capacity) * 100)) : 0;
  const utilizationColor = utilization > 90 ? 'bg-red-500' : utilization > 70 ? 'bg-amber-500' : 'bg-green-500';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hub Inventory"
        subtitle="Parcels currently held at this hub"
        actions={
          <div className="flex gap-2">
            <Button variant="outline" icon={<RefreshCw className="h-4 w-4" />} onClick={async () => { await queryClient.invalidateQueries({ queryKey: ['parcels'] }); await queryClient.invalidateQueries({ queryKey: ['hubs'] }); toast.success('Refreshed'); }}>Refresh</Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Total On Hand</p>
              <p className="text-2xl font-bold text-foreground">{stats?.currentOnHand ?? 0}</p>
            </div>
            <Package className="h-6 w-6 text-primary" />
          </div>
        </Card>
        <Card className="p-4">
          <p className="text-sm text-muted-foreground">Awaiting Sorting</p>
          <p className="text-2xl font-bold text-yellow-600">{stats?.byStatus?.ARRIVED_HUB ?? 0}</p>
        </Card>
        <Card className="p-4">
          <p className="text-sm text-muted-foreground">Sorted / Ready</p>
          <p className="text-2xl font-bold text-green-600">{stats?.byStatus?.SORTED ?? 0}</p>
        </Card>
        <Card className="p-4">
          <p className="text-sm text-muted-foreground">Return Pending</p>
          <p className="text-2xl font-bold text-red-600">{stats?.byStatus?.RETURN_REQUESTED ?? 0}</p>
        </Card>
      </div>

      <Card className="p-4">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <Warehouse className="h-4 w-4 text-muted-foreground" />
            <p className="text-sm font-medium text-foreground">Capacity Utilization</p>
          </div>
          <p className="text-sm font-semibold text-foreground">{utilization}% ({stats?.currentOnHand ?? 0}/{capacity || '∞'})</p>
        </div>
        <div className="w-full h-3 bg-muted rounded-full overflow-hidden">
          <div className={`h-full rounded-full transition-all ${utilizationColor}`} style={{ width: `${utilization}%` }} />
        </div>
      </Card>

      <Card padding={false}>
        <DataTable
          columns={columns}
          data={data?.data ?? []}
          isLoading={isLoading}
          total={data?.meta?.total}
          page={page}
          onPageChange={setPage}
          searchable
          searchPlaceholder="Search inventory by tracking number or recipient..."
          onSearch={(q) => { setSearch(q); setPage(1); }}
          toolbar={
            <select
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
              className="rounded-lg border border-border bg-card px-3 py-2 text-sm focus:border-primary focus:outline-none"
            >
              <option value="">All On-Hand Statuses</option>
              <option value="ARRIVED_HUB">Arrived Hub</option>
              <option value="SORTED">Sorted</option>
              <option value="RETURN_REQUESTED">Return Requested</option>
            </select>
          }
          emptyMessage="No parcels in inventory"
        />
      </Card>
    </div>
  );
}
