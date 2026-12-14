import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DataTable, PageHeader, Card, Badge, Modal, Select, Spinner, toast } from '@crosscart/ui';
import { financeApi } from '@crosscart/api-client';
import { usePagination } from '@crosscart/hooks';
import { createColumnHelper } from '@tanstack/react-table';
import { format } from 'date-fns';

const columnHelper = createColumnHelper<any>();

const statusVariants: Record<string, 'green' | 'yellow' | 'blue' | 'gray' | 'red' | 'purple'> = {
  PENDING: 'yellow',
  APPROVED: 'green',
  PROCESSING: 'blue',
  COMPLETED: 'green',
  PAID: 'green',
  REJECTED: 'red',
  FAILED: 'red',
  CANCELLED: 'gray',
};

const payStatusVariant = (status: string) => statusVariants[status] || 'gray';

const fmtAmount = (v: any) => (v == null || v === '' ? '-' : `৳${Number(v).toFixed(2)}`);

const fmtDate = (v: any) => (v ? format(new Date(v), 'MMM d, yyyy') : '-');

const fmtPeriod = (s: any) => {
  const start = s?.periodStart || s?.startDate || s?.from;
  const end = s?.periodEnd || s?.endDate || s?.to;
  if (!start && !end) return s?.period || '-';
  return `${start ? fmtDate(start) : '?'} → ${end ? fmtDate(end) : '?'}`;
};

const merchantName = (s: any) =>
  s?.merchant?.fullName || s?.merchant?.name || s?.merchantName || s?.merchant || '-';

const STATUS_OPTIONS = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'PROCESSING', label: 'Processing' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'PAID', label: 'Paid' },
  { value: 'REJECTED', label: 'Rejected' },
];

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5 border-b border-border last:border-b-0">
      <span className="text-sm font-medium text-muted-foreground">{label}</span>
      <span className="text-sm text-foreground text-right">{value}</span>
    </div>
  );
}

function SettlementDetails({ settlementId }: { settlementId: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['settlements', settlementId],
    queryFn: () => financeApi.getSettlementById(settlementId),
  });

  useEffect(() => {
    if (error) {
      toast.error((error as any)?.response?.data?.message || (error as any)?.message || 'Failed to load settlement details');
    }
  }, [error]);

  if (isLoading) {
    return (
      <div className="flex justify-center py-10">
        <Spinner />
      </div>
    );
  }

  const s: any = data?.data ?? data ?? null;

  if (!s) return <p className="text-sm text-muted-foreground text-center py-6">No details available.</p>;

  return (
    <div className="space-y-3">
      <div>
        <DetailRow label="Settlement #" value={s.settlementNumber || s.invoiceNumber || s.id || '-'} />
        <DetailRow label="Status" value={<Badge variant={payStatusVariant(s.status || '')}>{String(s.status || '-').replace(/_/g, ' ')}</Badge>} />
        <DetailRow label="Merchant" value={merchantName(s)} />
        <DetailRow label="Period" value={fmtPeriod(s)} />
        <DetailRow label="Gross Amount" value={fmtAmount(s.grossAmount ?? s.totalAmount ?? s.amount)} />
        <DetailRow label="Commission" value={fmtAmount(s.commissionAmount ?? s.commission)} />
        <DetailRow label="Net Amount" value={fmtAmount(s.netAmount ?? s.netPayout)} />
        <DetailRow label="Method" value={s.method || s.payoutMethod || '-'} />
        <DetailRow label="Reference" value={s.reference || s.transactionId || '-'} />
        <DetailRow
          label="Created"
          value={s.createdAt ? format(new Date(s.createdAt), 'MMM d, yyyy HH:mm') : '-'}
        />
        {s.note || s.notes ? <DetailRow label="Note" value={<span className="whitespace-pre-wrap">{s.note || s.notes}</span>} /> : null}
      </div>
    </div>
  );
}

export default function Settlements() {
  const { page, setPage, queryParams } = usePagination(1, 20);
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState<any>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['settlements', 'list', { ...queryParams, status }],
    queryFn: () =>
      financeApi.listSettlements({
        ...queryParams,
        status: status || undefined,
      }),
  });

  const columns = [
    columnHelper.accessor((row: any) => row.settlementNumber || row.id, {
      id: 'settlementNumber',
      header: 'Settlement #',
      cell: (info) => <span className="font-medium text-primary">{info.getValue() || '-'}</span>,
    }),
    columnHelper.accessor((row: any) => merchantName(row), {
      id: 'merchant',
      header: 'Merchant',
      cell: (info) => <span className="text-foreground">{info.getValue() || '-'}</span>,
    }),
    columnHelper.accessor((row: any) => fmtPeriod(row), {
      id: 'period',
      header: 'Period',
      cell: (info) => <span className="text-foreground">{info.getValue() || '-'}</span>,
    }),
    columnHelper.accessor((row: any) => row.netAmount ?? row.netPayout ?? row.totalAmount ?? row.amount, {
      id: 'amount',
      header: 'Amount',
      cell: (info) => <span className="text-foreground font-medium">{fmtAmount(info.getValue())}</span>,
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
      cell: (info) => (info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy') : '-'),
    }),
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Settlements" subtitle="Merchant settlement batches (read-only)" />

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
          onRowClick={(row) => setSelected(row)}
          emptyMessage="No settlements found"
          toolbar={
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
          }
        />
      </Card>

      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title="Settlement Details"
        description={selected ? selected.settlementNumber || selected.id : undefined}
        size="lg"
      >
        {selected && <SettlementDetails settlementId={selected.id} />}
      </Modal>
    </div>
  );
}
