'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Search, ArrowRight, PackageCheck, ShieldCheck, Clock3, MapPin, CheckCircle2 } from 'lucide-react';
import { fetchSiteStats, type SiteStats } from '@/lib/api';
import Image from 'next/image';

export default function HeroSection() {
  const router = useRouter();
  const [tracking, setTracking] = useState('');
  // Live network counters replace the old fake tracking-number mock-up.
  const [stats, setStats] = useState<SiteStats | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchSiteStats().then((data) => { if (!cancelled) setStats(data); });
    return () => { cancelled = true; };
  }, []);

  const handleTrack = (e: React.FormEvent) => {
    e.preventDefault();
    const value = tracking.trim();
    if (!value) return;
    router.push(`/track?tracking=${encodeURIComponent(value)}`);
  };

  return (
    <section className="relative bg-gradient-to-b from-primary-50/60 via-white to-white overflow-hidden">
      <div className="absolute -top-24 right-0 w-96 h-96 rounded-full bg-primary-100/60 blur-3xl" />
      <div className="absolute bottom-0 -left-24 w-80 h-80 rounded-full bg-navy-100/50 blur-3xl" />

      <div className="relative container-custom pt-16 pb-20 lg:pt-24 lg:pb-28">
        <div className="grid lg:grid-cols-2 gap-14 items-center">
          <div className="max-w-xl">
            <p className="eyebrow">Cross Cart Bangladesh</p>
            <h1 className="mt-4 text-4xl sm:text-5xl lg:text-6xl font-bold text-navy-900 leading-[1.1]">
              Track your shipment
            </h1>
            <p className="mt-6 text-lg text-slate-600 leading-relaxed">
              Enter your tracking number to follow your parcel from pickup to delivery —
              anywhere in Bangladesh, in real time.
            </p>

            <form onSubmit={handleTrack} className="mt-8 flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                <input
                  type="text"
                  value={tracking}
                  onChange={(e) => setTracking(e.target.value)}
                  placeholder="Enter your tracking number"
                  className="input-base !py-4 pl-12"
                />
              </div>
              <button type="submit" className="btn-primary !px-8 !py-4">
                Track
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-3 text-sm text-slate-600">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-primary-600" /> Insured delivery
              </div>
              <div className="flex items-center gap-2">
                <Clock3 className="w-4 h-4 text-primary-600" /> Live status updates
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-primary-600" /> {stats?.districts != null ? `${stats.districts} districts` : 'Nationwide districts'}
              </div>
            </div>

            <div className="mt-8">
              <Link href="/track" className="text-link inline-flex items-center gap-1.5 text-sm">
                How does tracking work?
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          <div className="flex justify-center">
            <div className="relative w-full max-w-sm">
              <div className="rounded-3xl bg-white border border-slate-200 shadow-card overflow-hidden">
                <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Image src="/LOGO_TYPE_MAIN.png" alt="Cross Cart" width={60} height={19} /></div>
                  <span className="text-xs text-slate-400">9:41</span>
                </div>

                <div className="p-5 space-y-3">
                  <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                    <Search className="w-4 h-4 text-slate-400" />
                    <span className="text-sm text-slate-400">Enter tracking number...</span>
                  </div>

                  {stats ? (
                    <div className="rounded-xl border border-slate-200 p-4">
                      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Live network</p>
                      <div className="space-y-3">
                        <StatRow icon={<PackageCheck className="w-3.5 h-3.5" />} label="Parcels delivered" value={stats.parcelsDelivered.toLocaleString('en-US')} />
                        <StatRow icon={<MapPin className="w-3.5 h-3.5" />} label="Districts covered" value={stats.districts != null ? String(stats.districts) : '—'} />
                        <StatRow icon={<CheckCircle2 className="w-3.5 h-3.5" />} label="Success rate" value={stats.successRate != null ? `${stats.successRate}%` : '—'} />
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-slate-200 p-4">
                      <div className="h-4 w-24 rounded bg-slate-100 animate-pulse mb-4" />
                      <div className="space-y-3">
                        <div className="h-3.5 w-full rounded bg-slate-100 animate-pulse" />
                        <div className="h-3.5 w-4/5 rounded bg-slate-100 animate-pulse" />
                        <div className="h-3.5 w-3/5 rounded bg-slate-100 animate-pulse" />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {stats?.hubs != null && (
                <div className="absolute -bottom-4 -left-4 rounded-xl bg-navy-900 text-white px-5 py-3 shadow-card-hover">
                  <p className="text-xs text-primary-300 font-semibold">Live network</p>
                  <p className="text-sm font-bold">{stats.hubs} hubs active</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function StatRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex w-7 h-7 items-center justify-center rounded-lg bg-primary-50 text-primary-600 shrink-0">{icon}</span>
      <span className="text-xs text-slate-500 flex-1">{label}</span>
      <span className="text-xs font-bold text-navy-900">{value}</span>
    </div>
  );
}
