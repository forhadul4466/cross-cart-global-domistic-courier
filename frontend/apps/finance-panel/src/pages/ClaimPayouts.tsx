import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { claimsApi } from '@crosscart/api-client';
import { useDebounce, usePagination } from '@crosscart/hooks';
import { Badge, Button, DataTable, Input, Modal, PageHeader, Select, toast } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { format } from 'date-fns';
import { formatCurrency } from '@crosscart/utils';
import { CheckCircle, Eye, Search } from 'lucide-react';

const columnHelper = createColumnHelper<any>();

const serverError = (err: any, fallback: string): string =>
  err?.response?.data?.message || err?.message || fallback;

const STATUSES = ['APPROVED', 'SETTLED', 'REJECTED', 'UNDER_REVIEW', 'SUBMITTED', 'CANCELLED'];

const statusVariant = (status: string) => {
  if (status === 'SETTLED') return 'green' as const;
  if (status === 'REJECTED' || status === 'CANCELLED') return 'red' as const;
  if (status === 'UNDER_REVIEW') return 'blue' as const;
  return 'amber' as const;
};

function fmtDate(value?: string | null) {
  if (!value) return '—';
  try {
    return format(new Date(value), 'dd MMM yyyy');
  } catch {
    return '—';
  }
}

export default function ClaimPayouts() {
  const queryClient = useQueryClient();
  const { page, setPage, queryParams } = usePagination();
  const [searchText, setSearchText] = useState('');
  const search = useDebounce(searchText);
  const [status, setStatus] = useState('APPROVED');
  const [selected, setSelected] = useState<any | null>(null);
  const [payoutReference, setPayoutReference] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['finance-claims', page, status, search],
    queryFn: () => claimsApi.list({
      ...queryParams,
      status: status || undefined,
      search: search || undefined,
    }),
  });
  const stats = useQuery({ queryKey: ['finance-claims', 'stats'], queryFn: () => claimsApi.stats() });

  const rows = data?.data ?? [];
  const meta: any = data?.meta ?? {};

  const settleMutation = useMutation({
    mutationFn: ({ id }: { id: string }) => claimsApi.settle(id, {
      payoutReference: payoutReference.trim() || undefined,
    }),
    onSuccess: () => {
      toast({ title: 'Claim marked as settled', type: 'success' });
      void queryClient.invalidateQueries({ queryKey: ['finance-claims'] });
      setSelected(null);
      setPayoutReference('');
    },
    onError: (err: any) => toast({ title: serverError(err, 'Could not settle claim'), type: 'error' }),
  });

  const openRow = (row: any) => {
    setSelected(row);
    setPayoutReference(row.payoutReference ?? '');
  };

  const columns = useMemo(() => [
    columnHelper.accessor('claimNumber', {
      header: 'Claim',
      cell: (info) => <span className="font-mono text-xs font-semibold text-primary">{info.getValue()}</span>,
    }),
    columnHelper.accessor('parcel.trackingNumber', {
      header: 'Parcel',
      cell: (info) => <span className="font-mono text-sm">{info.getValue() || '—'}</span>,
    }),
    columnHelper.accessor('merchant.companyName', {
      header: 'Merchant',
      cell: (info) => info.getValue() || '—',
    }),
    columnHelper.accessor('type', {
      header: 'Type',
      cell: (info) => <Badge variant="blue">{String(info.getValue()).replace(/_/g, ' ')}</Badge>,
    }),
    columnHelper.accessor('approvedAmount', {
      header: 'Approved',
      cell: (info) => (info.getValue() != null ? formatCurrency(Number(info.getValue())) : '—'),
    }),
    columnHelper.accessor('status', {
      header: 'Status',
      cell: (info) => (
        <Badge variant={statusVariant(info.getValue())}>{String(info.getValue()).replace(/_/g, ' ')}</Badge>
      ),
    }),
    columnHelper.accessor('decidedAt', {
      header: 'Decided',
      cell: (info) => fmtDate(info.getValue()),
    }),
    columnHelper.display({
      id: 'actions',
      header: '',
      cell: (info) => (
        <Button variant="ghost" size="xs" icon={<Eye className="h-4 w-4" />} onClick={() => openRow(info.row.original)}>
          Open
        </Button>
      ),
    }),
  ], []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Claim payouts"
        subtitle="Settle approved parcel claims and record the payout reference."
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Approved value</p>
          <p className="mt-1 text-2xl font-bold text-success">
            {formatCurrency(Number(stats.data?.approvedAmount ?? 0))}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Awaiting settlement</p>
          <p className="mt-1 text-2xl font-bold">
            {Number(stats.data?.byStatus?.find((row: any) => row.status === 'APPROVED')?.count ?? 0)}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Settled</p>
          <p className="mt-1 text-2xl font-bold">
            {Number(stats.data?.byStatus?.find((row: any) => row.status === 'SETTLED')?.count ?? 0)}
          </p>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={rows}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => refetch()}
        total={meta.total}
        page={page}
        onPageChange={setPage}
        emptyMessage="No claims match these filters"
        onRowClick={openRow}
        toolbar={
          <div className="flex w-full flex-col gap-2 sm:flex-row">
            <div className="relative sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Search claims"
                className="pl-9"
                placeholder="Claim or tracking number"
                value={searchText}
                onChange={(e) => { setSearchText(e.target.value); setPage(1); }}
              />
            </div>
            <div className="sm:w-48">
              <Select
                aria-label="Filter claims by status"
                value={status}
                onChange={(e) => { setStatus(e.target.value); setPage(1); }}
                options={[{ value: '', label: 'All statuses' }, ...STATUSES.map((value) => ({ value, label: value.replace(/_/g, ' ') }))]}
              />
            </div>
          </div>
        }
      />

      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected ? `Claim ${selected.claimNumber}` : 'Claim'} size="lg">
        {selected ? (
          <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium uppercase text-muted-foreground">Parcel</p>
                <p className="font-mono text-sm">{selected.parcel?.trackingNumber ?? selected.parcelId}</p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase text-muted-foreground">Claimant</p>
                <p className="text-sm">
                  {selected.merchant?.companyName || selected.customer?.fullName || String(selected.claimantRole ?? '').replace(/_/g, ' ')}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase text-muted-foreground">Approved amount</p>
                <p className="text-sm font-semibold">
                  {selected.approvedAmount != null ? formatCurrency(Number(selected.approvedAmount)) : '—'}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase text-muted-foreground">Status</p>
                <Badge variant={statusVariant(selected.status)}>{String(selected.status).replace(/_/g, ' ')}</Badge>
              </div>
            </div>

            <div>
              <p className="text-xs font-medium uppercase text-muted-foreground">Description</p>
              <p className="mt-1 whitespace-pre-wrap text-sm">{selected.description}</p>
            </div>

            {selected.resolutionNote ? (
              <div>
                <p className="text-xs font-medium uppercase text-muted-foreground">Resolution</p>
                <p className="mt-1 whitespace-pre-wrap text-sm">{selected.resolutionNote}</p>
              </div>
            ) : null}

            {selected.status === 'APPROVED' ? (
              <div className="space-y-3 rounded-lg border border-border p-4">
                <p className="text-sm font-semibold">Settle payout</p>
                <Input
                  label="Payout reference"
                  value={payoutReference}
                  onChange={(e) => setPayoutReference(e.target.value)}
                  placeholder="Bank transfer, bKash or ledger reference"
                />
                <div className="flex justify-end">
                  <Button
                    icon={<CheckCircle className="h-4 w-4" />}
                    isLoading={settleMutation.isPending}
                    onClick={() => settleMutation.mutate({ id: selected.id })}
                  >
                    Mark settled
                  </Button>
                </div>
              </div>
            ) : null}

            {selected.status === 'SETTLED' ? (
              <div className="rounded-lg border border-border p-4 text-sm">
                <p className="text-xs font-medium uppercase text-muted-foreground">Payout reference</p>
                <p className="mt-1">{selected.payoutReference || '—'}</p>
                <p className="mt-2 text-xs text-muted-foreground">Settled {fmtDate(selected.settledAt)}</p>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
