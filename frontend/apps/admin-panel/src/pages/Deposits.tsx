import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { financeApi } from '@crosscart/api-client';
import { DataTable, Button, PageHeader, Card, Select, Modal, Badge, Input, ConfirmDialog, toast } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { CheckCircle, XCircle, ArchiveRestore } from 'lucide-react';
import { format } from 'date-fns';

const columnHelper = createColumnHelper<any>();

const statusConfig: Record<string, { label: string; variant: 'amber' | 'green' | 'red' | 'blue' | 'gray' }> = {
  PENDING: { label: 'Pending', variant: 'amber' },
  COLLECTED: { label: 'Collected', variant: 'blue' },
  SUBMITTED: { label: 'Submitted', variant: 'amber' },
  VERIFIED: { label: 'Verified', variant: 'blue' },
  APPROVED: { label: 'Approved', variant: 'green' },
  REJECTED: { label: 'Rejected', variant: 'red' },
};

const statusOptions = [
  { value: '', label: 'All Statuses' },
  { value: 'SUBMITTED', label: 'Submitted' },
  { value: 'VERIFIED', label: 'Verified' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
];

export default function Deposits() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [rejectRow, setRejectRow] = useState<any>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [approveRow, setApproveRow] = useState<any>(null);
  const [adoptRow, setAdoptRow] = useState<any>(null);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['rider-deposits'] });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['rider-deposits', page, status],
    queryFn: () => financeApi.listRiderDeposits({ page, limit: 20, status: status || undefined }),
  });
  const deposits = data?.data ?? [];

  const approveMutation = useMutation({
    mutationFn: (id: string) => financeApi.approveRiderDeposit(id),
    onSuccess: () => { toast({ title: 'Deposit approved', type: 'success' }); invalidate(); },
    onError: () => toast({ title: 'Failed to approve deposit', type: 'error' }),
  });

  const rejectMutation = useMutation({
    mutationFn: (payload: { id: string; note: string }) => financeApi.rejectRiderDeposit(payload.id, payload.note),
    onSuccess: () => { toast({ title: 'Deposit rejected', type: 'success' }); setRejectRow(null); setRejectNote(''); invalidate(); },
    onError: () => toast({ title: 'Failed to reject deposit', type: 'error' }),
  });

  // Legacy PENDING rows predate the cash-handover workflow. Adoption moves
  // the parcels + rider wallet liability into the real flow in one click.
  const adoptMutation = useMutation({
    mutationFn: (id: string) => financeApi.adoptRiderDeposit(id),
    onSuccess: () => { toast({ title: 'Deposit adopted into cash-handover workflow', description: 'It is now awaiting hub verification', type: 'success' }); setAdoptRow(null); invalidate(); },
    onError: (err: any) => toast({ title: err?.response?.data?.message || 'Failed to adopt deposit', type: 'error' }),
  });

  const columns = useMemo(() => [
    columnHelper.accessor('depositNumber', { header: 'Deposit #', cell: (info) => <span className="font-mono text-sm font-medium text-primary">{info.getValue() || '—'}</span> }),
    columnHelper.accessor('rider.name', { header: 'Rider', cell: (info) => {
      const row = info.row.original;
      return (
        <div>
          <p className="font-medium text-foreground">{row.rider?.name || '—'}</p>
          <p className="text-xs text-muted-foreground">{row.rider?.phone}</p>
        </div>
      );
    }}),
    columnHelper.accessor('amount', { header: 'Amount', cell: (info) => <span className="font-semibold">৳{info.getValue()?.toLocaleString()}</span> }),
    columnHelper.accessor('method', { header: 'Method', cell: (info) => <Badge variant="blue">{info.getValue() || '—'}</Badge> }),
    columnHelper.accessor('status', { header: 'Status', cell: (info) => {
      const conf = statusConfig[info.getValue()] || { label: info.getValue(), variant: 'amber' as const };
      return <Badge variant={conf.variant}>{conf.label}</Badge>;
    }}),
    columnHelper.accessor('createdAt', { header: 'Deposited', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy') : '—' }),
    columnHelper.accessor('approvedAt', { header: 'Approved', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy') : '—' }),
    columnHelper.display({ id: 'actions', header: 'Actions', cell: (info) => {
      const row = info.row.original;
      // The unified COD workflow: submitted → verified → approved.
      if (['SUBMITTED', 'VERIFIED'].includes(row.status)) {
        return (
          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            <Button
              variant="ghost"
              size="xs"
              icon={<CheckCircle className="h-4 w-4 text-success" />}
              title="Approve"
              onClick={() => setApproveRow(row)}
              isLoading={approveMutation.isPending && approveMutation.variables === row.id}
            />
            <Button variant="ghost" size="xs" icon={<XCircle className="h-4 w-4 text-destructive" />} title="Reject" onClick={() => { setRejectRow(row); setRejectNote(''); }} />
          </div>
        );
      }
      // Legacy rows: adopt into the workflow, or reject outright.
      if (row.status === 'PENDING') {
        return (
          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            <Button
              variant="ghost"
              size="xs"
              icon={<ArchiveRestore className="h-4 w-4 text-primary" />}
              title="Adopt into the cash-handover workflow (transfers parcel + wallet liability, then hub verifies)"
              onClick={() => setAdoptRow(row)}
              isLoading={adoptMutation.isPending && adoptMutation.variables === row.id}
            />
            <Button variant="ghost" size="xs" icon={<XCircle className="h-4 w-4 text-destructive" />} title="Reject" onClick={() => { setRejectRow(row); setRejectNote(''); }} />
          </div>
        );
      }
      return null;
    }}),
  ], [approveMutation.isPending, adoptMutation.isPending, adoptMutation.variables]);

  return (
    <div className="space-y-6">
      <PageHeader title="Rider Deposits" subtitle="Approve or reject rider COD deposits" />

      <DataTable
        columns={columns}
        data={deposits}
        isLoading={isLoading}
          isError={isError}
          onRetry={() => refetch()}
        total={data?.meta?.total}
        page={page}
        onPageChange={setPage}
        emptyMessage="No deposits found"
        onRowClick={(row) => navigate(`/deposits/${row.id}`)}
        toolbar={
          <div className="w-full sm:w-48">
            <Select aria-label="Filter deposits by status" placeholder="Filter by status" options={statusOptions} value={status}
              onChange={(e) => { setStatus(e.target.value); setPage(1); }} />
          </div>
        }
      />

      <Modal open={!!rejectRow} onClose={() => setRejectRow(null)} title="Reject Deposit" size="sm">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Reject ৳{rejectRow?.amount?.toLocaleString()} deposit from {rejectRow?.rider?.name || 'rider'}?
          </p>
          <Input label="Rejection reason *" value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} placeholder="e.g. Amount mismatch" />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setRejectRow(null)}>Cancel</Button>
            <Button variant="danger" icon={<XCircle className="h-4 w-4" />} onClick={() => rejectRow && rejectMutation.mutate({ id: rejectRow.id, note: rejectNote })} isLoading={rejectMutation.isPending} isDisabled={!rejectNote.trim()}>
              Reject
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!approveRow}
        onClose={() => setApproveRow(null)}
        onConfirm={() => approveRow && approveMutation.mutate(approveRow.id, { onSettled: () => setApproveRow(null) })}
        title="Approve deposit"
        message={`Approve the ৳${approveRow?.amount?.toLocaleString() ?? '0'} deposit from ${approveRow?.rider?.name || 'this rider'}?`}
        variant="info"
        confirmLabel="Approve"
        isLoading={approveMutation.isPending}
      />

      <ConfirmDialog
        open={!!adoptRow}
        onClose={() => setAdoptRow(null)}
        onConfirm={() => adoptRow && adoptMutation.mutate(adoptRow.id)}
        title="Adopt legacy deposit"
        message={`Bring the ৳${adoptRow?.amount?.toLocaleString() ?? '0'} deposit from ${adoptRow?.rider?.name || 'this rider'} into the cash-handover workflow? The parcels move to DEPOSIT_PENDING, the rider's COD liability is transferred, and the hub verifies the cash next.`}
        variant="info"
        confirmLabel="Adopt"
        isLoading={adoptMutation.isPending}
      />
    </div>
  );
}
