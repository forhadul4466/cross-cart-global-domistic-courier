import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { claimsApi } from '@crosscart/api-client';
import { useDebounce, usePagination } from '@crosscart/hooks';
import {
  Badge, Button, Card, CardContent, DataTable, Input, Modal, PageHeader, Select, Textarea, toast,
} from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { format } from 'date-fns';
import { formatCurrency } from '@crosscart/utils';
import { CheckCircle, ClipboardCheck, Eye, Search, XCircle } from 'lucide-react';

const columnHelper = createColumnHelper<any>();

const serverError = (err: any, fallback: string): string =>
  err?.response?.data?.message || err?.message || fallback;

const STATUSES = ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'SETTLED', 'CANCELLED'];
const TYPES = ['LOST', 'DAMAGED', 'MISSING_ITEM', 'DELAY', 'COD_DISPUTE', 'OTHER'];

const statusVariant = (status: string) => {
  if (status === 'APPROVED' || status === 'SETTLED') return 'green' as const;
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

export default function Claims() {
  const queryClient = useQueryClient();
  const { page, setPage, queryParams } = usePagination();
  const [searchText, setSearchText] = useState('');
  const search = useDebounce(searchText);
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [selected, setSelected] = useState<any | null>(null);
  const [decision, setDecision] = useState<'APPROVED' | 'REJECTED'>('APPROVED');
  const [approvedAmount, setApprovedAmount] = useState('');
  const [note, setNote] = useState('');
  const [payoutReference, setPayoutReference] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['claims', page, status, type, search],
    queryFn: () => claimsApi.list({
      ...queryParams,
      status: status || undefined,
      type: type || undefined,
      search: search || undefined,
    }),
  });
  const { data: stats } = useQuery({ queryKey: ['claims', 'stats'], queryFn: () => claimsApi.stats() });

  const rows = data?.data ?? [];
  const meta: any = data?.meta ?? {};
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['claims'] });
    setSelected(null);
  };

  const reviewMutation = useMutation({
    mutationFn: ({ id, note: reviewNote }: { id: string; note?: string }) => claimsApi.review(id, reviewNote),
    onSuccess: () => { toast({ title: 'Claim moved under review', type: 'success' }); refresh(); },
    onError: (err: any) => toast({ title: serverError(err, 'Could not update claim'), type: 'error' }),
  });

  const decideMutation = useMutation({
    mutationFn: ({ id }: { id: string }) => claimsApi.decide(id, {
      status: decision,
      approvedAmount: decision === 'APPROVED' ? Number(approvedAmount || selected?.claimedAmount || 0) : undefined,
      resolutionNote: note || undefined,
    }),
    onSuccess: () => { toast({ title: `Claim ${decision.toLowerCase()}`, type: 'success' }); refresh(); },
    onError: (err: any) => toast({ title: serverError(err, 'Could not decide claim'), type: 'error' }),
  });

  const settleMutation = useMutation({
    mutationFn: ({ id }: { id: string }) => claimsApi.settle(id, { payoutReference: payoutReference || undefined }),
    onSuccess: () => { toast({ title: 'Claim settled', type: 'success' }); refresh(); },
    onError: (err: any) => toast({ title: serverError(err, 'Could not settle claim'), type: 'error' }),
  });

  const openRow = (row: any) => {
    setSelected(row);
    setDecision('APPROVED');
    setApprovedAmount(String(row.approvedAmount ?? row.claimedAmount ?? ''));
    setNote(row.resolutionNote ?? '');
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
    columnHelper.accessor('claimedAmount', {
      header: 'Claimed',
      cell: (info) => (info.getValue() != null ? formatCurrency(Number(info.getValue())) : '—'),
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
    columnHelper.accessor('createdAt', {
      header: 'Opened',
      cell: (info) => fmtDate(info.getValue()),
    }),
    columnHelper.display({
      id: 'actions',
      header: '',
      cell: (info) => (
        <Button variant="ghost" size="xs" icon={<Eye className="h-4 w-4" />} onClick={() => openRow(info.row.original)}>
          Review
        </Button>
      ),
    }),
  ], []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Claims"
        subtitle="Lost, damaged, delayed and COD-disputed parcels with evidence and payout decisions."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Total claims</p>
            <p className="mt-1 text-2xl font-bold">{stats?.total ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Claimed value</p>
            <p className="mt-1 text-2xl font-bold">{formatCurrency(stats?.claimedAmount ?? 0)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Approved value</p>
            <p className="mt-1 text-2xl font-bold text-success">{formatCurrency(stats?.approvedAmount ?? 0)}</p>
          </CardContent>
        </Card>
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
            <div className="sm:w-44">
              <Select
                aria-label="Filter claims by status"
                placeholder="All statuses"
                value={status}
                onChange={(e) => { setStatus(e.target.value); setPage(1); }}
                options={[{ value: '', label: 'All statuses' }, ...STATUSES.map((value) => ({ value, label: value.replace(/_/g, ' ') }))]}
              />
            </div>
            <div className="sm:w-44">
              <Select
                aria-label="Filter claims by type"
                placeholder="All types"
                value={type}
                onChange={(e) => { setType(e.target.value); setPage(1); }}
                options={[{ value: '', label: 'All types' }, ...TYPES.map((value) => ({ value, label: value.replace(/_/g, ' ') }))]}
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
                <p className="text-sm">{selected.claimantRole?.replace(/_/g, ' ')}</p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase text-muted-foreground">Claimed amount</p>
                <p className="text-sm">{selected.claimedAmount != null ? formatCurrency(Number(selected.claimedAmount)) : '—'}</p>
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

            {Array.isArray(selected.evidenceUrls) && selected.evidenceUrls.length > 0 ? (
              <div>
                <p className="text-xs font-medium uppercase text-muted-foreground">Evidence</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {selected.evidenceUrls.map((url: string, index: number) => (
                    <a key={index} href={url} target="_blank" rel="noreferrer" className="text-sm font-medium text-primary underline">
                      Evidence {index + 1}
                    </a>
                  ))}
                </div>
              </div>
            ) : null}

            {Array.isArray(selected.timeline) && selected.timeline.length > 0 ? (
              <div>
                <p className="text-xs font-medium uppercase text-muted-foreground">Timeline</p>
                <div className="mt-2 space-y-1.5">
                  {selected.timeline.map((entry: any, index: number) => (
                    <p key={index} className="text-sm text-muted-foreground">
                      <span className="font-medium text-foreground">{String(entry.status).replace(/_/g, ' ')}</span>
                      {entry.note ? ` — ${entry.note}` : ''} · {fmtDate(entry.at)}
                    </p>
                  ))}
                </div>
              </div>
            ) : null}

            {['SUBMITTED', 'UNDER_REVIEW'].includes(selected.status) ? (
              <div className="space-y-3 rounded-lg border border-border p-4">
                <p className="text-sm font-semibold">Decision</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Select
                    label="Outcome"
                    value={decision}
                    onChange={(e) => setDecision(e.target.value as 'APPROVED' | 'REJECTED')}
                    options={[
                      { value: 'APPROVED', label: 'Approve' },
                      { value: 'REJECTED', label: 'Reject' },
                    ]}
                  />
                  {decision === 'APPROVED' ? (
                    <Input
                      label="Approved amount (BDT)"
                      type="number"
                      min={0}
                      value={approvedAmount}
                      onChange={(e) => setApprovedAmount(e.target.value)}
                    />
                  ) : null}
                </div>
                <Textarea
                  label="Review note"
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="What did support verify? Include courier statements or evidence references."
                />
                <div className="flex flex-wrap justify-end gap-2">
                  {selected.status === 'SUBMITTED' ? (
                    <Button
                      variant="outline"
                      icon={<ClipboardCheck className="h-4 w-4" />}
                      isLoading={reviewMutation.isPending}
                      onClick={() => reviewMutation.mutate({ id: selected.id, note })}
                    >
                      Start review
                    </Button>
                  ) : null}
                  <Button
                    variant={decision === 'APPROVED' ? 'primary' : 'danger'}
                    icon={decision === 'APPROVED' ? <CheckCircle className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                    isLoading={decideMutation.isPending}
                    onClick={() => decideMutation.mutate({ id: selected.id })}
                  >
                    {decision === 'APPROVED' ? 'Approve claim' : 'Reject claim'}
                  </Button>
                </div>
              </div>
            ) : null}

            {selected.status === 'APPROVED' ? (
              <div className="space-y-3 rounded-lg border border-border p-4">
                <p className="text-sm font-semibold">Settlement</p>
                <Input
                  label="Payout reference"
                  value={payoutReference}
                  onChange={(e) => setPayoutReference(e.target.value)}
                  placeholder="bKash / bank transaction reference"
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
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
