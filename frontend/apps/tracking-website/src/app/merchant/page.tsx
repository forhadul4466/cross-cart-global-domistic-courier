import React from 'react';
import Link from 'next/link';
import { Package, ShoppingCart, Users, TrendingUp, ArrowRight } from 'lucide-react';
import { getPublicStats } from '@/lib/tracking';

export const revalidate = 60;

export default async function MerchantPage() {
  const stats = await getPublicStats();

  const cards = [
    { icon: Package, label: 'Total Shipments', value: (stats?.totalParcels ?? 0).toLocaleString(), color: 'bg-primary-50 text-primary-600' },
    { icon: ShoppingCart, label: 'Merchants Onboard', value: (stats?.merchants ?? 0).toLocaleString(), color: 'bg-yellow-50 text-yellow-600' },
    { icon: Users, label: 'Active Riders', value: (stats?.riders ?? 0).toLocaleString(), color: 'bg-blue-50 text-blue-600' },
    { icon: TrendingUp, label: 'Delivery Success', value: `${stats?.successRate ?? 0}%`, color: 'bg-green-50 text-green-600' },
  ];

  return (
    <div className="container-custom py-16 max-w-6xl mx-auto">
      <h1 className="text-3xl font-bold text-navy-900 mb-4">For Merchants</h1>
      <p className="text-lg text-slate-600 mb-12">
        Ship across Bangladesh with door-to-door pickup, COD collection, and real-time tracking for every order.
      </p>

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4 mb-12">
        {cards.map((s) => {
          const Icon = s.icon;
          return (
            <div key={s.label} className="card p-6">
              <div className={`inline-flex w-10 h-10 items-center justify-center rounded-lg ${s.color}`}>
                <Icon className="w-5 h-5" />
              </div>
              <p className="mt-4 text-2xl font-bold text-navy-900">{s.value}</p>
              <p className="text-sm text-slate-600">{s.label}</p>
            </div>
          );
        })}
      </div>

      <div className="card p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div>
          <h2 className="text-xl font-semibold text-navy-900">Start shipping with Cross Cart</h2>
          <p className="mt-2 text-slate-600">
            Create a merchant account, import your orders in bulk, and pay only for successful deliveries.
          </p>
        </div>
        <Link href="/contact" className="btn-primary whitespace-nowrap">
          Get started
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </div>
  );
}
