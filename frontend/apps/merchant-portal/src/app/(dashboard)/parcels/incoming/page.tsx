'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { parcelsApi } from '@crosscart/api-client';
import { Inbox, Loader2, Search, ExternalLink } from 'lucide-react';
import { formatCurrency, formatDate } from '@crosscart/utils';
import { PARCEL_STATUS_COLORS, PARCEL_STATUS_LABELS } from '@crosscart/constants';
import { useMemo, useState } from 'react';

const ACTIVE_STATUSES = [
  'CREATED',
  'PICKUP_REQUESTED',
  'PICKUP_ASSIGNED',
  'PICKED_UP',
  'IN_TRANSIT',
  'AT_HUB',
  'OUT_FOR_DELIVERY',
  'RIDER_ASSIGNED',
  'DELIVERY_FAILED',
  'ON_HOLD',
  'RESCHEDULED',
  'RETURN_REQUESTED',
  'RETURNING',
];

export default function MerchantMyDeliveryPage() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'all' | 'active' | 'delivered'>('all');

  const { data, isLoading } = useQuery({
    queryKey: ['merchant-my-deliveries'],
    queryFn: () => parcelsApi.myDeliveries({ limit: 100 }),
  });

  const parcels: any[] = data?.data ?? [];

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return parcels.filter((parcel) => {
      const status = String(parcel.status ?? '').toUpperCase();
      if (tab === 'active' && !ACTIVE_STATUSES.includes(status)) return false;
      if (tab === 'delivered' && status !== 'DELIVERED') return false;
      if (!term) return true;
      return [
        parcel.trackingNumber,
        parcel.senderName,
        parcel.senderPhone,
        parcel.recipientName,
        parcel.recipientCity,
        parcel.recipientDistrict,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
  }, [parcels, search, tab]);

  const counts = {
    all: parcels.length,
    active: parcels.filter((parcel) => ACTIVE_STATUSES.includes(String(parcel.status ?? '').toUpperCase())).length,
    delivered: parcels.filter((parcel) => String(parcel.status ?? '').toUpperCase() === 'DELIVERED').length,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium text-brand-600">Deliveries</p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink-900">My Delivery</h1>
          <p className="mt-1 text-sm text-ink-500">
            Incoming parcels matched to your account name or phone number.
          </p>
        </div>
        <Link href="/parcels/create" className="mp-btn-primary">
          <Inbox className="h-4 w-4" /> Create Parcel
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: 'all' as const, label: 'All', count: counts.all },
          { id: 'active' as const, label: 'On the way', count: counts.active },
          { id: 'delivered' as const, label: 'Delivered', count: counts.delivered },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
              tab === item.id
                ? 'bg-brand-600 text-white'
                : 'border border-ink-200 bg-white text-ink-600 hover:bg-ink-50'
            }`}
          >
            {item.label} ({item.count})
          </button>
        ))}
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
        <input
          type="text"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Tracking number, sender, area…"
          className="mp-input pl-10"
        />
      </div>

      <div className="mp-card overflow-hidden">
        {isLoading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-brand-600" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <Inbox className="mx-auto mb-3 h-12 w-12 text-ink-200" />
            <p className="text-sm text-ink-500">
              {search || tab !== 'all'
                ? 'No deliveries match this filter.'
                : 'Nothing incoming yet. Parcels addressed to your name or phone will appear here.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-ink-200 bg-ink-50/70">
                <tr className="text-xs uppercase tracking-wide text-ink-500">
                  <th className="px-5 py-3 font-semibold">Tracking #</th>
                  <th className="px-5 py-3 font-semibold">From</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold">COD</th>
                  <th className="px-5 py-3 font-semibold">ETA / Delivered</th>
                  <th className="px-5 py-3 font-semibold" />
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {filtered.map((parcel) => (
                  <tr
                    key={parcel.id}
                    className="cursor-pointer transition-colors hover:bg-ink-50/60"
                    onClick={() => router.push(`/parcels/${parcel.id}`)}
                  >
                    <td className="px-5 py-3 font-mono font-medium text-ink-900">
                      {parcel.trackingNumber}
                    </td>
                    <td className="px-5 py-3">
                      <div className="font-medium text-ink-800">{parcel.senderName || 'Sender'}</div>
                      <div className="text-xs text-ink-400">
                        {[parcel.senderCity, parcel.senderDistrict].filter(Boolean).join(', ')}
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                          PARCEL_STATUS_COLORS[
                            parcel.status as keyof typeof PARCEL_STATUS_COLORS
                          ] || 'bg-ink-100 text-ink-600'
                        }`}
                      >
                        {PARCEL_STATUS_LABELS[parcel.status as keyof typeof PARCEL_STATUS_LABELS] ||
                          parcel.status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-ink-700">
                      {Number(parcel.codAmount ?? 0) > 0
                        ? formatCurrency(parcel.codAmount)
                        : 'No COD'}
                    </td>
                    <td className="px-5 py-3 text-ink-400">
                      {parcel.status === 'DELIVERED' && parcel.deliveredAt
                        ? formatDate(parcel.deliveredAt)
                        : parcel.expectedDelivery
                          ? formatDate(parcel.expectedDelivery)
                          : formatDate(parcel.createdAt)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Link
                        href={`/parcels/${parcel.id}`}
                        onClick={(event) => event.stopPropagation()}
                        className="mp-btn-ghost !px-3 !py-1.5 text-xs"
                      >
                        View <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
