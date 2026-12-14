'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customerApi } from '@/lib/api';
import { Undo2, Loader2, PackageCheck, Clock, CheckCircle2, X, AlertCircle } from 'lucide-react';
import { formatDate } from '@crosscart/utils';

const STATUS_STYLES: Record<string, string> = {
  PENDING: 'bg-amber-50 text-amber-700 border border-amber-200',
  APPROVED: 'bg-blue-50 text-blue-700 border border-blue-200',
  ASSIGNED: 'bg-purple-50 text-purple-700 border border-purple-200',
  COMPLETED: 'bg-green-50 text-green-700 border border-green-200',
  CANCELLED: 'bg-warm-100 text-warm-600',
  REJECTED: 'bg-red-50 text-red-700 border border-red-200',
};

const FILTERS = ['ALL', 'PENDING', 'APPROVED', 'ASSIGNED', 'COMPLETED'] as const;

const RETURN_REASONS = [
  'Parcel damaged',
  'Wrong item delivered',
  'No longer needed',
  'Delivery failed repeatedly',
  'Other',
];

const RETURNABLE_STATUSES = ['DELIVERED', 'FAILED_DELIVERY', 'ON_HOLD'];

export default function MyReturnsPage() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('ALL');
  const [createOpen, setCreateOpen] = useState(false);
  const [parcelId, setParcelId] = useState('');
  const [reason, setReason] = useState(RETURN_REASONS[0]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['customer-returns', filter],
    queryFn: () => customerApi.getReturnRequests(filter === 'ALL' ? {} : { status: filter }),
  });

  const { data: parcels } = useQuery({
    queryKey: ['customer-parcels'],
    queryFn: () => customerApi.getParcels(),
  });

  const requestReturn = useMutation({
    mutationFn: (payload: { parcelId: string; reason: string }) => customerApi.requestReturn(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customer-returns'] });
      queryClient.invalidateQueries({ queryKey: ['customer-parcels'] });
      setCreateOpen(false);
      setParcelId('');
      setReason(RETURN_REASONS[0]);
    },
  });

  const rows: any[] = data?.data ?? [];
  const returnableParcels = useMemo(
    () => (Array.isArray(parcels) ? parcels : (parcels as any)?.data ?? []).filter((p: any) => RETURNABLE_STATUSES.includes(p.status)),
    [parcels],
  );

  const counts = useMemo(
    () =>
      rows.reduce(
        (acc, row) => {
          if (row.status === 'PENDING') acc.pending += 1;
          if (row.status === 'ASSIGNED') acc.assigned += 1;
          if (row.status === 'COMPLETED') acc.completed += 1;
          return acc;
        },
        { pending: 0, assigned: 0, completed: 0 },
      ),
    [rows],
  );

  const submitReturn = () => {
    if (!parcelId) return;
    requestReturn.mutate({ parcelId, reason });
  };

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-warm-900">My Returns</h1>
          <p className="mt-1 text-sm text-warm-400">Track return requests and their collection status.</p>
        </div>
        <button onClick={() => setCreateOpen(true)} className="pn-btn-primary">
          <Undo2 className="h-4 w-4" /> Request Return
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="pn-card p-5">
          <div className="flex items-center gap-3">
            <Clock className="h-8 w-8 text-amber-500" />
            <div>
              <p className="text-xs text-warm-400">Pending approval</p>
              <p className="text-lg font-semibold text-warm-900">{counts.pending}</p>
            </div>
          </div>
        </div>
        <div className="pn-card p-5">
          <div className="flex items-center gap-3">
            <PackageCheck className="h-8 w-8 text-purple-500" />
            <div>
              <p className="text-xs text-warm-400">Rider assigned</p>
              <p className="text-lg font-semibold text-warm-900">{counts.assigned}</p>
            </div>
          </div>
        </div>
        <div className="pn-card p-5">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-8 w-8 text-green-500" />
            <div>
              <p className="text-xs text-warm-400">Completed</p>
              <p className="text-lg font-semibold text-warm-900">{counts.completed}</p>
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
            {value}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-pn-600" /></div>
      ) : isError ? (
        <div className="pn-card p-8 text-center">
          <AlertCircle className="mx-auto mb-3 h-10 w-10 text-red-400" />
          <p className="text-sm text-warm-500">Could not load your returns.</p>
          <button onClick={() => refetch()} className="pn-btn-secondary mt-4">Retry</button>
        </div>
      ) : rows.length === 0 ? (
        <div className="pn-card py-16 text-center">
          <Undo2 className="mx-auto mb-3 h-12 w-12 text-warm-200" />
          <p className="text-sm text-warm-400">No return requests{filter === 'ALL' ? ' yet' : ' with this status'}.</p>
        </div>
      ) : (
        <div className="pn-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="pn-table">
              <thead className="border-b border-warm-200 bg-warm-50">
                <tr>
                  <th>Parcel</th>
                  <th>Reason</th>
                  <th>Status</th>
                  <th className="hidden sm:table-cell">Requested</th>
                  <th className="hidden sm:table-cell">Completed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-warm-100">
                {rows.map((row) => (
                  <tr key={row.id} className="hover:bg-warm-50">
                    <td>
                      {row.parcel?.id ? (
                        <Link href={`/dashboard/parcels/${row.parcel.id}`} className="font-mono font-medium text-warm-900 hover:text-pn-600">
                          {row.parcel.trackingNumber}
                        </Link>
                      ) : (
                        <span className="font-mono text-warm-700">{row.parcelId?.slice(0, 8)}</span>
                      )}
                      <p className="text-xs text-warm-400">{row.parcel?.recipientName || ''}</p>
                    </td>
                    <td className="max-w-[240px]">
                      <p className="truncate text-warm-700">{row.reason || '—'}</p>
                      {row.description ? <p className="truncate text-xs text-warm-400">{row.description}</p> : null}
                    </td>
                    <td>
                      <span className={`pn-badge ${STATUS_STYLES[row.status] || 'bg-warm-100 text-warm-600'}`}>{row.status}</span>
                    </td>
                    <td className="hidden text-warm-400 sm:table-cell">{formatDate(row.createdAt)}</td>
                    <td className="hidden text-warm-400 sm:table-cell">{row.returnedAt ? formatDate(row.returnedAt) : '—'}</td>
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
                <h3 className="font-semibold tracking-pn text-warm-900">Request Return</h3>
                <p className="mt-1 text-sm text-warm-400">
                  Only delivered, failed or on-hold parcels can be returned.
                </p>
              </div>
              <button onClick={() => setCreateOpen(false)} className="pn-icon-btn" aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>

            {requestReturn.error && (
              <p className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {(requestReturn.error as any)?.message || 'Failed to request return'}
              </p>
            )}

            <div className="mt-5 space-y-4">
              <div>
                <label className="pn-label">Parcel <span className="text-red-500">*</span></label>
                <select value={parcelId} onChange={(e) => setParcelId(e.target.value)} className="pn-input">
                  <option value="">Select a parcel</option>
                  {returnableParcels.map((parcel: any) => (
                    <option key={parcel.id} value={parcel.id}>
                      {parcel.trackingNumber} — {parcel.recipientName || 'Recipient'}
                    </option>
                  ))}
                </select>
                {returnableParcels.length === 0 && (
                  <p className="mt-1 text-xs text-warm-400">No parcels are currently eligible for a return.</p>
                )}
              </div>
              <div>
                <label className="pn-label">Reason <span className="text-red-500">*</span></label>
                <select value={reason} onChange={(e) => setReason(e.target.value)} className="pn-input">
                  {RETURN_REASONS.map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setCreateOpen(false)} className="pn-btn-secondary">Cancel</button>
              <button
                type="button"
                onClick={submitReturn}
                disabled={!parcelId || requestReturn.isPending}
                className="pn-btn-primary disabled:opacity-50"
              >
                {requestReturn.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Undo2 className="h-4 w-4" />}
                Submit Return Request
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
