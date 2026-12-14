import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ridersApi } from '@crosscart/api-client';
import { Card, CardContent, PageHeader, Badge, Spinner, EmptyState, Button, Modal, Input, ConfirmDialog, toast } from '@crosscart/ui';
import { format } from 'date-fns';
import { Banknote, ArrowLeft, User, CreditCard, CheckCircle, XCircle } from 'lucide-react';

const statusConfig: Record<string, { label: string; variant: 'blue' | 'green' | 'amber' | 'red' | 'gray' }> = {
  PENDING: { label: 'Pending', variant: 'amber' },
  APPROVED: { label: 'Approved', variant: 'blue' },
  REJECTED: { label: 'Rejected', variant: 'red' },
  PROCESSED: { label: 'Processed', variant: 'green' },
};

export default function WithdrawalDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectNote, setRejectNote] = useState('');
  const [processOpen, setProcessOpen] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);

  const { data: withdrawal, isLoading, isError, refetch } = useQuery({
    queryKey: ['rider-withdrawals', id],
    queryFn: () => ridersApi.getWithdrawalById(id!),
    enabled: !!id,
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['rider-withdrawals'] });

  const approveMutation = useMutation({
    mutationFn: () => ridersApi.approveWithdrawal(id!),
    onSuccess: () => { toast({ title: 'Withdrawal approved', type: 'success' }); invalidate(); },
    onError: (err: any) => toast({ title: err?.response?.data?.message || err?.message || 'Failed to approve withdrawal', type: 'error' }),
  });

  // POST /riders/withdrawals/:id/reject expects `{ note }`.
  const rejectMutation = useMutation({
    mutationFn: () => ridersApi.rejectWithdrawal(id!, rejectNote),
    onSuccess: () => { toast({ title: 'Withdrawal rejected', type: 'success' }); setRejectOpen(false); setRejectNote(''); invalidate(); },
    onError: (err: any) => toast({ title: err?.response?.data?.message || err?.message || 'Failed to reject withdrawal', type: 'error' }),
  });

  const processMutation = useMutation({
    mutationFn: () => ridersApi.processWithdrawal(id!),
    onSuccess: () => { toast({ title: 'Withdrawal marked as paid out', type: 'success' }); setProcessOpen(false); invalidate(); },
    onError: (err: any) => toast({ title: err?.response?.data?.message || err?.message || 'Failed to process withdrawal', type: 'error' }),
  });

  if (isLoading) return <div className="flex items-center justify-center h-96"><Spinner size="lg" /></div>;
  if (isError) return <EmptyState title="Failed to load withdrawal request" description="The withdrawal request could not be loaded. Please try again." action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>} />;
  if (!withdrawal) return <EmptyState title="Withdrawal not found" description="This withdrawal request does not exist." action={<Button variant="primary" onClick={() => navigate('/withdrawals')}>Back to Withdrawals</Button>} />;

  const conf = statusConfig[withdrawal.status] || { label: withdrawal.status, variant: 'gray' as const };

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Withdrawal ${id?.slice(0, 8)}`}
        subtitle={`Requested by ${withdrawal.rider?.name || 'rider'}`}
        onBack={() => navigate('/withdrawals')}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <div className="text-center">
            <div className="w-16 h-16 rounded-full bg-soft-green flex items-center justify-center mx-auto">
              <Banknote className="h-8 w-8 text-primary" />
            </div>
            <h2 className="mt-4 text-xl font-semibold text-foreground">৳{(withdrawal.amount || 0).toLocaleString()}</h2>
            <div className="mt-3 flex justify-center">
              <Badge variant={conf.variant}>{conf.label}</Badge>
            </div>
          </div>
          <div className="mt-6 space-y-3 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Method</span><span className="font-medium text-foreground">{withdrawal.method || '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Account</span><span className="font-mono text-foreground">{withdrawal.account || '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Requested</span><span className="text-foreground">{withdrawal.createdAt ? format(new Date(withdrawal.createdAt), 'MMM d, yyyy HH:mm') : '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Approved</span><span className="text-foreground">{withdrawal.approvedAt ? format(new Date(withdrawal.approvedAt), 'MMM d, yyyy HH:mm') : '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Processed</span><span className="text-foreground">{withdrawal.processedAt ? format(new Date(withdrawal.processedAt), 'MMM d, yyyy HH:mm') : '—'}</span></div>
          </div>

          <div className="mt-6 flex gap-2 justify-center">
            {withdrawal.status === 'PENDING' && (
              <>
                <Button variant="primary" icon={<CheckCircle className="h-4 w-4" />} onClick={() => setApproveOpen(true)} isLoading={approveMutation.isPending}>
                  Approve
                </Button>
                <Button variant="outline" icon={<XCircle className="h-4 w-4 text-destructive" />} onClick={() => { setRejectNote(''); setRejectOpen(true); }} isLoading={rejectMutation.isPending}>
                  Reject
                </Button>
              </>
            )}
            {withdrawal.status === 'APPROVED' && (
              <Button variant="primary" icon={<Banknote className="h-4 w-4" />} onClick={() => setProcessOpen(true)} isLoading={processMutation.isPending}>
                Mark as Paid
              </Button>
            )}
          </div>
        </Card>

        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardContent>
              <div className="flex items-center gap-2 mb-3">
                <User className="h-4 w-4 text-primary" />
                <h3 className="font-semibold text-foreground">Rider</h3>
              </div>
              <p className="font-medium text-foreground">{withdrawal.rider?.name || '—'}</p>
              <p className="text-xs text-muted-foreground">{withdrawal.rider?.phone || ''}</p>
              <p className="text-xs text-muted-foreground mt-1">Rider ID: {withdrawal.rider?.id?.slice(0, 10) || withdrawal.riderId || '—'}</p>
            </CardContent>
          </Card>

          <Card>
            <CardContent>
              <div className="flex items-center gap-2 mb-3">
                <CreditCard className="h-4 w-4 text-primary" />
                <h3 className="font-semibold text-foreground">Payout Details</h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div className="p-3 bg-muted rounded-lg"><p className="text-xs text-muted-foreground">Method</p><p className="font-medium text-foreground">{withdrawal.method || '—'}</p></div>
                <div className="p-3 bg-muted rounded-lg"><p className="text-xs text-muted-foreground">Account</p><p className="font-mono font-medium text-foreground">{withdrawal.account || '—'}</p></div>
                {withdrawal.accountHolder && <div className="p-3 bg-muted rounded-lg"><p className="text-xs text-muted-foreground">Account Holder</p><p className="font-medium text-foreground">{withdrawal.accountHolder}</p></div>}
                {withdrawal.bankName && <div className="p-3 bg-muted rounded-lg"><p className="text-xs text-muted-foreground">Bank</p><p className="font-medium text-foreground">{withdrawal.bankName}</p></div>}
                {withdrawal.note && <div className="p-3 bg-warning/10 rounded-lg col-span-2"><p className="text-xs text-warning">Note</p><p className="text-sm text-foreground">{withdrawal.note}</p></div>}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <Modal open={rejectOpen} onClose={() => setRejectOpen(false)} title="Reject Withdrawal" size="sm">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">Reject ৳{(withdrawal?.amount || 0).toLocaleString()} withdrawal request from {withdrawal?.rider?.name || 'rider'}?</p>
          <Input label="Rejection reason *" value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} placeholder="e.g. Invalid account details" />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setRejectOpen(false)}>Cancel</Button>
            <Button variant="danger" icon={<XCircle className="h-4 w-4" />} onClick={() => rejectMutation.mutate()} isLoading={rejectMutation.isPending} isDisabled={!rejectNote.trim()}>
              Reject
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={processOpen}
        onClose={() => setProcessOpen(false)}
        onConfirm={() => processMutation.mutate()}
        title="Mark as Paid"
        message="Confirm that this approved withdrawal has been paid out to the rider?"
        variant="info"
        confirmLabel="Mark Paid"
        isLoading={processMutation.isPending}
      />

      <ConfirmDialog
        open={approveOpen}
        onClose={() => setApproveOpen(false)}
        onConfirm={() => approveMutation.mutate(undefined, { onSettled: () => setApproveOpen(false) })}
        title="Approve withdrawal"
        message={`Approve the ৳${(withdrawal?.amount || 0).toLocaleString()} withdrawal request from ${withdrawal?.rider?.name || 'this rider'}?`}
        variant="info"
        confirmLabel="Approve"
        isLoading={approveMutation.isPending}
      />
    </div>
  );
}
