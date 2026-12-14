import React from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { financeApi } from '@crosscart/api-client';
import { Card, CardContent, PageHeader, StatusBadge, Spinner, EmptyState, Button, Modal, Input, ConfirmDialog, toast } from '@crosscart/ui';
import { format } from 'date-fns';
import { RotateCcw, ArrowLeft, Building2, Package, MapPin, CheckCircle, XCircle, Send } from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';

export default function RefundDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [rejectOpen, setRejectOpen] = React.useState(false);
  const [rejectNote, setRejectNote] = React.useState('');
  const [confirmAction, setConfirmAction] = React.useState<'approve' | 'process' | null>(null);
  const queryClient = useQueryClient();

  const { data: refund, isLoading, isError, refetch } = useQuery({
    queryKey: ['finance', 'refunds', id],
    queryFn: () => financeApi.getRefundById(id!),
    enabled: !!id,
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['finance'] });

  const approveMutation = useMutation({
    mutationFn: () => financeApi.approveRefund(id!),
    onSuccess: () => { toast({ title: 'Refund approved', type: 'success' }); invalidate(); },
    onError: (e: any) => toast({ title: e?.message || 'Failed to approve refund', type: 'error' }),
  });

  const rejectMutation = useMutation({
    mutationFn: () => financeApi.rejectRefund(id!, rejectNote.trim() || undefined),
    onSuccess: () => { toast({ title: 'Refund rejected', type: 'success' }); setRejectOpen(false); invalidate(); },
    onError: (e: any) => toast({ title: e?.message || 'Failed to reject refund', type: 'error' }),
  });

  const processMutation = useMutation({
    mutationFn: () => financeApi.processRefund(id!),
    onSuccess: () => { toast({ title: 'Refund processed and paid to merchant wallet', type: 'success' }); invalidate(); },
    onError: (e: any) => toast({ title: e?.message || 'Failed to process refund', type: 'error' }),
  });

  if (isLoading) return <div className="flex items-center justify-center h-96"><Spinner size="lg" /></div>;
  if (isError) return <EmptyState title="Failed to load refund" description="The refund could not be loaded. Please try again." action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>} />;
  if (!refund) return <EmptyState title="Refund not found" description="This refund does not exist." action={<Button variant="primary" onClick={() => navigate('/finance')}>Back to Finance</Button>} />;

  const parcel = refund.parcel || {};

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Refund ${id?.slice(0, 8)}`}
        subtitle={parcel.trackingNumber ? `Parcel ${parcel.trackingNumber}` : 'Refund'}
        onBack={() => navigate('/finance')}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <div className="text-center">
            <div className="w-16 h-16 rounded-full bg-soft-green flex items-center justify-center mx-auto">
              <RotateCcw className="h-8 w-8 text-primary" />
            </div>
            <h2 className="mt-4 text-xl font-semibold text-foreground">৳{(refund.amount || 0).toLocaleString()}</h2>
            <div className="mt-3 flex justify-center">
              <StatusBadge status={refund.status} />
            </div>
          </div>
          <div className="mt-6 space-y-3 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Created</span><span className="text-foreground">{refund.createdAt ? format(new Date(refund.createdAt), 'MMM d, yyyy HH:mm') : '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Requested By</span><span className="text-foreground">{refund.requestedBy?.slice(0, 10) || '—'}</span></div>
            {refund.note && <p className="text-xs text-muted-foreground pt-1">Note: {refund.note}</p>}
          </div>
          {['PENDING', 'APPROVED'].includes(refund.status) && (
            <div className="mt-6 flex flex-wrap gap-2">
              {refund.status === 'PENDING' && (
                <>
                  <Button variant="success" size="sm" icon={<CheckCircle className="h-4 w-4" />} onClick={() => setConfirmAction('approve')}>Approve</Button>
                  <Button variant="danger" size="sm" icon={<XCircle className="h-4 w-4" />} onClick={() => { setRejectNote(''); setRejectOpen(true); }}>Reject</Button>
                </>
              )}
              {refund.status === 'APPROVED' && (
                <Button variant="primary" size="sm" icon={<Send className="h-4 w-4" />} onClick={() => setConfirmAction('process')}>Process Payout</Button>
              )}
            </div>
          )}
        </Card>

        <div className="lg:col-span-2 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card>
              <CardContent>
                <div className="flex items-center gap-2 mb-3">
                  <Package className="h-4 w-4 text-primary" />
                  <h3 className="font-semibold text-foreground">Parcel</h3>
                </div>
                <p className="font-medium text-primary font-mono">{parcel.trackingNumber || parcel.id?.slice(0, 8) || '—'}</p>
                <p className="text-sm text-foreground mt-1">{parcel.recipientName || '—'}</p>
                <p className="text-xs text-muted-foreground">{parcel.recipientPhone || ''}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <div className="flex items-center gap-2 mb-3">
                  <Building2 className="h-4 w-4 text-primary" />
                  <h3 className="font-semibold text-foreground">Merchant</h3>
                </div>
                <p className="font-medium text-foreground">{refund.merchant?.companyName || '—'}</p>
                <p className="text-xs text-muted-foreground">Merchant ID: {refund.merchant?.id?.slice(0, 10) || refund.merchantId || '—'}</p>
              </CardContent>
            </Card>
          </div>

          {refund.reason && (
            <Card>
              <CardContent>
                <p className="text-xs text-muted-foreground font-medium mb-1">Reason</p>
                <p className="text-sm text-foreground">{refund.reason}</p>
              </CardContent>
            </Card>
          )}

          {rejectOpen && (
            <Modal open={rejectOpen} onClose={() => setRejectOpen(false)} title="Reject Refund">
              <div className="space-y-4">
                <Input label="Reason (optional)" value={rejectNote} onChange={(e: any) => setRejectNote(e.target.value)} placeholder="Why is this refund being rejected?" />
                <div className="flex justify-end gap-3">
                  <Button variant="outline" onClick={() => setRejectOpen(false)}>Cancel</Button>
                  <Button variant="danger" isLoading={rejectMutation.isPending} onClick={() => rejectMutation.mutate()}>Reject Refund</Button>
                </div>
              </div>
            </Modal>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => {
          if (confirmAction === 'approve') approveMutation.mutate();
          if (confirmAction === 'process') processMutation.mutate();
        }}
        title={confirmAction === 'process' ? 'Process refund payout' : 'Approve refund'}
        message={
          confirmAction === 'process'
            ? `Pay ৳${(refund.amount || 0).toLocaleString()} to the merchant wallet? This cannot be reversed.`
            : `Approve this refund of ৳${(refund.amount || 0).toLocaleString()}?`
        }
        variant="info"
        confirmLabel={confirmAction === 'process' ? 'Process Payout' : 'Approve'}
        isLoading={approveMutation.isPending || processMutation.isPending}
      />
    </div>
  );
}
