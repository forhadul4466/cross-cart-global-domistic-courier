import React, { useState } from 'react';
import { useCurrentUser, useManifests, useReceiveManifest, useVerifyManifest, usePagination } from '@crosscart/hooks';
import { DataTable, Button, PageHeader, StatusBadge, Badge, Modal, toast } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
import { format } from 'date-fns';
import { useActiveHubId } from '../hooks/useActiveHub';
import HubScopeRequired from '../components/HubScopeRequired';

const columnHelper = createColumnHelper<any>();

export default function IncomingTransfers() {
  const user = useCurrentUser();
  const hubId = useActiveHubId();
  const { page, setPage, queryParams } = usePagination();
  const { data, isLoading, refetch } = useManifests({ ...queryParams, destinationHubId: hubId || undefined });
  const receiveManifest = useReceiveManifest();
  const verifyManifest = useVerifyManifest();

  // Only the destination hub can receive/verify; admins are unrestricted.
  const isAdminRole = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN';
  const isMyDestination = (row: any) => isAdminRole || (row.destinationHub?.id ?? row.destinationHubId) === hubId;

  const run = async (fn: () => Promise<any>, msg: string) => {
    try {
      await fn();
      toast.success(msg);
      refetch();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Action failed');
    }
  };

  // Verify returns the reconciliation detail — show the exact missing/excess
  // tracking numbers instead of a bare "verified" toast.
  const [reconciliation, setReconciliation] = useState<{
    expected: number;
    received: number;
    missingParcels: string[];
    excessParcels: string[];
  } | null>(null);

  const handleVerify = async (manifestId: string) => {
    try {
      const result: any = await verifyManifest.mutateAsync(manifestId);
      const rec = result?.reconciliation;
      const missing = rec?.missingParcels ?? [];
      const excess = rec?.excessParcels ?? [];
      if (missing.length > 0 || excess.length > 0) {
        setReconciliation({
          expected: rec?.expected ?? 0,
          received: rec?.received ?? 0,
          missingParcels: missing,
          excessParcels: excess,
        });
      } else {
        toast.success('Transfer verified — all parcels matched');
      }
      refetch();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Failed to verify transfer');
    }
  };

  const columns = [
    columnHelper.accessor('manifestNumber', { header: 'Manifest #', cell: (info) => (
      <span className="font-mono text-sm font-medium text-primary">{info.getValue()}</span>
    )}),
    columnHelper.accessor('sourceHub.name', { header: 'Origin Hub', cell: (info) => info.getValue() || '—' }),
    columnHelper.accessor('totalParcels', { header: 'Parcels', cell: (info) => <Badge variant="blue">{info.getValue() ?? 0}</Badge> }),
    columnHelper.accessor('totalWeight', { header: 'Weight', cell: (info) => `${info.getValue() ?? 0} kg` }),
    columnHelper.accessor('status', { header: 'Status', cell: (info) => <StatusBadge status={info.getValue()} /> }),
    columnHelper.accessor('dispatchedAt', { header: 'Dispatched', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, hh:mm a') : '—' }),
    columnHelper.accessor('receivedAt', { header: 'Received', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, hh:mm a') : '—' }),
    columnHelper.display({
      id: 'actions',
      header: 'Actions',
      cell: (info) => {
        const row = info.row.original;
        return (
          <div className="flex gap-1">
            {row.status === 'DISPATCHED' && isMyDestination(row) && (
              <Button
                variant="ghost"
                size="xs"
                icon={<CheckCircle2 className="h-3.5 w-3.5 text-green-600" />}
                title="Receive"
                onClick={() => run(() => receiveManifest.mutateAsync({ manifestId: row.id }), 'Transfer received')}
              />
            )}
            {row.status === 'RECEIVED' && isMyDestination(row) && (
              <Button
                variant="ghost"
                size="xs"
                icon={<ShieldCheck className="h-3.5 w-3.5 text-primary" />}
                title="Verify (reconciles parcels against the manifest)"
                onClick={() => handleVerify(row.id)}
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
        title="Incoming Transfers"
        subtitle="Manifests arriving at this hub"
      />

      <DataTable
        columns={columns}
        data={data?.data ?? []}
        isLoading={isLoading}
        total={data?.meta?.total}
        page={page}
        onPageChange={setPage}
        emptyMessage="No incoming transfers found"
      />

      <Modal
        open={!!reconciliation}
        onClose={() => setReconciliation(null)}
        title="Reconciliation Mismatch"
      >
        {reconciliation && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Expected <span className="font-semibold text-foreground">{reconciliation.expected}</span> · received{' '}
              <span className="font-semibold text-foreground">{reconciliation.received}</span>. A MANIFEST_MISMATCH
              exception was raised for follow-up.
            </p>

            <div>
              <p className="text-sm font-semibold text-red-600 mb-1">
                Missing parcels ({reconciliation.missingParcels.length})
              </p>
              {reconciliation.missingParcels.length === 0 ? (
                <p className="text-xs text-muted-foreground">None</p>
              ) : (
                <div className="max-h-32 overflow-y-auto rounded-lg border border-red-100 bg-red-50 divide-y divide-red-100">
                  {reconciliation.missingParcels.map((t) => (
                    <p key={t} className="px-3 py-1.5 text-sm font-mono text-red-700">{t}</p>
                  ))}
                </div>
              )}
            </div>

            <div>
              <p className="text-sm font-semibold text-amber-600 mb-1">
                Excess parcels ({reconciliation.excessParcels.length})
              </p>
              {reconciliation.excessParcels.length === 0 ? (
                <p className="text-xs text-muted-foreground">None</p>
              ) : (
                <div className="max-h-32 overflow-y-auto rounded-lg border border-amber-100 bg-amber-50 divide-y divide-amber-100">
                  {reconciliation.excessParcels.map((t) => (
                    <p key={t} className="px-3 py-1.5 text-sm font-mono text-amber-700">{t}</p>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <Button variant="outline" onClick={() => setReconciliation(null)}>Close</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
