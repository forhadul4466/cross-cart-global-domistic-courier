import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useCurrentUser, useParcels, usePagination, useDebounce, useSortParcels } from '@crosscart/hooks';
import { DataTable, Button, PageHeader, StatusBadge, toast } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { ArrowDownToLine, PackageCheck, RefreshCw } from 'lucide-react';
import { format } from 'date-fns';
import { useActiveHubId } from '../hooks/useActiveHub';
import HubScopeRequired from '../components/HubScopeRequired';
import { ParcelDetailButton } from '../components/ParcelDetail';
import AutoCaptureScanner from '../components/AutoCaptureScanner';

const getCurrentPosition = (): Promise<{ latitude: number; longitude: number } | null> =>
  new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8000 },
    );
  });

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
  columnHelper.accessor('createdAt', { header: 'Arrived', cell: (info) => format(new Date(info.getValue()), 'MMM d, hh:mm a') }),
  columnHelper.display({ header: 'Actions', cell: (info) => <ParcelDetailButton parcelId={info.row.original.id} /> }),
];

export default function IncomingParcels() {
  const queryClient = useQueryClient();
  const user = useCurrentUser();
  const hubId = useActiveHubId();
  const { page, setPage, queryParams } = usePagination();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<any[]>([]);
  const debouncedSearch = useDebounce(search);
  const sortParcels = useSortParcels();
  const [photo, setPhoto] = useState('');
  const { data, isLoading, refetch } = useParcels({
    ...queryParams,
    // Both arrival states at this hub are awaiting sorting — source-hub
    // arrivals (ARRIVED_HUB) and destination-hub arrivals.
    statuses: 'ARRIVED_HUB,ARRIVED_DESTINATION_HUB',
    hubId: hubId || undefined,
    search: debouncedSearch || undefined,
    include: 'merchant',
  });

  // No hub context — admins pick a hub, hub staff must be assigned first.
  if (!hubId) {
    return (
      <div className="space-y-6">
        <PageHeader title="Incoming Parcels" subtitle="Parcels just received at this hub — awaiting sorting" />
        <HubScopeRequired />
      </div>
    );
  }

  const handleSort = async () => {
    if (selected.length === 0) return;
    if (!photo) {
      toast.error('Scan a parcel first', 'The sort photo is taken automatically by the scanner above.');
      return;
    }
    const location = await getCurrentPosition();
    try {
      const result: any = await sortParcels.mutateAsync({
        hubId,
        parcelIds: selected.map((p: any) => p.id),
        photo,
        ...(location ? { latitude: location.latitude, longitude: location.longitude } : {}),
      });
      const sortedCount = Number(result?.sorted ?? 0);
      const skipped = result?.skipped ?? [];
      if (skipped.length > 0) {
        const byReason = skipped.reduce((acc: Record<string, number>, s: any) => {
          acc[s.reason] = (acc[s.reason] || 0) + 1;
          return acc;
        }, {});
        const reasons = Object.entries(byReason)
          .map(([reason, count]) => `${count} ${String(reason).replace(/_/g, ' ').toLowerCase()}`)
          .join(', ');
        toast.error(`${sortedCount} sorted, ${skipped.length} skipped (${reasons})`);
      } else {
        toast.success(`${sortedCount} parcel(s) marked as sorted`);
      }
      setSelected([]);
      setPhoto('');
      queryClient.invalidateQueries({ queryKey: ['hubs'] });
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Failed to sort parcels');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Incoming Parcels"
        subtitle="Parcels just received at this hub (handover received) — awaiting sorting"
        actions={
          <div className="flex gap-2">
            <Button
              variant="outline"
              icon={<RefreshCw className="h-4 w-4" />}
              onClick={async () => { setSelected([]); await refetch(); toast.success('Refreshed'); }}
            >
              Refresh
            </Button>
            <Button
              variant="primary"
              icon={<PackageCheck className="h-4 w-4" />}
              onClick={handleSort}
              disabled={selected.length === 0}
              isLoading={sortParcels.isPending}
            >
              Sort Selected ({selected.length})
            </Button>
          </div>
        }
      />

      <AutoCaptureScanner hubId={hubId} onPhotoSaved={setPhoto} />

      <DataTable
        columns={columns}
        data={data?.data ?? []}
        isLoading={isLoading}
        total={data?.meta?.total}
        page={page}
        onPageChange={setPage}
        searchable
        selectable
        onSelectionChange={setSelected}
        searchPlaceholder="Search by tracking number, sender, or recipient..."
        onSearch={(q) => { setSearch(q); setPage(1); }}
        emptyMessage="No incoming parcels found"
      />
    </div>
  );
}
