import Link from 'next/link';
import { getParcelByTrackingId } from '@/lib/tracking';
import { ParcelStatusCard } from '@/components/ParcelStatusCard';
import { TrackingTimeline } from '@/components/TrackingTimeline';
import { TrackingResultInput } from './TrackingResultInput';
import { TrackingJourney, LocationMap } from '@crosscart/ui';
import { formatCurrency, formatDate, formatDateTime } from '@crosscart/utils';
import { Package, ArrowLeft, User, MapPin, Scale, Calendar, Hash, AlertCircle, Banknote, Boxes, Camera, FileText, Truck, Phone, Shield } from 'lucide-react';
import { DeliveryReviewClient } from './DeliveryReviewClient';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ trackingId: string }>;
}

export async function generateMetadata({ params }: Props) {
  const { trackingId } = await params;
  return {
    title: `Tracking ${trackingId} — Cross Cart`,
    description: `Track your shipment ${trackingId} with Cross Cart Bangladesh.`,
  };
}

export default async function TrackingResultPage({ params }: Props) {
  const { trackingId } = await params;
  const { parcel, error } = await getParcelByTrackingId(trackingId);

  if (error || !parcel) {
    return <ParcelNotFound trackingId={trackingId} error={error ?? ''} />;
  }

  const deliveredEvent = parcel.trackingEvents?.find(
    (e) => e.status === 'DELIVERED',
  );

  // The public API returns tracking events newest-first; don't assume array
  // order when picking "current location".
  const latestEvent = [...((parcel.trackingEvents ?? []) as any[])].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  )[0];

  const hasProof = Boolean((parcel as any).deliveryPhoto || (parcel as any).signature || (parcel as any).deliveryNote);

  return (
    <div className="bg-slate-50 py-12 lg:py-16 min-h-[70vh]">
      <div className="container-custom max-w-5xl">
        <Link
          href="/"
          className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-primary-600 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Track another parcel
        </Link>

        <div className="mb-8">
          <p className="eyebrow">Live Tracking</p>
          <h1 className="mt-3 text-3xl sm:text-4xl font-bold text-navy-900 font-display">Tracking Result</h1>
          <p className="mt-2 text-slate-600">
            Showing real-time status for your parcel.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <ParcelStatusCard
              status={parcel.status}
              trackingNumber={parcel.trackingNumber}
              createdAt={parcel.createdAt}
              estimatedDelivery={(parcel as any).expectedDelivery || deliveredEvent?.createdAt}
              currentLocation={latestEvent?.location}
            />

            <TrackingJourney
              currentStatus={parcel.status}
              events={parcel.trackingEvents ?? []}
              title="Full Shipment Journey"
            />

            {(parcel as any).riderLocation ? (
              <LocationMap
                latitude={(parcel as any).riderLocation.latitude}
                longitude={(parcel as any).riderLocation.longitude}
                label="Rider live location"
                description={
                  (parcel as any).riderLocation.updatedAt
                    ? `Updated ${formatDateTime((parcel as any).riderLocation.updatedAt)}`
                    : 'Approximate location'
                }
                height={240}
              />
            ) : null}

            {['OUT_FOR_DELIVERY', 'RIDER_ASSIGNED'].includes(parcel.status) ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
                <p className="text-sm font-semibold text-amber-900">Keep your delivery OTP ready</p>
                <p className="mt-1 text-sm text-amber-800">
                  The rider will ask for the 4-digit code sent to your phone by SMS. Do not share it with anyone else.
                </p>
                <p className="mt-2 text-xs text-amber-700">
                  Need to change how we contact you? Update your{' '}
                  <a className="font-semibold underline" href="https://customer.crosscart.com.bd/dashboard/settings">delivery preferences</a>.
                </p>
              </div>
            ) : null}

            {parcel.status === 'DELIVERED' && hasProof && (
              <div className="card p-6">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-slate-400">Delivery Proof</h3>
                  {(parcel as any).deliveredAt && (
                    <p className="text-xs text-slate-500">Delivered {formatDateTime((parcel as any).deliveredAt)}</p>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Delivery Photo</p>
                    {(parcel as any).deliveryPhoto ? (
                      <a href={(parcel as any).deliveryPhoto} target="_blank" rel="noreferrer">
                        <img
                          src={(parcel as any).deliveryPhoto}
                          alt="Delivery proof photo"
                          className="w-full max-h-80 rounded-xl border border-slate-200 object-cover hover:opacity-95 transition-opacity"
                        />
                      </a>
                    ) : (
                      <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-sm text-slate-400">
                        <div className="flex flex-col items-center gap-2"><Camera className="h-5 w-5" />No delivery photo</div>
                      </div>
                    )}
                  </div>
                  <div className="space-y-4">
                    <div>
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Recipient Signature</p>
                      {(parcel as any).signature ? (
                        <div className="rounded-xl border border-slate-200 bg-white p-4">
                          <img src={(parcel as any).signature} alt="Recipient signature" className="h-24" />
                        </div>
                      ) : (
                        <div className="flex h-28 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-sm text-slate-400">
                          <div className="flex flex-col items-center gap-2"><FileText className="h-5 w-5" />No signature captured</div>
                        </div>
                      )}
                    </div>
                    <div>
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Delivery Note</p>
                      <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3">
                        <p className="text-sm text-slate-700">{(parcel as any).deliveryNote || '—'}</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {parcel.status === 'DELIVERED' && (
              <DeliveryReviewClient trackingNumber={parcel.trackingNumber} existingReview={(parcel as any).review} />
            )}

            <TrackingTimeline events={parcel.trackingEvents ?? []} />
          </div>

          <div className="space-y-6">
            <div className="card p-6">
              <h3 className="mb-4 text-sm font-bold uppercase tracking-wider text-slate-400">
                Parcel Details
              </h3>
              <div className="space-y-3.5">
                <DetailRow icon={Hash} label="Tracking ID" value={parcel.trackingNumber} mono />
                <DetailRow icon={Package} label="Type" value="Parcel" />
                <DetailRow icon={Scale} label="Weight" value={`${parcel.weight} kg`} />
                <DetailRow icon={Calendar} label="Created" value={formatDate(parcel.createdAt)} />
                {parcel.codAmount > 0 && (
                  <DetailRow icon={Banknote} label="COD Amount" value={formatCurrency(parcel.codAmount)} />
                )}
              </div>
            </div>

            {(parcel as any).rider && (
              <div className="card p-6 border-l-4 border-green-500">
                <h3 className="mb-4 text-sm font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                  <Truck className="h-4 w-4 text-green-600" />
                  Assigned Rider
                </h3>
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 text-sm text-navy-900">
                    <User className="h-4 w-4 text-slate-400" />
                    <span className="font-semibold">{(parcel as any).rider.name || '—'}</span>
                    <span title="Verified Rider" className="inline-flex"><Shield className="h-4 w-4 text-green-500" /></span>
                  </div>
                  <div className="flex items-center gap-2 text-sm text-slate-600">
                    <Phone className="h-4 w-4 text-slate-400" />
                    <a href={`tel:${(parcel as any).rider.phone}`} className="hover:text-primary-600 transition-colors">{(parcel as any).rider.phone || '—'}</a>
                  </div>
                </div>
              </div>
            )}

            <div className="card p-6">
              <h3 className="mb-4 text-sm font-bold uppercase tracking-wider text-slate-400">Receiver</h3>
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-sm text-navy-900">
                  <User className="h-4 w-4 text-slate-400" />
                  <span className="font-semibold">{parcel.recipientName || '—'}</span>
                </div>
                {(parcel as any).recipientPhone && (
                  <div className="flex items-center gap-2 text-sm text-slate-600">
                    <Boxes className="h-4 w-4 text-slate-400" />
                    {(parcel as any).recipientPhone}
                  </div>
                )}
                <div className="flex items-start gap-2 text-sm text-slate-600">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  <span>
                    {[parcel.recipientAddress, parcel.recipientCity, parcel.recipientDistrict].filter(Boolean).join(', ') || '—'}
                  </span>
                </div>
              </div>
            </div>

            <div className="card p-6 bg-navy-900 border-navy-900">
              <p className="text-sm font-semibold text-white mb-1">Need help with your delivery?</p>
              <p className="text-xs text-navy-300 mb-4">Our support team is available 7 days a week.</p>
              <Link href="https://crosscart.com.bd/contact" target="_blank" rel="noopener noreferrer" className="btn-primary w-full !py-2.5 !text-sm">
                Contact Support
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function DetailRow({ icon: Icon, label, value, mono }: { icon: React.ElementType; label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <Icon className="h-4 w-4 text-slate-400" />
      <span className="text-xs text-slate-500">{label}:</span>
      <span className={`text-sm text-navy-900 ${mono ? 'font-mono font-semibold' : ''}`}>{value}</span>
    </div>
  );
}

function ParcelNotFound({ trackingId, error }: { trackingId: string; error: string }) {
  return (
    <div className="bg-slate-50 py-16 min-h-[70vh]">
      <div className="container-custom flex flex-col items-center justify-center py-12 text-center">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-red-50 border border-red-100">
          <AlertCircle className="h-8 w-8 text-red-500" />
        </div>
        <h1 className="mb-2 text-2xl font-bold text-navy-900 font-display">Parcel Not Found</h1>
        <p className="mb-2 max-w-md text-slate-600">
          {error || `We couldn't find any parcel with tracking ID "${trackingId}".`}
        </p>
        <p className="mb-8 text-sm text-slate-500">Please check the ID and try again, or contact support.</p>
        <div className="w-full max-w-md">
          <TrackingResultInput defaultValue={trackingId} />
        </div>
        <Link href="https://crosscart.com.bd/contact" target="_blank" rel="noopener noreferrer" className="text-link inline-flex items-center gap-1.5 text-sm mt-8">
          Contact support
        </Link>
      </div>
    </div>
  );
}
