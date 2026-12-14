export const dynamic = 'force-dynamic';

import Link from 'next/link';
import { Package, Truck, Search, MapPin, Smartphone, Shield, Banknote, Book, Gift, Users, Phone, Mail, CheckCircle, ArrowUpRight } from 'lucide-react';
import { TrackingInput } from '@/components/TrackingInput';
import { getPublicStats, getSiteContact, getDivisionCoverage } from '@/lib/tracking';

export default async function HomePage() {
  // All numbers on this page come from the public (unauthenticated) API — nothing hardcoded.
  const [stats, contact, divisions] = await Promise.all([
    getPublicStats(),
    getSiteContact(),
    getDivisionCoverage(),
  ]);
  const supportPhone = contact?.supportPhone || '09612-123456';
  const supportEmail = contact?.supportEmail || 'support@crosscart.com.bd';
  return (
    <>
      {/* Hero */}
      <section className="relative bg-gradient-to-b from-primary-50/60 via-white to-white overflow-hidden">
        <div className="absolute -top-24 right-0 w-96 h-96 rounded-full bg-primary-100/60 blur-3xl" />
        <div className="absolute bottom-0 -left-24 w-80 h-80 rounded-full bg-navy-100/50 blur-3xl" />
        <div className="relative container-custom pt-16 pb-20 lg:pt-24 lg:pb-28">
          <div className="text-center max-w-3xl mx-auto">
            <p className="eyebrow">Cross Cart Local Courier</p>
            <h1 className="mt-4 text-4xl sm:text-5xl lg:text-6xl font-bold text-navy-900 leading-[1.1]">
              Fast Delivery.{' '}
              <span className="text-primary-600">Secure Handling.</span>{' '}
              <span className="block">Trusted Service.</span>
            </h1>
            <p className="mt-6 text-lg text-slate-600">
              Bangladesh&apos;s most reliable parcel delivery platform. Book a pickup, track in real-time, and
              deliver with confidence — from Dhaka to every district in Bangladesh.
            </p>
            <div className="mt-10 flex flex-col sm:flex-row justify-center gap-4">
              <Link href="/merchant" className="btn-primary !px-8 !py-3.5">
                <Book className="w-5 h-5" />
                Book a Parcel
              </Link>
              <Link href="/track" className="btn-outline !px-8 !py-3.5">
                <Search className="w-5 h-5" />
                Track a Parcel
              </Link>
            </div>
            <div className="mt-8 flex flex-wrap justify-center gap-x-8 gap-y-3 text-sm text-slate-600">
              <span className="flex items-center gap-2"><MapPin className="w-4 h-4 text-primary-600" /> All 8 Divisions</span>
              <span className="flex items-center gap-2"><Truck className="w-4 h-4 text-primary-600" /> Real-Time GPS</span>
              <span className="flex items-center gap-2"><Banknote className="w-4 h-4 text-primary-600" /> COD Support</span>
              <span className="flex items-center gap-2"><Shield className="w-4 h-4 text-primary-600" /> Insured Shipments</span>
            </div>
          </div>
        </div>
      </section>

      {/* Book Parcel */}
      <section className="py-20 bg-slate-50">
        <div className="container-custom">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <p className="eyebrow">How It Works</p>
            <h2 className="section-heading mt-3">Book a delivery in three simple steps</h2>
            <p className="section-sub">From pickup to delivery, stay informed at every milestone.</p>
          </div>
          <div className="grid gap-8 sm:grid-cols-3">
            {[
              { icon: Book, title: 'Book a Pickup', desc: 'Enter sender & receiver details. We pick up from your door.' },
              { icon: Truck, title: 'Hub to Destination', desc: 'Parcel scanned at hub, sorted, dispatched via our network.' },
              { icon: CheckCircle, title: 'Delivered & Paid', desc: 'Rider delivers, captures POD, COD settled to merchant.' },
            ].map((step, i) => {
              const Icon = step.icon;
              return (
                <div key={step.title} className="card p-6 relative">
                  <div className="absolute -top-3 left-6 flex w-7 h-7 items-center justify-center rounded-full bg-primary-600 text-white text-xs font-bold">{i + 1}</div>
                  <div className="mt-4 flex w-12 h-12 items-center justify-center rounded-xl bg-primary-50 border border-primary-100">
                    <Icon className="w-6 h-6 text-primary-600" />
                  </div>
                  <h3 className="mt-4 text-lg font-semibold text-navy-900">{step.title}</h3>
                  <p className="mt-1.5 text-sm text-slate-600">{step.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="py-20 bg-white">
        <div className="container-custom">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <p className="eyebrow">Why Cross Cart?</p>
            <h2 className="section-heading mt-3">Everything you need for hassle-free delivery</h2>
            <p className="section-sub">Reliable, fast, and fully transparent delivery updates.</p>
          </div>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { icon: MapPin, title: 'Real-Time Tracking', desc: 'Live GPS tracking from pickup to delivery.' },
              { icon: Smartphone, title: 'SMS & WhatsApp Alerts', desc: 'Automatic updates at every status change.' },
              { icon: Banknote, title: 'COD Tracking', desc: 'Track cash-on-delivery amounts and settlements.' },
              { icon: Shield, title: 'Secure & Insured', desc: 'End-to-end security with verified riders.' },
              { icon: Package, title: 'Bulk Shipments', desc: 'Upload Excel/CSV for bulk shipment creation.' },
              { icon: Gift, title: 'Return & Refunds', desc: 'Easy return-to-merchant workflow with tracking.' },
            ].map((f) => {
              const Icon = f.icon;
              return (
                <div key={f.title} className="card p-6">
                  <div className="mb-3 flex w-10 h-10 items-center justify-center rounded-lg bg-primary-50 border border-primary-100">
                    <Icon className="w-5 h-5 text-primary-600" />
                  </div>
                  <h3 className="font-semibold text-navy-900">{f.title}</h3>
                  <p className="mt-1.5 text-sm text-slate-600">{f.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Coverage */}
      <section className="py-20 bg-navy-900 text-white">
        <div className="container-custom">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <p className="eyebrow text-primary-400">Coverage</p>
            <h2 className="section-heading mt-3 text-white">Nationwide delivery across Bangladesh</h2>
            <p className="section-sub">Division-by-division network coverage, live from our system.</p>
          </div>
          {divisions.length > 0 ? (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {divisions.map((d) => (
                <div key={d.id} className="bg-navy-800 rounded-xl p-5 border border-navy-700">
                  <h3 className="font-bold text-lg">{d.name}</h3>
                  <p className="text-sm text-slate-400">{d.code}</p>
                  <p className="mt-1 text-xs text-slate-500">{d.districts} district{d.districts === 1 ? '' : 's'} in network</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-center text-sm text-slate-400">Coverage information is being updated. Please check back soon.</p>
          )}
          <div className="mt-8 text-center">
            <Link href="/coverage" className="btn-outline !border-white !text-white hover:bg-white hover:text-navy-900">
              View full coverage map <ArrowUpRight className="w-4 h-4 inline" />
            </Link>
          </div>
        </div>
      </section>

      {/* Stats */}
      <section className="py-16 bg-white">
        <div className="container-custom">
          {stats ? (
            <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4 text-center">
              <div>
                <p className="text-4xl font-bold text-navy-900">{stats.parcelsDelivered.toLocaleString('en-BD')}+</p>
                <p className="mt-1 text-sm text-slate-600">Parcels Delivered</p>
              </div>
              <div>
                <p className="text-4xl font-bold text-navy-900">{stats.merchants.toLocaleString('en-BD')}+</p>
                <p className="mt-1 text-sm text-slate-600">Merchants</p>
              </div>
              <div>
                <p className="text-4xl font-bold text-navy-900">{stats.districts ?? '—'}</p>
                <p className="mt-1 text-sm text-slate-600">Districts Covered</p>
              </div>
              <div>
                <p className="text-4xl font-bold text-navy-900">{stats.riders.toLocaleString('en-BD')}+</p>
                <p className="mt-1 text-sm text-slate-600">Active Riders</p>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 bg-primary-50">
        <div className="container-custom text-center">
          <h2 className="section-heading">Need help with your delivery?</h2>
          <p className="section-sub max-w-xl mx-auto">Our support team is available 7 days a week.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-4">
            <a href={`tel:${supportPhone}`} className="btn-primary !px-8"><Phone className="w-5 h-5" /> Call Support</a>
            <a href={`mailto:${supportEmail}`} className="btn-outline !px-8"><Mail className="w-5 h-5" /> Email Us</a>
          </div>
        </div>
      </section>

      {/* Service Points */}
      <section className="py-20 bg-white">
        <div className="container-custom">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <p className="eyebrow">Service Points</p>
            <h2 className="section-heading mt-3">Find a nearby pickup or delivery point</h2>
            <p className="section-sub">Hubs, lockers, and service centers across Bangladesh.</p>
          </div>
          <div className="text-center">
            <Link href="/service-points" className="btn-primary">View All Service Points</Link>
          </div>
        </div>
      </section>

      {/* Registration */}
      <section className="py-20 bg-slate-50">
        <div className="container-custom">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <p className="eyebrow">Get Started</p>
            <h2 className="section-heading mt-3">Sign up as a Merchant or Rider</h2>
            <p className="section-sub">Join Cross Cart and start shipping today.</p>
          </div>
          <div className="grid gap-8 sm:grid-cols-2">
            <div className="card p-8 text-center">
              <div className="mx-auto w-14 h-14 rounded-2xl bg-primary-50 border border-primary-100 flex items-center justify-center mb-4">
                <Gift className="w-7 h-7 text-primary-600" />
              </div>
              <h3 className="text-xl font-bold text-navy-900">Merchant</h3>
              <p className="mt-2 text-sm text-slate-600">Create shipments, manage orders, track COD settlements, and access analytics.</p>
              <Link href="/merchant" className="btn-primary mt-5 inline-block">Merchant Registration</Link>
            </div>
            <div className="card p-8 text-center">
              <div className="mx-auto w-14 h-14 rounded-2xl bg-green-50 border border-green-100 flex items-center justify-center mb-4">
                <Users className="w-7 h-7 text-green-600" />
              </div>
              <h3 className="text-xl font-bold text-navy-900">Rider</h3>
              <p className="mt-2 text-sm text-slate-600">Accept pickups, earn per delivery, manage your schedule, and get paid on time.</p>
              <Link href="/rider" className="btn-primary mt-5 inline-block">Rider Registration</Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}