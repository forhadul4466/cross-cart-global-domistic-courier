'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { claimsApi, customerApi } from '@/lib/api';
import { formatCurrency, formatDate } from '@crosscart/utils';
import {
  AlertCircle, CheckCircle2, Clock, FileWarning, Loader2, Plus, ShieldCheck, X,
} from 'lucide-react';

const CLAIM_TYPES = ['LOST', 'DAMAGED', 'MISSING_ITEM', 'DELAY', 'COD_DISPUTE', 'OTHER'] as const;

const STATUS_STYLES: Record<string, string> = {
  SUBMITTED: 'bg-amber-50 text-amber-700 border border-amber-200',
  UNDER_REVIEW: 'bg-blue-50 text-blue-700 border border-blue-200',
  APPROVED: 'bg-green-50 text-green-700 border border-green-200',
  REJECTED: 'bg-red-50 text-red-700 border border-red-200',
  SETTLED: 'bg-pn-50 text-pn-700 border border-pn-200',
  CANCELLED: 'bg-warm-100 text-warm-600',
};

const FILTERS = ['ALL', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'SETTLED', 'CANCELLED'] as const;

const EMPTY_FORM = {
  parcelId: '',
  type: 'LOST',
  description: '',
  claimedAmount: '',
};

export default function MyClaimsPage() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('ALL');
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<any | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['customer-claims', filter],
    queryFn: () => claimsApi.list(filter === 'ALL' ? {} : { status: filter }),
  });
  const { data: stats } = useQuery({
    queryKey: ['customer-claims', 'stats'],
    queryFn: () => claimsApi.stats(),
  });
  const { data: parcels } = useQuery({
    queryKey: ['customer-parcels'],
    queryFn: () => customerApi.getParcels(),
  });

  const rows: any[] = data?.data ?? [];
  const parcelOptions = useMemo(
    () => (Array.isArray(parcels) ? parcels : (parcels as any)?.data ?? []),
    [parcels],
  );

  const createClaim = useMutation({
    mutationFn: (payload: any) => claimsApi.create(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customer-claims'] });
      setCreateOpen(false);
      setForm({ ...EMPTY_FORM });
    },
  });

  const cancelClaim = useMutation({
    mutationFn: (id: string) => claimsApi.cancel(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customer-claims'] });
      setSelected(null);
    },
  });

  const counts = useMemo(
    () => ({
      open: rows.filter((row) => ['SUBMITTED', 'UNDER_REVIEW'].includes(row.status)).length,
      approved: rows.filter((row) => row.status === 'APPROVED').length,
      settled: rows.filter((row) => row.status === 'SETTLED').length,
    }),
    [rows],
  );

  const submitClaim = () => {
    if (!form.parcelId || !form.description.trim()) return;
    createClaim.mutate({
      parcelId: form.parcelId,
      type: form.type,
      description: form.description.trim(),
      ...(form.claimedAmount ? { claimedAmount: Number(form.claimedAmount) } : {}),
    });
  };

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-warm-900">My Claims</h1>
          <p className="mt-1 text-sm text-warm-400">
            Report lost, damaged, delayed or COD-disputed parcels and follow the settlement.
          </p>
        </div>
        <button onClick={() => setCreateOpen(true)} className="pn-btn-primary">
          <Plus className="h-4 w-4" /> Open a Claim
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="pn-card p-5">
          <div className="flex items-center gap-3">
            <Clock className="h-8 w-8 text-amber-500" />
            <div>
              <p className="text-xs text-warm-400">Open / in review</p>
              <p className="text-lg font-semibold text-warm-900">{counts.open}</p>
            </div>
          </div>
        </div>
        <div className="pn-card p-5">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-8 w-8 text-green-500" />
            <div>
              <p className="text-xs text-warm-400">Approved</p>
              <p className="text-lg font-semibold text-warm-900">{counts.approved}</p>
            </div>
          </div>
        </div>
        <div className="pn-card p-5">
          <div className="flex items-center gap-3">
            <ShieldCheck className="h-8 w-8 text-pn-600" />
            <div>
              <p className="text-xs text-warm-400">Approved value</p>
              <p className="text-lg font-semibold text-warm-900">
                {stats ? formatCurrency(stats.approvedAmount ?? 0) : '—'}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((value) => (
          <button
            key={value}
            onClick={() => setFilter(value)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              filter === value ? 'bg-pn-600 text-white shadow-sm' : 'bg-warm-100 text-warm-600 hover:bg-warm-200'
            }`}
          >
            {value.replace(/_/g, ' ')}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-pn-600" /></div>
      ) : isError ? (
        <div className="pn-card p-8 text-center">
          <AlertCircle className="mx-auto mb-3 h-10 w-10 text-red-400" />
          <p className="text-sm text-warm-500">Could not load your claims.</p>
          <button onClick={() => refetch()} className="pn-btn-secondary mt-4">Retry</button>
        </div>
      ) : rows.length === 0 ? (
        <div className="pn-card py-16 text-center">
          <FileWarning className="mx-auto mb-3 h-12 w-12 text-warm-200" />
          <p className="text-sm text-warm-400">No claims{filter === 'ALL' ? ' yet' : ' with this status'}.</p>
        </div>
      ) : (
        <div className="pn-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="pn-table">
              <thead className="border-b border-warm-200 bg-warm-50">
                <tr>
                  <th>Claim / Parcel</th>
                  <th>Type</th>
                  <th>Claimed</th>
                  <th>Approved</th>
                  <th>Status</th>
                  <th className="hidden sm:table-cell">Opened</th>
                  <th />
                </tr>
              </thead>
              <tbody className="divide-y divide-warm-100">
                {rows.map((row) => (
                  <tr key={row.id} className="hover:bg-warm-50">
                    <td>
                      <p className="font-mono text-sm font-medium text-pn-600">{row.claimNumber}</p>
                      {row.parcel?.id ? (
                        <Link href={`/dashboard/parcels/${row.parcel.id}`} className="text-xs text-warm-400 hover:text-pn-600">
                          {row.parcel.trackingNumber}
                        </Link>
                      ) : (
                        <p className="text-xs text-warm-400">{row.parcelId?.slice(0, 8)}</p>
                      )}
                    </td>
                    <td className="text-warm-700">{String(row.type).replace(/_/g, ' ')}</td>
                    <td className="text-warm-700">
                      {row.claimedAmount != null ? formatCurrency(Number(row.claimedAmount)) : '—'}
                    </td>
                    <td className="font-semibold text-warm-900">
                      {row.approvedAmount != null ? formatCurrency(Number(row.approvedAmount)) : '—'}
                    </td>
                    <td>
                      <span className={`pn-badge ${STATUS_STYLES[row.status] || 'bg-warm-100 text-warm-600'}`}>
                        {String(row.status).replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="hidden text-warm-400 sm:table-cell">{formatDate(row.createdAt)}</td>
                    <td className="text-right">
                      <button onClick={() => setSelected(row)} className="pn-btn-secondary px-3 py-1.5 text-xs">
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-semibold tracking-pn text-warm-900">Open a claim</h3>
                <p className="mt-1 text-sm text-warm-400">
                  Support reviews evidence and approves or rejects the claim. Approved claims are settled by finance.
                </p>
              </div>
              <button onClick={() => setCreateOpen(false)} className="pn-icon-btn" aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>

            {createClaim.error && (
              <p className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {(createClaim.error as any)?.message || 'Failed to submit claim'}
              </p>
            )}

            <div className="mt-5 space-y-4">
              <div>
                <label className="pn-label">Parcel <span className="text-red-500">*</span></label>
                <select
                  value={form.parcelId}
                  onChange={(event) => setForm({ ...form, parcelId: event.target.value })}
                  className="pn-input"
                >
                  <option value="">Select a parcel</option>
                  {parcelOptions.map((parcel: any) => (
                    <option key={parcel.id} value={parcel.id}>
                      {parcel.trackingNumber} — {parcel.recipientName || 'Recipient'} ({parcel.status})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="pn-label">Claim type <span className="text-red-500">*</span></label>
                  <select
                    value={form.type}
                    onChange={(event) => setForm({ ...form, type: event.target.value })}
                    className="pn-input"
                  >
                    {CLAIM_TYPES.map((type) => (
                      <option key={type} value={type}>{type.replace(/_/g, ' ')}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="pn-label">Claimed amount (BDT)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.claimedAmount}
                    onChange={(event) => setForm({ ...form, claimedAmount: event.target.value })}
                    className="pn-input"
                    placeholder="Optional"
                  />
                </div>
              </div>
              <div>
                <label className="pn-label">What happened? <span className="text-red-500">*</span></label>
                <textarea
                  value={form.description}
                  onChange={(event) => setForm({ ...form, description: event.target.value })}
                  className="pn-input min-h-[110px]"
                  placeholder="Describe the issue, include dates and any courier communication."
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setCreateOpen(false)} className="pn-btn-secondary">Cancel</button>
              <button
                type="button"
                onClick={submitClaim}
                disabled={!form.parcelId || !form.description.trim() || createClaim.isPending}
                className="pn-btn-primary disabled:opacity-50"
              >
                {createClaim.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileWarning className="h-4 w-4" />}
                Submit claim
              </button>
            </div>
          </div>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-semibold tracking-pn text-warm-900">Claim {selected.claimNumber}</h3>
                <p className="mt-1 text-sm text-warm-400">{selected.parcel?.trackingNumber || selected.parcelId}</p>
              </div>
              <button onClick={() => setSelected(null)} className="pn-icon-btn" aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-xs text-warm-400">Status</p>
                <span className={`pn-badge ${STATUS_STYLES[selected.status] || 'bg-warm-100 text-warm-600'}`}>
                  {String(selected.status).replace(/_/g, ' ')}
                </span>
              </div>
              <div>
                <p className="text-xs text-warm-400">Type</p>
                <p className="text-sm text-warm-900">{String(selected.type).replace(/_/g, ' ')}</p>
              </div>
              <div>
                <p className="text-xs text-warm-400">Claimed</p>
                <p className="text-sm text-warm-900">
                  {selected.claimedAmount != null ? formatCurrency(Number(selected.claimedAmount)) : '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-warm-400">Approved</p>
                <p className="text-sm font-semibold text-warm-900">
                  {selected.approvedAmount != null ? formatCurrency(Number(selected.approvedAmount)) : '—'}
                </p>
              </div>
            </div>

            <div className="mt-4">
              <p className="text-xs text-warm-400">Description</p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-warm-700">{selected.description}</p>
            </div>

            {selected.resolutionNote ? (
              <div className="mt-4">
                <p className="text-xs text-warm-400">Resolution</p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-warm-700">{selected.resolutionNote}</p>
              </div>
            ) : null}

            {Array.isArray(selected.timeline) && selected.timeline.length > 0 ? (
              <div className="mt-4">
                <p className="text-xs text-warm-400">Timeline</p>
                <div className="mt-2 space-y-2">
                  {selected.timeline.map((entry: any, index: number) => (
                    <p key={index} className="text-sm text-warm-600">
                      <span className="font-semibold text-warm-900">{String(entry.status).replace(/_/g, ' ')}</span>
                      {entry.note ? ` — ${entry.note}` : ''} · {formatDate(entry.at)}
                    </p>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="mt-6 flex justify-end gap-3">
              <button onClick={() => setSelected(null)} className="pn-btn-secondary">Close</button>
              {['SUBMITTED', 'UNDER_REVIEW'].includes(selected.status) ? (
                <button
                  onClick={() => cancelClaim.mutate(selected.id)}
                  disabled={cancelClaim.isPending}
                  className="pn-btn-secondary text-red-600"
                >
                  {cancelClaim.isPending ? 'Cancelling...' : 'Cancel claim'}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
