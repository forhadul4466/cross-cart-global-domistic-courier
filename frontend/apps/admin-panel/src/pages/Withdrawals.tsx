import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ridersApi } from '@crosscart/api-client';
import { DataTable, Button, PageHeader, Card, Select, Modal, Badge, Input, ConfirmDialog, toast } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { CheckCircle, XCircle, Banknote } from 'lucide-react';
import { format } from 'date-fns';

const columnHelper = createColumnHelper<any>();

const statusConfig: Record<string, { label: string; variant: 'blue' | 'green' | 'amber' | 'red' | 'gray' }> = {
  PENDING: { label: 'Pending', variant: 'amber' },
  APPROVED: { label: 'Approved', variant: 'blue' },
  REJECTED: { label: 'Rejected', variant: 'red' },
  PROCESSED: { label: 'Processed', variant: 'green' },
};

const statusOptions = [
  { value: '', label: 'All Statuses' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'PROCESSED', label: 'Processed' },
];

export default function Withdrawals() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [rejectRow, setRejectRow] = useState<any>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [processId, setProcessId] = useState<string | null>(null);
  const [approveRow, setApproveRow] = useState<any>(null);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['rider-withdrawals'] });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['rider-withdrawals', page, status],
    queryFn: () => ridersApi.listAllWithdrawals({ page, limit: 20, status: status || undefined }),
  });
  const withdrawals = data?.data ?? [];

  const approveMutation = useMutation({
    mutationFn: (id: string) => ridersApi.approveWithdrawal(id),
    onSuccess: () => { toast({ title: 'Withdrawal approved', type: 'success' }); invalidate(); },
    onError: () => toast({ title: 'Failed to approve withdrawal', type: 'error' }),
  });

  const rejectMutation = useMutation({
    mutationFn: (payload: { id: string; note: string }) => ridersApi.rejectWithdrawal(payload.id, payload.note),
    onSuccess: () => { toast({ title: 'Withdrawal rejected', type: 'success' }); setRejectRow(null); setRejectNote(''); invalidate(); },
    onError: () => toast({ title: 'Failed to reject withdrawal', type: 'error' }),
  });

  const processMutation = useMutation({
    mutationFn: (id: string) => ridersApi.processWithdrawal(id),
    onSuccess: () => { toast({ title: 'Withdrawal marked as paid out', type: 'success' }); setProcessId(null); invalidate(); },
    onError: () => toast({ title: 'Failed to process withdrawal', type: 'error' }),
  });

  const columns = useMemo(() => [
    columnHelper.accessor('id', { header: 'Request ID', cell: (info) => <span className="font-mono text-xs text-muted-foreground">{String(info.getValue()).slice(0, 13)}…</span> }),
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
    columnHelper.accessor('account', { header: 'Account', cell: (info) => <span className="font-mono text-sm">{info.getValue() || '—'}</span> }),
    columnHelper.accessor('status', { header: 'Status', cell: (info) => {
      const conf = statusConfig[info.getValue()] || { label: info.getValue(), variant: 'gray' as const };
      return <Badge variant={conf.variant}>{conf.label}</Badge>;
    }}),
    columnHelper.accessor('createdAt', { header: 'Requested', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy') : '—' }),
    columnHelper.accessor('processedAt', { header: 'Processed', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy') : '—' }),
    columnHelper.display({ id: 'actions', header: 'Actions', cell: (info) => {
      const row = info.row.original;
      const st = row.status;
      return (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {st === 'PENDING' && (
            <>
              <Button
                variant="ghost"
                size="xs"
                icon={<CheckCircle className="h-4 w-4 text-success" />}
                title="Approve"
                onClick={() => setApproveRow(row)}
                isLoading={approveMutation.isPending && approveMutation.variables === row.id}
              />
              <Button variant="ghost" size="xs" icon={<XCircle className="h-4 w-4 text-destructive" />} title="Reject" onClick={() => { setRejectRow(row); setRejectNote(''); }} />
            </>
          )}
          {st === 'APPROVED' && (
            <Button variant="ghost" size="xs" icon={<Banknote className="h-4 w-4 text-success" />} title="Mark as Paid" onClick={() => setProcessId(row.id)} />
          )}
        </div>
      );
    }}),
  ], [approveMutation.isPending]);

  return (
    <div className="space-y-6">
      <PageHeader title="Rider Withdrawals" subtitle="Approve, reject and process rider payout requests" />

      <DataTable
        columns={columns}
        data={withdrawals}
        isLoading={isLoading}
          isError={isError}
          onRetry={() => refetch()}
        total={data?.meta?.total}
        page={page}
        onPageChange={setPage}
        emptyMessage="No withdrawals found"
        onRowClick={(row) => navigate(`/withdrawals/${row.id}`)}
        toolbar={
          <div className="w-full sm:w-48">
            <Select aria-label="Filter withdrawals by status" placeholder="Filter by status" options={statusOptions} value={status}
              onChange={(e) => { setStatus(e.target.value); setPage(1); }} />
          </div>
        }
      />

      <Modal open={!!rejectRow} onClose={() => setRejectRow(null)} title="Reject Withdrawal" size="sm">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Reject ৳{rejectRow?.amount?.toLocaleString()} withdrawal request from {rejectRow?.rider?.name || 'rider'}?
          </p>
          <Input label="Rejection reason *" value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} placeholder="e.g. Invalid account details" />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setRejectRow(null)}>Cancel</Button>
            <Button variant="danger" icon={<XCircle className="h-4 w-4" />} onClick={() => rejectRow && rejectMutation.mutate({ id: rejectRow.id, note: rejectNote })} isLoading={rejectMutation.isPending} isDisabled={!rejectNote.trim()}>
              Reject
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!processId}
        onClose={() => setProcessId(null)}
        onConfirm={() => processId && processMutation.mutate(processId)}
        title="Mark as Paid"
        message="Confirm that this approved withdrawal has been paid out to the rider?"
        variant="info"
        confirmLabel="Mark Paid"
        isLoading={processMutation.isPending}
      />

      <ConfirmDialog
        open={!!approveRow}
        onClose={() => setApproveRow(null)}
        onConfirm={() => approveRow && approveMutation.mutate(approveRow.id, { onSettled: () => setApproveRow(null) })}
        title="Approve withdrawal"
        message={`Approve the ৳${approveRow?.amount?.toLocaleString() ?? '0'} withdrawal request from ${approveRow?.rider?.name || 'this rider'}?`}
        variant="info"
        confirmLabel="Approve"
        isLoading={approveMutation.isPending}
      />
    </div>
  );
}
