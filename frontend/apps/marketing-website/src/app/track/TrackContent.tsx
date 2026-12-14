'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Search, PackageCheck, MapPin, Clock3, User, Banknote, Building2, ArrowRight, Loader2, AlertCircle } from 'lucide-react';
import { fetchTracking, fetchTrackingTimeline, type TrackingDetail, type TrackingEvent } from '@/lib/api';

type TrackingResult = TrackingDetail;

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

function statusLabel(status: string) {
  return STATUS_META[status]?.label || status.replace(/_/g, ' ');
}

export default function TrackContent() {
  const params = useSearchParams();
  const initial = params.get('tracking') || '';
  const [input, setInput] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<TrackingResult | null>(null);
  const [timeline, setTimeline] = useState<TrackingEvent[]>([]);

  const track = async (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    setData(null);
    setTimeline([]);
    const [detail, timelineData] = await Promise.all([
      fetchTracking(trimmed),
      fetchTrackingTimeline(trimmed),
    ]);
    if (detail) {
      setData(detail);
      setTimeline(timelineData);
    } else {
      setError('No shipment found with that tracking number. Please double-check and try again.');
    }
    setLoading(false);
  };

  useEffect(() => {
    if (initial) track(initial);
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    track(input);
  };

  const status = data?.status || data?.currentStatus || '';
  const statusMeta = STATUS_META[status];

  return (
    <section className="bg-slate-50 py-14 lg:py-20 min-h-screen">
      <div className="container-custom max-w-3xl">
        <div className="text-center mb-10">
          <h1 className="section-heading">Track your shipment</h1>
          <p className="section-sub max-w-xl mx-auto">
            Enter your tracking number to follow your parcel from pickup to delivery.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3 mb-10">
          <div className="relative flex-1">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Enter your tracking number"
              className="input-base !py-4 pl-12"
            />
          </div>
          <button type="submit" className="btn-primary !px-8 !py-4">
            Track
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        {loading && (
          <div className="card p-12 text-center">
            <Loader2 className="w-8 h-8 text-primary-600 animate-spin mx-auto mb-4" />
            <p className="text-slate-600">Fetching live tracking updates...</p>
          </div>
        )}

        {error && !loading && (
          <div className="card border-red-200 p-10 text-center">
            <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-4" />
            <p className="font-bold text-navy-900 mb-2">Shipment not found</p>
            <p className="text-slate-600 text-sm mb-6">{error}</p>
            <Link href="/contact" className="text-link inline-flex items-center gap-1.5 text-sm">
              Need help? Contact support <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        )}

        {data && !loading && !error && (
          <div className="space-y-6 animate-fade-in">
            <div className="card overflow-hidden">
              <div className={`h-1.5 ${statusMeta?.dot || 'bg-primary-600'}`} />
              <div className="p-8">
                <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
                  <div>
                    <p className="text-xs text-slate-400 uppercase tracking-wider mb-1">Tracking Number</p>
                    <p className="text-xl font-bold text-navy-900">{data.trackingNumber}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-400 uppercase tracking-wider mb-1">Current Status</p>
                    <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary-50 border border-primary-200 text-primary-700 text-sm font-bold">
                      <span className={`w-2 h-2 rounded-full ${statusMeta?.dot || 'bg-primary-600'} animate-pulse`} />
                      {statusLabel(status)}
                    </span>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <InfoTile icon={User} label="Recipient" value={data.recipientName || '—'} />
                  <InfoTile icon={MapPin} label="Destination" value={[data.recipientCity, data.recipientDistrict].filter(Boolean).join(', ') || '—'} />
                  <InfoTile icon={Banknote} label="COD Amount" value={data.codAmount ? `৳${Number(data.codAmount).toLocaleString('en-BD')}` : '—'} />
                  <InfoTile icon={Building2} label="Merchant" value={data.merchant?.companyName || '—'} />
                </div>

                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
                  <InfoTile icon={PackageCheck} label="Package" value={data.packageType || '—'} />
                  <InfoTile icon={PackageCheck} label="Weight" value={data.weight ? `${data.weight} kg` : '—'} />
                  <InfoTile icon={Clock3} label="Booked" value={data.createdAt ? new Date(data.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'} />
                  <InfoTile icon={Clock3} label="Last Update" value={data.lastUpdate ? formatDateTime(data.lastUpdate) : '—'} />
                </div>
              </div>
            </div>

            <div className="card p-8">
              <h2 className="text-lg font-bold text-navy-900 mb-6">Delivery Timeline</h2>
              {timeline.length === 0 ? (
                <p className="text-slate-600 text-sm">No tracking events recorded yet.</p>
              ) : (
                <ol className="relative">
                  {timeline.map((event, i) => {
                    const isLast = i === timeline.length - 1;
                    const evStatus = STATUS_META[event.status];
                    return (
                      <li key={event.id} className="relative pl-10 pb-8 last:pb-0">
                        {!isLast && <div className="absolute left-[11px] top-7 bottom-0 w-0.5 bg-slate-200" />}
                        <div className={`absolute left-0 top-0 w-6 h-6 rounded-full border-2 border-white shadow-card flex items-center justify-center ${evStatus?.dot || 'bg-primary-600'} ${isLast ? 'animate-pulse' : ''}`}>
                          <div className="w-2 h-2 rounded-full bg-white" />
                        </div>
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="font-bold text-sm text-navy-900">
                            {evStatus?.label || statusLabel(event.status)}
                          </span>
                          <span className="text-xs text-slate-500">{event.createdAt && formatDateTime(event.createdAt)}</span>
                        </div>
                        {event.location && (
                          <p className="text-xs text-slate-600 mt-1 flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-slate-400" /> {event.location}
                          </p>
                        )}
                        {event.note && <p className="text-xs text-slate-500 mt-1">{event.note}</p>}
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>

            <div className="text-center">
              <Link href="/contact" className="text-link inline-flex items-center gap-1.5 text-sm">
                Having trouble with your delivery? Contact support <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function InfoTile({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) {
  return (
    <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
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
  return `${d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}
