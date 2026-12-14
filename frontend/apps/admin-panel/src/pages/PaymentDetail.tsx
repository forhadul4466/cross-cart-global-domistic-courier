import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { paymentsApi } from '@crosscart/api-client';
import { validateTransactionId } from '@crosscart/utils';
import { Card, CardContent, PageHeader, StatusBadge, Spinner, EmptyState, Button, Modal, Input, toast } from '@crosscart/ui';
import { format } from 'date-fns';
import { CreditCard, ArrowLeft, Building2, Hash, CheckCircle2, XCircle, ThumbsUp, ThumbsDown } from 'lucide-react';

const ACTIONABLE_STATUSES = ['AWAITING_VERIFICATION', 'PENDING'];

export default function PaymentDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: payment, isLoading, isError, refetch } = useQuery({
    queryKey: ['payments', id],
    queryFn: () => paymentsApi.getById(id!),
    enabled: !!id,
  });

  const [showApprove, setShowApprove] = useState(false);
  const [approveGatewayTxn, setApproveGatewayTxn] = useState('');
  const [approveNote, setApproveNote] = useState('');
  const [approveError, setApproveError] = useState('');
  const [showReject, setShowReject] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  const approvePayment = useMutation({
    mutationFn: (data: { gatewayTransactionId?: string; note?: string }) => paymentsApi.approve(id!, data),
    onSuccess: () => {
      toast({ title: 'Payment approved', type: 'success' });
      setShowApprove(false);
      setApproveGatewayTxn('');
      setApproveNote('');
      refetch();
      qc.invalidateQueries({ queryKey: ['payments'] });
    },
    onError: () => toast({ title: 'Failed to approve payment', type: 'error' }),
  });

  const rejectPayment = useMutation({
    mutationFn: (data: { reason: string }) => paymentsApi.reject(id!, data),
    onSuccess: () => {
      toast({ title: 'Payment rejected', type: 'success' });
      setShowReject(false);
      setRejectReason('');
      refetch();
      qc.invalidateQueries({ queryKey: ['payments'] });
    },
    onError: () => toast({ title: 'Failed to reject payment', type: 'error' }),
  });

  if (isLoading) return <div className="flex items-center justify-center h-96"><Spinner size="lg" /></div>;
  if (isError) return <EmptyState title="Failed to load payment" description="The payment could not be loaded. Please try again." action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>} />;
  if (!payment) return <EmptyState title="Payment not found" description="This payment does not exist." action={<Button variant="primary" onClick={() => navigate('/payments')}>Back to Payments</Button>} />;

  const merchantName = payment.merchantName || payment.merchant?.companyName || '—';
  const method = payment.method || payment.gateway?.name || '—';

  return (
    <div className="space-y-6">
      <PageHeader
        title={payment.paymentNumber || `Payment ${id?.slice(0, 8)}`}
        subtitle={merchantName}
        onBack={() => navigate('/payments')}
        actions={
          ACTIONABLE_STATUSES.includes(payment.status) ? (
            <div className="flex items-center gap-3">
              <StatusBadge status={payment.status} />
              <Button variant="success" size="sm" icon={<ThumbsUp className="h-4 w-4" />} onClick={() => { setApproveGatewayTxn(payment.proof?.transactionId ?? ''); setApproveNote(''); setApproveError(''); setShowApprove(true); }}>Approve</Button>
              <Button variant="danger" size="sm" icon={<ThumbsDown className="h-4 w-4" />} onClick={() => { setRejectReason(''); setShowReject(true); }}>Reject</Button>
            </div>
          ) : (
            <StatusBadge status={payment.status} />
          )
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <div className="text-center">
            <div className="w-16 h-16 rounded-full bg-soft-green flex items-center justify-center mx-auto">
              <CreditCard className="h-8 w-8 text-primary" />
            </div>
            <h2 className="mt-4 text-xl font-semibold text-foreground">৳{(payment.amount || 0).toLocaleString()}</h2>
            <div className="mt-3 flex justify-center">
              <StatusBadge status={payment.status} />
            </div>
          </div>
          <div className="mt-6 space-y-3 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Method</span><span className="font-medium text-foreground">{method || '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Reference</span><span className="font-mono text-foreground">{payment.reference || payment.transactionId || '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Created</span><span className="text-foreground">{payment.createdAt ? format(new Date(payment.createdAt), 'MMM d, yyyy HH:mm') : '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Paid At</span><span className="text-foreground">{payment.paidAt || payment.completedAt ? format(new Date(payment.paidAt || payment.completedAt), 'MMM d, yyyy HH:mm') : '—'}</span></div>
          </div>
        </Card>

        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardContent>
              <div className="flex items-center gap-2 mb-3">
                <Building2 className="h-4 w-4 text-primary" />
                <h3 className="font-semibold text-foreground">Merchant</h3>
              </div>
              <p className="font-medium text-foreground">{merchantName}</p>
              <p className="text-xs text-muted-foreground">Merchant ID: {payment.merchantId?.slice(0, 10) || '—'}</p>
            </CardContent>
          </Card>

          <Card>
            <CardContent>
              <div className="flex items-center gap-2 mb-3">
                <Hash className="h-4 w-4 text-primary" />
                <h3 className="font-semibold text-foreground">Payment Proof</h3>
              </div>
              {payment.proof ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                  <div className="p-3 bg-muted rounded-lg"><p className="text-xs text-muted-foreground">Transaction ID</p><p className="font-mono font-medium text-foreground">{payment.proof.transactionId}</p></div>
                  <div className="p-3 bg-muted rounded-lg"><p className="text-xs text-muted-foreground">Sender number</p><p className="font-medium text-foreground">{payment.proof.senderNumber || '—'}</p></div>
                  <div className="p-3 bg-muted rounded-lg"><p className="text-xs text-muted-foreground">Amount paid</p><p className="font-medium text-foreground">{payment.proof.amount != null ? `৳${Number(payment.proof.amount).toLocaleString()}` : '—'}</p></div>
                  <div className="p-3 bg-muted rounded-lg"><p className="text-xs text-muted-foreground">Submitted</p><p className="font-medium text-foreground">{payment.proof.submittedAt ? format(new Date(payment.proof.submittedAt), 'MMM d, yyyy HH:mm') : '—'}</p></div>
                  {payment.proof.note ? <div className="p-3 bg-muted rounded-lg md:col-span-2"><p className="text-xs text-muted-foreground">Payer note</p><p className="text-foreground">{payment.proof.note}</p></div> : null}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No proof submitted yet.</p>
              )}
              {payment.status === 'REJECTED' && payment.rejectionReason ? (
                <p className="mt-3 text-sm text-destructive">Rejected: {payment.rejectionReason}</p>
              ) : null}
            </CardContent>
          </Card>

          {payment.description && (
            <Card>
              <CardContent>
                <p className="text-xs text-muted-foreground font-medium mb-1">Description</p>
                <p className="text-sm text-foreground">{payment.description}</p>
              </CardContent>
            </Card>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <Card>
              <CardContent className="flex items-center gap-3">
                <CheckCircle2 className="h-8 w-8 text-success" />
                <div>
                  <p className="text-xs text-muted-foreground">Captured</p>
                  <p className="font-semibold text-foreground">{payment.capturedAt ? format(new Date(payment.capturedAt), 'MMM d, yyyy HH:mm') : '—'}</p>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="flex items-center gap-3">
                <XCircle className="h-8 w-8 text-destructive" />
                <div>
                  <p className="text-xs text-muted-foreground">Refunded</p>
                  <p className="font-semibold text-foreground">{payment.refundedAt ? format(new Date(payment.refundedAt), 'MMM d, yyyy HH:mm') : '—'}</p>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      <Modal open={showApprove} onClose={() => setShowApprove(false)} title="Approve Payment" description="Check the transaction ID against the payer's proof. Approval credits the wallet once." size="sm">
        <div className="space-y-4">
          <Input label="Transaction ID" required placeholder="bKash, Nagad or bank transaction ID" maxLength={64} value={approveGatewayTxn} onChange={(e) => { setApproveGatewayTxn(e.target.value); setApproveError(''); }} error={approveError} />
          <Input label="Note" placeholder="Optional note" value={approveNote} onChange={(e) => setApproveNote(e.target.value)} />
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={() => setShowApprove(false)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                const transactionId = approveGatewayTxn.trim();
                const idError = validateTransactionId(transactionId);
                if (idError) {
                  setApproveError(idError);
                  return;
                }
                approvePayment.mutate({ gatewayTransactionId: transactionId, note: approveNote.trim() || undefined });
              }}
              isLoading={approvePayment.isPending}
            >
              Approve
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={showReject} onClose={() => setShowReject(false)} title="Reject Payment" description="Provide a reason for rejecting this payment." size="sm">
        <div className="space-y-4">
          <Input label="Reason *" placeholder="Why is this payment being rejected?" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
          {!rejectReason.trim() && <p className="text-xs text-destructive">Reason is required.</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={() => setShowReject(false)}>Cancel</Button>
            <Button
              variant="danger"
              disabled={!rejectReason.trim()}
              onClick={() => rejectPayment.mutate({ reason: rejectReason.trim() })}
              isLoading={rejectPayment.isPending}
            >
              Reject
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
