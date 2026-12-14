import React, { useState } from 'react';
import { useCurrentUser, useManifests, useDispatchManifest, usePagination } from '@crosscart/hooks';
import { DataTable, Button, PageHeader, StatusBadge, Badge, toast } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { Truck } from 'lucide-react';
import { format } from 'date-fns';
import DispatchModal from '../components/DispatchModal';
import { useActiveHubId } from '../hooks/useActiveHub';
import HubScopeRequired from '../components/HubScopeRequired';

const columnHelper = createColumnHelper<any>();

export default function OutgoingTransfers() {
  const user = useCurrentUser();
  const hubId = useActiveHubId();
  const isAdmin = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN';
  const { page, setPage, queryParams } = usePagination();
  const { data, isLoading } = useManifests({ ...queryParams, sourceHubId: hubId || undefined });
  const dispatchManifest = useDispatchManifest();
  const [dispatchRow, setDispatchRow] = useState<any | null>(null);

  const handleDispatch = async (row: any, payload: { vehicleInfo?: string; driverInfo?: string; notes?: string }) => {
    try {
      await dispatchManifest.mutateAsync({ manifestId: row.id, ...payload });
      toast.success('Transfer dispatched');
      setDispatchRow(null);
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Failed to dispatch transfer');
    }
  };

  const columns = [
    columnHelper.accessor('manifestNumber', { header: 'Manifest #', cell: (info) => (
      <span className="font-mono text-sm font-medium text-primary">{info.getValue()}</span>
    )}),
    columnHelper.accessor('destinationHub.name', { header: 'Destination Hub', cell: (info) => info.getValue() || '—' }),
    columnHelper.accessor('totalParcels', { header: 'Parcels', cell: (info) => <Badge variant="blue">{info.getValue() ?? 0}</Badge> }),
    columnHelper.accessor('totalWeight', { header: 'Weight', cell: (info) => `${info.getValue() ?? 0} kg` }),
    columnHelper.accessor('status', { header: 'Status', cell: (info) => <StatusBadge status={info.getValue()} /> }),
    columnHelper.accessor('createdAt', { header: 'Created', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, hh:mm a') : '—' }),
    columnHelper.accessor('dispatchedAt', { header: 'Dispatched', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, hh:mm a') : '—' }),
    columnHelper.display({
      id: 'actions',
      header: 'Actions',
      cell: (info) => {
        const row = info.row.original;
        const canDispatch = isAdmin || (row.sourceHub?.id ?? row.sourceHubId) === hubId;
        return (
          <div className="flex gap-1">
            {row.status === 'CREATED' && canDispatch && (
              <Button
                variant="ghost"
                size="xs"
                icon={<Truck className="h-3.5 w-3.5 text-primary" />}
                title="Dispatch"
                onClick={() => setDispatchRow(row)}
              />
            )}
          </div>
        );
      },
    }),
  ];

  if (!hubId) return <HubScopeRequired />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Outgoing Transfers"
        subtitle="Manifests sent from this hub"
      />

      <DataTable
        columns={columns}
        data={data?.data ?? []}
        isLoading={isLoading}
        total={data?.meta?.total}
        page={page}
        onPageChange={setPage}
        emptyMessage="No outgoing transfers found"
      />

      <DispatchModal
        open={!!dispatchRow}
        onClose={() => setDispatchRow(null)}
        loading={dispatchManifest.isPending}
        onConfirm={(payload) => dispatchRow && handleDispatch(dispatchRow, payload)}
      />
    </div>
  );
}
