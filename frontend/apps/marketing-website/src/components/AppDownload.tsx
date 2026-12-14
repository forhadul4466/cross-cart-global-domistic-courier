'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { Apple, Play, PackageCheck, MapPin, Smartphone, CheckCircle2 } from 'lucide-react';
import { fetchSiteStats, type SiteStats } from '@/lib/api';

export default function AppDownload() {
  // Phone-mockup content shows live network counters from the public API
  // (previously a fake tracking number and a fake QR grid).
  const [stats, setStats] = useState<SiteStats | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchSiteStats().then((data) => { if (!cancelled) setStats(data); });
    return () => { cancelled = true; };
  }, []);
  return (
    <section className="py-16 lg:py-20 bg-slate-50 border-y border-slate-200">
      <div className="container-custom">
        <div className="grid lg:grid-cols-2 gap-12 items-center">
          <div className="max-w-lg">
            <p className="eyebrow">Cross Cart App</p>
            <h2 className="section-heading mt-3">
              Track deliveries anywhere, anytime
            </h2>
            <p className="mt-4 text-slate-600 leading-relaxed">
              Get real-time push notifications, scan barcodes, and follow every parcel
              from pickup to doorstep with the Cross Cart mobile app.
            </p>

            <ul className="mt-8 space-y-3">
              {[
                'Push notifications for every status change',
                'Track multiple parcels at once',
                'COD collection alerts and settlement updates',
              ].map((item) => (
                <li key={item} className="flex items-start gap-3 text-sm text-slate-700">
                  <span className="mt-0.5 w-5 h-5 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center shrink-0">
                    <PackageCheck className="w-3 h-3" />
                  </span>
                  {item}
                </li>
              ))}
            </ul>

            <div className="flex flex-col sm:flex-row gap-3 mt-8">
              {/* App-store listings are optional: set NEXT_PUBLIC_APP_STORE_URL /
                  NEXT_PUBLIC_PLAY_STORE_URL at build time to turn these badges
                  into real download links. Without them the stores stay "coming soon". */}
              {process.env.NEXT_PUBLIC_APP_STORE_URL ? (
                <a
                  href={process.env.NEXT_PUBLIC_APP_STORE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5 shadow-card transition hover:border-primary-300 hover:shadow-card-hover"
                >
                  <Apple className="w-6 h-6 text-navy-900" />
                  <span>
                    <span className="block text-[10px] text-slate-400">Download on the</span>
                    <span className="block text-sm font-semibold text-navy-900">App Store</span>
                  </span>
                </a>
              ) : (
                <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5 shadow-card opacity-80">
                  <Apple className="w-6 h-6 text-navy-900" />
                  <span>
                    <span className="block text-[10px] text-slate-400">Coming soon on the</span>
                    <span className="block text-sm font-semibold text-navy-900">App Store</span>
                  </span>
                </div>
              )}
              {process.env.NEXT_PUBLIC_PLAY_STORE_URL ? (
                <a
                  href={process.env.NEXT_PUBLIC_PLAY_STORE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5 shadow-card transition hover:border-primary-300 hover:shadow-card-hover"
                >
                  <Play className="w-6 h-6 text-navy-900" />
                  <span>
                    <span className="block text-[10px] text-slate-400">Get it on</span>
                    <span className="block text-sm font-semibold text-navy-900">Google Play</span>
                  </span>
                </a>
              ) : (
                <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5 shadow-card opacity-80">
                  <Play className="w-6 h-6 text-navy-900" />
                  <span>
                    <span className="block text-[10px] text-slate-400">Coming soon on</span>
                    <span className="block text-sm font-semibold text-navy-900">Google Play</span>
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-center">
            <div className="relative w-64 sm:w-72 rounded-[2.5rem] bg-white border border-slate-200 shadow-card-hover p-5 overflow-hidden">
              <div className="flex items-center justify-between mb-5 px-1">
                <Image src="/LOGO_TYPE_MAIN.png" alt="Cross Cart" width={85} height={27} />
                <span className="text-xs text-slate-400">9:41</span>
              </div>

              <div className="flex items-center gap-2 px-2 py-3 rounded-xl bg-slate-50 border border-slate-200 mb-3">
                <MapPin className="w-4 h-4 text-primary-600" />
                <span className="text-xs text-slate-400">Enter tracking number...</span>
              </div>

              {stats ? (
                <div className="space-y-3 mb-4">
                  <div className="flex items-center gap-3 rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <span className="w-9 h-9 rounded-lg bg-primary-100 text-primary-700 flex items-center justify-center shrink-0">
                      <PackageCheck className="w-4 h-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-slate-500 truncate">Parcels delivered</p>
                      <p className="text-xs font-bold text-primary-600">{stats.parcelsDelivered.toLocaleString('en-US')}+</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <span className="w-9 h-9 rounded-lg bg-navy-100 text-navy-700 flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-4 h-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-slate-500 truncate">Delivery success rate</p>
                      <p className="text-xs font-semibold text-navy-800">{stats.successRate != null ? `${stats.successRate}%` : '—'}</p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 mb-4" aria-hidden="true">
                  <div className="h-14 rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <div className="h-3 w-2/3 rounded bg-slate-100 animate-pulse" />
                  </div>
                  <div className="h-14 rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <div className="h-3 w-1/2 rounded bg-slate-100 animate-pulse" />
                  </div>
                </div>
              )}

              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-navy-900">Nationwide network</span>
                  <Smartphone className="w-4 h-4 text-primary-600" />
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <MapPin className="w-3.5 h-3.5 text-primary-600 shrink-0" />
                  <span>
                    {stats?.districts != null
                      ? `Serving ${stats.districts} district${stats.districts === 1 ? '' : 's'} across Bangladesh`
                      : 'Serving districts across Bangladesh'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
