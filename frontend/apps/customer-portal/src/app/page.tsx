'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { TrackingSearch } from '@/components/TrackingSearch';
import { publicApi, type PublicStats } from '@/lib/api';
import { Package, MapPin, Shield, HeadphonesIcon, ArrowRight, Truck, Boxes, SearchCheck, Clock } from 'lucide-react';

const features = [
  { icon: Package, title: 'Real-Time Tracking', desc: 'Live updates from pickup to delivery. Know exactly where your parcel is at every step.' },
  { icon: MapPin, title: 'Nationwide Coverage', desc: 'We deliver across Bangladesh with reliable and timely service.' },
  { icon: Shield, title: 'Secure Handling', desc: 'Your packages are handled with care. Insured delivery for peace of mind.' },
  { icon: HeadphonesIcon, title: '24/7 Support', desc: 'Our team is always ready to help with any questions or concerns.' },
];

const steps = [
  { icon: SearchCheck, title: '1. Create Your Shipment', desc: 'Enter the recipient details and choose your delivery type in under a minute.' },
  { icon: Truck, title: '2. We Pick It Up', desc: 'Our riders collect the parcel from your doorstep and move it through our hubs.' },
  { icon: Clock, title: '3. Track Until Delivery', desc: 'Follow your parcel in real time until it reaches the recipient safely.' },
];

export default function HomePage() {
  // Live network counters from the public API — no hardcoded stats.
  const [stats, setStats] = useState<PublicStats | null>(null);

  useEffect(() => {
    let cancelled = false;
    publicApi.getStats().then((data) => { if (!cancelled && data) setStats(data); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const statCards = stats
    ? [
        { label: 'Parcels Delivered', value: `${stats.parcelsDelivered.toLocaleString('en-BD')}+` },
        { label: 'Merchants', value: `${stats.merchants.toLocaleString('en-BD')}+` },
        { label: 'Districts Covered', value: stats.districts != null ? String(stats.districts) : '—' },
        { label: 'Success Rate', value: stats.successRate != null ? `${stats.successRate}%` : '—' },
      ]
    : null;
  return (
    <>
      <section className="relative overflow-hidden bg-gradient-to-br from-pn-700 via-pn-600 to-pn-700 text-white">
        <div className="absolute inset-0">
          <svg className="w-full h-full opacity-[0.07]" viewBox="0 0 1440 600" preserveAspectRatio="none">
            <path d="M0,300 C360,100 720,500 1440,200 L1440,600 L0,600 Z" fill="white" />
            <path d="M0,400 C400,600 900,150 1440,350 L1440,600 L0,600 Z" fill="white" />
          </svg>
          <div className="absolute top-0 right-0 w-[40rem] h-[40rem] bg-pn-500/30 rounded-full blur-3xl" />
          <div className="absolute bottom-0 left-0 w-[30rem] h-[30rem] bg-pn-900/40 rounded-full blur-3xl" />
        </div>
        <div className="relative container-page py-20 lg:py-28">
          <div className="max-w-3xl mx-auto text-center">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/10 backdrop-blur-sm text-sm font-medium tracking-pn mb-6 border border-white/15">
              <Truck className="h-4 w-4" />
              Bangladesh&apos;s Trusted Delivery Partner
            </div>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight mb-6 leading-tight">
              Your Parcel,{' '}
              <span className="relative">
                <span className="relative z-10">Our Priority</span>
                <svg className="absolute -bottom-1 left-0 w-full h-3 text-white/30" viewBox="0 0 100 12" preserveAspectRatio="none">
                  <path d="M0,10 Q25,0 50,10 Q75,0 100,10" stroke="currentColor" strokeWidth="3" fill="none" />
                </svg>
              </span>
            </h1>
            <p className="text-lg sm:text-xl text-pn-100 mb-10 max-w-xl mx-auto leading-relaxed">
              Enter your tracking number below to get real-time updates on your delivery.
            </p>
            <TrackingSearch large variant="dark" />
            <div className="flex items-center justify-center gap-6 mt-6 text-sm text-pn-200">
              <span>No registration needed</span>
              <span className="w-1 h-1 rounded-full bg-pn-400" />
              <span>Instant updates</span>
              <span className="w-1 h-1 rounded-full bg-pn-400" />
              <span>Free to use</span>
            </div>
          </div>
        </div>
      </section>

      <section className="relative -mt-12 mb-16 z-10">
        <div className="container-page">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-px bg-warm-200 rounded-2xl overflow-hidden shadow-xl shadow-warm-900/5 border border-warm-200">
            {statCards ? statCards.map((s) => (
              <div key={s.label} className="bg-white p-6 sm:p-8 text-center">
                <div className="text-3xl sm:text-4xl font-bold text-pn-600">{s.value}</div>
                <div className="text-sm text-warm-400 mt-1 tracking-pn">{s.label}</div>
              </div>
            )) : Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="bg-white p-6 sm:p-8 text-center" aria-hidden="true">
                <div className="h-9 w-20 mx-auto rounded bg-warm-100 animate-pulse" />
                <div className="h-3 w-24 mx-auto mt-3 rounded bg-warm-100 animate-pulse" />
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="container-page py-16">
        <div className="text-center mb-14">
          <div className="pn-eyebrow mb-4">
            <Boxes className="h-4 w-4" /> Why Cross Cart
          </div>
          <h2 className="text-3xl sm:text-4xl font-bold text-warm-900 tracking-tight">
            Simple, Reliable, Transparent
          </h2>
          <p className="mt-4 text-warm-400 max-w-xl mx-auto text-lg">
            We make shipping simple, reliable, and transparent for everyone in Bangladesh.
          </p>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {features.map((f) => (
            <div key={f.title} className="pn-card p-6 group pn-card-hover">
              <div className="w-12 h-12 rounded-xl bg-pn-50 flex items-center justify-center mb-4 group-hover:bg-pn-600 transition-colors">
                <f.icon className="h-6 w-6 text-pn-600 group-hover:text-white transition-colors" />
              </div>
              <h3 className="text-lg font-semibold text-warm-900 mb-2 tracking-pn">{f.title}</h3>
              <p className="text-sm text-warm-400 leading-relaxed">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-warm-100/60 border-y border-warm-200">
        <div className="container-page py-16 lg:py-20">
          <div className="text-center mb-14">
            <div className="pn-eyebrow mb-4">How It Works</div>
            <h2 className="text-3xl sm:text-4xl font-bold text-warm-900 tracking-tight">
              Send a Parcel in 3 Easy Steps
            </h2>
          </div>
          <div className="grid md:grid-cols-3 gap-6">
            {steps.map((s) => (
              <div key={s.title} className="relative bg-white rounded-2xl border border-warm-200 p-6 shadow-sm">
                <div className="w-12 h-12 rounded-xl bg-pn-600 flex items-center justify-center mb-4 shadow-sm shadow-pn-600/20">
                  <s.icon className="h-6 w-6 text-white" />
                </div>
                <h3 className="text-lg font-semibold text-warm-900 mb-2 tracking-pn">{s.title}</h3>
                <p className="text-sm text-warm-400 leading-relaxed">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="relative overflow-hidden bg-pn-700">
        <div className="absolute inset-0 opacity-[0.06]">
          <svg className="w-full h-full" viewBox="0 0 1440 400" preserveAspectRatio="none">
            <path d="M0,200 C400,50 900,350 1440,150 L1440,400 L0,400 Z" fill="white" />
          </svg>
        </div>
        <div className="relative container-page py-16 lg:py-20 text-center">
          <h2 className="text-3xl sm:text-4xl font-bold text-white mb-4 tracking-tight">
            Ready to Ship?
          </h2>
          <p className="text-pn-100 mb-8 max-w-md mx-auto text-lg">
            Create an account to manage your deliveries, save addresses, and track everything in one place.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              href="/register"
              className="inline-flex items-center gap-2 rounded-xl bg-white px-8 py-4 text-lg font-medium text-pn-700 hover:bg-pn-50 transition-colors shadow-lg"
            >
              Get Started Free <ArrowRight className="h-5 w-5" />
            </Link>
            <Link
              href="/rates"
              className="inline-flex items-center gap-2 rounded-xl border border-white/30 px-8 py-4 text-lg font-medium text-white hover:bg-white/10 transition-colors"
            >
              Check Rates
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
