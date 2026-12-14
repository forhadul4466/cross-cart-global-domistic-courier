'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { customerApi } from '@/lib/api';
import { lockerBookingsApi } from '@crosscart/api-client';
import { Package, MapPin, User, Weight, Calendar, ClipboardList, ArrowLeft, Loader2, Pencil, Printer, Save, X, Info, Ban, CalendarClock, Undo2, LockKeyhole } from 'lucide-react';
import Link from 'next/link';
import { formatCurrency, formatDateTime } from '@crosscart/utils';
import { RecipientAddressInput } from '@crosscart/ui';
import type { RecipientAddressSelection } from '@crosscart/ui';
import { DeliveryOptionsCard } from '@crosscart/ui';
import { PARCEL_STATUS_LABELS, PARCEL_STATUS_COLORS } from '@crosscart/constants';

export default function ParcelDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<any>(null);
  const [recipientSelection, setRecipientSelection] = useState<RecipientAddressSelection | null>(null);

  const { data: parcel, isLoading } = useQuery({
    queryKey: ['customer-parcel', id],
    queryFn: () => customerApi.getParcel(id),
    enabled: !!id,
  });

  const { data: lockerBookings } = useQuery({
    queryKey: ['customer-parcel-lockers', id],
    queryFn: () => lockerBookingsApi.list({ parcelId: id }),
    enabled: !!id,
  });

  const updateMutation = useMutation({
    mutationFn: (data: any) => customerApi.updateParcel(id, data),
    onSuccess: () => {
      setEditing(false);
      queryClient.invalidateQueries({ queryKey: ['customer-parcel', id] });
    },
  });

  const labelMutation = useMutation({
    mutationFn: () => customerApi.generateLabel(id),
    onSuccess: (label: any) => {
      if (!label?.html) return;
      const win = window.open('', '_blank');
      if (!win) return;
      win.document.write(label.html);
      win.document.close();
      win.focus();
      setTimeout(() => win.print(), 400);
    },
  });

  // --- Parcel actions (all backend-verified on the server side too) ---
  const [showCancel, setShowCancel] = useState(false);
  const [showReschedule, setShowReschedule] = useState(false);
  const [showReturn, setShowReturn] = useState(false);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleReason, setRescheduleReason] = useState('');
  const [returnReason, setReturnReason] = useState('');

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['customer-parcel', id] });
    queryClient.invalidateQueries({ queryKey: ['customer-parcels'] });
  };

  const cancelMutation = useMutation({
    mutationFn: () => customerApi.cancelParcel(id),
    onSuccess: () => { setShowCancel(false); invalidate(); },
  });

  const rescheduleMutation = useMutation({
    mutationFn: () => customerApi.requestReschedule({ parcelId: id, newDate: rescheduleDate, reason: rescheduleReason || undefined }),
    onSuccess: () => { setShowReschedule(false); setRescheduleDate(''); setRescheduleReason(''); invalidate(); },
  });

  const returnMutation = useMutation({
    mutationFn: () => customerApi.requestReturn({ parcelId: id, reason: returnReason }),
    onSuccess: () => { setShowReturn(false); setReturnReason(''); invalidate(); },
  });

  const startEdit = () => {
    setForm({
      recipientName: parcel.recipientName || '',
      recipientPhone: parcel.recipientPhone || '',
      recipientAddress: parcel.recipientAddress || '',
      recipientCity: parcel.recipientCity || '',
      recipientDistrict: parcel.recipientDistrict || '',
      recipientDivision: parcel.recipientDivision || '',
      weight: parcel.weight ?? '',
      contents: parcel.contents || '',
      deliveryNote: parcel.deliveryNote || '',
    });
    setRecipientSelection(null);
    setEditing(true);
  };

  const update = (field: string, value: any) => setForm((f: any) => ({ ...f, [field]: value }));

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateMutation.mutate({ ...form, weight: parseFloat(form.weight) || undefined });
  };

  if (isLoading) {
    return <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-pn-600" /></div>;
  }

  if (!parcel) {
    return (
      <div className="text-center py-20">
        <div className="w-16 h-16 rounded-2xl bg-warm-100 flex items-center justify-center mx-auto mb-4">
          <Package className="h-8 w-8 text-warm-300" />
        </div>
        <p className="text-warm-400">Parcel not found.</p>
        <Link href="/dashboard/parcels" className="mt-3 text-sm text-pn-600 hover:text-pn-700 font-medium inline-flex items-center gap-1">
          <ArrowLeft className="h-4 w-4" /> Back to Parcels
        </Link>
      </div>
    );
  }

  const editable = ['CREATED', 'PICKUP_REQUESTED', 'PICKUP_ASSIGNED', 'PICKED_UP'].includes(parcel.status);
  const cancellable = ['CREATED', 'PICKUP_REQUESTED', 'PICKUP_ASSIGNED'].includes(parcel.status);
  const reschedulable = !['DELIVERED', 'RETURNED', 'CANCELLED', 'RETURN_REQUESTED'].includes(parcel.status);
  const returnable = ['DELIVERED', 'FAILED_DELIVERY'].includes(parcel.status);

  return (
    <div className="max-w-4xl space-y-6">
      <Link href="/dashboard/parcels" className="inline-flex items-center gap-1 text-sm text-warm-400 hover:text-warm-600">
        <ArrowLeft className="h-4 w-4" /> Back to Parcels
      </Link>

      <div className="pn-card p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-pn-50 flex items-center justify-center shrink-0">
              <Package className="h-6 w-6 text-pn-600" />
            </div>
            <div>
              <p className="text-xs text-warm-400 uppercase tracking-wider">Tracking Number</p>
              <p className="text-xl font-bold font-mono text-warm-900">{parcel.trackingNumber}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`pn-badge px-3 py-1 text-sm ${PARCEL_STATUS_COLORS[parcel.status as keyof typeof PARCEL_STATUS_COLORS] || 'bg-warm-100 text-warm-600'}`}>
              {PARCEL_STATUS_LABELS[parcel.status as keyof typeof PARCEL_STATUS_LABELS] || parcel.status}
            </span>
            <button
              onClick={startEdit}
              disabled={!editable || labelMutation.isPending}
              title={editable ? 'Edit parcel' : 'Parcel can no longer be edited after reaching the hub'}
              className="pn-btn-secondary"
            >
              <Pencil className="h-4 w-4" /> Edit
            </button>
            <button
              onClick={() => labelMutation.mutate()}
              disabled={labelMutation.isPending}
              className="pn-btn-primary"
            >
              {labelMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
              Print Label
            </button>
          </div>
        </div>
        {!editable && (
          <div className="mt-4 flex items-start gap-2 rounded-xl bg-warm-50 border border-warm-200 p-3 text-sm text-warm-500">
            <Info className="h-4 w-4 shrink-0 mt-0.5 text-warm-400" />
            This parcel has reached the hub, so delivery details can no longer be changed. Please contact support if you need to update it.
          </div>
        )}
        {labelMutation.error && (
          <p className="mt-3 text-sm text-red-600">{(labelMutation.error as any).message || 'Failed to generate label'}</p>
        )}
      </div>

      {Array.isArray(lockerBookings?.data) && lockerBookings.data.length > 0 ? (
        <div className="pn-card p-5">
          <div className="mb-4 flex items-center gap-2">
            <LockKeyhole className="h-5 w-5 text-pn-600" />
            <div>
              <h3 className="font-semibold tracking-pn text-warm-900">Locker Booking</h3>
              <p className="text-xs text-warm-400">Origin drop and destination pickup</p>
            </div>
          </div>
          {parcel.lockerFeeStatus === 'PENDING' && parcel.lockerFeePaymentId ? (
            <div className="mb-4 flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-semibold text-amber-900">
                  Locker fee {formatCurrency(parcel.lockerFeeAmount || 0)} is pending
                </p>
                <p className="mt-0.5 text-xs text-amber-700">
                  {parcel.lockerFeePayer === 'RECEIVER' ? 'The receiver pays from the payment link.' : 'Pay before dropping the parcel at the origin locker.'}
                </p>
              </div>
              <Link href={`/locker-pay/${parcel.lockerFeePaymentId}`} className="pn-btn-primary justify-center shrink-0">
                Open payment link
              </Link>
            </div>
          ) : null}
          {parcel.lockerFeeStatus === 'PAID' ? (
            <div className="mb-4 rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800">
              Locker fee {formatCurrency(parcel.lockerFeeAmount || 0)} paid.
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            {lockerBookings.data.map((booking: any) => (
              <div key={booking.id} className="rounded-xl border border-warm-200 p-4 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-warm-900">
                    {booking.direction === 'ORIGIN_DROP' ? 'Origin drop' : 'Destination pickup'}
                  </span>
                  <span className="pn-badge bg-warm-100 text-warm-600">{booking.status}</span>
                </div>
                <p className="mt-2 flex items-start gap-1.5 text-warm-600">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    {booking.locker?.name || 'Locker'}
                    {booking.compartmentCode ? ` · Compartment ${booking.compartmentCode}` : ''}
                  </span>
                </p>
                <p className="mt-1 text-xs text-warm-400">
                  {booking.locker?.address || booking.locker?.city || ''}
                </p>
                <p className="mt-2 text-xs text-warm-500">
                  Fee {formatCurrency(booking.feeAmount || 0)} · {booking.payer === 'RECEIVER' ? 'Receiver pays' : 'Sender pays'}
                </p>
                {booking.holdExpiresAt ? (
                  <p className="mt-1 text-xs text-warm-400">Hold until {formatDateTime(booking.holdExpiresAt)}</p>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <DeliveryOptionsCard
        parcelId={id}
        description="Tell us how you want this parcel handed over. You can also redirect it to a pickup shop in your district."
        onUpdated={() => queryClient.invalidateQueries({ queryKey: ['customer-parcel', id] })}
      />

      {(cancellable || reschedulable || returnable) && (
        <div className="pn-card p-4 flex flex-wrap items-center gap-2">
          {cancellable && (
            <button onClick={() => setShowCancel(true)} className="pn-btn-secondary !text-red-600">
              <Ban className="h-4 w-4" /> Cancel Parcel
            </button>
          )}
          {reschedulable && (
            <button onClick={() => setShowReschedule(true)} className="pn-btn-secondary">
              <CalendarClock className="h-4 w-4" /> Reschedule Delivery
            </button>
          )}
          {returnable && (
            <button onClick={() => setShowReturn(true)} className="pn-btn-secondary">
              <Undo2 className="h-4 w-4" /> Request Return
            </button>
          )}
        </div>
      )}

      {showCancel && (
        <div className="pn-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-warm-900 tracking-pn">Cancel this parcel?</h3>
            <button type="button" onClick={() => setShowCancel(false)} className="pn-icon-btn">
              <X className="h-5 w-5" />
            </button>
          </div>
          <p className="text-sm text-warm-500">
            The parcel will stop moving immediately and the rider will no longer pick it up.
            If you paid from your wallet, the charge is refunded automatically.
          </p>
          {cancelMutation.error && (
            <p className="text-sm text-red-600">{(cancelMutation.error as any).message || 'Failed to cancel parcel'}</p>
          )}
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setShowCancel(false)} className="pn-btn-secondary">Keep Parcel</button>
            <button
              type="button"
              onClick={() => cancelMutation.mutate()}
              disabled={cancelMutation.isPending}
              className="pn-btn-primary !bg-red-600 hover:!bg-red-700"
            >
              {cancelMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ban className="h-4 w-4" />}
              Cancel Parcel
            </button>
          </div>
        </div>
      )}

      {showReschedule && (
        <div className="pn-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-warm-900 tracking-pn">Reschedule Delivery</h3>
            <button type="button" onClick={() => setShowReschedule(false)} className="pn-icon-btn">
              <X className="h-5 w-5" />
            </button>
          </div>
          {rescheduleMutation.error && (
            <p className="text-sm text-red-600">{(rescheduleMutation.error as any).message || 'Failed to request reschedule'}</p>
          )}
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="pn-label">New delivery date <span className="text-red-500">*</span></label>
              <input
                type="date"
                value={rescheduleDate}
                min={new Date().toISOString().slice(0, 10)}
                onChange={(e) => setRescheduleDate(e.target.value)}
                required
                className="pn-input"
              />
            </div>
            <div>
              <label className="pn-label">Reason (optional)</label>
              <input
                type="text"
                value={rescheduleReason}
                onChange={(e) => setRescheduleReason(e.target.value)}
                placeholder="e.g. recipient will be away"
                className="pn-input"
              />
            </div>
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setShowReschedule(false)} className="pn-btn-secondary">Close</button>
            <button
              type="button"
              onClick={() => {
                if (!rescheduleDate) return;
                rescheduleMutation.mutate();
              }}
              disabled={rescheduleMutation.isPending || !rescheduleDate}
              className="pn-btn-primary"
            >
              {rescheduleMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarClock className="h-4 w-4" />}
              Request Reschedule
            </button>
          </div>
        </div>
      )}

      {showReturn && (
        <div className="pn-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-warm-900 tracking-pn">Request Return</h3>
            <button type="button" onClick={() => setShowReturn(false)} className="pn-icon-btn">
              <X className="h-5 w-5" />
            </button>
          </div>
          <p className="text-sm text-warm-500">
            The parcel will be picked up from the recipient and sent back to you.
            {` A return charge may apply as per company policy.`}
          </p>
          {returnMutation.error && (
            <p className="text-sm text-red-600">{(returnMutation.error as any).message || 'Failed to request return'}</p>
          )}
          <div>
            <label className="pn-label">Why do you want to return it? <span className="text-red-500">*</span></label>
            <textarea
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
              rows={3}
              required
              placeholder="e.g. customer refused the product"
              className="pn-input"
            />
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setShowReturn(false)} className="pn-btn-secondary">Close</button>
            <button
              type="button"
              onClick={() => {
                if (!returnReason.trim()) return;
                returnMutation.mutate();
              }}
              disabled={returnMutation.isPending || !returnReason.trim()}
              className="pn-btn-primary"
            >
              {returnMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Undo2 className="h-4 w-4" />}
              Submit Return Request
            </button>
          </div>
        </div>
      )}

      {editing && form && (
        <form onSubmit={handleSave} className="pn-card p-6 space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-warm-900 tracking-pn">Edit Parcel</h3>
            <button type="button" onClick={() => setEditing(false)} className="pn-icon-btn">
              <X className="h-5 w-5" />
            </button>
          </div>

          {updateMutation.error && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-sm text-red-700">
              {(updateMutation.error as any).message || 'Failed to update parcel'}
            </div>
          )}

          <fieldset>
            <legend className="text-sm font-semibold text-warm-900 mb-4 tracking-pn">Recipient Information</legend>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="pn-label">Full Name</label>
                <input type="text" value={form.recipientName} onChange={(e) => update('recipientName', e.target.value)} required className="pn-input" />
              </div>
              <div>
                <label className="pn-label">Phone</label>
                <input type="tel" value={form.recipientPhone} onChange={(e) => update('recipientPhone', e.target.value)} required className="pn-input" />
              </div>
              <div className="sm:col-span-2">
                <RecipientAddressInput
                  label="Recipient Address"
                  required
                  value={form.recipientAddress || ''}
                  onValueChange={(value) => update('recipientAddress', value)}
                  selection={recipientSelection}
                  onSelectionChange={(selection) => {
                    setRecipientSelection(selection);
                    if (!selection) return;
                    setForm((f: any) => ({
                      ...f,
                      recipientDivision: selection.divisionName ?? f.recipientDivision,
                      recipientDistrict: selection.districtName ?? f.recipientDistrict,
                      recipientCity: selection.thanaName ?? selection.upazilaName ?? selection.areaName ?? f.recipientCity,
                    }));
                  }}
                  helperText="Type the full address in Bangla or English. We will detect the delivery city, thana, area and postal code."
                />
              </div>
              <div>
                <label className="pn-label">District</label>
                <input type="text" value={form.recipientDistrict} onChange={(e) => update('recipientDistrict', e.target.value)} required className="pn-input" />
              </div>
              <div>
                <label className="pn-label">City / Area</label>
                <input type="text" value={form.recipientCity} onChange={(e) => update('recipientCity', e.target.value)} className="pn-input" />
              </div>
            </div>
          </fieldset>

          <fieldset>
            <legend className="text-sm font-semibold text-warm-900 mb-4 tracking-pn">Package Details</legend>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="pn-label">Weight (kg)</label>
                <input type="number" value={form.weight} onChange={(e) => update('weight', e.target.value)} min="0.1" step="0.1" className="pn-input" />
              </div>
              <div>
                <label className="pn-label">Contents</label>
                <input type="text" value={form.contents} onChange={(e) => update('contents', e.target.value)} className="pn-input" />
              </div>
              <div className="sm:col-span-2">
                <label className="pn-label">Delivery Note</label>
                <textarea value={form.deliveryNote} onChange={(e) => update('deliveryNote', e.target.value)} rows={2} className="pn-input" />
              </div>
            </div>
          </fieldset>

          <div className="flex items-center gap-3">
            <button type="submit" disabled={updateMutation.isPending} className="pn-btn-primary">
              {updateMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
            </button>
            <button type="button" onClick={() => setEditing(false)} className="pn-btn-secondary">
              Cancel
            </button>
          </div>
        </form>
      )}

      {parcel.trackingEvents?.length > 0 && (
        <div className="pn-card p-6">
          <h3 className="font-semibold text-warm-900 mb-4 tracking-pn">Tracking Timeline</h3>
          <div className="space-y-4">
            {parcel.trackingEvents.map((event: any) => (
              <div key={event.id} className="flex gap-3">
                <div className="w-2 h-2 rounded-full bg-pn-500 mt-2 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-warm-900">
                    {PARCEL_STATUS_LABELS[event.status as keyof typeof PARCEL_STATUS_LABELS] || event.status}
                  </p>
                  <p className="text-xs text-warm-400">{formatDateTime(event.createdAt)}</p>
                  {event.location && <p className="text-xs text-warm-400">{event.location}</p>}
                  {event.note && <p className="text-xs text-warm-400">{event.note}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid sm:grid-cols-2 gap-4">
        <div className="pn-card p-5">
          <h4 className="text-xs font-semibold text-warm-400 uppercase tracking-wider mb-3">Delivery Details</h4>
          <div className="space-y-2 text-sm">
            <div className="flex items-start gap-2">
              <MapPin className="h-4 w-4 text-warm-300 mt-0.5 shrink-0" />
              <span className="text-warm-700">{parcel.recipientAddress}, {parcel.recipientCity}</span>
            </div>
            <div className="flex items-start gap-2">
              <Calendar className="h-4 w-4 text-warm-300 mt-0.5 shrink-0" />
              <span className="text-warm-700">{parcel.deliveredAt ? `Delivered ${formatDateTime(parcel.deliveredAt)}` : 'Pending'}</span>
            </div>
          </div>
        </div>

        <div className="pn-card p-5">
          <h4 className="text-xs font-semibold text-warm-400 uppercase tracking-wider mb-3">Package Info</h4>
          <div className="space-y-2 text-sm">
            <div className="flex items-center gap-2">
              <Weight className="h-4 w-4 text-warm-300 shrink-0" />
              <span className="text-warm-700">{parcel.weight} kg</span>
            </div>
            <div className="flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-warm-300 shrink-0" />
              <span className="text-warm-700">{parcel.packageType || 'Standard'}</span>
            </div>
            {parcel.codAmount > 0 && (
              <p className="text-warm-700">COD: {formatCurrency(parcel.codAmount)}</p>
            )}
          </div>
        </div>

        <div className="pn-card p-5">
          <h4 className="text-xs font-semibold text-warm-400 uppercase tracking-wider mb-3">Sender</h4>
          <div className="space-y-1 text-sm">
            <div className="flex items-center gap-2">
              <User className="h-4 w-4 text-warm-300 shrink-0" />
              <span className="font-medium text-warm-900">{parcel.senderName}</span>
            </div>
            <p className="text-warm-400 ml-6">{parcel.senderPhone}</p>
          </div>
        </div>

        <div className="pn-card p-5">
          <h4 className="text-xs font-semibold text-warm-400 uppercase tracking-wider mb-3">Receiver</h4>
          <div className="space-y-1 text-sm">
            <div className="flex items-center gap-2">
              <User className="h-4 w-4 text-warm-300 shrink-0" />
              <span className="font-medium text-warm-900">{parcel.recipientName}</span>
            </div>
            <p className="text-warm-400 ml-6">{parcel.recipientPhone}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
