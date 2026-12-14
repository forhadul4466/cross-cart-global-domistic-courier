import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { paymentsApi } from '@crosscart/api-client';
import { useMerchantLookup } from '@crosscart/hooks';
import type { PaymentView } from '@crosscart/types';
import { validateTransactionId } from '@crosscart/utils';
import {
  PageHeader, DataTable, Card, CardContent, Button, Modal, Input, Select, StatusBadge, toast,
} from '@crosscart/ui';
import { ColumnDef } from '@tanstack/react-table';
import { CheckCircle, XCircle } from 'lucide-react';
import { format } from 'date-fns';

interface PaymentRow extends PaymentView {
  merchantId?: string;
  userId?: string;
  merchantName?: string;
  customerName?: string;
  merchant?: { companyName?: string } | null;
  customer?: { name?: string } | null;
}

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'AWAITING_VERIFICATION', label: 'Awaiting verification' },
  { value: 'PENDING', label: 'Pending (no proof yet)' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'FAILED', label: 'Failed' },
  { value: 'REFUNDED', label: 'Refunded' },
];

const METHOD_OPTIONS = ['BKASH', 'NAGAD', 'BANK', 'CASH', 'CARD'];

const ACTIONABLE_STATUSES = ['AWAITING_VERIFICATION', 'PENDING'];

function partyName(p: PaymentRow) {
  return (
    p.merchant?.companyName ||
    p.merchantName ||
    p.customer?.name ||
    p.customerName ||
    (p.merchantId ? 'Merchant account' : p.userId ? 'Customer account' : '—')
  );
}

export default function Payments() {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('AWAITING_VERIFICATION');
  const [method, setMethod] = useState('');
  const [merchantId, setMerchantId] = useState('');
  const { data: merchantsData } = useMerchantLookup({ limit: 100 });

  const [approveTarget, setApproveTarget] = useState<PaymentRow | null>(null);
  const [gatewayTransactionId, setGatewayTransactionId] = useState('');
  const [approveNote, setApproveNote] = useState('');
  const [gatewayFee, setGatewayFee] = useState('');
  const [approveError, setApproveError] = useState('');
  const [rejectTarget, setRejectTarget] = useState<PaymentRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['payments', { page, status: status || undefined, method: method || undefined, merchantId: merchantId || undefined }],
    queryFn: () => paymentsApi.list({
      page,
      limit: 20,
      status: status || undefined,
      method: method || undefined,
      merchantId: merchantId || undefined,
    }),
  });

  const approveMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: { gatewayTransactionId?: string; note?: string; gatewayFee?: number } }) =>
      paymentsApi.approve(id, payload),
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => paymentsApi.reject(id, { reason }),
  });

  const rows: PaymentRow[] = data?.data ?? [];
  const summary = (data as any)?.summary ?? {};

  // KPI strip comes from the API's org-wide aggregation, not the current page.
  const awaitingCount = summary.awaitingVerification ?? '—';
  const pendingCount = summary.pending ?? 0;
  const completedCount = summary.completed ?? 0;
  const rejectedCount = summary.rejected ?? '—';

  const resetToFirstPage = () => setPage(1);

  const openApprove = (row: PaymentRow) => {
    setApproveTarget(row);
    setGatewayTransactionId(row.proof?.transactionId ?? '');
    setApproveNote('');
    setGatewayFee('');
    setApproveError('');
  };

  const handleApprove = async () => {
    if (!approveTarget) return;
    const transactionId = gatewayTransactionId.trim();
    const idError = validateTransactionId(transactionId);
    if (idError) {
      setApproveError(idError);
      return;
    }
    try {
      await approveMutation.mutateAsync({
        id: approveTarget.id,
        payload: {
          gatewayTransactionId: transactionId,
          note: approveNote.trim() || undefined,
          gatewayFee: gatewayFee ? Number(gatewayFee) : undefined,
        },
      });
      toast.success('Payment approved successfully');
      setApproveTarget(null);
      setGatewayTransactionId('');
      setApproveNote('');
      setGatewayFee('');
      setApproveError('');
      qc.invalidateQueries({ queryKey: ['payments'] });
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to approve payment');
    }
  };

  const handleReject = async () => {
    if (!rejectTarget || !rejectReason.trim()) return;
    try {
      await rejectMutation.mutateAsync({ id: rejectTarget.id, reason: rejectReason.trim() });
      toast.success('Payment rejected');
      setRejectTarget(null);
      setRejectReason('');
      qc.invalidateQueries({ queryKey: ['payments'] });
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to reject payment');
    }
  };

  const columns: ColumnDef<PaymentRow>[] = [
    {
      header: 'Payment #',
      accessorKey: 'paymentNumber',
      cell: ({ row }) => (
        <span className="font-mono text-sm text-primary">{row.original.paymentNumber || row.original.id.slice(0, 8) || '—'}</span>
      ),
    },
    { header: 'Purpose', accessorKey: 'purpose', cell: ({ row }) => row.original.purpose || '—' },
    {
      header: 'Amount',
      accessorKey: 'amount',
      cell: ({ row }) => <span className="font-semibold">৳{Number(row.original.amount ?? 0).toLocaleString()}</span>,
    },
    {
      header: 'Method',
      accessorKey: 'method',
      cell: ({ row }) => row.original.method || '—',
    },
    {
      header: 'Merchant / Customer',
      id: 'party',
      cell: ({ row }) => <span className="font-medium">{partyName(row.original)}</span>,
    },
    {
      header: 'Proof',
      id: 'proof',
      cell: ({ row }) => {
        const proof = row.original.proof;
        if (!proof) return <span className="text-xs text-muted-foreground">No proof</span>;
        return (
          <div className="text-xs">
            <p className="font-mono font-medium text-foreground">{proof.transactionId}</p>
            <p className="text-muted-foreground">
              {proof.senderNumber || 'No sender number'}
              {proof.submittedAt ? ` · ${format(new Date(proof.submittedAt), 'MMM d, HH:mm')}` : ''}
            </p>
          </div>
        );
      },
    },
    {
      header: 'Status',
      accessorKey: 'status',
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    },
    {
      header: 'Created',
      accessorKey: 'createdAt',
      cell: ({ row }) => (row.original.createdAt ? format(new Date(row.original.createdAt), 'MMM d, yyyy HH:mm') : '—'),
    },
    {
      header: 'Actions',
      id: 'actions',
      cell: ({ row }) =>
        ACTIONABLE_STATUSES.includes(row.original.status) ? (
          <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
            <Button
              size="sm"
              variant="success"
              icon={<CheckCircle className="h-4 w-4" />}
              onClick={() => openApprove(row.original)}
            >
              Approve
            </Button>
            <Button
              size="sm"
              variant="danger"
              icon={<XCircle className="h-4 w-4" />}
              onClick={() => {
                setRejectReason('');
                setRejectTarget(row.original);
              }}
            >
              Reject
            </Button>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Payments" subtitle="Verify the payer's transaction ID, then approve to credit the wallet or reject with a reason" />

      <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
        <Card>
          <CardContent className="text-center">
            <p className="text-sm text-muted-foreground">Total Payments</p>
            <p className="text-2xl font-bold text-foreground">{summary.total ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="text-center">
            <p className="text-sm text-muted-foreground">Awaiting verification</p>
            <p className="text-2xl font-bold text-amber-600">{awaitingCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="text-center">
            <p className="text-sm text-muted-foreground">Pending</p>
            <p className="text-2xl font-bold text-amber-600">{pendingCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="text-center">
            <p className="text-sm text-muted-foreground">Completed</p>
            <p className="text-2xl font-bold text-green-600">{completedCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="text-center">
            <p className="text-sm text-muted-foreground">Rejected</p>
            <p className="text-2xl font-bold text-red-600">{rejectedCount}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={rows}
            isLoading={isLoading}
            isError={isError}
            onRetry={refetch}
            total={data?.meta?.total}
            page={page}
            onPageChange={setPage}
            toolbar={
              <div className="flex flex-col gap-2 sm:flex-row">
                <Select
                  value={status}
                  onChange={(e) => { setStatus(e.target.value); resetToFirstPage(); }}
                  options={STATUS_OPTIONS}
                  size="sm"
                  className="sm:w-48"
                />
                <Select
                  value={method}
                  onChange={(e) => { setMethod(e.target.value); resetToFirstPage(); }}
                  size="sm"
                  className="sm:w-40"
                >
                  <option value="">All methods</option>
                  {METHOD_OPTIONS.map((m) => <option key={m} value={m}>{m.replace('_', ' ')}</option>)}
                </Select>
                <Select
                  value={merchantId}
                  onChange={(e) => { setMerchantId(e.target.value); resetToFirstPage(); }}
                  size="sm"
                  className="sm:w-52"
                >
                  <option value="">All merchants</option>
                  {(merchantsData?.data ?? []).map((m: any) => (
                    <option key={m.id} value={m.id}>{m.companyName || m.tradeName || m.phone}</option>
                  ))}
                </Select>
              </div>
            }
            emptyMessage="No payments found"
          />
        </CardContent>
      </Card>

      <Modal
        open={!!approveTarget}
        onClose={() => setApproveTarget(null)}
        title="Approve Payment"
        description={
          approveTarget
            ? `${approveTarget.paymentNumber || approveTarget.id.slice(0, 8)} · ৳${Number(approveTarget.amount ?? 0).toLocaleString()}`
            : ''
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setApproveTarget(null)}>Cancel</Button>
            <Button
              variant="success"
              icon={<CheckCircle className="h-4 w-4" />}
              onClick={handleApprove}
              loading={approveMutation.isPending}
            >
              Approve Payment
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="bg-muted/50 rounded-lg p-4 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Merchant / Customer:</span>
              <span className="font-medium">{approveTarget ? partyName(approveTarget) : '—'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Method:</span>
              <span>{approveTarget?.method || '—'}</span>
            </div>
            {approveTarget?.proof ? (
              <>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Submitted transaction ID:</span>
                  <span className="font-mono font-medium">{approveTarget.proof.transactionId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Sender number:</span>
                  <span>{approveTarget.proof.senderNumber || '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Amount paid:</span>
                  <span>{approveTarget.proof.amount != null ? `৳${Number(approveTarget.proof.amount).toLocaleString()}` : '—'}</span>
                </div>
                {approveTarget.proof.note ? (
                  <div className="flex justify-between gap-4">
                    <span className="text-muted-foreground">Note from payer:</span>
                    <span className="text-right">{approveTarget.proof.note}</span>
                  </div>
                ) : null}
              </>
            ) : (
              <p className="text-xs text-muted-foreground">
                No proof was submitted. Approve only after you have confirmed the money in the account.
              </p>
            )}
          </div>
          <Input
            label="Transaction ID"
            required
            placeholder="bKash, Nagad or bank transaction ID"
            value={gatewayTransactionId}
            maxLength={64}
            onChange={(e) => { setGatewayTransactionId(e.target.value); setApproveError(''); }}
            error={approveError}
          />
          <Input
            label="Gateway fee (৳, optional)"
            type="number"
            min={0}
            step="0.01"
            placeholder="Fee deducted by the gateway"
            value={gatewayFee}
            onChange={(e) => setGatewayFee(e.target.value)}
          />
          <Input
            label="Note (optional)"
            placeholder="Internal note for this approval"
            value={approveNote}
            onChange={(e) => setApproveNote(e.target.value)}
          />
        </div>
      </Modal>

      <Modal
        open={!!rejectTarget}
        onClose={() => setRejectTarget(null)}
        title="Reject Payment"
        description={
          rejectTarget
            ? `${rejectTarget.paymentNumber || rejectTarget.id.slice(0, 8)} · ৳${Number(rejectTarget.amount ?? 0).toLocaleString()}`
            : ''
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setRejectTarget(null)}>Cancel</Button>
            <Button
              variant="danger"
              icon={<XCircle className="h-4 w-4" />}
              onClick={handleReject}
              loading={rejectMutation.isPending}
              disabled={!rejectReason.trim()}
            >
              Reject Payment
            </Button>
          </>
        }
      >
        <Input
          label="Rejection reason"
          placeholder="e.g. Transfer not found in the bKash statement"
          value={rejectReason}
          maxLength={500}
          onChange={(e) => setRejectReason(e.target.value)}
          required
          error={rejectTarget !== null && !rejectReason.trim() ? 'Reason is required' : ''}
        />
      </Modal>
    </div>
  );
}
