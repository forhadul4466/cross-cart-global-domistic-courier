import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { financeApi } from '@crosscart/api-client';
import { useRiderDeposits, useApproveRiderDeposit, useRejectRiderDeposit, usePagination, useCurrentUser } from '@crosscart/hooks';
import { PageHeader, DataTable, Badge, Card, CardContent, Button, Modal, Input, ConfirmDialog, toast } from '@crosscart/ui';
import { ColumnDef } from '@tanstack/react-table';
import { CheckCircle, XCircle, ArchiveRestore } from 'lucide-react';
import { format } from 'date-fns';
import { UserRole } from '@crosscart/types';

interface DepositRow {
  id: string;
  depositNumber: string;
  rider: { id: string; name: string; phone: string } | null;
  amount: number;
  method?: string;
  parcelIds?: string[];
  parcelCount?: number;
  note?: string;
  status: string;
  createdAt: string;
}

const statusColor: Record<string, string> = {
  PENDING: 'yellow',
  COLLECTED: 'blue',
  SUBMITTED: 'yellow',
  VERIFIED: 'blue',
  APPROVED: 'green',
  REJECTED: 'red',
};

const FILTERS = [
  { value: '', label: 'All' },
  { value: 'PENDING', label: 'Legacy pending' },
  { value: 'SUBMITTED', label: 'Submitted' },
  { value: 'VERIFIED', label: 'Verified' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
];

export default function RiderDeposits() {
  const user = useCurrentUser();
  const canAct = user?.role === UserRole.SUPER_ADMIN || user?.role === UserRole.ADMIN || user?.role === UserRole.FINANCE_MANAGER;
  const [status, setStatus] = useState('');
  const { page, setPage, limit } = usePagination(1, 20);
  const [rejectTarget, setRejectTarget] = useState<DepositRow | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [approveTarget, setApproveTarget] = useState<DepositRow | null>(null);
  const [adoptTarget, setAdoptTarget] = useState<DepositRow | null>(null);
  const queryClient = useQueryClient();

  const { data, isLoading, isError, refetch } = useRiderDeposits({ status: status || undefined, page, limit });
  const approveMutation = useApproveRiderDeposit();
  const rejectMutation = useRejectRiderDeposit();

  const deposits: DepositRow[] = data?.data ?? [];

  const handleApprove = async () => {
    if (!approveTarget) return;
    try {
      await approveMutation.mutateAsync(approveTarget.id);
      toast.success('Deposit approved');
      setApproveTarget(null);
      refetch();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to approve deposit');
    }
  };

  const handleReject = async () => {
    if (!rejectTarget) return;
    try {
      await rejectMutation.mutateAsync({ id: rejectTarget.id, note: rejectNote });
      toast.success('Deposit rejected');
      setRejectTarget(null);
      setRejectNote('');
      refetch();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to reject deposit');
    }
  };

  // Legacy PENDING rows predate the cash-handover workflow: adoption moves
  // the parcels + rider wallet liability into the real flow in one click.
  const adoptMutation = useMutation({
    mutationFn: (id: string) => financeApi.adoptRiderDeposit(id),
    onSuccess: () => {
      toast.success('Deposit adopted into cash-handover workflow');
      setAdoptTarget(null);
      queryClient.invalidateQueries({ queryKey: ['finance', 'rider-deposits'] });
      refetch();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Failed to adopt deposit'),
  });

  const columns: ColumnDef<DepositRow>[] = [
    { header: 'Deposit #', accessorKey: 'depositNumber' },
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
    {
      header: 'Method',
      accessorKey: 'method',
      cell: ({ row }) => row.original.method || '—',
    },
    {
      header: 'Parcels',
      id: 'parcels',
      cell: ({ row }) => row.original.parcelCount ?? row.original.parcelIds?.length ?? '—',
    },
    {
      header: 'Created',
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
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          {canAct && ['SUBMITTED', 'VERIFIED'].includes(row.original.status) && (
            <>
              <Button
                size="sm"
                variant="success"
                icon={<CheckCircle className="h-4 w-4" />}
                onClick={() => setApproveTarget(row.original)}
                loading={approveMutation.isPending}
              >
                Approve
              </Button>
              <Button
                size="sm"
                variant="danger"
                icon={<XCircle className="h-4 w-4" />}
                onClick={() => setRejectTarget(row.original)}
              >
                Reject
              </Button>
            </>
          )}
          {canAct && row.original.status === 'PENDING' && (
            <>
              <Button
                size="sm"
                variant="outline"
                icon={<ArchiveRestore className="h-4 w-4" />}
                title="Adopt into the cash-handover workflow (hub verifies the cash next)"
                onClick={() => setAdoptTarget(row.original)}
                loading={adoptMutation.isPending && adoptMutation.variables === row.original.id}
              >
                Adopt
              </Button>
              <Button
                size="sm"
                variant="danger"
                icon={<XCircle className="h-4 w-4" />}
                onClick={() => setRejectTarget(row.original)}
              >
                Reject
              </Button>
            </>
          )}
          {(!canAct || !['SUBMITTED', 'VERIFIED', 'PENDING'].includes(row.original.status)) && <span className="text-xs text-muted-foreground">—</span>}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Rider COD Deposits" subtitle="Verify and approve COD handed over by riders at the hub" />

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
            data={deposits}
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
        title="Approve COD Deposit"
        message={
          approveTarget
            ? `Confirm ৳${Number(approveTarget.amount ?? 0).toLocaleString()} received from rider for deposit ${approveTarget.depositNumber}?`
            : ''
        }
        variant="info"
        confirmLabel="Approve"
        isLoading={approveMutation.isPending}
      />

      <Modal
        open={!!rejectTarget}
        onClose={() => setRejectTarget(null)}
        title="Reject COD Deposit"
        description={rejectTarget ? `${rejectTarget.depositNumber} · ৳${Number(rejectTarget.amount ?? 0).toLocaleString()}` : ''}
        footer={
          <>
            <Button variant="outline" onClick={() => setRejectTarget(null)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={handleReject}
              loading={rejectMutation.isPending}
              icon={<XCircle className="h-4 w-4" />}
              isDisabled={!rejectNote.trim()}
              title={rejectNote.trim() ? undefined : 'A rejection reason is required'}
            >
              Reject Deposit
            </Button>
          </>
        }
      >
        <Input
          label="Rejection reason"
          placeholder="e.g. Amount mismatch, cash not received"
          value={rejectNote}
          onChange={(e) => setRejectNote(e.target.value)}
          required
        />
      </Modal>
      <ConfirmDialog
        open={!!adoptTarget}
        onClose={() => setAdoptTarget(null)}
        onConfirm={() => adoptTarget && adoptMutation.mutate(adoptTarget.id)}
        title="Adopt legacy deposit"
        message={`Bring the ৳${Number(adoptTarget?.amount ?? 0).toLocaleString()} deposit from ${adoptTarget?.rider?.name || 'this rider'} into the cash-handover workflow? The parcels move to DEPOSIT_PENDING, the rider's COD liability is transferred, and the hub verifies the cash next.`}
        variant="info"
        confirmLabel="Adopt"
        isLoading={adoptMutation.isPending}
      />
    </div>
  );
}
