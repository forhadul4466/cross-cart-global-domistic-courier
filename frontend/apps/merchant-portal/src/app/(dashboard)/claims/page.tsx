'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { claimsApi } from '@crosscart/api-client';
import { usePagination, useParcels } from '@crosscart/hooks';
import { DataTable, EmptyState, Input, Modal, Select, StatCard, toast } from '@crosscart/ui';
import { formatCurrency, formatDate } from '@crosscart/utils';
import { CheckCircle2, Clock, FileWarning, PackageX, Plus, ShieldCheck } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';

const CLAIM_TYPES = ['LOST', 'DAMAGED', 'MISSING_ITEM', 'DELAY', 'COD_DISPUTE', 'OTHER'] as const;

const STATUS_STYLES: Record<string, string> = {
  SUBMITTED: 'bg-amber-50 text-amber-700 border border-amber-200',
  UNDER_REVIEW: 'bg-blue-50 text-blue-700 border border-blue-200',
  APPROVED: 'bg-green-50 text-green-700 border border-green-200',
  REJECTED: 'bg-red-50 text-red-700 border border-red-200',
  SETTLED: 'bg-brand-50 text-brand-700 border border-brand-200',
  CANCELLED: 'bg-ink-100 text-ink-600',
};

const FILTERS = ['ALL', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'SETTLED', 'CANCELLED'] as const;

const EMPTY_FORM = {
  parcelId: '',
  type: 'LOST',
  description: '',
  claimedAmount: '',
};

export default function ClaimsPage() {
  const queryClient = useQueryClient();
  const { queryParams, setPage, setFilters } = usePagination(1, 20);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('ALL');
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<any | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['claims', queryParams],
    queryFn: () => claimsApi.list(queryParams),
  });
  const { data: stats } = useQuery({ queryKey: ['claims', 'stats'], queryFn: () => claimsApi.stats() });
  const { data: parcelsData } = useParcels({ limit: 100 });

  const rows = data?.data ?? [];
  const eligibleParcels = parcelsData?.data ?? [];
  const meta: any = data?.meta ?? {};

  const counts = useMemo(
    () => ({
      open: rows.filter((row: any) => ['SUBMITTED', 'UNDER_REVIEW'].includes(row.status)).length,
      approved: rows.filter((row: any) => row.status === 'APPROVED').length,
      settled: rows.filter((row: any) => row.status === 'SETTLED').length,
    }),
    [rows],
  );

  const createClaim = useMutation({
    mutationFn: (payload: any) => claimsApi.create(payload),
    onSuccess: () => {
      toast.success('Claim submitted', 'Support will review the claim and contact you if more evidence is needed.');
      setCreateOpen(false);
      setForm({ ...EMPTY_FORM });
      queryClient.invalidateQueries({ queryKey: ['claims'] });
    },
    onError: (error: any) => {
      toast.error('Could not submit claim', error?.response?.data?.message || 'Please try again');
    },
  });

  const cancelClaim = useMutation({
    mutationFn: (id: string) => claimsApi.cancel(id),
    onSuccess: () => {
      toast.success('Claim cancelled');
      setSelected(null);
      queryClient.invalidateQueries({ queryKey: ['claims'] });
    },
    onError: (error: any) => {
      toast.error('Could not cancel claim', error?.response?.data?.message || 'Please try again');
    },
  });

  const handleFilter = (value: (typeof FILTERS)[number]) => {
    setFilter(value);
    setPage(1);
    setFilters(value === 'ALL' ? {} : { status: value });
  };

  const handleCreate = async () => {
    if (!form.parcelId) {
      toast.error('Select the parcel for this claim');
      return;
    }
    if (!form.description.trim()) {
      toast.error('Describe what happened');
      return;
    }
    try {
      await createClaim.mutateAsync({
        parcelId: form.parcelId,
        type: form.type,
        description: form.description.trim(),
        ...(form.claimedAmount ? { claimedAmount: Number(form.claimedAmount) } : {}),
      });
    } catch {
      // toast handled in onError
    }
  };

  const columns: ColumnDef<any>[] = useMemo(
    () => [
      {
        header: 'Claim / Parcel',
        id: 'claim',
        cell: ({ row }) => (
          <div>
            <p className="font-mono text-sm font-medium text-brand-600">{row.original.claimNumber}</p>
            <p className="text-xs text-ink-500">
              {row.original.parcel?.trackingNumber || row.original.parcelId?.slice(0, 8)}
            </p>
          </div>
        ),
      },
      {
        header: 'Type',
        accessorKey: 'type',
        cell: ({ row }) => (
          <span className="mp-badge bg-blue-50 text-blue-700 border border-blue-200">
            {String(row.original.type).replace(/_/g, ' ')}
          </span>
        ),
      },
      {
        header: 'Description',
        accessorKey: 'description',
        cell: ({ row }) => (
          <p className="max-w-[260px] truncate text-sm text-ink-600">{row.original.description}</p>
        ),
      },
      {
        header: 'Claimed',
        accessorKey: 'claimedAmount',
        cell: ({ row }) => (
          <span className="text-sm text-ink-900">
            {row.original.claimedAmount != null ? formatCurrency(Number(row.original.claimedAmount)) : '—'}
          </span>
        ),
      },
      {
        header: 'Approved',
        accessorKey: 'approvedAmount',
        cell: ({ row }) => (
          <span className="text-sm font-semibold text-ink-900">
            {row.original.approvedAmount != null ? formatCurrency(Number(row.original.approvedAmount)) : '—'}
          </span>
        ),
      },
      {
        header: 'Status',
        accessorKey: 'status',
        cell: ({ row }) => (
          <span className={`mp-badge ${STATUS_STYLES[row.original.status] || 'bg-ink-100 text-ink-600'}`}>
            {String(row.original.status).replace(/_/g, ' ')}
          </span>
        ),
      },
      {
        header: 'Opened',
        accessorKey: 'createdAt',
        cell: ({ row }) => <span className="text-sm text-ink-500">{formatDate(row.original.createdAt)}</span>,
      },
      {
        id: 'actions',
        header: '',
        cell: ({ row }) => (
          <button
            onClick={(event) => {
              event.stopPropagation();
              setSelected(row.original);
            }}
            className="text-sm font-semibold text-brand-600 hover:text-brand-700"
          >
            View
          </button>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-brand-600">Support</p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink-900">Claims</h1>
          <p className="mt-1 text-sm text-ink-500">
            Report lost, damaged, delayed or COD-disputed parcels and track the settlement.
          </p>
        </div>
        <button onClick={() => setCreateOpen(true)} className="mp-btn-primary">
          <Plus className="h-4 w-4" /> New Claim
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total claims" value={stats?.total ?? 0} icon={<FileWarning className="h-5 w-5" />} />
        <StatCard label="Open on this page" value={isLoading ? '-' : String(counts.open)} icon={<Clock className="h-5 w-5" />} />
        <StatCard label="Approved value" value={stats ? formatCurrency(stats.approvedAmount ?? 0) : '-'} icon={<CheckCircle2 className="h-5 w-5" />} />
        <StatCard label="Settled on this page" value={isLoading ? '-' : String(counts.settled)} icon={<ShieldCheck className="h-5 w-5" />} />
      </div>

      <div className="mp-card overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-ink-100 p-5 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-base font-semibold text-ink-900">Claim Requests</h3>
          <div className="flex flex-wrap items-center gap-2">
            {FILTERS.map((value) => (
              <button
                key={value}
                onClick={() => handleFilter(value)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  filter === value ? 'bg-brand-600 text-white shadow-sm shadow-brand-600/30' : 'bg-ink-100 text-ink-600 hover:bg-ink-200'
                }`}
              >
                {value.replace(/_/g, ' ')}
              </button>
            ))}
          </div>
        </div>
        <DataTable
          columns={columns}
          data={rows}
          isLoading={isLoading}
          isError={isError}
          onRetry={() => refetch()}
          total={meta.total}
          page={meta.page || 1}
          onPageChange={setPage}
          pageSize={20}
          emptyMessage="No claims yet"
          onRowClick={(row: any) => setSelected(row)}
        />
      </div>

      {!isLoading && rows.length === 0 && (
        <EmptyState
          title="No claims"
          description="Open a claim when a parcel is lost, damaged or the COD amount does not match."
        />
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        size="lg"
        title="Open a claim"
        description="Support reviews the evidence and approves or rejects the claim. Approved claims are settled by finance."
        footer={
          <div className="flex justify-end gap-3">
            <button onClick={() => setCreateOpen(false)} className="mp-btn-secondary">Cancel</button>
            <button onClick={handleCreate} disabled={createClaim.isPending} className="mp-btn-primary">
              {createClaim.isPending ? 'Submitting...' : 'Submit claim'}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-ink-700">Parcel *</label>
            <Select
              value={form.parcelId}
              onChange={(event) => setForm({ ...form, parcelId: event.target.value })}
            >
              <option value="">Select a parcel</option>
              {eligibleParcels.map((parcel: any) => (
                <option key={parcel.id} value={parcel.id}>
                  {parcel.trackingNumber} — {parcel.recipientName || 'Recipient'} ({parcel.status})
                </option>
              ))}
            </Select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium text-ink-700">Claim type *</label>
              <Select
                value={form.type}
                onChange={(event) => setForm({ ...form, type: event.target.value })}
              >
                {CLAIM_TYPES.map((type) => (
                  <option key={type} value={type}>{type.replace(/_/g, ' ')}</option>
                ))}
              </Select>
            </div>
            <Input
              label="Claimed amount (BDT)"
              type="number"
              min={0}
              value={form.claimedAmount}
              onChange={(event) => setForm({ ...form, claimedAmount: event.target.value })}
              placeholder="Optional"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-ink-700">What happened? *</label>
            <textarea
              className="mp-input min-h-[110px]"
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
              placeholder="Describe the issue, include dates and any courier communication."
            />
          </div>
          <p className="rounded-xl bg-ink-50 p-3 text-xs text-ink-500">
            <PackageX className="mr-1 inline h-3.5 w-3.5" />
            Keep the parcel and packaging until support closes the claim. Photos can be shared with the support team
            after the claim number is issued.
          </p>
        </div>
      </Modal>

      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        size="lg"
        title={selected ? `Claim ${selected.claimNumber}` : 'Claim'}
        footer={
          selected && ['SUBMITTED', 'UNDER_REVIEW'].includes(selected.status) ? (
            <div className="flex justify-end gap-3">
              <button onClick={() => setSelected(null)} className="mp-btn-secondary">Close</button>
              <button
                onClick={() => cancelClaim.mutate(selected.id)}
                disabled={cancelClaim.isPending}
                className="mp-btn-secondary text-red-600"
              >
                {cancelClaim.isPending ? 'Cancelling...' : 'Cancel claim'}
              </button>
            </div>
          ) : (
            <div className="flex justify-end">
              <button onClick={() => setSelected(null)} className="mp-btn-secondary">Close</button>
            </div>
          )
        }
      >
        {selected ? (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Parcel</p>
                <p className="font-mono text-sm text-ink-900">
                  {selected.parcel?.trackingNumber || selected.parcelId}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Status</p>
                <span className={`mp-badge ${STATUS_STYLES[selected.status] || 'bg-ink-100 text-ink-600'}`}>
                  {String(selected.status).replace(/_/g, ' ')}
                </span>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Type</p>
                <p className="text-sm text-ink-900">{String(selected.type).replace(/_/g, ' ')}</p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Claimed / approved</p>
                <p className="text-sm text-ink-900">
                  {selected.claimedAmount != null ? formatCurrency(Number(selected.claimedAmount)) : '—'}
                  {' / '}
                  {selected.approvedAmount != null ? formatCurrency(Number(selected.approvedAmount)) : '—'}
                </p>
              </div>
            </div>

            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Description</p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-ink-700">{selected.description}</p>
            </div>

            {selected.resolutionNote ? (
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Resolution</p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-ink-700">{selected.resolutionNote}</p>
              </div>
            ) : null}

            {Array.isArray(selected.evidenceUrls) && selected.evidenceUrls.length > 0 ? (
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Evidence</p>
                <div className="mt-2 flex flex-wrap gap-3">
                  {selected.evidenceUrls.map((url: string, index: number) => (
                    <a key={index} href={url} target="_blank" rel="noreferrer" className="text-sm font-semibold text-brand-600">
                      Evidence {index + 1}
                    </a>
                  ))}
                </div>
              </div>
            ) : null}

            {Array.isArray(selected.timeline) && selected.timeline.length > 0 ? (
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Timeline</p>
                <div className="mt-2 space-y-2">
                  {selected.timeline.map((entry: any, index: number) => (
                    <p key={index} className="text-sm text-ink-600">
                      <span className="font-semibold text-ink-900">{String(entry.status).replace(/_/g, ' ')}</span>
                      {entry.note ? ` — ${entry.note}` : ''} · {formatDate(entry.at)}
                    </p>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
