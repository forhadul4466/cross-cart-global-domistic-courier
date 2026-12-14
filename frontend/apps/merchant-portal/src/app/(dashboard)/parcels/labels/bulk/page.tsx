'use client';

import { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { StatusBadge, Skeleton, toast } from '@crosscart/ui';
import { useParcels, usePagination, useBulkParcelLabel, useDebounce } from '@crosscart/hooks';
import { formatDate, formatCurrency } from '@crosscart/utils';
import { ArrowLeft, Printer, Loader2, Check, Square, X, PackageSearch } from 'lucide-react';

export default function BulkLabelPage() {
  const router = useRouter();
  const { queryParams, setPage } = usePagination(1, 20);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [labels, setLabels] = useState<any[]>([]);
  const bulkLabel = useBulkParcelLabel();

  const debouncedSearch = useDebounce(search, 350);
  const params = useMemo(() => ({ ...queryParams, ...(debouncedSearch ? { search: debouncedSearch } : {}) }), [queryParams, debouncedSearch]);
  const { data, isLoading } = useParcels(params);
  const rows = data?.data || [];

  const pageIds = rows.map((r: any) => r.id);
  const allOnPageSelected = pageIds.length > 0 && pageIds.every((id: string) => selected.has(id));

  const toggle = (id: string) => {
    setLabels([]);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllOnPage = () => {
    setLabels([]);
    setSelected((prev) => {
      const next = new Set(prev);
      if (allOnPageSelected) {
        pageIds.forEach((id: string) => next.delete(id));
      } else {
        pageIds.forEach((id: string) => next.add(id));
      }
      return next;
    });
  };

  const clearSelection = () => {
    setSelected(new Set());
    setLabels([]);
  };

  const handleGenerate = async () => {
    if (selected.size === 0) {
      toast.error('No parcels selected', 'Select at least one parcel to generate labels.');
      return;
    }
    try {
      const res = await bulkLabel.mutateAsync(Array.from(selected));
      setLabels(res?.labels || []);
      toast.success('Labels generated', `${res?.labels?.length ?? 0} labels ready to print.`);
    } catch (err: any) {
      toast.error('Could not generate labels', err?.response?.data?.message);
    }
  };

  const handlePrintAll = () => {
    if (!labels.length) return;
    const win = window.open('', '_blank');
    if (win) {
      win.document.write(labels.map((l) => l.html).join('<div style="page-break-after: always;"></div>'));
      win.document.close();
      win.focus();
      win.print();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <button onClick={() => router.push('/parcels')} className="mb-2 inline-flex items-center gap-1.5 text-sm font-medium text-ink-500 transition-colors hover:text-brand-600">
            <ArrowLeft className="h-4 w-4" /> Back to Parcels
          </button>
          <h1 className="text-2xl font-bold tracking-tight text-ink-900">Bulk Label Print</h1>
          <p className="mt-1 text-sm text-ink-500">Select parcels and generate printable shipping labels in one go.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={handlePrintAll} disabled={!labels.length} className="mp-btn-primary" title={labels.length ? 'Print all generated labels' : 'Generate labels first'}>
            <Printer className="h-4 w-4" /> Print All ({labels.length})
          </button>
        </div>
      </div>

      <div className="mp-card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-ink-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <button onClick={toggleAllOnPage} className="flex items-center gap-2 text-sm font-medium text-ink-700 hover:text-brand-600">
              {allOnPageSelected ? <Check className="h-4 w-4 text-brand-600" /> : <Square className="h-4 w-4 text-ink-400" />}
              Select all on page
            </button>
            <span className="text-sm text-ink-500">
              {selected.size} selected
            </span>
            {selected.size > 0 && (
              <button onClick={clearSelection} className="inline-flex items-center gap-1 text-sm font-medium text-red-500 hover:text-red-600">
                <X className="h-4 w-4" /> Clear
              </button>
            )}
          </div>
          <div className="flex items-center gap-3">
            <input
              placeholder="Search tracking / recipient..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              className="w-full rounded-xl border border-ink-200 bg-white px-3.5 py-2 text-sm text-ink-900 outline-none transition-colors placeholder:text-ink-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 sm:w-72"
            />
            <button onClick={handleGenerate} disabled={bulkLabel.isPending} className="mp-btn-primary">
              {bulkLabel.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
              Generate Labels
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-ink-100">
            <thead className="bg-ink-50">
              <tr>
                <th className="w-12 px-4 py-3">
                  <button onClick={toggleAllOnPage} className="mx-auto flex items-center justify-center">
                    {allOnPageSelected ? <Check className="h-4 w-4 text-brand-600" /> : <Square className="h-4 w-4 text-ink-400" />}
                  </button>
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-ink-500">Tracking #</th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-ink-500">Recipient</th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-ink-500">Destination</th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-ink-500">Status</th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-ink-500">COD</th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-ink-500">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-4 rounded" /></td>
                    <td colSpan={6}><Skeleton className="h-4 w-full rounded" /></td>
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-14 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <PackageSearch className="h-8 w-8 text-ink-300" />
                      <p className="text-sm text-ink-500">No parcels found.</p>
                    </div>
                  </td>
                </tr>
              ) : (
                rows.map((row: any) => {
                  const isSelected = selected.has(row.id);
                  return (
                    <tr key={row.id} onClick={() => toggle(row.id)} className={`cursor-pointer transition-colors hover:bg-ink-50 ${isSelected ? 'bg-brand-50/40' : ''}`}>
                      <td className="px-4 py-3">
                        <button onClick={(e) => { e.stopPropagation(); toggle(row.id); }} className="flex items-center justify-center">
                          {isSelected ? <Check className="h-4 w-4 text-brand-600" /> : <Square className="h-4 w-4 text-ink-300" />}
                        </button>
                      </td>
                      <td className="px-4 py-3 font-mono text-sm font-medium text-brand-600">{row.trackingNumber}</td>
                      <td className="px-4 py-3">
                        <p className="text-sm font-medium text-ink-900">{row.recipientName}</p>
                        <p className="text-xs text-ink-500">{row.recipientPhone}</p>
                      </td>
                      <td className="px-4 py-3 text-sm text-ink-600">{row.recipientCity}, {row.recipientDistrict}</td>
                      <td className="px-4 py-3"><StatusBadge status={row.status} /></td>
                      <td className="px-4 py-3 text-sm font-medium text-ink-900">{formatCurrency(row.codAmount)}</td>
                      <td className="px-4 py-3 text-sm text-ink-500">{formatDate(row.createdAt)}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {data?.meta?.total ? (
          <div className="flex items-center justify-between border-t border-ink-100 p-4">
            <p className="text-sm text-ink-500">
              Showing {(data.meta.page - 1) * 20 + 1} to {Math.min(data.meta.page * 20, data.meta.total)} of {data.meta.total} parcels
            </p>
            <div className="flex gap-1">
              <button disabled={data.meta.page <= 1} onClick={() => setPage(data.meta.page - 1)} className="mp-btn-ghost !px-3 !py-1.5 text-xs">Prev</button>
              <button disabled={data.meta.page >= data.meta.totalPages} onClick={() => setPage(data.meta.page + 1)} className="mp-btn-ghost !px-3 !py-1.5 text-xs">Next</button>
            </div>
          </div>
        ) : null}
      </div>

      {labels.length > 0 && (
        <div className="mp-card p-6">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-base font-semibold text-ink-900">Generated Labels ({labels.length})</h3>
            <button onClick={handlePrintAll} className="mp-btn-primary">
              <Printer className="h-4 w-4" /> Print All
            </button>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {labels.map((label: any, i: number) => (
              <div key={label.id ?? i} className="overflow-hidden rounded-xl border border-ink-200 bg-white">
                <div className="flex items-center justify-between border-b border-ink-100 bg-ink-50 px-3 py-2">
                  <span className="font-mono text-xs font-semibold text-brand-600">{label.trackingNumber}</span>
                  <span className="text-[11px] text-ink-400">#{i + 1}</span>
                </div>
                <iframe title={`Label ${label.trackingNumber}`} srcDoc={label.html} className="h-56 w-full" />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
