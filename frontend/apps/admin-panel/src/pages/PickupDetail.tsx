import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { pickupsApi, ridersApi } from '@crosscart/api-client';
import { Card, CardContent, PageHeader, Badge, StatusBadge, Spinner, EmptyState, Button, Select, Modal, ConfirmDialog, toast } from '@crosscart/ui';
import { format } from 'date-fns';
import { Package, User, Building2, ArrowLeft, MapPin, Clock, CheckCircle, XCircle, UserCheck } from 'lucide-react';

const getErrMsg = (err: any, fallback: string): string =>
  err?.response?.data?.message || err?.response?.data?.error || err?.message || fallback;

export default function PickupDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: pickup, isLoading, isError, refetch } = useQuery({
    queryKey: ['pickups', id],
    queryFn: () => pickupsApi.getById(id!),
    enabled: !!id,
  });

  const { data: ridersData } = useQuery({
    queryKey: ['riders', 'pickup-detail-options'],
    queryFn: () => ridersApi.list({ page: 1, limit: 100 }),
  });
  const riderOptions = (ridersData?.data ?? []).map((r: any) => ({
    value: r?.id ? String(r.id) : String(r?._id ?? ''),
    label: [r?.user?.fullName, r?.phone].filter(Boolean).join(' — ') || 'Rider',
  }));

  const [showAssign, setShowAssign] = useState(false);
  const [riderId, setRiderId] = useState('');
  const [confirmAction, setConfirmAction] = useState<'complete' | 'cancel' | null>(null);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['pickups'] });

  const assignMutation = useMutation({
    mutationFn: (riderId: string) => pickupsApi.assign(pickup.id, { riderId }),
    onSuccess: () => { toast({ title: 'Pickup assigned', type: 'success' }); setShowAssign(false); setRiderId(''); invalidate(); },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to assign'), type: 'error' }),
  });

  const completeMutation = useMutation({
    mutationFn: () => pickupsApi.complete(pickup.id, {}),
    onSuccess: () => { toast({ title: 'Pickup completed', type: 'success' }); setConfirmAction(null); invalidate(); },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to complete pickup'), type: 'error' }),
  });

  const cancelMutation = useMutation({
    mutationFn: () => pickupsApi.cancel(pickup.id),
    onSuccess: () => { toast({ title: 'Pickup cancelled', type: 'success' }); setConfirmAction(null); invalidate(); },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to cancel pickup'), type: 'error' }),
  });

  if (isLoading) return <div className="flex items-center justify-center h-96"><Spinner size="lg" /></div>;
  if (isError) return <EmptyState title="Failed to load pickup request" description="The pickup request could not be loaded. Please try again." action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>} />;
  if (!pickup) return <EmptyState title="Pickup not found" description="This pickup request does not exist." action={<Button variant="primary" onClick={() => navigate('/pickups')}>Back to Pickups</Button>} />;

  const riderName = pickup.rider?.user ? (pickup.rider.user as any)?.fullName : pickup.rider?.name;
  const status = pickup.status;

  return (
    <div className="space-y-6">
      <PageHeader
        title={pickup.pickupNumber ? `Pickup ${pickup.pickupNumber}` : `Pickup ${id?.slice(0, 8)}`}
        subtitle={`Status: ${pickup.status}`}
        onBack={() => navigate('/pickups')}
        actions={
          <div className="flex flex-wrap gap-2">
            {status === 'PENDING' && (
              <Button variant="primary" icon={<UserCheck className="h-4 w-4" />} onClick={() => { setRiderId(''); setShowAssign(true); }}>Assign Rider</Button>
            )}
            {status === 'ASSIGNED' && (
              <Button variant="success" icon={<CheckCircle className="h-4 w-4" />} onClick={() => setConfirmAction('complete')}>Complete</Button>
            )}
            {['PENDING', 'ASSIGNED'].includes(status || '') && (
              <Button variant="danger" icon={<XCircle className="h-4 w-4" />} onClick={() => setConfirmAction('cancel')}>Cancel</Button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <div className="text-center">
            <div className="w-16 h-16 rounded-full bg-soft-green flex items-center justify-center mx-auto">
              <Package className="h-8 w-8 text-primary" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-foreground">{pickup.pickupNumber || 'Pickup Request'}</h2>
            <div className="mt-3 flex justify-center gap-2">
              <StatusBadge status={pickup.status} />
            </div>
          </div>
          <div className="mt-6 space-y-3 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Parcels</span><span className="font-medium text-foreground">{pickup.parcels?.length ?? pickup.totalParcels ?? '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Scheduled</span><span className="text-foreground">{pickup.scheduledAt ? format(new Date(pickup.scheduledAt), 'MMM d, yyyy HH:mm') : '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Created</span><span className="text-foreground">{pickup.createdAt ? format(new Date(pickup.createdAt), 'MMM d, yyyy HH:mm') : '—'}</span></div>
          </div>
        </Card>

        <div className="lg:col-span-2 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card>
              <CardContent>
                <div className="flex items-center gap-2 mb-3">
                  <Building2 className="h-4 w-4 text-primary" />
                  <h3 className="font-semibold text-foreground">Merchant</h3>
                </div>
                <div className="space-y-2 text-sm">
                  <p className="font-medium text-foreground">{pickup.merchant?.companyName || pickup.merchant?.tradeName || '—'}</p>
                  <p className="text-muted-foreground">{pickup.merchant?.phone || ''}</p>
                  <div className="flex items-start gap-1.5 text-muted-foreground">
                    <MapPin className="h-4 w-4 mt-0.5 text-muted-foreground/70" />
                    <span>{pickup.pickupAddress || pickup.merchant?.address || pickup.address || '—'}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <div className="flex items-center gap-2 mb-3">
                  <User className="h-4 w-4 text-primary" />
                  <h3 className="font-semibold text-foreground">Assigned Rider</h3>
                </div>
                <div className="space-y-2 text-sm">
                  <p className="font-medium text-foreground">{riderName || 'Unassigned'}</p>
                  <p className="text-muted-foreground">{pickup.rider?.phone || ''}</p>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardContent>
              <div className="flex items-center gap-2 mb-3">
                <Clock className="h-4 w-4 text-primary" />
                <h3 className="font-semibold text-foreground">Parcels ({pickup.parcels?.length ?? 0})</h3>
              </div>
              {(pickup.parcels?.length ?? 0) === 0 ? (
                <p className="text-sm text-muted-foreground">No parcels associated with this pickup.</p>
              ) : (
                <div className="divide-y divide-border">
                  {(pickup.parcels ?? []).map((p: any) => {
                    const parcelId = p.id || p._id;
                    return (
                      <button key={parcelId || p.trackingNumber} type="button"
                        onClick={() => parcelId && navigate(`/parcels/${parcelId}`)}
                        className="w-full flex items-center justify-between py-2.5 text-sm hover:bg-accent text-left">
                        <span className="font-mono text-primary">{p.trackingNumber || parcelId?.slice(0, 8)}</span>
                        <span className="text-foreground">{p.recipientName || '—'}</span>
                        <StatusBadge status={p.status} />
                      </button>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {pickup.note && (
            <Card>
              <CardContent>
                <p className="text-xs text-muted-foreground font-medium mb-1">Note</p>
                <p className="text-sm text-foreground">{pickup.note}</p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <Modal open={showAssign} onClose={() => setShowAssign(false)} title="Assign Rider" size="md">
        <div className="space-y-4">
          <Select label="Rider" placeholder="Select a rider" options={riderOptions} value={riderId} onChange={(e) => setRiderId(e.target.value)} />
          {riderOptions.length === 0 && <p className="text-xs text-muted-foreground">No riders available.</p>}
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowAssign(false)}>Cancel</Button>
            <Button variant="primary" icon={<UserCheck className="h-4 w-4" />} isDisabled={!riderId} isLoading={assignMutation.isPending}
              onClick={() => riderId && assignMutation.mutate(riderId)}>
              Assign
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmAction === 'complete'}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => completeMutation.mutate()}
        title="Complete Pickup"
        message="Mark this pickup as completed? All linked parcels will be marked as picked up."
        variant="info"
        confirmLabel="Complete"
        isLoading={completeMutation.isPending}
      />
      <ConfirmDialog
        open={confirmAction === 'cancel'}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => cancelMutation.mutate()}
        title="Cancel Pickup"
        message="Cancel this pickup request? Any linked parcels will await a new pickup."
        variant="danger"
        confirmLabel="Cancel"
        isLoading={cancelMutation.isPending}
      />
    </div>
  );
}
