import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { hubsApi, parcelsApi } from '@crosscart/api-client';
import { DataTable, Button, PageHeader, Card, Select, Modal, Badge, Input, ConfirmDialog, toast, EmptyState, Spinner } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { Send, PackageCheck, CheckCircle2, Plus } from 'lucide-react';
import { format } from 'date-fns';

const getErrMsg = (err: any, fallback: string): string =>
  err?.response?.data?.message || err?.response?.data?.error || err?.message || fallback;

const columnHelper = createColumnHelper<any>();

const statusConfig: Record<string, { label: string; variant: 'blue' | 'green' | 'amber' | 'purple' }> = {
  CREATED: { label: 'Created', variant: 'blue' },
  DISPATCHED: { label: 'Dispatched', variant: 'amber' },
  RECEIVED: { label: 'Received', variant: 'purple' },
  VERIFIED: { label: 'Verified', variant: 'green' },
};

const statusOptions = [
  { value: '', label: 'All Statuses' },
  { value: 'CREATED', label: 'Created' },
  { value: 'DISPATCHED', label: 'Dispatched' },
  { value: 'RECEIVED', label: 'Received' },
  { value: 'VERIFIED', label: 'Verified' },
];

export default function Manifests() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [dispatchRow, setDispatchRow] = useState<any>(null);
  const [vehicleInfo, setVehicleInfo] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<'receive' | 'verify'>('receive');

  const [showCreate, setShowCreate] = useState(false);
  const [sourceHubId, setSourceHubId] = useState('');
  const [destHubId, setDestHubId] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [createError, setCreateError] = useState('');

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['manifests'] });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['manifests', page, status],
    queryFn: () => hubsApi.listManifests({ page, limit: 20, status: status || undefined }),
  });
  const manifests = data?.data ?? [];

  const { data: hubList } = useQuery({ queryKey: ['hubs', 'options'], queryFn: () => hubsApi.list({ page: 1, limit: 200 }) });
  const hubOptions = (hubList?.data ?? []).map((h: any) => ({ value: h.id, label: `${h.name} (${h.code || ''})` }));

  const { data: parcelData, isLoading: parcelsLoading } = useQuery({
    queryKey: ['parcels', 'manifest-candidates', sourceHubId],
    queryFn: () => parcelsApi.list({ hubId: sourceHubId, status: 'SORTED', limit: 200, page: 1 }),
    enabled: !!sourceHubId,
  });
  const candidates = parcelData?.data ?? [];

  const createManifestMutation = useMutation({
    mutationFn: (payload: any) => hubsApi.createManifest(payload.sourceHubId, { destinationHubId: payload.destHubId, parcelIds: payload.parcelIds }),
    onSuccess: () => { toast({ title: 'Manifest created', type: 'success' }); setShowCreate(false); setSelected(new Set()); setSourceHubId(''); setDestHubId(''); setCreateError(''); invalidate(); },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to create manifest'), type: 'error' }),
  });

  const dispatchMutation = useMutation({
    mutationFn: (payload: any) => hubsApi.dispatchManifest(payload.id, {
      vehicleInfo: payload.vehicle ? { registrationNumber: payload.vehicle } : undefined,
      driverInfo: payload.driverName ? { name: payload.driverName, phone: payload.driverPhone } : undefined,
    }),
    onSuccess: () => { toast({ title: 'Manifest dispatched', type: 'success' }); setDispatchRow(null); resetDispatch(); invalidate(); },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to dispatch manifest'), type: 'error' }),
  });

  const receiveMutation = useMutation({
    mutationFn: (id: string) => hubsApi.receiveManifest(id, {}),
    onSuccess: () => { toast({ title: 'Manifest received', type: 'success' }); setConfirmId(null); invalidate(); },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to receive manifest'), type: 'error' }),
  });

  const verifyMutation = useMutation({
    mutationFn: (id: string) => hubsApi.verifyManifest(id),
    onSuccess: () => { toast({ title: 'Manifest verified', type: 'success' }); setConfirmId(null); invalidate(); },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to verify manifest'), type: 'error' }),
  });

  const resetDispatch = () => { setVehicleInfo(''); setDriverName(''); setDriverPhone(''); };

  const toggleParcel = (pid: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(pid)) next.delete(pid); else next.add(pid);
      return next;
    });
  };

  const handleCreateManifest = () => {
    if (!sourceHubId) { setCreateError('Select a source hub'); return; }
    if (!destHubId) { setCreateError('Select a destination hub'); return; }
    if (selected.size === 0) { setCreateError('Select at least one parcel'); return; }
    setCreateError('');
    createManifestMutation.mutate({ sourceHubId, destHubId, parcelIds: [...selected] });
  };

  const columns = useMemo(() => [
    columnHelper.accessor('manifestNumber', { header: 'Manifest #', cell: (info) => <span className="font-mono text-sm font-medium text-primary">{info.getValue()}</span> }),
    columnHelper.accessor('sourceHubId', {
      header: 'Source Hub',
      cell: (info) => {
        const row = info.row.original;
        return <span className="text-sm text-foreground">{row.sourceHub?.name || <span className="font-mono text-xs text-muted-foreground">{String(info.getValue()).slice(0, 13)}…</span>}</span>;
      },
    }),
    columnHelper.accessor('destinationHubId', {
      header: 'Destination Hub',
      cell: (info) => {
        const row = info.row.original;
        return <span className="text-sm text-foreground">{row.destinationHub?.name || <span className="font-mono text-xs text-muted-foreground">{String(info.getValue()).slice(0, 13)}…</span>}</span>;
      },
    }),
    columnHelper.accessor('totalParcels', { header: 'Parcels', cell: (info) => <Badge variant="blue">{info.getValue() ?? 0}</Badge> }),
    columnHelper.accessor('status', { header: 'Status', cell: (info) => {
      const conf = statusConfig[info.getValue()] || { label: info.getValue(), variant: 'blue' as const };
      return <Badge variant={conf.variant}>{conf.label}</Badge>;
    }}),
    columnHelper.accessor('dispatchedAt', { header: 'Dispatched', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy') : '—' }),
    columnHelper.accessor('receivedAt', { header: 'Received', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy') : '—' }),
    columnHelper.accessor('createdAt', { header: 'Created', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy') : '—' }),
    columnHelper.display({ id: 'actions', header: 'Actions', cell: (info) => {
      const row = info.row.original;
      const st = row.status;
      return (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {st === 'CREATED' && (
            <Button variant="ghost" size="xs" icon={<Send className="h-4 w-4 text-warning" />} title="Dispatch" onClick={() => { setDispatchRow(row); resetDispatch(); }} />
          )}
          {st === 'DISPATCHED' && (
            <Button variant="ghost" size="xs" icon={<PackageCheck className="h-4 w-4 text-primary" />} title="Receive" onClick={() => { setConfirmAction('receive'); setConfirmId(row.id); }} />
          )}
          {st === 'RECEIVED' && (
            <Button variant="ghost" size="xs" icon={<CheckCircle2 className="h-4 w-4 text-success" />} title="Verify" onClick={() => { setConfirmAction('verify'); setConfirmId(row.id); }} />
          )}
        </div>
      );
    }}),
  ], []);

  const confirmMessage = {
    receive: 'Mark this manifest as received at the destination hub?',
    verify: 'Verify this manifest and its parcels?',
  }[confirmAction] || '';

  return (
    <div className="space-y-6">
      <PageHeader title="Manifests" subtitle="Create, dispatch, receive and verify hub transfer manifests"
        actions={<Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setShowCreate(true)}>Create Manifest</Button>}
      />

      <DataTable
        columns={columns}
        data={manifests}
        isLoading={isLoading}
          isError={isError}
          onRetry={() => refetch()}
        total={data?.meta?.total}
        page={page}
        onPageChange={setPage}
        emptyMessage="No manifests found"
        onRowClick={(row) => navigate(`/manifests/${row.id}`)}
        toolbar={
          <div className="w-full sm:w-48">
            <Select aria-label="Filter manifests by status" placeholder="Filter by status" options={statusOptions} value={status}
              onChange={(e) => { setStatus(e.target.value); setPage(1); }} />
          </div>
        }
      />

      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Create Manifest" size="lg">
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Select label="Source Hub" placeholder="Select source hub" value={sourceHubId} options={hubOptions} onChange={(e) => { setSourceHubId(e.target.value); setSelected(new Set()); }} />
            <Select label="Destination Hub" placeholder="Select destination hub" value={destHubId} options={hubOptions.filter((h) => h.value !== sourceHubId)} onChange={(e) => setDestHubId(e.target.value)} />
          </div>
          {sourceHubId && (
            <div>
              <p className="text-sm font-medium text-foreground mb-2">Select Parcels (SORTED at source hub)</p>
              {parcelsLoading ? (
                <div className="flex justify-center py-6"><Spinner size="lg" /></div>
              ) : candidates.length === 0 ? (
                <EmptyState title="No sorted parcels" description="No SORTED parcels found at this hub." />
              ) : (
                <div className="rounded-xl border border-border divide-y divide-border max-h-64 overflow-y-auto">
                  {candidates.map((p: any) => (
                    <label key={p.id} className={`flex items-center gap-3 px-4 py-2.5 cursor-pointer ${selected.has(p.id) ? 'bg-soft-green' : ''}`}>
                      <input type="checkbox" checked={selected.has(p.id)} onChange={() => toggleParcel(p.id)} className="rounded border-border" />
                      <span className="font-mono text-sm text-primary">{p.trackingNumber}</span>
                      <span className="text-sm text-foreground flex-1">{p.recipientName}</span>
                      <span className="text-xs text-muted-foreground/70">{p.destination}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}
          {createError && <p className="text-sm text-danger">{createError}</p>}
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={handleCreateManifest} isLoading={createManifestMutation.isPending} isDisabled={selected.size === 0}>
              Create Manifest{selected.size > 0 ? ` (${selected.size} parcels)` : ''}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!dispatchRow} onClose={() => setDispatchRow(null)} title="Dispatch Manifest" size="sm">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Dispatch <span className="font-mono font-medium text-primary">{dispatchRow?.manifestNumber}</span> to the destination hub?
          </p>
          <Input label="Vehicle Info (registration)" value={vehicleInfo} onChange={(e) => setVehicleInfo(e.target.value)} placeholder="e.g. Dhaka Metro-Gha 12-3456" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Driver Name" value={driverName} onChange={(e) => setDriverName(e.target.value)} placeholder="Driver name" />
            <Input label="Driver Phone" value={driverPhone} onChange={(e) => setDriverPhone(e.target.value)} placeholder="Driver phone" />
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setDispatchRow(null)}>Cancel</Button>
            <Button variant="primary" icon={<Send className="h-4 w-4" />} onClick={() => dispatchRow && dispatchMutation.mutate({ id: dispatchRow.id, vehicle: vehicleInfo, driverName, driverPhone })} isLoading={dispatchMutation.isPending}>
              Dispatch
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!confirmId}
        onClose={() => setConfirmId(null)}
        onConfirm={() => {
          if (!confirmId) return;
          if (confirmAction === 'receive') receiveMutation.mutate(confirmId);
          else verifyMutation.mutate(confirmId);
        }}
        title={confirmAction === 'receive' ? 'Receive Manifest' : 'Verify Manifest'}
        message={confirmMessage}
        variant="info"
        confirmLabel={confirmAction === 'receive' ? 'Receive' : 'Verify'}
        isLoading={receiveMutation.isPending || verifyMutation.isPending}
      />
    </div>
  );
}
