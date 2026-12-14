import Link from 'next/link';
import { Shield, Clock, Users, MapPin, Truck, Phone, Mail } from 'lucide-react';
import { getPublicStats, getSiteContact } from '@/lib/tracking';

export const dynamic = 'force-dynamic';

/**
 * Public about page. Every counter and contact detail comes from the
 * unauthenticated public API — the previous version called staff-only
 * dashboard/hub/parcel endpoints, which returned 401 for visitors and left
 * the page showing zeroes.
 */
export default async function AboutPage() {
  const [stats, contact] = await Promise.all([getPublicStats(), getSiteContact()]);

  const supportPhone = contact?.supportPhone || '09612-123456';
  const supportEmail = contact?.supportEmail || 'support@crosscart.com.bd';

  const cards = [
    {
      icon: Shield,
      title: 'Reliable Network',
      desc: stats
        ? `Live across ${stats.hubs} hub${stats.hubs === 1 ? '' : 's'} and ${stats.districts ?? 0} district${stats.districts === 1 ? '' : 's'} with real-time tracking.`
        : 'A growing nationwide network with real-time tracking.',
    },
    {
      icon: Clock,
      title: 'Fast Delivery',
      desc: 'Same-day, next-day, and economy options tailored for Bangladesh.',
    },
    {
      icon: Users,
      title: 'Trusted Partners',
      desc: stats
        ? `${stats.parcelsDelivered.toLocaleString('en-BD')}+ parcels delivered for ${stats.merchants}+ merchants.`
        : 'Merchants across Bangladesh deliver with confidence.',
    },
  ];

  return (
    <div className="container-custom py-16 max-w-4xl mx-auto">
      <h1 className="text-3xl font-bold text-navy-900 mb-8">About Cross Cart</h1>
      <p className="text-lg text-slate-600 mb-8 leading-relaxed">
        Cross Cart Local Courier is Bangladesh&apos;s premier courier and logistics management platform,
        designed specifically for the unique demands of Bangladesh&apos;s delivery landscape.
      </p>

      <div className="grid gap-8 sm:grid-cols-3 mb-12">
        {cards.map(({ icon: Icon, title, desc }) => (
          <div key={title} className="card p-6">
            <div className="flex w-12 h-12 items-center justify-center rounded-xl bg-primary-50 border border-primary-100 mb-3">
              <Icon className="w-6 h-6 text-primary-600" />
            </div>
            <h3 className="font-bold text-navy-900 mb-1">{title}</h3>
            <p className="text-sm text-slate-600">{desc}</p>
          </div>
        ))}
      </div>

      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-12">
          {[
            { label: 'Parcels Delivered', value: stats.parcelsDelivered.toLocaleString('en-BD') },
            { label: 'Merchants', value: stats.merchants.toLocaleString('en-BD') },
            { label: 'Riders', value: stats.riders.toLocaleString('en-BD') },
            { label: 'Success Rate', value: `${stats.successRate}%` },
          ].map((s) => (
            <div key={s.label} className="rounded-xl border border-slate-200 bg-white p-4 text-center">
              <p className="text-2xl font-bold text-navy-900">{s.value}</p>
              <p className="mt-1 text-xs text-slate-500">{s.label}</p>
            </div>
          ))}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <a href={`tel:${supportPhone}`} className="card p-5 flex items-center gap-3 hover:border-primary-300 transition-colors">
          <Phone className="w-5 h-5 text-primary-600" />
          <div>
            <p className="text-xs text-slate-500">Call support</p>
            <p className="text-sm font-semibold text-navy-900">{supportPhone}</p>
          </div>
        </a>
        <a href={`mailto:${supportEmail}`} className="card p-5 flex items-center gap-3 hover:border-primary-300 transition-colors">
          <Mail className="w-5 h-5 text-primary-600" />
          <div>
            <p className="text-xs text-slate-500">Email support</p>
            <p className="text-sm font-semibold text-navy-900 break-all">{supportEmail}</p>
          </div>
        </a>
      </div>

      <div className="mt-8 flex flex-wrap gap-4">
        <Link href="/coverage" className="btn-outline !py-2.5 !text-sm">
          <MapPin className="w-4 h-4" /> View coverage
        </Link>
        <Link href="/service-points" className="btn-outline !py-2.5 !text-sm">
          <Truck className="w-4 h-4" /> Find a service point
        </Link>
      </div>
    </div>
  );
}
