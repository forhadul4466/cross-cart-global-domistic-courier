'use client';

import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { trackingApi, customerApi } from '@/lib/api';
import { useAuth } from '@crosscart/auth';
import { TrackingSearch } from '@/components/TrackingSearch';
import { Package, MapPin, User, Calendar, Weight, ClipboardList, Share2, CheckCircle2, Circle, Loader2, Camera, FileText, Star } from 'lucide-react';
import { formatDateTime, formatCurrency } from '@crosscart/utils';
import { PARCEL_STATUS_LABELS } from '@crosscart/constants';
import { parcelsApi } from '@crosscart/api-client';
import { toast } from '@crosscart/ui';
import { useState } from 'react';

const statusOrder = [
  'CREATED', 'PICKUP_REQUESTED', 'PICKUP_ASSIGNED', 'PICKED_UP',
  'ARRIVED_HUB', 'SORTED', 'DISPATCHED', 'IN_TRANSIT',
  'ARRIVED_DESTINATION_HUB', 'OUT_FOR_DELIVERY', 'DELIVERED',
  'FAILED_DELIVERY', 'RETURN_REQUESTED', 'RETURNED', 'CANCELLED',
];

const terminalStatuses = ['FAILED_DELIVERY', 'RETURN_REQUESTED', 'RETURNED', 'CANCELLED'];

function getStatusIndex(status: string): number {
  const idx = statusOrder.indexOf(status);
  return idx >= 0 ? idx : -1;
}

function ParcelStatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = {
    DELIVERED: 'bg-green-50 text-green-700',
    CANCELLED: 'bg-warm-100 text-warm-600',
    FAILED_DELIVERY: 'bg-red-50 text-red-700',
    CREATED: 'bg-pn-50 text-pn-700',
    PICKUP_REQUESTED: 'bg-yellow-50 text-yellow-700',
    PICKUP_ASSIGNED: 'bg-orange-50 text-orange-700',
    PICKED_UP: 'bg-muted text-primary',
    ARRIVED_HUB: 'bg-purple-50 text-purple-700',
    SORTED: 'bg-cyan-50 text-cyan-700',
    DISPATCHED: 'bg-teal-50 text-teal-700',
    IN_TRANSIT: 'bg-muted text-primary',
    ARRIVED_DESTINATION_HUB: 'bg-violet-50 text-violet-700',
    OUT_FOR_DELIVERY: 'bg-amber-50 text-amber-700',
    RETURN_REQUESTED: 'bg-pink-50 text-pink-700',
    RETURNED: 'bg-warm-100 text-warm-600',
  };

  return (
    <span className={`inline-flex items-center rounded-full px-3 py-1 text-sm font-medium ${colors[status] || 'bg-warm-100 text-warm-600'}`}>
      {PARCEL_STATUS_LABELS[status as keyof typeof PARCEL_STATUS_LABELS] || status}
    </span>
  );
}

function CustomerReview({ trackingNumber, existingReview }: { trackingNumber: string; existingReview?: any }) {
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(!!existingReview);

  if (existingReview || submitted) {
    return (
      <div className="pn-card p-6">
        <h3 className="text-sm font-semibold text-warm-400 uppercase tracking-wider mb-3">Delivery Review</h3>
        <div className="flex items-center gap-1">
          {[1, 2, 3, 4, 5].map((star) => (
            <Star
              key={star}
              className={`h-5 w-5 ${(existingReview?.rating || rating) >= star ? 'fill-amber-400 text-amber-400' : 'text-warm-200'}`}
            />
          ))}
          <span className="ml-2 text-sm text-warm-600">{existingReview?.rating || rating}/5</span>
        </div>
        {existingReview?.comment || comment ? (
          <p className="mt-3 text-sm text-warm-700">{existingReview?.comment || comment}</p>
        ) : null}
        <p className="mt-2 text-xs text-green-600">Thank you for your review!</p>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rating < 1) {
      toast.error('Please select a rating');
      return;
    }
    try {
      setSubmitting(true);
      await parcelsApi.submitReview(trackingNumber, { rating, comment, customerName: name, customerPhone: phone });
      setSubmitted(true);
      toast.success('Review submitted successfully');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to submit review');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="pn-card p-6">
      <h3 className="text-sm font-semibold text-warm-400 uppercase tracking-wider mb-1">Rate Your Delivery</h3>
      <p className="mb-4 text-xs text-warm-400">Share your experience with the rider/delivery.</p>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <p className="mb-2 text-sm text-warm-700">Rating</p>
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((star) => (
              <button type="button" key={star} onMouseEnter={() => setHover(star)} onMouseLeave={() => setHover(0)} onClick={() => setRating(star)} className="p-0.5">
                <Star className={`h-7 w-7 transition-colors ${(hover || rating) >= star ? 'fill-amber-400 text-amber-400' : 'text-warm-200'}`} />
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name (optional)" className="w-full rounded-lg border border-warm-200 px-3 py-2 text-sm focus:border-pn-500 focus:outline-none focus:ring-1 focus:ring-pn-500" />
          <input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone (optional)" className="w-full rounded-lg border border-warm-200 px-3 py-2 text-sm focus:border-pn-500 focus:outline-none focus:ring-1 focus:ring-pn-500" />
        </div>
        <textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Write your review (optional)" rows={3} className="w-full rounded-lg border border-warm-200 px-3 py-2 text-sm focus:border-pn-500 focus:outline-none focus:ring-1 focus:ring-pn-500" />
        <button type="submit" disabled={submitting || rating < 1} className="inline-flex items-center gap-2 rounded-lg bg-pn-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-pn-700 disabled:opacity-50 disabled:cursor-not-allowed">
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Submit Review
        </button>
      </form>
    </div>
  );
}

export default function TrackingResultPage() {
  const params = useParams();
  const trackingId = params.trackingId as string;
  const isAuthenticated = useAuth((s) => s.isAuthenticated);

  // Signed-in customers get the rich payload (recipient contact + POD) from
  // the authenticated customer endpoint. Visitors fall back to the public
  // payload, which intentionally omits private sender/POD fields.
  const { data: parcel, isLoading, error } = useQuery({
    queryKey: ['tracking', trackingId, isAuthenticated],
    queryFn: () =>
      isAuthenticated
        ? customerApi.trackParcel(trackingId).catch(() => trackingApi.track(trackingId))
        : trackingApi.track(trackingId),
    enabled: !!trackingId,
    refetchInterval: 15000,
  });

  const { data: timeline } = useQuery({
    queryKey: ['tracking-timeline', trackingId],
    queryFn: () => trackingApi.timeline(trackingId),
    enabled: !!trackingId,
  });

  const { data: reviewData } = useQuery({
    queryKey: ['tracking-review', trackingId],
    queryFn: () => parcelsApi.getReview(trackingId).catch(() => ({ review: null })),
    enabled: !!trackingId,
  });

  const currentIdx = getStatusIndex(parcel?.status);

  const handleShare = async () => {
    const url = window.location.href;
    if (navigator.share) {
      await navigator.share({ title: 'Track Parcel', url });
    } else {
      await navigator.clipboard.writeText(url);
      alert('Tracking link copied to clipboard!');
    }
  };

  if (isLoading) {
    return (
      <div className="container-page py-20 flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-pn-600" />
      </div>
    );
  }

  if (error || !parcel) {
    return (
      <div className="container-page py-20">
        <div className="max-w-xl mx-auto text-center">
          <div className="w-20 h-20 rounded-2xl bg-warm-100 flex items-center justify-center mx-auto mb-4">
            <Package className="h-10 w-10 text-warm-300" />
          </div>
          <h1 className="text-2xl font-bold text-warm-900 mb-2">Parcel Not Found</h1>
          <p className="text-warm-400 mb-8">
            No parcel found with tracking number <strong>{trackingId}</strong>. Please check the number and try again.
          </p>
          <TrackingSearch large />
        </div>
      </div>
    );
  }

  return (
    <div className="container-page py-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="pn-card p-6 sm:p-8">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
            <div>
              <p className="text-sm text-warm-400 mb-1">Tracking Number</p>
              <h1 className="text-xl sm:text-2xl font-bold text-warm-900 font-mono">{parcel.trackingNumber}</h1>
            </div>
            <div className="flex items-center gap-3">
              <ParcelStatusBadge status={parcel.status} />
              <button
                onClick={handleShare}
                className="inline-flex items-center gap-1.5 rounded-lg border border-warm-200 px-3 py-1.5 text-sm text-warm-600 hover:bg-warm-50 transition-colors"
              >
                <Share2 className="h-4 w-4" /> Share
              </button>
            </div>
          </div>

          <div className="mt-8">
            <div className="relative">
              {statusOrder.map((status, idx) => {
                const event = timeline?.find((e: any) => e.status === status);
                const isTerminal = terminalStatuses.includes(parcel.status);
                const isReached = isTerminal
                  ? !!event || status === parcel.status
                  : currentIdx >= idx;
                const isCurrent = isTerminal
                  ? status === parcel.status
                  : currentIdx === idx;
                const isLastDelivered = status === 'DELIVERED' && parcel.status === 'DELIVERED';

                return (
                  <div key={status} className="flex gap-4 pb-8 last:pb-0 relative">
                    <div className="flex flex-col items-center">
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center ring-4 ring-white z-10 ${
                        isCurrent ? 'bg-pn-600 text-white' :
                        isReached ? 'bg-green-50 text-green-600' :
                        'bg-warm-100 text-warm-300'
                      }`}>
                        {isReached ? <CheckCircle2 className="h-4 w-4" /> : <Circle className="h-4 w-4" />}
                      </div>
                      {!isLastDelivered && idx < statusOrder.length - 1 && (
                        <div className={`w-0.5 flex-1 mt-1 ${isReached && !isLastDelivered ? 'bg-green-400' : 'bg-warm-200'}`} />
                      )}
                    </div>
                    <div className="flex-1 pt-1">
                      <p className={`text-sm font-medium ${isCurrent ? 'text-pn-700' : isReached ? 'text-warm-900' : 'text-warm-400'}`}>
                        {PARCEL_STATUS_LABELS[status as keyof typeof PARCEL_STATUS_LABELS]}
                      </p>
                      {event && (
                        <div className="mt-1">
                          <p className="text-xs text-warm-400">{formatDateTime(event.createdAt)}</p>
                          {event.location && <p className="text-xs text-warm-400">{event.location}</p>}
                          {event.note && <p className="text-xs text-warm-400 mt-0.5">{event.note}</p>}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {parcel.status === 'DELIVERED' && ((parcel as any).deliveryPhoto || (parcel as any).signature || (parcel as any).deliveryNote) && (
          <div className="pn-card p-6">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-warm-400 uppercase tracking-wider">Delivery Proof</h3>
              {(parcel as any).deliveredAt && <p className="text-xs text-warm-400">Delivered {formatDateTime((parcel as any).deliveredAt)}</p>}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-warm-400">Delivery Photo</p>
                {(parcel as any).deliveryPhoto ? (
                  <a href={(parcel as any).deliveryPhoto} target="_blank" rel="noreferrer">
                    <img src={(parcel as any).deliveryPhoto} alt="Delivery proof photo" className="w-full max-h-80 rounded-xl border border-warm-200 object-cover hover:opacity-95 transition-opacity" />
                  </a>
                ) : (
                  <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-warm-200 bg-warm-50 text-sm text-warm-400">
                    <div className="flex flex-col items-center gap-2"><Camera className="h-5 w-5" />No delivery photo</div>
                  </div>
                )}
              </div>
              <div className="space-y-4">
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-warm-400">Recipient Signature</p>
                  {(parcel as any).signature ? (
                    <div className="rounded-xl border border-warm-200 bg-white p-4">
                      <img src={(parcel as any).signature} alt="Recipient signature" className="h-24" />
                    </div>
                  ) : (
                    <div className="flex h-28 items-center justify-center rounded-xl border border-dashed border-warm-200 bg-warm-50 text-sm text-warm-400">
                      <div className="flex flex-col items-center gap-2"><FileText className="h-5 w-5" />No signature captured</div>
                    </div>
                  )}
                </div>
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-warm-400">Delivery Note</p>
                  <div className="rounded-xl border border-warm-200 bg-warm-50/50 p-3">
                    <p className="text-sm text-warm-700">{(parcel as any).deliveryNote || '—'}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {parcel.status === 'DELIVERED' && <CustomerReview trackingNumber={parcel.trackingNumber} existingReview={reviewData?.review} />}

        <div className="grid sm:grid-cols-2 gap-6">
          <div className="pn-card p-6">
            <h3 className="text-sm font-semibold text-warm-400 uppercase tracking-wider mb-4">Delivery Details</h3>
            <div className="space-y-3">
              <div className="flex items-start gap-3">
                <MapPin className="h-5 w-5 text-warm-300 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm text-warm-400">Delivery Address</p>
                  <p className="text-sm font-medium text-warm-900">
                    {[parcel.recipientAddress, parcel.recipientCity, parcel.recipientDistrict].filter(Boolean).join(', ') || '—'}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Calendar className="h-5 w-5 text-warm-300 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm text-warm-400">Estimated Delivery</p>
                  <p className="text-sm font-medium text-warm-900">
                    {(parcel as any).expectedDelivery || (parcel as any).estimatedDeliveryDate
                      ? formatDateTime((parcel as any).expectedDelivery || (parcel as any).estimatedDeliveryDate)
                      : 'To be determined'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="pn-card p-6">
            <h3 className="text-sm font-semibold text-warm-400 uppercase tracking-wider mb-4">Package Info</h3>
            <div className="space-y-3">
              <div className="flex items-start gap-3">
                <Weight className="h-5 w-5 text-warm-300 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm text-warm-400">Weight</p>
                  <p className="text-sm font-medium text-warm-900">{parcel.weight} kg</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <ClipboardList className="h-5 w-5 text-warm-300 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm text-warm-400">Package Type</p>
                  <p className="text-sm font-medium text-warm-900">{parcel.packageType || 'Standard'}</p>
                </div>
              </div>
              {parcel.codAmount > 0 && (
                <div className="flex items-start gap-3">
                  <p className="text-sm text-warm-400">COD Amount</p>
                  <p className="text-sm font-medium text-warm-900">{formatCurrency(parcel.codAmount)}</p>
                </div>
              )}
            </div>
          </div>

          <div className="pn-card p-6">
            <h3 className="text-sm font-semibold text-warm-400 uppercase tracking-wider mb-4">Receiver</h3>
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <User className="h-5 w-5 text-warm-300 shrink-0" />
                <p className="text-sm font-medium text-warm-900">{parcel.recipientName || '—'}</p>
              </div>
              {(parcel as any).recipientPhone && (
                <p className="text-sm text-warm-400 ml-8">{(parcel as any).recipientPhone}</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
