'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { customerApi } from '@/lib/api';
import { Package, TrendingUp, Clock, CheckCircle2, ArrowRight, Loader2, Send, Inbox } from 'lucide-react';
import { formatRelativeTime, formatDate } from '@crosscart/utils';
import { PARCEL_STATUS_LABELS, PARCEL_STATUS_COLORS } from '@crosscart/constants';

export default function DashboardPage() {
  const { data: dashboard, isLoading } = useQuery({
    queryKey: ['customer-dashboard'],
    queryFn: () => customerApi.getDashboard(),
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-pn-600" />
      </div>
    );
  }

  const stats = [
    { label: 'Total Parcels', value: dashboard?.totalParcels ?? 0, icon: Package, color: 'bg-pn-50 text-pn-600' },
    { label: 'In Transit', value: dashboard?.inTransit ?? 0, icon: TrendingUp, color: 'bg-amber-50 text-amber-600' },
    { label: 'Delivered', value: dashboard?.delivered ?? 0, icon: CheckCircle2, color: 'bg-green-50 text-green-600' },
    { label: 'Pending', value: dashboard?.pending ?? 0, icon: Clock, color: 'bg-purple-50 text-purple-600' },
  ];

  return (
    <div className="space-y-8 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-warm-900 tracking-tight">Dashboard</h1>
          <p className="text-sm text-warm-400 mt-1">Welcome back! Here is your parcel overview.</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/dashboard/deliveries" className="pn-btn-secondary">
            <Inbox className="h-4 w-4" /> My Delivery
          </Link>
          <Link href="/dashboard/send" className="pn-btn-primary">
            <Send className="h-4 w-4" /> Send a Parcel
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((s) => (
          <div key={s.label} className="pn-card p-5 pn-card-hover">
            <div className={`w-10 h-10 rounded-xl ${s.color} flex items-center justify-center mb-3`}>
              <s.icon className="h-5 w-5" />
            </div>
            <p className="pn-stat-value">{s.value}</p>
            <p className="text-sm text-warm-400 tracking-pn">{s.label}</p>
          </div>
        ))}
      </div>

      <div className="pn-card p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-warm-900 tracking-pn">Recent Parcels</h2>
          <Link href="/dashboard/parcels" className="text-sm text-pn-600 hover:text-pn-700 inline-flex items-center gap-1 font-medium">
            View All <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        {dashboard?.recentParcels?.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="pn-table">
              <thead>
                <tr className="border-b border-warm-200">
                  <th>Tracking #</th>
                  <th>Recipient</th>
                  <th>Status</th>
                  <th className="hidden sm:table-cell">Date</th>
                </tr>
              </thead>
              <tbody>
                {dashboard.recentParcels.map((p: any) => (
                  <tr key={p.id} className="border-b border-warm-100 last:border-0 hover:bg-warm-50 transition-colors">
                    <td className="font-mono font-medium text-warm-900">
                      <Link href={`/dashboard/parcels/${p.id}`} className="hover:text-pn-600">
                        {p.trackingNumber}
                      </Link>
                    </td>
                    <td className="text-warm-700">
                      <Link href={`/dashboard/parcels/${p.id}`} className="hover:text-pn-600">
                        {p.recipientName}
                      </Link>
                    </td>
                    <td>
                      <span className={`pn-badge ${PARCEL_STATUS_COLORS[p.status as keyof typeof PARCEL_STATUS_COLORS] || 'bg-warm-100 text-warm-600'}`}>
                        {PARCEL_STATUS_LABELS[p.status as keyof typeof PARCEL_STATUS_LABELS] || p.status}
                      </span>
                    </td>
                    <td className="hidden sm:table-cell text-warm-400">{formatDate(p.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-12">
            <Package className="h-12 w-12 mx-auto text-warm-200 mb-3" />
            <p className="text-warm-400 text-sm">No parcels yet</p>
            <Link href="/dashboard/send" className="mt-3 pn-btn-primary inline-flex">
              Send a Parcel
            </Link>
          </div>
        )}
      </div>

      {dashboard?.recentActivity?.length > 0 && (
        <div className="pn-card p-6">
          <h2 className="text-lg font-semibold text-warm-900 mb-4 tracking-pn">Recent Activity</h2>
          <div className="space-y-3">
            {dashboard.recentActivity.map((a: any, i: number) => (
              <div key={i} className="flex items-start gap-3 text-sm">
                <div className="w-2 h-2 rounded-full bg-pn-500 mt-1.5 shrink-0" />
                <div>
                  <p className="text-warm-900">{a.message}</p>
                  <p className="text-xs text-warm-400">{formatRelativeTime(a.createdAt)}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
