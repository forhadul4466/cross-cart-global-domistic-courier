'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { parcelsApi } from '@crosscart/api-client';
import { Gift, Search, Loader2 } from 'lucide-react';
import { formatDate, formatCurrency } from '@crosscart/utils';
import { PARCEL_STATUS_LABELS, PARCEL_STATUS_COLORS } from '@crosscart/constants';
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

export default function MyDeliveryPage() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'all' | 'active' | 'delivered'>('all');

  const { data, isLoading } = useQuery({
    queryKey: ['customer-my-deliveries'],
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
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-warm-900 tracking-tight">My Delivery</h1>
          <p className="text-sm text-warm-400 mt-1">
            Incoming parcels matched to your name or phone number.
          </p>
        </div>
        <Link href="/dashboard/send" className="pn-btn-primary">
          <Gift className="h-4 w-4" /> Send a Parcel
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
            className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
              tab === item.id
                ? 'bg-pn-600 text-white'
                : 'bg-white text-warm-600 border border-warm-200 hover:bg-warm-50'
            }`}
          >
            {item.label} ({item.count})
          </button>
        ))}
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-warm-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Tracking number, sender, area…"
          className="pn-input pl-10"
        />
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-pn-600" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 pn-card">
          <Gift className="h-12 w-12 mx-auto text-warm-200 mb-3" />
          <p className="text-warm-400 text-sm">
            {search || tab !== 'all'
              ? 'No deliveries match this filter.'
              : 'Nothing incoming yet. Parcels addressed to your name or phone number will appear here.'}
          </p>
        </div>
      ) : (
        <div className="pn-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="pn-table">
              <thead className="bg-warm-50 border-b border-warm-200">
                <tr>
                  <th>Tracking #</th>
                  <th>From</th>
                  <th>Status</th>
                  <th>COD</th>
                  <th className="hidden sm:table-cell">ETA / Delivered</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-warm-100">
                {filtered.map((parcel) => (
                  <tr
                    key={parcel.id}
                    className="hover:bg-warm-50 transition-colors cursor-pointer"
                    onClick={() => router.push(`/dashboard/parcels/${parcel.id}`)}
                  >
                    <td className="font-mono font-medium text-warm-900">{parcel.trackingNumber}</td>
                    <td className="text-warm-700">
                      <div className="font-medium">{parcel.senderName || 'Sender'}</div>
                      <div className="text-xs text-warm-400">
                        {[parcel.senderCity, parcel.senderDistrict].filter(Boolean).join(', ')}
                      </div>
                    </td>
                    <td>
                      <span
                        className={`pn-badge ${
                          PARCEL_STATUS_COLORS[
                            parcel.status as keyof typeof PARCEL_STATUS_COLORS
                          ] || 'bg-warm-100 text-warm-600'
                        }`}
                      >
                        {PARCEL_STATUS_LABELS[parcel.status as keyof typeof PARCEL_STATUS_LABELS] ||
                          parcel.status}
                      </span>
                    </td>
                    <td className="text-warm-700">
                      {Number(parcel.codAmount ?? 0) > 0
                        ? formatCurrency(parcel.codAmount)
                        : 'No COD'}
                    </td>
                    <td className="hidden sm:table-cell text-warm-400">
                      {parcel.status === 'DELIVERED' && parcel.deliveredAt
                        ? formatDate(parcel.deliveredAt)
                        : parcel.expectedDelivery
                          ? formatDate(parcel.expectedDelivery)
                          : formatDate(parcel.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
