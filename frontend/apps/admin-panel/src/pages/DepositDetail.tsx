import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { financeApi } from '@crosscart/api-client';
import { Card, CardContent, PageHeader, Badge, Spinner, EmptyState, Button, Modal, Input, ConfirmDialog, toast } from '@crosscart/ui';
import { format } from 'date-fns';
import { Landmark, ArrowLeft, Package, CheckCircle, XCircle, ArchiveRestore } from 'lucide-react';

const statusConfig: Record<string, { label: string; variant: 'amber' | 'green' | 'red' | 'gray' | 'blue' }> = {
  PENDING: { label: 'Pending', variant: 'amber' },
  COLLECTED: { label: 'Collected', variant: 'blue' },
  SUBMITTED: { label: 'Submitted', variant: 'amber' },
  VERIFIED: { label: 'Verified', variant: 'blue' },
  APPROVED: { label: 'Approved', variant: 'green' },
  REJECTED: { label: 'Rejected', variant: 'red' },
};

export default function DepositDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectNote, setRejectNote] = useState('');
  const [approveOpen, setApproveOpen] = useState(false);

  const { data: deposit, isLoading, isError, refetch } = useQuery({
    queryKey: ['rider-deposits', id],
    queryFn: () => financeApi.getRiderDepositById(id!),
    enabled: !!id,
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['rider-deposits'] });

  const approveMutation = useMutation({
    mutationFn: () => financeApi.approveRiderDeposit(id!),
    onSuccess: () => { toast({ title: 'Deposit approved', type: 'success' }); invalidate(); },
    onError: (err: any) => toast({ title: err?.response?.data?.message || err?.message || 'Failed to approve deposit', type: 'error' }),
  });

  // POST /finance/rider-deposits/:id/reject expects `{ note }`.
  const rejectMutation = useMutation({
    mutationFn: () => financeApi.rejectRiderDeposit(id!, rejectNote),
    onSuccess: () => { toast({ title: 'Deposit rejected', type: 'success' }); setRejectOpen(false); setRejectNote(''); invalidate(); },
    onError: (err: any) => toast({ title: err?.response?.data?.message || err?.message || 'Failed to reject deposit', type: 'error' }),
  });

  // Legacy PENDING row: adopt into the COD cash-handover workflow.
  const [adoptOpen, setAdoptOpen] = useState(false);
  const adoptMutation = useMutation({
    mutationFn: () => financeApi.adoptRiderDeposit(id!),
    onSuccess: () => {
      toast({ title: 'Deposit adopted', description: 'It is now awaiting hub verification', type: 'success' });
      setAdoptOpen(false);
      invalidate();
    },
    onError: (err: any) => toast({ title: err?.response?.data?.message || err?.message || 'Failed to adopt deposit', type: 'error' }),
  });

  if (isLoading) return <div className="flex items-center justify-center h-96"><Spinner size="lg" /></div>;
  if (isError) return <EmptyState title="Failed to load rider deposit" description="The rider deposit could not be loaded. Please try again." action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>} />;
  if (!deposit) return <EmptyState title="Deposit not found" description="This rider deposit does not exist." action={<Button variant="primary" onClick={() => navigate('/deposits')}>Back to Deposits</Button>} />;

  const conf = statusConfig[deposit.status] || { label: deposit.status, variant: 'gray' as const };
  // Finance can act on a handover until it is approved: submitted → verified.
  const canAct = ['SUBMITTED', 'VERIFIED'].includes(deposit.status);
  // Legacy rows can be adopted into the real workflow in one click.
  const canAdopt = deposit.status === 'PENDING';

  return (
    <div className="space-y-6">
      <PageHeader
        title={deposit.depositNumber || `Deposit ${id?.slice(0, 8)}`}
        subtitle={`COD deposit from rider`}
        onBack={() => navigate('/deposits')}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <div className="text-center">
            <div className="w-16 h-16 rounded-full bg-soft-green flex items-center justify-center mx-auto">
              <Landmark className="h-8 w-8 text-primary" />
            </div>
            <h2 className="mt-4 text-xl font-semibold text-foreground">৳{(deposit.amount || 0).toLocaleString()}</h2>
            <div className="mt-3 flex justify-center">
              <Badge variant={conf.variant}>{conf.label}</Badge>
            </div>
          </div>
          <div className="mt-6 space-y-3 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Method</span><span className="font-medium text-foreground">{deposit.method || '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Parcels</span><span className="font-medium text-foreground">{deposit.parcelIds?.length ?? '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Deposited</span><span className="text-foreground">{deposit.createdAt ? format(new Date(deposit.createdAt), 'MMM d, yyyy HH:mm') : '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Approved</span><span className="text-foreground">{deposit.approvedAt ? format(new Date(deposit.approvedAt), 'MMM d, yyyy HH:mm') : '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Rejected</span><span className="text-foreground">{deposit.rejectedAt ? format(new Date(deposit.rejectedAt), 'MMM d, yyyy HH:mm') : '—'}</span></div>
          </div>

          {canAct && (
            <div className="mt-6 flex gap-2 justify-center">
              <Button variant="primary" icon={<CheckCircle className="h-4 w-4" />} onClick={() => setApproveOpen(true)}>
                Approve
              </Button>
              <Button variant="outline" icon={<XCircle className="h-4 w-4 text-destructive" />} onClick={() => { setRejectNote(''); setRejectOpen(true); }} isLoading={rejectMutation.isPending}>
                Reject
              </Button>
            </div>
          )}
          {canAdopt && (
            <div className="mt-6 flex flex-col items-center gap-2">
              <p className="text-xs text-muted-foreground">
                Legacy deposit — created before the cash-handover workflow existed.
              </p>
              <div className="flex gap-2">
                <Button variant="primary" icon={<ArchiveRestore className="h-4 w-4" />} onClick={() => setAdoptOpen(true)} isLoading={adoptMutation.isPending}>
                  Adopt into Workflow
                </Button>
                <Button variant="outline" icon={<XCircle className="h-4 w-4 text-destructive" />} onClick={() => { setRejectNote(''); setRejectOpen(true); }} isLoading={rejectMutation.isPending}>
                  Reject
                </Button>
              </div>
            </div>
          )}
        </Card>

        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardContent>
              <h3 className="font-semibold text-foreground mb-3">Deposit Details</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div className="p-3 bg-muted rounded-lg"><p className="text-xs text-muted-foreground">Rider ID</p><p className="font-mono font-medium text-foreground">{deposit.riderId || deposit.rider?.id || '—'}</p></div>
                {deposit.rider?.name && <div className="p-3 bg-muted rounded-lg"><p className="text-xs text-muted-foreground">Rider</p><p className="font-medium text-foreground">{deposit.rider.name}</p></div>}
                {deposit.reference && <div className="p-3 bg-muted rounded-lg"><p className="text-xs text-muted-foreground">Reference</p><p className="font-medium text-foreground">{deposit.reference}</p></div>}
                {deposit.note && <div className="p-3 bg-warning/10 rounded-lg col-span-2"><p className="text-xs text-warning">Note</p><p className="text-sm text-foreground">{deposit.note}</p></div>}
              </div>
            </CardContent>
          </Card>

          {(deposit.parcelIds?.length ?? 0) > 0 && (
            <Card>
              <CardContent>
                <div className="flex items-center gap-2 mb-3">
                  <Package className="h-4 w-4 text-primary" />
                  <h3 className="font-semibold text-foreground">Settled Parcels ({deposit.parcelIds.length})</h3>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {deposit.parcelIds.map((pid: string) => (
                    <div key={pid} className="p-2 bg-muted rounded-lg font-mono text-xs text-foreground">{pid}</div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <Modal open={rejectOpen} onClose={() => setRejectOpen(false)} title="Reject Deposit" size="sm">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">Reject ৳{(deposit?.amount || 0).toLocaleString()} deposit from {deposit?.rider?.name || 'rider'}?</p>
          <Input label="Rejection reason *" value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} placeholder="e.g. Amount mismatch" />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setRejectOpen(false)}>Cancel</Button>
            <Button variant="danger" icon={<XCircle className="h-4 w-4" />} onClick={() => rejectMutation.mutate()} isLoading={rejectMutation.isPending} isDisabled={!rejectNote.trim()}>
              Reject
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={approveOpen}
        onClose={() => setApproveOpen(false)}
        onConfirm={() => approveMutation.mutate(undefined, { onSettled: () => setApproveOpen(false) })}
        title="Approve deposit"
        message={`Approve the ৳${(deposit?.amount || 0).toLocaleString()} deposit from ${deposit?.rider?.name || 'this rider'}?`}
        variant="info"
        confirmLabel="Approve"
        isLoading={approveMutation.isPending}
      />

      <ConfirmDialog
        open={adoptOpen}
        onClose={() => setAdoptOpen(false)}
        onConfirm={() => adoptMutation.mutate(undefined, { onSettled: () => setAdoptOpen(false) })}
        title="Adopt legacy deposit"
        message={`Bring the ৳${(deposit?.amount || 0).toLocaleString()} deposit into the cash-handover workflow? The parcels move to DEPOSIT_PENDING, the rider's COD liability is transferred, and the hub verifies the cash next.`}
        variant="info"
        confirmLabel="Adopt"
        isLoading={adoptMutation.isPending}
      />
    </div>
  );
}
