import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePayments } from '@crosscart/hooks';
import { paymentsApi } from '@crosscart/api-client';
import { validateTransactionId } from '@crosscart/utils';
import { DataTable, Button, PageHeader, Card, CardContent, StatusBadge, Modal, Input, toast } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { ThumbsUp, ThumbsDown } from 'lucide-react';
import { format } from 'date-fns';

const ACTIONABLE_STATUSES = ['AWAITING_VERIFICATION', 'PENDING'];

export default function Payments() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const { data: payments, isLoading, isError, refetch } = usePayments({ page, limit: 20 });

  const [approveTarget, setApproveTarget] = useState<any | null>(null);
  const [approveGatewayTxn, setApproveGatewayTxn] = useState('');
  const [approveNote, setApproveNote] = useState('');
  const [approveError, setApproveError] = useState('');
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const approvePayment = useMutation({
    mutationFn: ({ id, data }: { id: string; data: { gatewayTransactionId?: string; note?: string } }) => paymentsApi.approve(id, data),
    onSuccess: () => {
      toast({ title: 'Payment approved', type: 'success' });
      setApproveTarget(null);
      setApproveGatewayTxn('');
      setApproveNote('');
      qc.invalidateQueries({ queryKey: ['payments'] });
    },
    onError: () => toast({ title: 'Failed to approve payment', type: 'error' }),
  });

  const rejectPayment = useMutation({
    mutationFn: ({ id, data }: { id: string; data: { reason: string } }) => paymentsApi.reject(id, data),
    onSuccess: () => {
      toast({ title: 'Payment rejected', type: 'success' });
      setRejectId(null);
      setRejectReason('');
      qc.invalidateQueries({ queryKey: ['payments'] });
    },
    onError: () => toast({ title: 'Failed to reject payment', type: 'error' }),
  });

  const handleApprove = () => {
    if (!approveTarget) return;
    const transactionId = approveGatewayTxn.trim();
    const idError = validateTransactionId(transactionId);
    if (idError) {
      setApproveError(idError);
      return;
    }
    approvePayment.mutate({ id: approveTarget.id, data: { gatewayTransactionId: transactionId, note: approveNote.trim() || undefined } });
  };

  const columnHelper = createColumnHelper<any>();
  const paymentColumns = [
    columnHelper.accessor('paymentNumber', { header: 'Payment ID', cell: (info) => <span className="font-mono text-sm text-primary">{info.getValue() || info.row.original.id?.slice(0, 8) || '—'}</span> }),
    columnHelper.accessor('merchantName', { header: 'Merchant', cell: (info) => {
      const row = info.row.original;
      return info.getValue() || row.merchant?.companyName || row.merchantId || '—';
    } }),
    columnHelper.accessor('amount', { header: 'Amount', cell: (info) => <span className="font-semibold">৳{info.getValue()?.toLocaleString()}</span> }),
    columnHelper.accessor('method', { header: 'Method', cell: (info) => info.getValue() || '—' }),
    columnHelper.display({ id: 'proof', header: 'Proof', cell: (info) => {
      const proof = info.row.original.proof;
      return proof
        ? <span className="font-mono text-xs">{proof.transactionId}</span>
        : <span className="text-xs text-muted-foreground">No proof</span>;
    } }),
    columnHelper.accessor('status', { header: 'Status', cell: (info) => <StatusBadge status={info.getValue()} /> }),
    columnHelper.accessor('createdAt', { header: 'Created', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy') : '—' }),
    columnHelper.display({ id: 'actions', header: '', cell: (info) => {
      const row = info.row.original;
      if (!ACTIONABLE_STATUSES.includes(row.status)) return null;
      return <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
        <Button size="sm" variant="success" icon={<ThumbsUp className="h-3 w-3" />} title="Approve payment" onClick={() => { setApproveGatewayTxn(row.proof?.transactionId ?? ''); setApproveNote(''); setApproveError(''); setApproveTarget(row); }}>Approve</Button>
        <Button size="sm" variant="danger" icon={<ThumbsDown className="h-3 w-3" />} title="Reject payment" onClick={() => { setRejectReason(''); setRejectId(row.id); }} isLoading={rejectPayment.isPending && rejectId === row.id} disabled={rejectPayment.isPending}>Reject</Button>
      </div>;
    }}),
  ];

  const list = payments?.data ?? [];
  const totalCount = payments?.meta?.total ?? list.length;
  const summary = (payments as any)?.summary ?? {};
  const completedCount = summary.completed ?? list.filter((p: any) => p.status === 'COMPLETED').length;
  const awaitingCount = summary.awaitingVerification ?? list.filter((p: any) => p.status === 'AWAITING_VERIFICATION').length;
  const totalAmount = summary.totalAmount ?? list.reduce((s: number, p: any) => s + (p.amount || 0), 0);

  return (
    <div className="space-y-6">
      <PageHeader title="Payments" subtitle="Verify payer transaction IDs, then approve or reject wallet top-ups" />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Card><CardContent className="text-center"><p className="text-sm text-muted-foreground">Total Payments</p><p className="text-2xl font-bold text-primary">{totalCount}</p></CardContent></Card>
        <Card><CardContent className="text-center"><p className="text-sm text-muted-foreground">Total Amount</p><p className="text-2xl font-bold text-foreground">৳{totalAmount.toLocaleString()}</p></CardContent></Card>
        <Card><CardContent className="text-center"><p className="text-sm text-muted-foreground">Completed</p><p className="text-2xl font-bold text-success">{completedCount}</p></CardContent></Card>
        <Card><CardContent className="text-center"><p className="text-sm text-muted-foreground">Awaiting verification</p><p className="text-2xl font-bold text-warning">{awaitingCount}</p></CardContent></Card>
      </div>

      <DataTable columns={paymentColumns} data={list} isLoading={isLoading}
          isError={isError}
          onRetry={() => refetch()} total={payments?.meta?.total} page={page} onPageChange={setPage} emptyMessage="No payments found" onRowClick={(row) => navigate(`/payments/${row.id}`)} />

      <Modal open={!!approveTarget} onClose={() => setApproveTarget(null)} title="Approve Payment" description="Check the transaction ID before approving. Approval credits the wallet once." size="sm">
        <div className="space-y-4">
          {approveTarget?.proof ? (
            <div className="space-y-1 rounded-lg bg-muted p-3 text-sm">
              <p><span className="text-muted-foreground">Payer&apos;s transaction ID:</span> <span className="font-mono">{approveTarget.proof.transactionId}</span></p>
              <p><span className="text-muted-foreground">Sender number:</span> {approveTarget.proof.senderNumber || '—'}</p>
              {approveTarget.proof.note ? <p><span className="text-muted-foreground">Note:</span> {approveTarget.proof.note}</p> : null}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">No proof was submitted. Approve only after you have confirmed the money in the account.</p>
          )}
          <Input label="Transaction ID" required placeholder="bKash, Nagad or bank transaction ID" maxLength={64} value={approveGatewayTxn} onChange={(e) => { setApproveGatewayTxn(e.target.value); setApproveError(''); }} error={approveError} />
          <Input label="Note" placeholder="Optional note" value={approveNote} onChange={(e) => setApproveNote(e.target.value)} />
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={() => setApproveTarget(null)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={handleApprove}
              isLoading={approvePayment.isPending}
            >
              Approve
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!rejectId} onClose={() => setRejectId(null)} title="Reject Payment" description="Provide a reason for rejecting this payment." size="sm">
        <div className="space-y-4">
          <Input label="Reason" required maxLength={500} placeholder="Why is this payment being rejected?" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
          <p className="text-xs text-muted-foreground">A reason is required before the payment can be rejected.</p>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={() => setRejectId(null)}>Cancel</Button>
            <Button
              variant="danger"
              disabled={!rejectReason.trim()}
              onClick={() => rejectPayment.mutate({ id: rejectId!, data: { reason: rejectReason.trim() } })}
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
