'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { merchantsApi } from '@crosscart/api-client';
import { toast } from '@crosscart/ui';
import { formatCurrency } from '@crosscart/utils';
import {
  ClipboardList, Download, Loader2, Package, Banknote, Truck, CalendarDays, Store, FileSpreadsheet,
} from 'lucide-react';

function todayDhaka(): string {
  return new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export default function EndOfDayManifestPage() {
  const [date, setDate] = useState(todayDhaka());
  const [storeId, setStoreId] = useState('');
  const [downloading, setDownloading] = useState(false);

  const { data: stores } = useQuery({
    queryKey: ['merchant-stores'],
    queryFn: () => merchantsApi.getMyStores(),
    staleTime: 60_000,
  });
  const storeList: any[] = Array.isArray(stores) ? stores : [];

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['merchant-eod-manifest', date, storeId],
    queryFn: () => merchantsApi.getEndOfDayManifest({ date: date || undefined, storeId: storeId || undefined }),
    staleTime: 30_000,
  });

  const manifest: any = data ?? {};
  const summary = manifest.summary ?? {};
  const parcels: any[] = manifest.parcels ?? [];
  const byStatus: any[] = manifest.byStatus ?? [];

  const statusSummary = useMemo(
    () => [...byStatus].sort((a, b) => Number(b.count) - Number(a.count)),
    [byStatus],
  );

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await merchantsApi.downloadEndOfDayManifestCsv({ date: date || undefined, storeId: storeId || undefined });
    } catch (err: any) {
      toast.error('Could not download manifest', err?.message || 'Please try again.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium text-brand-600">Shipment</p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink-900">End-of-Day Manifest</h1>
          <p className="mt-1 text-sm text-ink-500">
            Every parcel you booked on the selected Dhaka business day, ready to hand over to the pickup rider.
          </p>
        </div>
        <button onClick={handleDownload} disabled={downloading || !parcels.length} className="mp-btn-primary disabled:opacity-60">
          {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          Download CSV
        </button>
      </div>

      <div className="mp-card flex flex-col gap-4 p-4 sm:flex-row sm:items-end">
        <div className="sm:w-52">
          <label className="mp-label flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" /> Handover date</label>
          <input type="date" className="mp-input" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="sm:w-64">
          <label className="mp-label flex items-center gap-1.5"><Store className="h-3.5 w-3.5" /> Store</label>
          <select className="mp-input" value={storeId} onChange={(e) => setStoreId(e.target.value)}>
            <option value="">All stores</option>
            {storeList.map((store) => (
              <option key={store.id} value={store.id}>{store.name}</option>
            ))}
          </select>
        </div>
        <button onClick={() => refetch()} className="mp-btn-secondary">Refresh</button>
        <p className="text-xs text-ink-400 sm:ml-auto">
          {manifest.periodStart
            ? `${new Date(manifest.periodStart).toLocaleString()} – ${new Date(manifest.periodEnd).toLocaleString()}`
            : 'Times are shown in your local timezone.'}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Parcels', value: summary.totalParcels ?? 0, icon: Package, tone: 'text-brand-600 bg-brand-50' },
          { label: 'COD to collect', value: formatCurrency(summary.codTotal ?? 0), icon: Banknote, tone: 'text-amber-600 bg-amber-50' },
          { label: 'Delivery charges', value: formatCurrency(summary.chargeTotal ?? 0), icon: Truck, tone: 'text-sky-600 bg-sky-50' },
          { label: 'Total weight', value: `${summary.weightTotal ?? 0} kg`, icon: ClipboardList, tone: 'text-violet-600 bg-violet-50' },
        ].map((card) => (
          <div key={card.label} className="mp-card flex items-center gap-3 p-5">
            <span className={`rounded-xl p-2.5 ${card.tone}`}><card.icon className="h-5 w-5" /></span>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-ink-400">{card.label}</p>
              <p className="mt-0.5 text-xl font-bold text-ink-900">{card.value}</p>
            </div>
          </div>
        ))}
      </div>

      {statusSummary.length > 0 && (
        <div className="mp-card p-5">
          <h2 className="text-sm font-semibold text-ink-900">Status breakdown</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {statusSummary.map((row) => (
              <span key={row.status} className="inline-flex items-center gap-2 rounded-full border border-ink-200 bg-white px-3 py-1 text-xs font-medium text-ink-600">
                {String(row.status).replace(/_/g, ' ')}
                <span className="rounded-full bg-ink-100 px-1.5 py-0.5 text-[11px] font-bold text-ink-700">{row.count}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="mp-card flex items-center justify-center gap-2 p-10 text-sm text-ink-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Building manifest...
        </div>
      ) : isError ? (
        <div className="mp-card p-6 text-sm text-red-600">
          Could not load the manifest. <button onClick={() => refetch()} className="font-semibold underline">Retry</button>
        </div>
      ) : parcels.length === 0 ? (
        <div className="mp-card flex flex-col items-center gap-3 p-12 text-center">
          <FileSpreadsheet className="h-10 w-10 text-ink-300" />
          <div>
            <p className="font-semibold text-ink-900">No parcels booked on this day</p>
            <p className="mt-1 text-sm text-ink-500">Pick another date or create a parcel to see it here.</p>
          </div>
        </div>
      ) : (
        <div className="mp-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-ink-100 text-sm">
              <thead className="bg-ink-50 text-left text-xs font-semibold uppercase tracking-wide text-ink-500">
                <tr>
                  <th className="px-4 py-3">Tracking</th>
                  <th className="px-4 py-3">Recipient</th>
                  <th className="px-4 py-3">Area</th>
                  <th className="px-4 py-3">Store</th>
                  <th className="px-4 py-3 text-right">Weight</th>
                  <th className="px-4 py-3 text-right">COD</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {parcels.map((parcel) => (
                  <tr key={parcel.id || parcel.trackingNumber} className="hover:bg-ink-50/60">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-ink-900">{parcel.trackingNumber}</p>
                      {parcel.merchantOrderId && <p className="text-xs text-ink-400">{parcel.merchantOrderId}</p>}
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-ink-800">{parcel.recipientName}</p>
                      <p className="text-xs text-ink-400">{parcel.recipientPhone}</p>
                    </td>
                    <td className="px-4 py-3 text-ink-600">
                      {[parcel.recipientCity, parcel.recipientDistrict].filter(Boolean).join(', ') || '—'}
                    </td>
                    <td className="px-4 py-3 text-ink-600">{parcel.storeName || '—'}</td>
                    <td className="px-4 py-3 text-right text-ink-600">{parcel.weight ?? 0} kg</td>
                    <td className="px-4 py-3 text-right font-medium text-ink-800">{formatCurrency(parcel.codAmount ?? 0)}</td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-ink-100 px-2 py-0.5 text-xs font-medium text-ink-700">
                        {String(parcel.status ?? '').replace(/_/g, ' ')}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {parcels.length > 0 && (
        <p className="text-xs text-ink-400">
          Showing {parcels.length} parcel{parcels.length === 1 ? '' : 's'} booked on {manifest.date}. The CSV includes the full
          recipient address for rider handover.
        </p>
      )}
    </div>
  );
}
