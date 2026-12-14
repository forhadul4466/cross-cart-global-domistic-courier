'use client';

import { useState, type ComponentType } from 'react';
import Link from 'next/link';
import { PackageCheck, MapPin, Banknote, Building2, User, Boxes, Clock3, ArrowRight, Search, Info, Package, ClipboardList, UserCheck, Warehouse, Send, Truck, Navigation, AlertTriangle, RotateCcw, PackageX, Ban } from 'lucide-react';
import { fetchTracking, fetchTrackingTimeline, type TrackingDetail, type TrackingEvent } from '@/lib/api';

const STATUS_META: Record<string, { label: string; dot: string }> = {
  CREATED: { label: 'Order Created', dot: 'bg-sky-500' },
  PICKUP_REQUESTED: { label: 'Pickup Requested', dot: 'bg-sky-500' },
  PICKUP_ASSIGNED: { label: 'Rider Assigned', dot: 'bg-sky-500' },
  PICKED_UP: { label: 'Picked Up', dot: 'bg-sky-500' },
  ARRIVED_HUB: { label: 'Arrived at Hub', dot: 'bg-primary-600' },
  SORTED: { label: 'Sorted', dot: 'bg-primary-600' },
  DISPATCHED: { label: 'Dispatched', dot: 'bg-primary-600' },
  IN_TRANSIT: { label: 'In Transit', dot: 'bg-primary-600' },
  ARRIVED_DESTINATION_HUB: { label: 'Arrived at Destination', dot: 'bg-primary-600' },
  OUT_FOR_DELIVERY: { label: 'Out for Delivery', dot: 'bg-amber-500' },
  DELIVERED: { label: 'Delivered', dot: 'bg-emerald-500' },
  FAILED_DELIVERY: { label: 'Delivery Failed', dot: 'bg-red-500' },
  RETURN_REQUESTED: { label: 'Return Requested', dot: 'bg-amber-500' },
  RETURNED: { label: 'Returned to Sender', dot: 'bg-slate-500' },
  CANCELLED: { label: 'Cancelled', dot: 'bg-slate-500' },
};

/** Distinct icon for every status in the journey roadmap. */
const STATUS_ICONS: Record<string, ComponentType<{ className?: string }>> = {
  CREATED: Package,
  PICKUP_REQUESTED: ClipboardList,
  PICKUP_ASSIGNED: UserCheck,
  PICKED_UP: PackageCheck,
  ARRIVED_HUB: Warehouse,
  SORTED: Boxes,
  DISPATCHED: Send,
  IN_TRANSIT: Truck,
  ARRIVED_DESTINATION_HUB: Building2,
  OUT_FOR_DELIVERY: Navigation,
  DELIVERED: PackageCheck,
  FAILED_DELIVERY: AlertTriangle,
  RETURN_REQUESTED: RotateCcw,
  RETURNED: PackageX,
  CANCELLED: Ban,
};

export default function LiveTrackingDemo() {
  const [state, setState] = useState<'idle' | 'loading' | 'live' | 'error' | 'notfound'>('idle');
  const [detail, setDetail] = useState<TrackingDetail | null>(null);
  const [timeline, setTimeline] = useState<TrackingEvent[]>([]);
  const [tracking, setTracking] = useState('');

  const loadTracking = async (value: string) => {
    const tn = value.trim();
    if (!tn) return;
    setState('loading');
    setDetail(null);
    setTimeline([]);
    try {
      const [d, tl] = await Promise.all([fetchTracking(tn), fetchTrackingTimeline(tn)]);
      if (d) {
        setDetail(d);
        setTimeline(tl || []);
        setState('live');
      } else {
        setState('notfound');
      }
    } catch {
      setState('error');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadTracking(tracking);
  };

  const status = detail?.status || detail?.currentStatus || '';
  const statusMeta = STATUS_META[status];

  return (
    <section className="py-16 lg:py-20 bg-white">
      <div className="container-custom">
        <div className="text-center mb-10">
          <p className="eyebrow">Track Your Parcel</p>
          <h2 className="section-heading mt-3">Real-time delivery updates</h2>
          <p className="section-sub max-w-xl mx-auto">
            Enter your tracking number to see live status, location, and delivery timeline.
          </p>
        </div>

        <div className="max-w-3xl mx-auto">
          <form onSubmit={handleSubmit} className="card p-4 sm:p-6 flex flex-col sm:flex-row gap-3 sm:gap-4 mb-6">
            <div className="relative flex-1">
              <label htmlFor="live-tracking" className="sr-only">Tracking number</label>
              <Search className="absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 h-4 w-4 sm:h-5 sm:w-5 text-slate-400" />
              <input
                id="live-tracking"
                type="text"
                value={tracking}
                onChange={(e) => setTracking(e.target.value)}
                placeholder="Enter tracking ID (e.g., CC-1234567890)"
                className="w-full pl-9 sm:pl-10 pr-3 sm:pr-4 py-2.5 sm:py-3 rounded-xl border border-slate-300 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20 transition-all text-sm sm:text-base"
              />
            </div>
            <button type="submit" disabled={state === 'loading'} className="btn-primary px-6 py-2.5 sm:py-3 disabled:opacity-60">
              {state === 'loading' ? 'Searching...' : 'Track Parcel'}
            </button>
          </form>

          {state === 'error' && (
            <div className="flex items-start gap-2 rounded-lg bg-red-50 border border-red-200 p-3 text-red-700 mb-4">
              <Info className="h-5 w-5 mt-0.5 shrink-0" />
              <p className="text-sm">Unable to fetch tracking details. Please try again later.</p>
            </div>
          )}
          {state === 'notfound' && (
            <div className="flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-200 p-3 text-amber-800 mb-4">
              <Info className="h-5 w-5 mt-0.5 shrink-0" />
              <p className="text-sm">No tracking information found for this number.</p>
            </div>
          )}
          {state === 'loading' && (
            <div className="card p-8 animate-pulse">
              <div className="h-5 w-48 bg-slate-100 rounded-full mb-4" />
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-16 bg-slate-100 rounded-xl" />)}
              </div>
              <div className="h-4 w-full bg-slate-100 rounded-full mb-2" />
              <div className="h-4 w-2/3 bg-slate-100 rounded-full" />
            </div>
          )}

          {state === 'live' && detail && (
            <div className="animate-fade-in">
              <div className="card overflow-hidden">
                <div className={`h-1.5 ${statusMeta?.dot || 'bg-primary-600'}`} />
                <div className="p-6 lg:p-8">
                  <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
                    <div>
                      <p className="text-xs text-slate-400 uppercase tracking-wider mb-1">Tracking Number</p>
                      <p className="text-xl font-bold text-navy-900 font-mono">{detail.trackingNumber}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-slate-400 uppercase tracking-wider mb-1">Current Status</p>
                      <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary-50 border border-primary-200 text-primary-700 text-sm font-bold">
                        <span className={`w-2 h-2 rounded-full ${statusMeta?.dot || 'bg-primary-600'}`} />
                        {statusMeta?.label || status.replace(/_/g, ' ')}
                      </span>
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <DemoTile icon={User} label="Recipient" value={detail?.recipientName || '—'} />
                    <DemoTile icon={MapPin} label="Destination" value={[detail?.recipientCity, detail?.recipientDistrict].filter(Boolean).join(', ') || '—'} />
                    <DemoTile icon={Banknote} label="COD Amount" value={detail?.codAmount ? `৳${Number(detail.codAmount).toLocaleString('en-BD')}` : '—'} />
                    <DemoTile icon={Building2} label="Merchant" value={detail?.merchant?.companyName || '—'} />
                  </div>

                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-3">
                    <DemoTile icon={Boxes} label="Package" value={detail?.packageType || '—'} />
                    <DemoTile icon={PackageCheck} label="Weight" value={detail?.weight ? `${detail.weight} kg` : '—'} />
                    <DemoTile icon={Clock3} label="Expected" value={detail?.expectedDelivery || '—'} />
                  </div>
                </div>
              </div>

              <div className="card mt-5 p-6 lg:p-8">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
                  <h3 className="text-base font-bold text-navy-900">Shipment Journey</h3>
                  {status && (
                    <span className="text-xs font-semibold text-slate-500">
                      Current: {statusMeta?.label || status.replace(/_/g, ' ')}
                    </span>
                  )}
                </div>
                <ol className="relative">
                  {Object.keys(STATUS_META).map((s, idx, arr) => {
                    const reached = isStatusReached(s, idx, status, timeline);
                    const nextReached = idx < arr.length - 1 ? isStatusReached(arr[idx + 1], idx + 1, status, timeline) : false;
                    const isCurrent = status === s;
                    const event = timeline.find((e) => e.status === s);
                    const label = STATUS_META[s]?.label || s.replace(/_/g, ' ');
                    const StepIcon = STATUS_ICONS[s] ?? Package;
                    return (
                      <li key={s} className="relative flex gap-4 pb-6 last:pb-0">
                        {idx < arr.length - 1 && (
                          <span className={`absolute left-[11px] top-7 bottom-0 w-0.5 ${reached && nextReached ? 'bg-green-400' : 'bg-slate-200'}`} />
                        )}
                        <span className={`relative z-10 mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ring-2 ring-white ${isCurrent ? 'bg-blue-600 text-white' : reached ? 'bg-green-100 text-green-600' : 'bg-slate-100 text-slate-400'}`}>
                          <StepIcon className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0 flex-1 pt-0.5">
                          <p className={`text-sm font-medium ${isCurrent ? 'text-blue-700' : reached ? 'text-navy-900' : 'text-slate-400'}`}>
                            {label}
                            {isCurrent && (
                              <span className="ml-2 inline-flex items-center rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">Now</span>
                            )}
                          </p>
                          {event && (
                            <div className="mt-0.5 space-y-0.5">
                              {(event.createdAt || event.timestamp) && (
                                <p className="text-xs text-slate-500">{formatDateTime((event.createdAt || event.timestamp) as string)}</p>
                              )}
                              {event.location && <p className="text-xs text-slate-600">{event.location}</p>}
                              {event.note && <p className="text-xs italic text-slate-500">{event.note}</p>}
                            </div>
                          )}
                          {!event && !reached && <p className="text-xs text-slate-300">Pending</p>}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>

              <div className="card mt-5 p-6 lg:p-8">
                <h3 className="text-base font-bold text-navy-900 mb-5">Latest updates</h3>
                {timeline.length === 0 ? (
                  <p className="text-sm text-slate-500">No timeline updates yet.</p>
                ) : (
                  <ol className="relative">
                    {timeline.slice().reverse().map((event, i, arr) => {
                      const isLast = i === arr.length - 1;
                      const evMeta = STATUS_META[event.status];
                      return (
                        <li key={event.id || i} className="relative pl-9 pb-5 last:pb-0">
                          {!isLast && <div className="absolute left-[11px] top-6 bottom-0 w-0.5 bg-slate-200" />}
                          <div className={`absolute left-0 top-0 w-6 h-6 rounded-full border-2 border-white shadow-card flex items-center justify-center ${evMeta?.dot || 'bg-primary-600'}`}>
                            <div className="w-2 h-2 rounded-full bg-white" />
                          </div>
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <span className="font-bold text-sm text-navy-900">{evMeta?.label || (event.status || '').replace(/_/g, ' ')}</span>
                            {(event.createdAt || event.timestamp) && <span className="text-xs text-slate-500">{formatDateTime((event.createdAt || event.timestamp) as string)}</span>}
                          </div>
                          {event.location && <p className="text-xs text-slate-600 mt-0.5">{event.location}</p>}
                          {event.note && <p className="text-xs text-slate-500 mt-0.5">{event.note}</p>}
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>
            </div>
          )}

          <div className="mt-8 text-center">
            <Link href="/track" className="btn-primary !px-8">
              <Search className="w-4 h-4" />
              Go to full tracking page
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

function DemoTile({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) {
  return (
    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
      <div className="flex items-center gap-1.5 text-xs text-slate-500 mb-1.5">
        <Icon className="w-3.5 h-3.5 text-primary-600" />
        {label}
      </div>
      <p className="text-sm font-semibold text-navy-900 truncate">{value}</p>
    </div>
  );
}

function formatDateTime(value: string) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return `${d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

const TERMINAL_STATUSES = ['FAILED_DELIVERY', 'RETURN_REQUESTED', 'RETURNED', 'CANCELLED'];

function isStatusReached(
  step: string,
  idx: number,
  current: string,
  timeline: TrackingEvent[],
): boolean {
  const hasEvent = timeline.some((e) => e.status === step);
  if (!current) return hasEvent;
  if (TERMINAL_STATUSES.includes(current)) return hasEvent || step === current;
  const currentIdx = Object.keys(STATUS_META).indexOf(current);
  if (currentIdx < 0) return hasEvent;
  return currentIdx >= idx;
}
