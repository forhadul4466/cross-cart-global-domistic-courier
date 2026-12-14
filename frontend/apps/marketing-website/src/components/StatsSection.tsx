'use client';

import { useEffect, useState } from 'react';
import { Package, Building2, Bike, MapPin, CheckCircle2 } from 'lucide-react';
import { fetchSiteStats, type SiteStats } from '@/lib/api';

const formatNumber = (n: number) => n.toLocaleString('en-US');

export default function StatsSection() {
  const [stats, setStats] = useState<SiteStats | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchSiteStats().then((data) => {
      if (cancelled) return;
      setStats(data);
      setLoaded(true);
    });
    return () => { cancelled = true; };
  }, []);

  const s = stats;
  const fmt = (n: number | undefined | null) =>
    loaded && s && typeof n === 'number' ? formatNumber(n) : '—';
  const pct = loaded && s && typeof s.successRate === 'number' ? String(s.successRate) : '—';

  const items = [
    { icon: Package, label: 'Parcels Delivered', value: fmt(s?.parcelsDelivered), suffix: '+' },
    { icon: CheckCircle2, label: 'Success Rate', value: pct, suffix: '%' },
    { icon: Building2, label: 'Merchants', value: fmt(s?.merchants), suffix: '+' },
    { icon: Bike, label: 'Riders', value: fmt(s?.riders), suffix: '+' },
    { icon: MapPin, label: 'Hubs Nationwide', value: fmt(s?.hubs), suffix: '' },
  ];

  return (
    <section className="bg-navy-900 py-14">
      <div className="container-custom">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-6 text-center">
          {items.map(({ icon: Icon, label, value, suffix }) => (
            <div key={label} className="flex flex-col items-center gap-1.5">
              <span className="flex w-10 h-10 items-center justify-center rounded-full bg-navy-800 text-primary-400">
                <Icon className="w-5 h-5" />
              </span>
              <p className="text-2xl sm:text-3xl font-bold text-white">
                {value}
                {value !== '—' && suffix ? <span className="ml-0.5">{suffix}</span> : null}
              </p>
              <p className="text-xs sm:text-sm text-navy-300 font-medium">{label}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
