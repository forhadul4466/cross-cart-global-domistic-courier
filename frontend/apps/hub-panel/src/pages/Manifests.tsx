import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCurrentUser, useManifests, useManifest, useDispatchManifest, useReceiveManifest, useVerifyManifest, usePagination } from '@crosscart/hooks';
import { DataTable, Button, PageHeader, StatusBadge, Badge, Modal, Spinner, toast } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { Plus, Eye, Truck, ArrowDownToLine, ShieldCheck, X } from 'lucide-react';
import { format } from 'date-fns';
import DispatchModal from '../components/DispatchModal';
import { useActiveHubId } from '../hooks/useActiveHub';
import HubScopeRequired from '../components/HubScopeRequired';

const columnHelper = createColumnHelper<any>();

export default function Manifests() {
  const navigate = useNavigate();
  const user = useCurrentUser();
  const hubId = useActiveHubId();
  const { page, setPage, queryParams } = usePagination();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  // Outgoing = manifests this hub created/dispatched; Incoming = manifests
  // dispatched TO this hub (receive + verify happen here).
  const [direction, setDirection] = useState<'outgoing' | 'incoming'>('outgoing');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dispatchRow, setDispatchRow] = useState<any | null>(null);
  const { data, isLoading } = useManifests({
    ...queryParams,
    ...(direction === 'outgoing'
      ? { sourceHubId: hubId || undefined }
      : { destinationHubId: hubId || undefined }),
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(fromDate ? { fromDate } : {}),
    ...(toDate ? { toDate } : {}),
    search: search || undefined,
  });
  const { data: detail, isLoading: detailLoading } = useManifest(selectedId ?? '');
  const dispatchManifest = useDispatchManifest();
  const receiveManifest = useReceiveManifest();
  const verifyManifest = useVerifyManifest();

  // A hub role can only dispatch from its own hub and only receive at its own
  // hub (backend enforces the same rule with 403 — we hide dead buttons).
  // Admins are unrestricted on the backend, so they always see actions.
  const isAdmin = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN';
  const isSourceHub = (row: any) => isAdmin || (row.sourceHub?.id ?? row.sourceHubId) === hubId;
  const isDestinationHub = (row: any) => isAdmin || (row.destinationHub?.id ?? row.destinationHubId) === hubId;

  const run = async (fn: () => Promise<any>, msg: string) => {
    try {
      await fn();
      toast.success(msg);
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
        toast.success('Manifest verified — all parcels matched');
      }
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Failed to verify manifest');
    }
  };

  const handleDispatch = async (row: any, payload: { vehicleInfo?: string; driverInfo?: string; notes?: string }) => {
    try {
      await dispatchManifest.mutateAsync({ manifestId: row.id, ...payload });
      toast.success('Manifest dispatched');
      setDispatchRow(null);
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Failed to dispatch manifest');
    }
  };

  const columns = [
    columnHelper.accessor('manifestNumber', { header: 'Manifest #', cell: (info) => (
      <span className="font-mono text-sm font-medium text-primary">{info.getValue()}</span>
    )}),
    columnHelper.display({ id: 'route', header: 'Route', cell: (info) => {
      const row = info.row.original;
      const from = row.sourceHub?.name || '—';
      const to = row.destinationHub?.name || '—';
      return (
        <span className="text-sm text-muted-foreground">
          {from} <span className="text-muted-foreground/60">→</span> {to}
        </span>
      );
    }}),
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
        return (
          <div className="flex gap-1">
            <Button variant="ghost" size="xs" icon={<Eye className="h-3.5 w-3.5" />} title="View" onClick={() => setSelectedId(row.id)} />
            {row.status === 'CREATED' && isSourceHub(row) && (
              <Button
                variant="ghost"
                size="xs"
                icon={<Truck className="h-3.5 w-3.5 text-primary" />}
                title="Dispatch"
                onClick={() => setDispatchRow(row)}
              />
            )}
            {row.status === 'DISPATCHED' && isDestinationHub(row) && (
              <Button
                variant="ghost"
                size="xs"
                icon={<ArrowDownToLine className="h-3.5 w-3.5 text-green-600" />}
                title="Receive at this hub"
                onClick={() => run(() => receiveManifest.mutateAsync({ manifestId: row.id }), 'Manifest received')}
              />
            )}
            {row.status === 'RECEIVED' && isDestinationHub(row) && (
              <Button
                variant="ghost"
                size="xs"
                icon={<ShieldCheck className="h-3.5 w-3.5 text-green-600" />}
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
        title="Manifests"
        subtitle="Outgoing manifests this hub created and incoming transfers dispatched to this hub"
        actions={
          <div className="flex gap-2">
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => navigate('/manifests/create')}>
              Create Manifest
            </Button>
          </div>
        }
      />

      <DataTable
        columns={columns}
        data={data?.data ?? []}
        isLoading={isLoading}
        total={data?.meta?.total}
        page={page}
        onPageChange={setPage}
        searchable
        searchPlaceholder="Search by manifest number or destination..."
        onSearch={(q) => { setSearch(q); setPage(1); }}
        toolbar={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1">
              <Button
                size="sm"
                variant={direction === 'outgoing' ? 'primary' : 'outline'}
                onClick={() => { setDirection('outgoing'); setPage(1); }}
              >
                Outgoing
              </Button>
              <Button
                size="sm"
                variant={direction === 'incoming' ? 'primary' : 'outline'}
                onClick={() => { setDirection('incoming'); setPage(1); }}
              >
                Incoming
              </Button>
            </div>
            <select
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
              className="rounded-lg border border-border bg-card px-3 py-2 text-sm focus:border-primary focus:outline-none"
            >
              <option value="">All Statuses</option>
              <option value="CREATED">Created</option>
              <option value="DISPATCHED">Dispatched</option>
              <option value="RECEIVED">Received</option>
              <option value="VERIFIED">Verified</option>
            </select>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => { setFromDate(e.target.value); setPage(1); }}
              className="rounded-lg border border-border bg-card px-3 py-2 text-sm focus:border-primary focus:outline-none"
              aria-label="From date"
            />
            <input
              type="date"
              value={toDate}
              min={fromDate || undefined}
              onChange={(e) => { setToDate(e.target.value); setPage(1); }}
              className="rounded-lg border border-border bg-card px-3 py-2 text-sm focus:border-primary focus:outline-none"
              aria-label="To date"
            />
          </div>
        }
        emptyMessage={direction === 'incoming' ? 'No incoming manifests dispatched to this hub yet' : 'No manifests created from this hub yet'}
      />

      <Modal open={!!selectedId} onClose={() => setSelectedId(null)} title="Manifest Details" size="lg">
        {detailLoading || !detail ? (
          <div className="flex items-center justify-center py-12">
            <Spinner size="lg" />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-lg font-semibold text-foreground">{detail.manifestNumber}</p>
                <p className="text-sm text-muted-foreground">
                  {detail.sourceHub?.name} → {detail.destinationHub?.name}
                </p>
              </div>
              <StatusBadge status={detail.status} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3 bg-muted/50 rounded-lg">
                <p className="text-xs text-muted-foreground">Parcels</p>
                <p className="text-lg font-semibold">{detail.totalParcels ?? 0}</p>
              </div>
              <div className="p-3 bg-muted/50 rounded-lg">
                <p className="text-xs text-muted-foreground">Total Weight</p>
                <p className="text-lg font-semibold">{detail.totalWeight ?? 0} kg</p>
              </div>
              <div className="p-3 bg-muted/50 rounded-lg">
                <p className="text-xs text-muted-foreground">Created</p>
                <p className="text-sm font-semibold">{detail.createdAt ? format(new Date(detail.createdAt), 'MMM d, yyyy') : '-'}</p>
              </div>
            </div>

            {(() => {
              const total = Number(detail.totalParcels ?? detail.parcels?.length ?? 0);
              const received = (detail.parcels ?? []).filter((mp: any) => mp.status === 'RECEIVED' || mp.parcel?.status === 'ARRIVED_DESTINATION_HUB').length;
              const percent = total > 0 ? Math.round((received / total) * 100) : 0;
              return (
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
                    <span>Receiving progress</span>
                    <span>{received}/{total} parcels</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${percent}%` }} />
                  </div>
                  {detail.status !== 'VERIFIED' && received < total ? (
                    <p className="mt-1 text-xs text-amber-700">Verify only after every parcel is received; missing parcels become exceptions.</p>
                  ) : null}
                </div>
              );
            })()}

            {(detail.vehicleInfo || detail.driverInfo) && (
              <div className="p-3 bg-muted rounded-lg text-sm space-y-1">
                {detail.vehicleInfo && <p className="text-foreground"><span className="font-medium">Vehicle:</span> {typeof detail.vehicleInfo === 'string' ? detail.vehicleInfo : JSON.stringify(detail.vehicleInfo)}</p>}
                {detail.driverInfo && <p className="text-foreground"><span className="font-medium">Driver:</span> {typeof detail.driverInfo === 'string' ? detail.driverInfo : JSON.stringify(detail.driverInfo)}</p>}
              </div>
            )}

            <div>
              <p className="text-sm font-semibold text-foreground mb-2">Parcels ({detail.parcels?.length ?? 0})</p>
              {detail.parcels?.length === 0 ? (
                <p className="text-sm text-muted-foreground">No parcels in this manifest.</p>
              ) : (
                <div className="max-h-72 overflow-y-auto divide-y divide-border border rounded-lg">
                  {detail.parcels?.map((mp: any) => (
                    <div key={mp.id} className="flex items-center justify-between p-3">
                      <div>
                        <p className="text-sm font-mono text-primary">{mp.parcel?.trackingNumber || '—'}</p>
                        <p className="text-xs text-muted-foreground">{mp.parcel?.recipientName} - {mp.parcel?.recipientDistrict}</p>
                      </div>
                      <StatusBadge status={mp.parcel?.status || mp.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              {detail.status === 'DISPATCHED' && isDestinationHub(detail) && (
                <Button
                  variant="outline"
                  icon={<ArrowDownToLine className="h-4 w-4" />}
                  onClick={() => run(() => receiveManifest.mutateAsync({ manifestId: detail.id }), 'Manifest received')}
                >
                  Receive
                </Button>
              )}
              {detail.status === 'RECEIVED' && (
                <Button
                  variant="primary"
                  icon={<ShieldCheck className="h-4 w-4" />}
                  onClick={() => handleVerify(detail.id)}
                >
                  Verify
                </Button>
              )}
              <Button variant="ghost" icon={<X className="h-4 w-4" />} onClick={() => setSelectedId(null)}>Close</Button>
            </div>
          </div>
        )}
      </Modal>

      <DispatchModal
        open={!!dispatchRow}
        onClose={() => setDispatchRow(null)}
        loading={dispatchManifest.isPending}
        onConfirm={(payload) => dispatchRow && handleDispatch(dispatchRow, payload)}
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
