import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { hubsApi } from '@crosscart/api-client';
import { Card, CardContent, PageHeader, Badge, StatusBadge, Spinner, EmptyState, Button, Input, Modal, ConfirmDialog, toast } from '@crosscart/ui';
import { format } from 'date-fns';
import { FolderTree, Building2, Truck, MapPin, Package, Send, PackageCheck, CheckCircle2 } from 'lucide-react';

const getErrMsg = (err: any, fallback: string): string =>
  err?.response?.data?.message || err?.response?.data?.error || err?.message || fallback;

const statusConfig: Record<string, { label: string; variant: 'blue' | 'green' | 'amber' | 'purple' }> = {
  CREATED: { label: 'Created', variant: 'blue' },
  DISPATCHED: { label: 'Dispatched', variant: 'amber' },
  RECEIVED: { label: 'Received', variant: 'purple' },
  VERIFIED: { label: 'Verified', variant: 'green' },
};

export default function ManifestDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: manifest, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['manifests', id],
    queryFn: () => hubsApi.getManifest(id!),
    enabled: !!id,
    // Surface the real failure immediately instead of retry-spamming toasts.
    retry: false,
  });

  const [showDispatch, setShowDispatch] = useState(false);
  const [vehicleInfo, setVehicleInfo] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [confirmAction, setConfirmAction] = useState<'receive' | 'verify' | null>(null);
  // Reconciliation detail returned by verify: the exact missing / excess
  // tracking numbers, so mismatches can be acted on immediately.
  const [reconciliation, setReconciliation] = useState<{
    expected: number;
    received: number;
    missingParcels: string[];
    excessParcels: string[];
  } | null>(null);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['manifests'] });
  };

  const dispatchMutation = useMutation({
    mutationFn: () => hubsApi.dispatchManifest(manifest.id, {
      vehicleInfo: vehicleInfo ? { registrationNumber: vehicleInfo } : undefined,
      driverInfo: driverName ? { name: driverName, phone: driverPhone } : undefined,
    }),
    onSuccess: () => { toast({ title: 'Manifest dispatched', type: 'success' }); setShowDispatch(false); invalidate(); },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to dispatch manifest'), type: 'error' }),
  });

  const receiveMutation = useMutation({
    mutationFn: () => hubsApi.receiveManifest(manifest.id, {}),
    onSuccess: () => { toast({ title: 'Manifest received', type: 'success' }); setConfirmAction(null); invalidate(); },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to receive manifest'), type: 'error' }),
  });

  const verifyMutation = useMutation({
    mutationFn: () => hubsApi.verifyManifest(manifest.id),
    onSuccess: (result: any) => {
      setConfirmAction(null);
      invalidate();
      const rec = result?.reconciliation;
      const missing: string[] = rec?.missingParcels ?? [];
      const excess: string[] = rec?.excessParcels ?? [];
      if (missing.length > 0 || excess.length > 0) {
        setReconciliation({
          expected: rec?.expected ?? 0,
          received: rec?.received ?? 0,
          missingParcels: missing,
          excessParcels: excess,
        });
        toast({ title: 'Manifest verified with mismatches', type: 'error' });
      } else {
        toast({ title: 'Manifest verified', type: 'success' });
      }
    },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to verify manifest'), type: 'error' }),
  });

  if (isLoading) return <div className="flex items-center justify-center h-96"><Spinner size="lg" /></div>;
  if (isError) {
    // Show the REAL failure reason (server message + HTTP status) so the
    // exact cause is visible instead of a generic retry screen.
    const httpStatus: any = (error as any)?.response?.status;
    const serverMessage = getErrMsg(error, 'The manifest could not be loaded from the server.');
    return (
      <EmptyState
        title="Failed to load manifest"
        description={`${serverMessage}${httpStatus ? ` — HTTP ${httpStatus}` : ''}${httpStatus === 404 ? ' (this manifest no longer exists — it may have been from an older deployment or removed)' : ''}`}
        action={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => refetch()}>Retry</Button>
            <Button variant="primary" onClick={() => navigate('/manifests')}>Back to Manifests</Button>
          </div>
        }
      />
    );
  }
  if (!manifest) return <EmptyState title="Manifest not found" description="This manifest does not exist." action={<Button variant="primary" onClick={() => navigate('/manifests')}>Back to Manifests</Button>} />;

  // Defensive: odd payloads (old backend builds) must never white-screen.
  const manifestParcels: any[] = Array.isArray(manifest.parcels) ? manifest.parcels : [];

  const conf = statusConfig[manifest.status] || { label: manifest.status, variant: 'blue' as const };

  return (
    <div className="space-y-6">
      <PageHeader
        title={manifest.manifestNumber || `Manifest ${id?.slice(0, 8)}`}
        subtitle={`${manifestParcels.length ?? manifest.totalParcels ?? 0} parcels`}
        onBack={() => navigate('/manifests')}
        actions={
          <div className="flex flex-wrap gap-2">
            {manifest.status === 'CREATED' && (
              <Button variant="primary" icon={<Send className="h-4 w-4" />} onClick={() => { setVehicleInfo(''); setDriverName(''); setDriverPhone(''); setShowDispatch(true); }}>Dispatch</Button>
            )}
            {manifest.status === 'DISPATCHED' && (
              <Button variant="primary" icon={<PackageCheck className="h-4 w-4" />} onClick={() => setConfirmAction('receive')}>Receive</Button>
            )}
            {manifest.status === 'RECEIVED' && (
              <Button variant="success" icon={<CheckCircle2 className="h-4 w-4" />} onClick={() => setConfirmAction('verify')}>Verify</Button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <div className="text-center">
            <div className="w-16 h-16 rounded-full bg-soft-green flex items-center justify-center mx-auto">
              <FolderTree className="h-8 w-8 text-primary" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-foreground">{manifest.manifestNumber || 'Manifest'}</h2>
            <div className="mt-3 flex justify-center">
              <Badge variant={conf.variant}>{conf.label}</Badge>
            </div>
          </div>
          <div className="mt-6 space-y-3 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Parcels</span><span className="font-medium text-foreground">{manifestParcels.length ?? manifest.totalParcels ?? 0}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Dispatched</span><span className="text-foreground">{manifest.dispatchedAt ? format(new Date(manifest.dispatchedAt), 'MMM d, yyyy HH:mm') : '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Received</span><span className="text-foreground">{manifest.receivedAt ? format(new Date(manifest.receivedAt), 'MMM d, yyyy HH:mm') : '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Created</span><span className="text-foreground">{manifest.createdAt ? format(new Date(manifest.createdAt), 'MMM d, yyyy HH:mm') : '—'}</span></div>
          </div>
        </Card>

        <div className="lg:col-span-2 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card>
              <CardContent>
                <div className="flex items-center gap-2 mb-3">
                  <Building2 className="h-4 w-4 text-primary" />
                  <h3 className="font-semibold text-foreground">Source Hub</h3>
                </div>
                <p className="font-medium text-foreground text-sm">{manifest.sourceHub?.name || '—'}</p>
                <p className="text-xs text-muted-foreground flex items-center gap-1 mt-1"><MapPin className="h-3 w-3" />{manifest.sourceHub?.address || manifest.sourceHub?.district || ''}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <div className="flex items-center gap-2 mb-3">
                  <Truck className="h-4 w-4 text-primary" />
                  <h3 className="font-semibold text-foreground">Destination Hub</h3>
                </div>
                <p className="font-medium text-foreground text-sm">{manifest.destinationHub?.name || '—'}</p>
                <p className="text-xs text-muted-foreground flex items-center gap-1 mt-1"><MapPin className="h-3 w-3" />{manifest.destinationHub?.address || manifest.destinationHub?.district || ''}</p>
              </CardContent>
            </Card>
          </div>

          {(manifest.vehicleInfo || manifest.driverInfo) && (
            <Card>
              <CardContent>
                <h3 className="font-semibold text-foreground mb-3">Dispatch Info</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  {manifest.vehicleInfo && <div><p className="text-xs text-muted-foreground">Vehicle</p><p className="font-medium text-foreground">{typeof manifest.vehicleInfo === 'string' ? manifest.vehicleInfo : manifest.vehicleInfo?.registrationNumber || JSON.stringify(manifest.vehicleInfo)}</p></div>}
                  {manifest.driverInfo && (
                    <div><p className="text-xs text-muted-foreground">Driver</p>
                      <p className="font-medium text-foreground">{typeof manifest.driverInfo === 'string' ? manifest.driverInfo : manifest.driverInfo?.name || '—'}</p>
                      <p className="text-xs text-muted-foreground">{manifest.driverInfo?.phone || ''}</p>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardContent>
              <h3 className="font-semibold text-foreground mb-3">Parcels</h3>
              {manifestParcels.length === 0 ? (
                <p className="text-sm text-muted-foreground">No parcels in this manifest.</p>
              ) : (
                <div className="divide-y divide-border">
                  {manifestParcels.map((mp: any) => {
                    const parcel = mp.parcel || (mp.trackingNumber ? mp : null);
                    const parcelId = parcel?.id || parcel?._id;
                    return (
                      <button key={mp.id || mp._id || parcelId} type="button"
                        onClick={() => parcelId && navigate(`/parcels/${parcelId}`)}
                        className="w-full flex items-center justify-between py-2.5 text-sm hover:bg-accent text-left">
                        <span className="flex items-center gap-2 font-mono text-primary"><Package className="h-4 w-4 text-muted-foreground/70" />{parcel?.trackingNumber || parcelId?.slice(0, 8)}</span>
                        <span className="text-foreground">{parcel?.recipientName || '—'}</span>
                        <span className="text-xs text-muted-foreground">{parcel?.recipientDistrict || ''}{parcel?.weight ? ` · ${parcel.weight} kg` : ''}</span>
                        <StatusBadge status={parcel?.status} />
                      </button>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Modal open={showDispatch} onClose={() => setShowDispatch(false)} title="Dispatch Manifest" size="sm">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Dispatch <span className="font-mono font-medium text-primary">{manifest.manifestNumber}</span> to the destination hub?
          </p>
          <Input label="Vehicle Info (registration)" value={vehicleInfo} onChange={(e) => setVehicleInfo(e.target.value)} placeholder="e.g. Dhaka Metro-Gha 12-3456" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Driver Name" value={driverName} onChange={(e) => setDriverName(e.target.value)} placeholder="Driver name" />
            <Input label="Driver Phone" value={driverPhone} onChange={(e) => setDriverPhone(e.target.value)} placeholder="Driver phone" />
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowDispatch(false)}>Cancel</Button>
            <Button variant="primary" icon={<Send className="h-4 w-4" />} onClick={() => dispatchMutation.mutate()} isLoading={dispatchMutation.isPending}>
              Dispatch
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmAction === 'receive'}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => receiveMutation.mutate()}
        title="Receive Manifest"
        message="Mark this manifest as received at the destination hub?"
        variant="info"
        confirmLabel="Receive"
        isLoading={receiveMutation.isPending}
      />
      <ConfirmDialog
        open={confirmAction === 'verify'}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => verifyMutation.mutate()}
        title="Verify Manifest"
        message="Verify this manifest and all its parcels? Missing or excess parcels are reported right after."
        variant="info"
        confirmLabel="Verify"
        isLoading={verifyMutation.isPending}
      />

      <Modal open={!!reconciliation} onClose={() => setReconciliation(null)} title="Reconciliation Mismatch" size="md">
        {reconciliation && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Expected <span className="font-semibold text-foreground">{reconciliation.expected}</span> · received{' '}
              <span className="font-semibold text-foreground">{reconciliation.received}</span>. A MANIFEST_MISMATCH
              exception was raised for follow-up.
            </p>

            <div>
              <p className="text-sm font-semibold text-destructive mb-1">Missing parcels ({reconciliation.missingParcels.length})</p>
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
              <p className="text-sm font-semibold text-amber-600 mb-1">Excess parcels ({reconciliation.excessParcels.length})</p>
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
