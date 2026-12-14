import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { returnsApi, ridersApi } from '@crosscart/api-client';
import { DataTable, Button, PageHeader, Card, Select, Modal, Badge, Input, ConfirmDialog, toast } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { CheckCircle, XCircle, UserCheck, Settings2 } from 'lucide-react';
import { format } from 'date-fns';

const columnHelper = createColumnHelper<any>();

const getErrMsg = (err: any, fallback: string): string =>
  err?.response?.data?.message || err?.response?.data?.error || err?.message || fallback;

const statusConfig: Record<string, { label: string; variant: 'blue' | 'green' | 'amber' | 'red' | 'purple' | 'gray' }> = {
  PENDING: { label: 'Pending', variant: 'amber' },
  APPROVED: { label: 'Approved', variant: 'blue' },
  ASSIGNED: { label: 'Assigned', variant: 'purple' },
  COMPLETED: { label: 'Completed', variant: 'green' },
  CANCELLED: { label: 'Cancelled', variant: 'gray' },
  REJECTED: { label: 'Rejected', variant: 'red' },
};

const statusOptions = [
  { value: '', label: 'All Statuses' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'ASSIGNED', label: 'Assigned' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'REJECTED', label: 'Rejected' },
];

const processOptions = [
  { value: 'RESTOCK', label: 'Restock' },
  { value: 'REFUND', label: 'Refund' },
  { value: 'DISPOSE', label: 'Dispose' },
];

export default function Returns() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [approveId, setApproveId] = useState<string | null>(null);
  const [assignRow, setAssignRow] = useState<any>(null);
  const [assignRiderId, setAssignRiderId] = useState('');
  const [processRow, setProcessRow] = useState<any>(null);
  const [processAction, setProcessAction] = useState('RESTOCK');
  const [refundAmount, setRefundAmount] = useState('');

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['returns'] });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['returns', page, status],
    queryFn: () => returnsApi.list({ page, limit: 20, status: status || undefined }),
  });
  const returns = data?.data ?? [];

  const { data: ridersData } = useQuery({
    queryKey: ['riders-options'],
    queryFn: () => ridersApi.list({ page: 1, limit: 100 }),
  });
  const riders = ridersData?.data ?? [];

  const approveMutation = useMutation({
    mutationFn: (id: string) => returnsApi.approve(id),
    onSuccess: () => { toast({ title: 'Return approved', type: 'success' }); setApproveId(null); invalidate(); },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to approve return'), type: 'error' }),
  });

  const rejectMutation = useMutation({
    mutationFn: (id: string) => returnsApi.reject(id),
    onSuccess: () => { toast({ title: 'Return rejected', type: 'success' }); setRejectId(null); invalidate(); },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to reject return'), type: 'error' }),
  });

  const assignMutation = useMutation({
    mutationFn: (payload: { id: string; riderId: string }) => returnsApi.assign(payload.id, { riderId: payload.riderId }),
    onSuccess: () => { toast({ title: 'Rider assigned', type: 'success' }); setAssignRow(null); setAssignRiderId(''); invalidate(); },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to assign rider'), type: 'error' }),
  });

  const processMutation = useMutation({
    mutationFn: (payload: any) => returnsApi.process(payload.id, {
      action: payload.action,
      ...(payload.action === 'REFUND' ? { refundAmount: Number(payload.refundAmount) } : {}),
    }),
    onSuccess: () => { toast({ title: 'Return processed', type: 'success' }); setProcessRow(null); setRefundAmount(''); invalidate(); },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to process return'), type: 'error' }),
  });

  const handleProcess = () => {
    if (processAction === 'REFUND' && !Number(refundAmount)) {
      toast({ title: 'Refund amount is required', type: 'error' });
      return;
    }
    processMutation.mutate({ id: processRow.id, action: processAction, refundAmount });
  };

  const columns = useMemo(() => [
    columnHelper.accessor('id', { header: 'Return ID', cell: (info) => <span className="font-mono text-xs text-muted-foreground">{String(info.getValue()).slice(0, 13)}…</span> }),
    columnHelper.accessor('parcel.trackingNumber', { header: 'Tracking #', cell: (info) => <span className="font-mono text-sm font-medium text-primary">{info.getValue() || '—'}</span> }),
    columnHelper.accessor('merchant.companyName', { header: 'Merchant', cell: (info) => info.getValue() || '—' }),
    columnHelper.accessor('reason', { header: 'Reason', cell: (info) => <span className="text-sm text-foreground">{info.getValue()}</span> }),
    columnHelper.accessor('returnAction', { header: 'Action', cell: (info) => info.getValue() ? <Badge variant="blue">{info.getValue()}</Badge> : '—' }),
    columnHelper.accessor('refundAmount', { header: 'Refund', cell: (info) => info.getValue() ? `৳${info.getValue()}` : '—' }),
    columnHelper.accessor('status', { header: 'Status', cell: (info) => {
      const conf = statusConfig[info.getValue()] || { label: info.getValue(), variant: 'gray' as const };
      return <Badge variant={conf.variant}>{conf.label}</Badge>;
    }}),
    columnHelper.accessor('createdAt', { header: 'Created', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy') : '—' }),
    columnHelper.display({ id: 'actions', header: 'Actions', cell: (info) => {
      const row = info.row.original;
      const st = row.status;
      return (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {st === 'PENDING' && (
            <>
              <Button variant="ghost" size="xs" icon={<CheckCircle className="h-4 w-4 text-success" />} title="Approve" onClick={() => setApproveId(row.id)} />
              <Button variant="ghost" size="xs" icon={<XCircle className="h-4 w-4 text-destructive" />} title="Reject" onClick={() => setRejectId(row.id)} />
            </>
          )}
          {st === 'APPROVED' && (
            <>
              <Button variant="ghost" size="xs" icon={<UserCheck className="h-4 w-4 text-warning" />} title="Assign Rider" onClick={() => { setAssignRow(row); setAssignRiderId(''); }} />
              <Button variant="ghost" size="xs" icon={<Settings2 className="h-4 w-4 text-primary" />} title="Process Return" onClick={() => { setProcessRow(row); setProcessAction('RESTOCK'); setRefundAmount(''); }} />
            </>
          )}
        </div>
      );
    }}),
  ], [approveMutation.isPending]);

  return (
    <div className="space-y-6">
      <PageHeader title="Returns" subtitle="Approve, assign and process parcel returns" />

      <DataTable
        columns={columns}
        data={returns}
        isLoading={isLoading}
          isError={isError}
          onRetry={() => refetch()}
        total={data?.meta?.total}
        page={page}
        onPageChange={setPage}
        emptyMessage="No returns found"
        onRowClick={(row) => navigate(`/returns/${row.id}`)}
        toolbar={
          <div className="w-full sm:w-48">
            <Select aria-label="Filter returns by status" placeholder="Filter by status" options={statusOptions} value={status}
              onChange={(e) => { setStatus(e.target.value); setPage(1); }} />
          </div>
        }
      />

      <Modal open={!!assignRow} onClose={() => setAssignRow(null)} title="Assign Return Rider" size="sm">
        <div className="space-y-4">
          <Select
            label="Rider *"
            placeholder="Select a rider"
            options={riders.map((r: any) => ({ value: r.id, label: [r?.user?.fullName, r?.phone].filter(Boolean).join(' — ') || r.id }))}
            value={assignRiderId}
            onChange={(e) => setAssignRiderId(e.target.value)}
          />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setAssignRow(null)}>Cancel</Button>
            <Button variant="primary" icon={<UserCheck className="h-4 w-4" />} isLoading={assignMutation.isPending} isDisabled={!assignRiderId}
              onClick={() => assignMutation.mutate({ id: assignRow.id, riderId: assignRiderId })}>
              Assign
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!processRow} onClose={() => setProcessRow(null)} title="Process Return" size="sm">
        <div className="space-y-4">
          <Select label="Action *" options={processOptions} value={processAction} onChange={(e) => setProcessAction(e.target.value)} />
          {processAction === 'REFUND' && (
            <Input label="Refund Amount (৳) *" type="number" min={0} step="0.01" value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} placeholder="0" />
          )}
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setProcessRow(null)}>Cancel</Button>
            <Button variant="primary" icon={<Settings2 className="h-4 w-4" />} onClick={handleProcess} isLoading={processMutation.isPending}>
              Process
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!approveId}
        onClose={() => setApproveId(null)}
        onConfirm={() => approveId && approveMutation.mutate(approveId)}
        title="Approve Return"
        message="Approve this return request? A rider can then be assigned to collect the parcel."
        variant="info"
        confirmLabel="Approve"
        isLoading={approveMutation.isPending}
      />
      <ConfirmDialog
        open={!!rejectId}
        onClose={() => setRejectId(null)}
        onConfirm={() => rejectId && rejectMutation.mutate(rejectId)}
        title="Reject Return"
        message="Are you sure you want to reject this return request?"
        variant="danger"
        confirmLabel="Reject"
        isLoading={rejectMutation.isPending}
      />
    </div>
  );
}
