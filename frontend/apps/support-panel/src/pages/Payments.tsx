import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { DataTable, PageHeader, Card, Badge, Button, Input, Modal, toast, Select } from '@crosscart/ui';
import { paymentsApi } from '@crosscart/api-client';
import { usePagination, useDebounce } from '@crosscart/hooks';
import { createColumnHelper } from '@tanstack/react-table';
import { format } from 'date-fns';
import { CheckCircle, XCircle } from 'lucide-react';

const columnHelper = createColumnHelper<any>();

const statusVariants: Record<string, 'green' | 'yellow' | 'blue' | 'gray' | 'red' | 'purple'> = {
  PENDING: 'yellow',
  APPROVED: 'green',
  COMPLETED: 'green',
  PROCESSING: 'blue',
  REJECTED: 'red',
  FAILED: 'red',
  REFUNDED: 'purple',
};

const payStatusVariant = (status: string) => statusVariants[status] || 'gray';

const fmtAmount = (v: any) => (v == null || v === '' ? '-' : `৳${Number(v).toFixed(2)}`);

const fmtDate = (v: any) => (v ? format(new Date(v), 'MMM d, yyyy HH:mm') : '-');

const field = 'block text-sm font-medium text-foreground mb-1';

const STATUS_OPTIONS = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'PROCESSING', label: 'Processing' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'FAILED', label: 'Failed' },
  { value: 'REFUNDED', label: 'Refunded' },
];

interface PendingAction {
  type: 'approve' | 'reject';
  payment: any;
}

export default function Payments() {
  const queryClient = useQueryClient();
  const { page, setPage, queryParams } = usePagination(1, 20);

  const [searchInput, setSearchInput] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(searchInput, 400);

  const [action, setAction] = useState<PendingAction | null>(null);
  const [gatewayTransactionId, setGatewayTransactionId] = useState('');
  const [gatewayFee, setGatewayFee] = useState('');
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['payments', { ...queryParams, status, search: debouncedSearch || search }],
    queryFn: () =>
      paymentsApi.list({
        ...queryParams,
        status: status || undefined,
        search: debouncedSearch || search || undefined,
      }),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['payments'] });

  const approveMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: { gatewayTransactionId?: string; note?: string; gatewayFee?: number } }) =>
      paymentsApi.approve(id, data),
    onSuccess: () => {
      toast.success('Payment approved');
      invalidate();
      setAction(null);
    },
    onError: (e: any) => toast.error(e?.response?.data?.message || e?.message || 'Failed to approve payment'),
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: { reason: string } }) => paymentsApi.reject(id, data),
    onSuccess: () => {
      toast.success('Payment rejected');
      invalidate();
      setAction(null);
    },
    onError: (e: any) => toast.error(e?.response?.data?.message || e?.message || 'Failed to reject payment'),
  });

  const openAction = (type: 'approve' | 'reject', payment: any) => {
    setAction({ type, payment });
    setGatewayTransactionId('');
    setGatewayFee('');
    setNote('');
    setReason('');
  };

  const submitAction = () => {
    if (!action) return;
    if (action.type === 'approve') {
      const fee = Number(gatewayFee);
      approveMutation.mutate({
        id: action.payment.id,
        data: {
          gatewayTransactionId: gatewayTransactionId || undefined,
          note: note || undefined,
          gatewayFee: gatewayFee !== '' && Number.isFinite(fee) && fee >= 0 ? fee : undefined,
        },
      });
    } else {
      if (!reason.trim()) {
        toast.error('Rejection reason is required');
        return;
      }
      rejectMutation.mutate({ id: action.payment.id, data: { reason: reason.trim() } });
    }
  };

  const busy = approveMutation.isPending || rejectMutation.isPending;

  const columns = [
    columnHelper.accessor((row: any) => row.paymentNumber || row.reference || row.id, {
      id: 'number',
      header: 'Payment #',
      cell: (info) => <span className="font-medium text-primary">{info.getValue() || '-'}</span>,
    }),
    columnHelper.accessor('purpose', {
      header: 'Purpose',
      cell: (info) => <span className="text-foreground">{info.getValue() || '-'}</span>,
    }),
    columnHelper.accessor('amount', {
      header: 'Amount',
      cell: (info) => <span className="text-foreground font-medium">{fmtAmount(info.getValue())}</span>,
    }),
    columnHelper.accessor('method', {
      header: 'Method',
      cell: (info) => <span className="text-foreground">{info.getValue() || '-'}</span>,
    }),
    columnHelper.accessor('status', {
      header: 'Status',
      cell: (info) => (
        <Badge variant={payStatusVariant(info.getValue())}>
          {String(info.getValue() || '-').replace(/_/g, ' ')}
        </Badge>
      ),
    }),
    columnHelper.accessor('createdAt', {
      header: 'Created',
      cell: (info) => fmtDate(info.getValue()),
    }),
    columnHelper.display({
      id: 'actions',
      header: 'Actions',
      cell: ({ row }: any) =>
        row.original.status === 'PENDING' ? (
          <div className="flex gap-1">
            <Button
              size="xs"
              variant="success"
              icon={<CheckCircle className="h-3.5 w-3.5" />}
              onClick={(e) => {
                e.stopPropagation();
                openAction('approve', row.original);
              }}
            >
              Approve
            </Button>
            <Button
              size="xs"
              variant="danger"
              icon={<XCircle className="h-3.5 w-3.5" />}
              onClick={(e) => {
                e.stopPropagation();
                openAction('reject', row.original);
              }}
            >
              Reject
            </Button>
          </div>
        ) : (
          <span className="text-muted-foreground text-xs">—</span>
        ),
    }),
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Payments" subtitle="View and moderate payment transactions" />

      <Card padding={false}>
        <DataTable
          columns={columns}
          data={data?.data ?? []}
          isLoading={isLoading}
          isError={isError}
          onRetry={refetch}
          total={data?.meta?.total}
          page={page}
          onPageChange={setPage}
          searchable
          searchPlaceholder="Search payments..."
          onSearch={(v) => {
            setSearchInput(v);
            setPage(1);
          }}
          toolbar={
            <div className="flex flex-col gap-2 sm:flex-row">
              <Select
                size="sm"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(1);
                }}
                options={STATUS_OPTIONS}
                placeholder="All statuses"
                className="w-full sm:w-44"
              />
              <Input
                placeholder="Search payments..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                className="w-full sm:w-48 rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
              />
            </div>
          }
          emptyMessage="No payments found"
        />
      </Card>

      <Modal
        open={!!action}
        onClose={() => setAction(null)}
        title={action?.type === 'approve' ? 'Approve Payment' : 'Reject Payment'}
        description={action ? `Payment: ${action.payment.paymentNumber || action.payment.reference || action.payment.id}` : undefined}
        size="md"
      >
        {action?.type === 'approve' ? (
          <div className="space-y-4">
            <div>
              <label className={field}>Gateway Transaction ID (optional)</label>
              <Input
                value={gatewayTransactionId}
                onChange={(e) => setGatewayTransactionId(e.target.value)}
                placeholder="e.g. TXN-123456"
              />
            </div>
            <div>
              <label className={field}>Gateway Fee (optional)</label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={gatewayFee}
                onChange={(e) => setGatewayFee(e.target.value)}
                placeholder="e.g. 15.00 — deducted from the net amount"
              />
            </div>
            <div>
              <label className={field}>Note (optional)</label>
              <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note" />
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <label className={field}>Reason (required)</label>
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Why is this payment being rejected?"
              />
            </div>
          </div>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="outline" disabled={busy} onClick={() => setAction(null)}>
            Cancel
          </Button>
          <Button
            variant={action?.type === 'approve' ? 'success' : 'danger'}
            isLoading={busy}
            onClick={submitAction}
          >
            {action?.type === 'approve' ? 'Approve Payment' : 'Reject Payment'}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
