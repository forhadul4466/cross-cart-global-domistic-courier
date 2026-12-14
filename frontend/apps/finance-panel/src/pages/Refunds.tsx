import React, { useMemo, useState } from 'react';
import {
  useApproveRefund,
  useCreateRefund,
  usePagination,
  useParcels,
  useProcessRefund,
  useRefunds,
  useRejectRefund,
  useDebounce,
  useCurrentUser,
} from '@crosscart/hooks';
import { UserRole } from '@crosscart/types';
import {
  PageHeader, DataTable, Badge, Card, CardContent, Button, Modal, Input, Select, ConfirmDialog, toast,
} from '@crosscart/ui';
import { ColumnDef } from '@tanstack/react-table';
import { CheckCircle, PlusCircle, Send, XCircle, Search } from 'lucide-react';
import { money, safeDate } from '../lib/format';

interface RefundRow {
  id: string;
  parcelId: string;
  merchantId: string;
  amount: number;
  reason: string;
  status: string;
  notes?: string;
  createdAt: string;
  processedAt?: string;
  parcel?: { id: string; trackingNumber?: string; recipientName?: string } | null;
  merchant?: { id: string; companyName?: string } | null;
}

const STATUS_COLORS: Record<string, 'yellow' | 'blue' | 'green' | 'red' | 'gray'> = {
  PENDING: 'yellow',
  APPROVED: 'blue',
  PROCESSING: 'blue',
  COMPLETED: 'green',
  REJECTED: 'red',
  FAILED: 'red',
};

export default function Refunds() {
  const user = useCurrentUser();
  const canAct =
    user?.role === UserRole.SUPER_ADMIN ||
    user?.role === UserRole.ADMIN ||
    user?.role === UserRole.FINANCE_MANAGER;
  const { page, setPage, limit } = usePagination(1, 20);
  const [status, setStatus] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [approveTarget, setApproveTarget] = useState<RefundRow | null>(null);
  const [rejectTarget, setRejectTarget] = useState<RefundRow | null>(null);
  const [processTarget, setProcessTarget] = useState<RefundRow | null>(null);
  const [rejectNote, setRejectNote] = useState('');

  const [parcelSearchInput, setParcelSearchInput] = useState('');
  const parcelSearch = useDebounce(parcelSearchInput, 350);
  const [selectedParcel, setSelectedParcel] = useState<any | null>(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');

  const { data, isLoading, isError, refetch } = useRefunds({
    page,
    limit,
    ...(status ? { status } : {}),
  });
  const { data: parcelData, isLoading: parcelsLoading } = useParcels({
    ...(parcelSearch ? { search: parcelSearch } : {}),
    limit: 8,
  });

  const createRefund = useCreateRefund();
  const approveRefund = useApproveRefund();
  const rejectRefund = useRejectRefund();
  const processRefund = useProcessRefund();

  const refunds: RefundRow[] = data?.data ?? [];

  const openCount = useMemo(
    () => refunds.filter((refund) => ['PENDING', 'APPROVED', 'PROCESSING'].includes(refund.status)).length,
    [refunds],
  );

  const resetCreate = () => {
    setCreateOpen(false);
    setParcelSearchInput('');
    setSelectedParcel(null);
    setAmount('');
    setReason('');
  };

  const handleCreate = async () => {
    if (!selectedParcel?.id) {
      toast.error('Select the parcel to refund');
      return;
    }
    const refundAmount = Number(amount);
    if (!Number.isFinite(refundAmount) || refundAmount <= 0) {
      toast.error('Enter a refund amount greater than 0');
      return;
    }
    if (!reason.trim()) {
      toast.error('Refund reason is required');
      return;
    }
    try {
      await createRefund.mutateAsync({ parcelId: selectedParcel.id, amount: refundAmount, reason: reason.trim() });
      toast.success('Refund request created');
      resetCreate();
      refetch();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to create refund');
    }
  };

  const handleApprove = async () => {
    if (!approveTarget) return;
    try {
      await approveRefund.mutateAsync(approveTarget.id);
      toast.success('Refund approved');
      setApproveTarget(null);
      refetch();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to approve refund');
    }
  };

  const handleReject = async () => {
    if (!rejectTarget) return;
    try {
      await rejectRefund.mutateAsync({ id: rejectTarget.id, note: rejectNote || undefined });
      toast.success('Refund rejected');
      setRejectTarget(null);
      setRejectNote('');
      refetch();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to reject refund');
    }
  };

  const handleProcess = async () => {
    if (!processTarget) return;
    try {
      await processRefund.mutateAsync(processTarget.id);
      toast.success('Refund processed to the merchant wallet');
      setProcessTarget(null);
      refetch();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to process refund');
    }
  };

  const columns: ColumnDef<RefundRow>[] = [
    {
      header: 'Parcel',
      id: 'parcel',
      cell: ({ row }) => (
        <div>
          <p className="font-mono text-sm font-medium text-primary">{row.original.parcel?.trackingNumber || row.original.parcelId}</p>
          <p className="text-xs text-muted-foreground">{row.original.parcel?.recipientName || '—'}</p>
        </div>
      ),
    },
    {
      header: 'Merchant',
      id: 'merchant',
      cell: ({ row }) => row.original.merchant?.companyName || row.original.merchantId || '—',
    },
    { header: 'Amount', accessorKey: 'amount', cell: ({ row }) => <span className="font-semibold">{money(row.original.amount)}</span> },
    {
      header: 'Reason',
      accessorKey: 'reason',
      cell: ({ row }) => <span className="line-clamp-2 max-w-[240px] text-sm text-muted-foreground">{row.original.reason || '—'}</span>,
    },
    {
      header: 'Status',
      accessorKey: 'status',
      cell: ({ row }) => <Badge variant={STATUS_COLORS[row.original.status] || 'gray'}>{row.original.status}</Badge>,
    },
    { header: 'Requested', accessorKey: 'createdAt', cell: ({ row }) => safeDate(row.original.createdAt) },
    { header: 'Processed', accessorKey: 'processedAt', cell: ({ row }) => safeDate(row.original.processedAt) },
    {
      header: 'Actions',
      id: 'actions',
      cell: ({ row }) => {
        const refund = row.original;
        if (!canAct) return <span className="text-xs text-muted-foreground">—</span>;
        return (
          <div className="flex flex-wrap items-center gap-1">
            {refund.status === 'PENDING' ? (
              <>
                <Button size="sm" variant="success" icon={<CheckCircle className="h-4 w-4" />} onClick={() => setApproveTarget(refund)}>
                  Approve
                </Button>
                <Button size="sm" variant="danger" icon={<XCircle className="h-4 w-4" />} onClick={() => { setRejectTarget(refund); setRejectNote(''); }}>
                  Reject
                </Button>
              </>
            ) : null}
            {refund.status === 'APPROVED' ? (
              <>
                <Button size="sm" variant="primary" icon={<Send className="h-4 w-4" />} onClick={() => setProcessTarget(refund)}>
                  Process
                </Button>
                <Button size="sm" variant="danger" icon={<XCircle className="h-4 w-4" />} onClick={() => { setRejectTarget(refund); setRejectNote(''); }}>
                  Reject
                </Button>
              </>
            ) : null}
            {!['PENDING', 'APPROVED'].includes(refund.status) ? <span className="text-xs text-muted-foreground">—</span> : null}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Refunds"
        subtitle={`${openCount} open refund${openCount === 1 ? '' : 's'} · merchant wallet credits after approval`}
        actions={
          <Button icon={<PlusCircle className="h-4 w-4" />} onClick={() => setCreateOpen(true)}>
            New Refund
          </Button>
        }
      />

      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={refunds}
            isLoading={isLoading}
            isError={isError}
            onRetry={refetch}
            total={data?.meta?.total}
            page={page}
            onPageChange={setPage}
            pageSize={limit}
            emptyMessage="No refunds found"
            toolbar={
              <Select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className="w-full sm:w-44">
                <option value="">All statuses</option>
                <option value="PENDING">Pending</option>
                <option value="APPROVED">Approved</option>
                <option value="PROCESSING">Processing</option>
                <option value="COMPLETED">Completed</option>
                <option value="REJECTED">Rejected</option>
              </Select>
            }
          />
        </CardContent>
      </Card>

      <Modal
        open={createOpen}
        onClose={resetCreate}
        title="Create Refund"
        footer={
          <>
            <Button variant="outline" onClick={resetCreate}>Cancel</Button>
            <Button variant="primary" isLoading={createRefund.isPending} onClick={handleCreate}>Create Refund</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium">Find parcel *</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                value={parcelSearchInput}
                onChange={(event) => { setParcelSearchInput(event.target.value); setSelectedParcel(null); }}
                placeholder="Search tracking number or recipient"
                className="w-full rounded-lg border border-border py-2 pl-9 pr-3 text-sm focus:border-primary focus:outline-none"
              />
            </div>
            {(parcelData?.data ?? []).length > 0 ? (
              <div className="mt-2 max-h-48 divide-y divide-border overflow-y-auto rounded-lg border border-border">
                {(parcelData?.data ?? []).map((parcel: any) => (
                  <button
                    key={parcel.id}
                    type="button"
                    onClick={() => setSelectedParcel(parcel)}
                    className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-accent/50 ${selectedParcel?.id === parcel.id ? 'bg-blue-50' : ''}`}
                  >
                    <span>
                      <span className="font-mono font-medium">{parcel.trackingNumber}</span>
                      <span className="ml-2 text-xs text-muted-foreground">{parcel.recipientName || ''}</span>
                    </span>
                    <span className="text-xs text-muted-foreground">{parcel.status}</span>
                  </button>
                ))}
              </div>
            ) : parcelSearch && !parcelsLoading ? (
              <p className="mt-2 text-xs text-muted-foreground">No parcels match this search.</p>
            ) : null}
            {selectedParcel ? (
              <p className="mt-2 text-xs text-green-700">
                Selected: <span className="font-mono">{selectedParcel.trackingNumber}</span>
              </p>
            ) : null}
          </div>

          <Input
            label="Refund amount (৳) *"
            type="number"
            min={0}
            step="0.01"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
          <div>
            <label className="mb-1 block text-sm font-medium">Reason *</label>
            <textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
              placeholder="Why is this refund being issued?"
              className="w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none"
            />
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!approveTarget}
        onClose={() => setApproveTarget(null)}
        onConfirm={handleApprove}
        title="Approve refund"
        message={approveTarget ? `Approve ${money(approveTarget.amount)} for ${approveTarget.parcel?.trackingNumber || approveTarget.parcelId}?` : ''}
        confirmLabel="Approve Refund"
        isLoading={approveRefund.isPending}
        variant="info"
      />

      <ConfirmDialog
        open={!!processTarget}
        onClose={() => setProcessTarget(null)}
        onConfirm={handleProcess}
        title="Process refund"
        message={processTarget ? `Credit ${money(processTarget.amount)} to the merchant wallet? This cannot be reversed.` : ''}
        confirmLabel="Process Refund"
        isLoading={processRefund.isPending}
        variant="warning"
      />

      <Modal
        open={!!rejectTarget}
        onClose={() => setRejectTarget(null)}
        title="Reject Refund"
        description={rejectTarget ? `${money(rejectTarget.amount)} · ${rejectTarget.parcel?.trackingNumber || rejectTarget.parcelId}` : ''}
        footer={
          <>
            <Button variant="outline" onClick={() => setRejectTarget(null)}>Cancel</Button>
            <Button variant="danger" isLoading={rejectRefund.isPending} icon={<XCircle className="h-4 w-4" />} onClick={handleReject}>
              Reject Refund
            </Button>
          </>
        }
      >
        <Input
          label="Rejection reason (optional)"
          placeholder="e.g. Refund already issued"
          value={rejectNote}
          onChange={(event) => setRejectNote(event.target.value)}
        />
      </Modal>
    </div>
  );
}
