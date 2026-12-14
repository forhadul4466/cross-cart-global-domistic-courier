import React, { useState } from 'react';
import { useAllWithdrawals, useApproveWithdrawal, useRejectWithdrawal, useProcessWithdrawal, usePagination, useCurrentUser } from '@crosscart/hooks';
import { PageHeader, DataTable, Badge, Card, CardContent, Button, Modal, Input, ConfirmDialog, toast } from '@crosscart/ui';
import { ColumnDef } from '@tanstack/react-table';
import { CheckCircle, XCircle, Send } from 'lucide-react';
import { format } from 'date-fns';
import { UserRole } from '@crosscart/types';

interface WithdrawalRow {
  id: string;
  rider: { id: string; name: string; phone: string } | null;
  amount: number;
  method: string;
  account: string;
  note?: string;
  status: string;
  createdAt: string;
}

const statusColor: Record<string, string> = {
  PENDING: 'yellow',
  APPROVED: 'blue',
  REJECTED: 'red',
  PROCESSED: 'green',
};

const FILTERS = [
  { value: '', label: 'All' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'PROCESSED', label: 'Processed' },
];

export default function RiderWithdrawals() {
  const user = useCurrentUser();
  const canAct = user?.role === UserRole.SUPER_ADMIN || user?.role === UserRole.FINANCE_MANAGER || user?.role === UserRole.ADMIN;
  const [status, setStatus] = useState('');
  const { page, setPage, limit } = usePagination(1, 20);
  const [rejectTarget, setRejectTarget] = useState<WithdrawalRow | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [approveTarget, setApproveTarget] = useState<WithdrawalRow | null>(null);
  const [processTarget, setProcessTarget] = useState<WithdrawalRow | null>(null);

  const { data, isLoading, isError, refetch } = useAllWithdrawals({ status: status || undefined, page, limit });
  const approveMutation = useApproveWithdrawal();
  const rejectMutation = useRejectWithdrawal();
  const processMutation = useProcessWithdrawal();

  const withdrawals: WithdrawalRow[] = data?.data ?? [];

  const handleApprove = async () => {
    if (!approveTarget) return;
    try {
      await approveMutation.mutateAsync(approveTarget.id);
      toast.success('Withdrawal approved');
      setApproveTarget(null);
      refetch();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to approve withdrawal');
    }
  };

  const handleReject = async () => {
    if (!rejectTarget) return;
    try {
      await rejectMutation.mutateAsync({ id: rejectTarget.id, note: rejectNote });
      toast.success('Withdrawal rejected');
      setRejectTarget(null);
      setRejectNote('');
      refetch();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to reject withdrawal');
    }
  };

  const handleProcess = async () => {
    if (!processTarget) return;
    try {
      await processMutation.mutateAsync(processTarget.id);
      toast.success('Withdrawal marked as paid');
      setProcessTarget(null);
      refetch();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to process withdrawal');
    }
  };

  const columns: ColumnDef<WithdrawalRow>[] = [
    {
      header: 'Rider',
      accessorKey: 'rider',
      cell: ({ row }) =>
        row.original.rider ? (
          <div>
            <p className="text-sm font-medium">{row.original.rider.name}</p>
            <p className="text-xs text-muted-foreground">{row.original.rider.phone}</p>
          </div>
        ) : (
          '—'
        ),
    },
    {
      header: 'Amount',
      accessorKey: 'amount',
      cell: ({ row }) => `৳${Number(row.original.amount ?? 0).toLocaleString()}`,
    },
    { header: 'Method', accessorKey: 'method' },
    { header: 'Account', accessorKey: 'account' },
    {
      header: 'Requested',
      accessorKey: 'createdAt',
      cell: ({ row }) => format(new Date(row.original.createdAt), 'MMM d, yyyy'),
    },
    {
      header: 'Status',
      accessorKey: 'status',
      cell: ({ row }) => <Badge variant={(statusColor[row.original.status] || 'gray') as any}>{row.original.status}</Badge>,
    },
    {
      header: 'Actions',
      id: 'actions',
      cell: ({ row }) => {
        const w = row.original;
        if (!canAct) return <span className="text-xs text-muted-foreground">—</span>;
        if (w.status === 'PENDING') {
          return (
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="success"
                icon={<CheckCircle className="h-4 w-4" />}
                onClick={() => setApproveTarget(w)}
                loading={approveMutation.isPending}
              >
                Approve
              </Button>
              <Button size="sm" variant="danger" icon={<XCircle className="h-4 w-4" />} onClick={() => setRejectTarget(w)}>
                Reject
              </Button>
            </div>
          );
        }
        if (w.status === 'APPROVED') {
          return (
            <Button size="sm" variant="primary" icon={<Send className="h-4 w-4" />} onClick={() => setProcessTarget(w)} loading={processMutation.isPending}>
              Process
            </Button>
          );
        }
        return <span className="text-xs text-muted-foreground">—</span>;
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Rider Withdrawals" subtitle="Approve and process rider payout requests" />

      <div className="flex items-center gap-2">
        {FILTERS.map((f) => (
          <Button
            key={f.value || 'all'}
            size="sm"
            variant={status === f.value ? 'primary' : 'outline'}
            onClick={() => { setStatus(f.value); setPage(1); }}
          >
            {f.label}
          </Button>
        ))}
      </div>

      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={withdrawals}
            isLoading={isLoading}
            isError={isError}
            onRetry={refetch}
            total={data?.meta?.total}
            page={page}
            onPageChange={setPage}
            pageSize={limit}
          />
        </CardContent>
      </Card>

      <ConfirmDialog
        open={!!approveTarget}
        onClose={() => setApproveTarget(null)}
        onConfirm={handleApprove}
        title="Approve Withdrawal"
        message={
          approveTarget
            ? `Confirm ৳${Number(approveTarget.amount ?? 0).toLocaleString()} payout to ${approveTarget.rider?.name ?? 'rider'} (${approveTarget.method} ${approveTarget.account})?`
            : ''
        }
        variant="info"
        confirmLabel="Approve & Debit Wallet"
        isLoading={approveMutation.isPending}
      />

      <ConfirmDialog
        open={!!processTarget}
        onClose={() => setProcessTarget(null)}
        onConfirm={handleProcess}
        title="Mark as Paid"
        message={processTarget ? `Confirm payment of ৳${Number(processTarget.amount ?? 0).toLocaleString()} was sent?` : ''}
        variant="warning"
        confirmLabel="Mark Processed"
        isLoading={processMutation.isPending}
      />

      <Modal
        open={!!rejectTarget}
        onClose={() => setRejectTarget(null)}
        title="Reject Withdrawal"
        description={rejectTarget ? `৳${Number(rejectTarget.amount ?? 0).toLocaleString()} via ${rejectTarget.method} ${rejectTarget.account}` : ''}
        footer={
          <>
            <Button variant="outline" onClick={() => setRejectTarget(null)}>Cancel</Button>
            <Button variant="danger" onClick={handleReject} loading={rejectMutation.isPending} icon={<XCircle className="h-4 w-4" />}>
              Reject Withdrawal
            </Button>
          </>
        }
      >
        <Input
          label="Rejection reason"
          placeholder="e.g. Invalid account number"
          value={rejectNote}
          onChange={(e) => setRejectNote(e.target.value)}
          required
        />
      </Modal>
    </div>
  );
}
