'use client';

import { useParams, useRouter } from 'next/navigation';
import { useParcel, useParcelTimeline, useParcelLabel, useCancelParcel } from '@crosscart/hooks';
import { StatusBadge, Timeline, Skeleton, EmptyState, Modal, toast, DeliveryOptionsCard } from '@crosscart/ui';
import { formatDate, formatDateTime, formatCurrency } from '@crosscart/utils';
import { ArrowLeft, Printer, XCircle, Package, MapPin, Phone, User, Weight, DollarSign, Copy, CheckCircle2, Loader2, Camera, FileText, Calendar, PenTool, Truck, Shield } from 'lucide-react';
import { useEffect, useState } from 'react';
import { parcelsApi } from '@crosscart/api-client';

const PRIORITY_STYLES: Record<string, string> = {
  STANDARD: 'bg-ink-100 text-ink-600',
  EXPRESS: 'bg-amber-50 text-amber-700 border border-amber-200',
  SAME_DAY: 'bg-red-50 text-red-700 border border-red-200',
  SCHEDULED: 'bg-purple-50 text-purple-700 border border-purple-200',
};

/** Public tracking site base URL, overridable per environment. */
const TRACKING_BASE_URL =
  (process.env.NEXT_PUBLIC_TRACKING_URL || 'https://track.crosscart.com.bd').replace(/\/+$/, '');

export default function ParcelDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;
  const [copied, setCopied] = useState(false);
  const [labelHtml, setLabelHtml] = useState('');
  const [showLabel, setShowLabel] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [pod, setPod] = useState<any>(null);

  const { data: parcel, isLoading } = useParcel(id);
  const { data: timeline } = useParcelTimeline(parcel?.trackingNumber);
  const labelMutation = useParcelLabel();
  const cancelMutation = useCancelParcel();

  useEffect(() => {
    if (!id) return;
    if (parcel?.status !== 'DELIVERED') return;
    parcelsApi
      .getPod(id)
      .then((res: any) => setPod(res?.data || res))
      .catch(() => setPod(null));
  }, [id, parcel?.status]);

  const handlePrintLabel = async () => {
    try {
      const res = await labelMutation.mutateAsync(id);
      setLabelHtml(res?.html || '');
      setShowLabel(true);
    } catch (err: any) {
      toast.error('Could not generate label', err?.response?.data?.message);
    }
  };

  const openPrint = () => {
    if (!labelHtml) return;
    const win = window.open('', '_blank');
    if (win) {
      win.document.write(labelHtml);
      win.document.close();
      win.focus();
      win.print();
    }
  };

  const handleCancel = async () => {
    try {
      await cancelMutation.mutateAsync(id);
      toast.success('Parcel cancelled');
      setCancelOpen(false);
      router.refresh();
    } catch (err: any) {
      toast.error('Could not cancel parcel', err?.response?.data?.message);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <Skeleton className="h-48 w-full rounded-2xl" />
            <Skeleton className="h-64 w-full rounded-2xl" />
          </div>
          <Skeleton className="h-96 w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  if (!parcel) {
    return (
      <EmptyState
        title="Parcel not found"
        description="This parcel does not exist or has been removed."
        action={<button onClick={() => router.push('/parcels')} className="mp-btn-primary">Back to Parcels</button>}
      />
    );
  }

  const trackingUrl = `${TRACKING_BASE_URL}/${encodeURIComponent(parcel.trackingNumber)}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(trackingUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Could not copy link');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <button onClick={() => router.push('/parcels')} className="mb-2 inline-flex items-center gap-1.5 text-sm font-medium text-ink-500 transition-colors hover:text-brand-600">
            <ArrowLeft className="h-4 w-4" /> Back to Parcels
          </button>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-ink-900">
              <span className="font-mono">{parcel.trackingNumber}</span>
            </h1>
            <StatusBadge status={parcel.status} />
          </div>
          <p className="mt-1 text-sm text-ink-500">Created {formatDate(parcel.createdAt)}</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={handlePrintLabel} disabled={labelMutation.isPending} className="mp-btn-secondary">
            {labelMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />} Print Label
          </button>
          {parcel.status !== 'CANCELLED' && parcel.status !== 'DELIVERED' && (
            <button onClick={() => setCancelOpen(true)} className="mp-btn-danger"><XCircle className="h-4 w-4" /> Cancel</button>
          )}
        </div>
      </div>

      {parcel.lockerFeeStatus === 'PENDING' && parcel.lockerFeePaymentUrl ? (
        <div className="flex flex-col gap-4 rounded-2xl border border-amber-200 bg-amber-50 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-amber-900">
              Locker fee {formatCurrency(parcel.lockerFeeAmount || 0)} is pending
            </p>
            <p className="mt-1 text-xs text-amber-700">
              {parcel.lockerFeePayer === 'RECEIVER'
                ? 'Share this payment link with the receiver, or let the SMS deliver it.'
                : 'Pay before dropping the parcel at the origin locker.'}
            </p>
          </div>
          <a
            href={parcel.lockerFeePaymentUrl}
            target="_blank"
            rel="noreferrer"
            className="mp-btn-primary shrink-0"
          >
            Open payment link
          </a>
        </div>
      ) : null}

      {parcel.lockerFeeStatus === 'PAID' ? (
        <div className="rounded-2xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">
          Locker fee {formatCurrency(parcel.lockerFeeAmount || 0)} paid.
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="mp-card p-6">
            <div className="mb-5 flex items-center justify-between">
              <h3 className="text-base font-semibold text-ink-900">Delivery Information</h3>
            </div>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              <div className="space-y-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-400">Recipient</p>
                <div className="flex items-start gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                    <User className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-ink-900">{parcel.recipientName}</p>
                    <p className="flex items-center gap-1 text-sm text-ink-500"><Phone className="h-3.5 w-3.5" />{parcel.recipientPhone}</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                    <MapPin className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm text-ink-900">{parcel.recipientAddress}</p>
                    <p className="text-sm text-ink-500">{parcel.recipientCity}, {parcel.recipientDistrict}</p>
                  </div>
                </div>
              </div>
              <div className="space-y-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-400">Package</p>
                <div className="flex items-start gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                    <Package className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="flex items-center gap-1 text-sm font-medium text-ink-900"><Weight className="h-3.5 w-3.5" />{parcel.weight} kg</p>
                    <p className="text-sm text-ink-500">Priority: {parcel.priority}</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                    <DollarSign className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-ink-900">COD: {formatCurrency(parcel.codAmount)}</p>
                    {parcel.deliveryCharge != null && (
                      <p className="text-sm text-ink-500">Charge: {formatCurrency(parcel.deliveryCharge)}</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {parcel.rider && parcel.status !== 'CREATED' && parcel.status !== 'PICKUP_REQUESTED' && (
            <div className="mp-card p-6 border-l-4 border-green-500">
              <h3 className="mb-4 text-base font-semibold text-ink-900 flex items-center gap-2">
                <Truck className="h-5 w-5 text-green-600" />
                Assigned Rider
              </h3>
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-green-50 text-green-600">
                    <User className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium text-ink-900">{parcel.rider.name}</p>
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                        <Shield className="h-3 w-3 mr-1" /> Verified
                      </span>
                    </div>
                    <p className="flex items-center gap-1 text-sm text-ink-500">
                      <Phone className="h-3.5 w-3.5" />
                      <a href={`tel:${parcel.rider.phone}`} className="hover:text-brand-600 transition-colors">{parcel.rider.phone}</a>
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="mp-card p-6">
            <h3 className="text-base font-semibold text-ink-900">Tracking Timeline</h3>
            <div className="mt-5">
              {timeline?.length ? (
                <Timeline
                  items={timeline.map((event: any, i: number) => ({
                    status: i === 0 ? 'current' as const : 'completed' as const,
                    label: event.status.replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase()),
                    description: event.location || event.note,
                    date: formatDateTime(event.createdAt),
                  }))}
                />
              ) : (
                <p className="text-sm text-ink-500">No tracking events yet.</p>
              )}
            </div>
          </div>

          <DeliveryOptionsCard
            parcelId={id}
            description="Redirect this parcel to a pickup shop on the recipient's behalf, or update their hand-over instructions. Cut-off and district rules apply."
          />

          {parcel.status === 'DELIVERED' && (
            <div className="mp-card p-6">
              <div className="mb-5 flex items-center justify-between">
                <h3 className="text-base font-semibold text-ink-900">Delivery Proof (POD)</h3>
                {pod?.deliveredAt && (
                  <div className="flex items-center gap-1.5 text-sm text-ink-500">
                    <Calendar className="h-4 w-4" />
                    Delivered {formatDateTime(pod.deliveredAt)}
                  </div>
                )}
              </div>
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-400">Delivery Photo</p>
                  {pod?.deliveryPhoto ? (
                    <a href={pod.deliveryPhoto} target="_blank" rel="noreferrer">
                      <img
                        src={pod.deliveryPhoto}
                        alt="Delivery proof photo"
                        className="w-full max-h-80 rounded-xl border border-ink-200 object-cover hover:opacity-95 transition-opacity"
                      />
                    </a>
                  ) : parcel.deliveryPhoto ? (
                    <a href={parcel.deliveryPhoto} target="_blank" rel="noreferrer">
                      <img
                        src={parcel.deliveryPhoto}
                        alt="Delivery proof photo"
                        className="w-full max-h-80 rounded-xl border border-ink-200 object-cover hover:opacity-95 transition-opacity"
                      />
                    </a>
                  ) : (
                    <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-ink-200 bg-ink-50 text-sm text-ink-400">
                      <div className="flex flex-col items-center gap-2">
                        <Camera className="h-5 w-5" />
                        No delivery photo
                      </div>
                    </div>
                  )}
                </div>
                <div className="space-y-4">
                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-400">Recipient Signature</p>
                    {pod?.signature ? (
                      <div className="rounded-xl border border-ink-200 bg-white p-4">
                        <img src={pod.signature} alt="Recipient signature" className="h-24" />
                      </div>
                    ) : parcel.signature ? (
                      <div className="rounded-xl border border-ink-200 bg-white p-4">
                        <img src={parcel.signature} alt="Recipient signature" className="h-24" />
                      </div>
                    ) : (
                      <div className="flex h-28 items-center justify-center rounded-xl border border-dashed border-ink-200 bg-ink-50 text-sm text-ink-400">
                        <div className="flex flex-col items-center gap-2">
                          <PenTool className="h-5 w-5" />
                          No signature captured
                        </div>
                      </div>
                    )}
                  </div>
                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-400">Delivery Note</p>
                    <div className="rounded-xl border border-ink-200 bg-ink-50/40 p-3">
                      <div className="flex items-start gap-2">
                        <FileText className="mt-0.5 h-4 w-4 text-ink-400" />
                        <p className="text-sm text-ink-700">{pod?.deliveryNote || parcel.deliveryNote || '—'}</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="mp-card p-6">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-ink-400">Summary</h3>
            <div className="mt-4 space-y-3.5">
              <div className="flex justify-between text-sm">
                <span className="text-ink-500">Status</span>
                <StatusBadge status={parcel.status} />
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-ink-500">Priority</span>
                <span className={`mp-badge ${PRIORITY_STYLES[parcel.priority] || 'bg-ink-100 text-ink-600'}`}>{parcel.priority}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-ink-500">Weight</span>
                <span className="font-medium text-ink-900">{parcel.weight} kg</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-ink-500">COD Amount</span>
                <span className="font-medium text-ink-900">{formatCurrency(parcel.codAmount)}</span>
              </div>
              {parcel.deliveryCharge != null && (
                <div className="flex justify-between text-sm">
                  <span className="text-ink-500">Delivery Charge</span>
                  <span className="font-medium text-ink-900">{formatCurrency(parcel.deliveryCharge)}</span>
                </div>
              )}
            </div>
          </div>

          <div className="mp-card p-6">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-ink-400">Tracking Link</h3>
            <p className="mt-3 text-xs text-ink-500">Share this link with your customer to track the parcel:</p>
            <div className="mt-3 flex items-center gap-2">
              <input
                readOnly
                value={trackingUrl}
                className="flex-1 rounded-lg border border-ink-200 bg-ink-50 px-2.5 py-2 font-mono text-xs text-ink-600 focus:outline-none"
                onClick={(e) => (e.target as HTMLInputElement).select()}
              />
              <button onClick={handleCopy} className="mp-icon-btn">
                {copied ? <CheckCircle2 className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>
      </div>

      <Modal
        open={showLabel}
        onClose={() => setShowLabel(false)}
        size="lg"
        title="Print Shipping Label"
        description="Thermal label ready for printing (4x8cm)."
        footer={
          <div className="flex justify-end gap-3">
            <button onClick={() => setShowLabel(false)} className="mp-btn-secondary">Close</button>
            <button onClick={openPrint} className="mp-btn-primary"><Printer className="h-4 w-4" /> Print</button>
          </div>
        }
      >
        {labelHtml ? (
          <div className="max-h-[60vh] overflow-auto rounded-xl border border-ink-200 bg-white p-3">
            <iframe title="Shipping Label" srcDoc={labelHtml} className="h-[520px] w-full" />
          </div>
        ) : (
          <p className="py-8 text-center text-sm text-ink-500">No label generated.</p>
        )}
      </Modal>

      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="Cancel Parcel"
        description="Cancel this parcel before it is handed over to a rider."
        footer={
          <div className="flex justify-end gap-3">
            <button onClick={() => setCancelOpen(false)} className="mp-btn-secondary">Keep Parcel</button>
            <button onClick={handleCancel} disabled={cancelMutation.isPending} className="mp-btn-danger">
              {cancelMutation.isPending ? 'Cancelling...' : 'Cancel Parcel'}
            </button>
          </div>
        }
      >
        <p className="text-sm text-ink-600">
          Are you sure you want to cancel parcel <span className="font-mono font-medium text-ink-900">{parcel.trackingNumber}</span>?
          This action cannot be undone.
        </p>
      </Modal>
    </div>
  );
}
