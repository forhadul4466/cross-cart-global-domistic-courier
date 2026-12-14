'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { customerApi } from '@/lib/api';
import { Package, Search, Loader2 } from 'lucide-react';
import { formatDate, formatCurrency } from '@crosscart/utils';
import { PARCEL_STATUS_LABELS, PARCEL_STATUS_COLORS } from '@crosscart/constants';
import { useState } from 'react';

export default function MyParcelsPage() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const { data: parcels, isLoading } = useQuery({
    queryKey: ['customer-parcels'],
    queryFn: () => customerApi.getParcels(),
  });

  const filtered = parcels?.filter((p: any) =>
    !search || p.trackingNumber?.toLowerCase().includes(search.toLowerCase()) || p.recipientName?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-warm-900 tracking-tight">My Parcels</h1>
          <p className="text-sm text-warm-400 mt-1">View and track all your parcels.</p>
        </div>
        <Link href="/dashboard/send" className="pn-btn-primary">
          <Package className="h-4 w-4" /> Send a Parcel
        </Link>
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-warm-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by tracking number..."
          className="pn-input pl-10"
        />
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-pn-600" /></div>
      ) : filtered?.length === 0 ? (
        <div className="text-center py-16 pn-card">
          <Package className="h-12 w-12 mx-auto text-warm-200 mb-3" />
          <p className="text-warm-400 text-sm">{search ? 'No parcels match your search.' : 'No parcels yet.'}</p>
          {!search && (
            <Link href="/dashboard/send" className="mt-3 pn-btn-primary inline-flex">
              Send a Parcel
            </Link>
          )}
        </div>
      ) : (
        <div className="pn-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="pn-table">
              <thead className="bg-warm-50 border-b border-warm-200">
                <tr>
                  <th>Tracking #</th>
                  <th>Recipient</th>
                  <th>Status</th>
                  <th>Amount</th>
                  <th className="hidden sm:table-cell">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-warm-100">
                {filtered?.map((p: any) => (
                  <tr
                    key={p.id}
                    className="hover:bg-warm-50 transition-colors cursor-pointer"
                    onClick={() => router.push(`/dashboard/parcels/${p.id}`)}
                  >
                    <td className="font-mono font-medium text-warm-900">{p.trackingNumber}</td>
                    <td className="text-warm-700">{p.recipientName}</td>
                    <td>
                      <span className={`pn-badge ${PARCEL_STATUS_COLORS[p.status as keyof typeof PARCEL_STATUS_COLORS] || 'bg-warm-100 text-warm-600'}`}>
                        {PARCEL_STATUS_LABELS[p.status as keyof typeof PARCEL_STATUS_LABELS] || p.status}
                      </span>
                    </td>
                    <td className="text-warm-700">{p.codAmount ? formatCurrency(p.codAmount) : '-'}</td>
                    <td className="hidden sm:table-cell text-warm-400">{formatDate(p.createdAt)}</td>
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
