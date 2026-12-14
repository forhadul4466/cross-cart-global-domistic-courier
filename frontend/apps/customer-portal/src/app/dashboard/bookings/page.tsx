'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { bookingsApi, walletApi, hubsApi } from '@/lib/api';
import { Loader2, CheckCircle2, Package, Warehouse, ArrowLeft, Clock, AlertCircle } from 'lucide-react';
import { formatCurrency } from '@crosscart/utils';

const LOCKER_SIZES = [
  { value: 'SMALL', label: 'Small (up to 5kg)' },
  { value: 'MEDIUM', label: 'Medium (up to 20kg)' },
  { value: 'LARGE', label: 'Large (up to 50kg)' },
];

const SLOT_TIMES = ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00'];

const today = () => new Date().toISOString().slice(0, 10);

export default function BookHubPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [form, setForm] = useState({
    hubId: '',
    lockerSize: 'MEDIUM',
    parcelCount: '1',
    slotDate: today(),
    slotTime: '10:00',
    notes: '',
  });
  const [payWithWallet, setPayWithWallet] = useState(true);
  const [success, setSuccess] = useState(false);

  // Available hubs for the dropdown
  const { data: hubsRes } = useQuery({
    queryKey: ['available-hubs'],
    queryFn: () => hubsApi.list({ limit: 100 }),
  });
  const hubs = Array.isArray(hubsRes?.data) ? hubsRes.data : [];

  // Customer wallet balance (needed for WALLET payment validation)
  const { data: walletRes } = useQuery({
    queryKey: ['customer-wallet'],
    queryFn: () => walletApi.getWallet(),
  });
  const wallet = walletRes?.data ?? walletRes;
  const balance = Number(wallet?.balance ?? 0);

  // Live price preview
  const parcelCountNum = parseInt(form.parcelCount) || 1;

  const { data: quote, isFetching: quoteLoading } = useQuery({
    queryKey: ['hub-booking-quote', form.hubId, form.lockerSize, parcelCountNum],
    queryFn: () => bookingsApi.quote({ hubId: form.hubId, lockerSize: form.lockerSize, parcelCount: parcelCountNum }),
    enabled: !!form.hubId,
  });

  const mutation = useMutation({
    mutationFn: (data: any) => bookingsApi.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-hub-bookings'] });
      qc.invalidateQueries({ queryKey: ['customer-wallet'] });
      setSuccess(true);
      setTimeout(() => router.push('/dashboard/bookings'), 2000);
    },
  });

  const insufficient = payWithWallet && quote && balance < (quote.totalCharge ?? 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (insufficient) return;
    mutation.mutate({
      hubId: form.hubId,
      slotDate: form.slotDate,
      slotTime: form.slotTime,
      lockerSize: form.lockerSize,
      parcelCount: parcelCountNum,
      paymentMethod: payWithWallet ? 'WALLET' : 'CASH',
      notes: form.notes || undefined,
    });
  };

  if (success) {
    return (
      <div className="text-center py-20 max-w-xl mx-auto">
        <div className="w-16 h-16 rounded-2xl bg-green-50 flex items-center justify-center mx-auto mb-4">
          <CheckCircle2 className="h-8 w-8 text-green-600" />
        </div>
        <h2 className="text-2xl font-bold text-warm-900 mb-2 tracking-tight">Booking Confirmed!</h2>
        <p className="text-warm-400">{payWithWallet ? `Paid ${formatCurrency(quote?.totalCharge ?? 0)} from your wallet.` : 'Pay at the hub when you drop off.'} Redirecting...</p>
      </div>
    );
  }

  const update = (field: string, value: string) => setForm((f) => ({ ...f, [field]: value }));

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <button onClick={() => router.push('/dashboard')} className="mb-2 inline-flex items-center gap-1.5 text-sm font-medium text-ink-500 transition-colors hover:text-brand-600">
          <ArrowLeft className="h-4 w-4" /> Back to Dashboard
        </button>
        <h1 className="text-2xl font-bold text-warm-900 tracking-tight">Book Hub Drop-off</h1>
        <p className="text-sm text-warm-400 mt-1">Reserve a drop-off slot (and optionally a locker) at a Cross Cart hub</p>
      </div>

      <form onSubmit={handleSubmit} className="pn-card p-6 sm:p-8 space-y-6">
        {mutation.error && (
          <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-sm text-red-700">
            {(mutation.error as any)?.message || 'Failed to create booking'}
          </div>
        )}

        <fieldset>
          <legend className="text-sm font-semibold text-warm-900 mb-4">Slot & Locker</legend>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="pn-label">Hub Location</label>
              <select value={form.hubId} onChange={(e) => update('hubId', e.target.value)} required className="pn-input">
                <option value="">Select a hub</option>
                {(hubs ?? []).map((hub: any) => (
                  <option key={hub.id ?? hub._id} value={hub.id ?? hub._id}>
                    {hub.name} — {hub.city || hub.address || ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="pn-label">Locker Size</label>
              <select value={form.lockerSize} onChange={(e) => update('lockerSize', e.target.value)} required className="pn-input">
                {LOCKER_SIZES.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="pn-label">Number of Parcels</label>
              <input type="number" value={form.parcelCount} onChange={(e) => update('parcelCount', e.target.value)} required min="1" max="50" className="pn-input" />
            </div>
            <div>
              <label className="pn-label">Drop-off Date</label>
              <input type="date" value={form.slotDate} onChange={(e) => update('slotDate', e.target.value)} required min={today()} className="pn-input" />
            </div>
            <div>
              <label className="pn-label">Drop-off Time</label>
              <select value={form.slotTime} onChange={(e) => update('slotTime', e.target.value)} required className="pn-input">
                {SLOT_TIMES.map((t) => (
                  <option key={t} value={t}><Clock className="h-3.5 w-3.5 inline mr-1.5 -mt-0.5" />{t}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="pn-label">Notes (optional)</label>
              <textarea value={form.notes} onChange={(e) => update('notes', e.target.value)} rows={2} maxLength={500} className="pn-input" />
            </div>
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-semibold text-warm-900 mb-4">Price</legend>
          <div className="rounded-xl border border-warm-200 bg-warm-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-warm-400 mb-2">Estimated Price</p>
            {quote ? (
              <div className="space-y-1 text-sm">
                <div className="flex justify-between"><span className="text-warm-600"><Warehouse className="h-4 w-4 mr-1 inline" /> Locker fee ({form.lockerSize})</span><span className="font-medium text-warm-900">{formatCurrency(quote.basePrice ?? 0)}</span></div>
                <div className="flex justify-between"><span className="text-warm-600">Booking fee</span><span className="font-medium text-warm-900">{formatCurrency(quote.bookingFee ?? 0)}</span></div>
                <div className="flex justify-between"><span className="text-warm-600">VAT</span><span className="font-medium text-warm-900">{formatCurrency(quote.vatAmount ?? 0)}</span></div>
                <div className="flex justify-between border-t border-warm-200 pt-1.5 mt-1.5">
                  <span className="font-semibold text-warm-900">Total</span>
                  <span className="font-bold">{formatCurrency(quote.totalCharge ?? 0)}</span>
                </div>
                {quoteLoading && <p className="text-xs text-warm-400 pt-1">Updating...</p>}
              </div>
            ) : (
              <p className="text-xs text-warm-400">Select a hub and locker size to see the price.</p>
            )}
          </div>

          <div className="mt-4">
            <p className="pn-label">Payment Method</p>
            <div className="grid sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPayWithWallet(true)}
                className={`p-3 rounded-xl border text-sm font-medium text-left transition-colors ${
                  payWithWallet ? 'border-pn-600 bg-pn-50 text-pn-700' : 'border-warm-200 text-warm-600 hover:bg-warm-50'
                }`}
              >
                <Package className="h-4 w-4 inline mr-1.5 -mt-0.5" /> Pay with Wallet
                <span className="block text-xs font-normal text-warm-400">Balance: {formatCurrency(balance)}</span>
              </button>
              <button
                type="button"
                onClick={() => setPayWithWallet(false)}
                className={`p-3 rounded-xl border text-sm font-medium text-left transition-colors ${
                  !payWithWallet ? 'border-pn-600 bg-pn-50 text-pn-700' : 'border-warm-200 text-warm-600 hover:bg-warm-50'
                }`}
              >
                Pay at Hub (Cash)
                <span className="block text-xs font-normal text-warm-400">Pay on drop-off</span>
              </button>
            </div>
            {insufficient && (
              <p className="text-xs text-red-500 mt-2 flex items-center gap-1">
                <AlertCircle className="h-3.5 w-3.5" /> Insufficient wallet balance ({formatCurrency(balance)}). <span className="underline font-medium"><Link href="/dashboard/wallet">Add money</Link></span>.
              </p>
            )}
          </div>
        </fieldset>

        <button type="submit" disabled={mutation.isPending || !!insufficient} className="pn-btn-primary w-full">
          {mutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {mutation.isPending ? 'Booking...' : payWithWallet ? `Book & Pay ${quote ? formatCurrency(quote.totalCharge) : ''}` : 'Book Drop-off Slot'}
        </button>
      </form>

      {/* My bookings */}
      <MyBookingsSection />
    </div>
  );
}

function MyBookingsSection() {
  const { data, isLoading } = useQuery({
    queryKey: ['my-hub-bookings'],
    queryFn: () => bookingsApi.listMine({ limit: 10 }),
  });
  const list = Array.isArray(data?.data) ? data.data : [];
  const qc = useQueryClient();
  const cancel = useMutation({
    mutationFn: (id: string) => bookingsApi.cancel(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['my-hub-bookings'] }),
  });

  return (
    <div className="pn-card p-6">
      <h2 className="text-base font-semibold text-warm-900 mb-3">My Bookings</h2>
      {isLoading ? (
        <p className="text-sm text-warm-400 flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Loading...</p>
      ) : list.length === 0 ? (
        <p className="text-sm text-warm-400">No bookings yet.</p>
      ) : (
        <div className="space-y-2">
          {list.map((b: any) => (
            <div key={b.id ?? b._id} className="flex items-center justify-between gap-3 rounded-xl border border-warm-200 p-3 text-sm">
              <div>
                <p className="font-medium text-warm-900">{b.bookingNumber} — {b.hubName ?? b.hubId}</p>
                <p className="text-xs text-warm-400">{(b.slotDate ?? '').replace(' ', '')} at {b.slotTime} · {b.parcelCount} parcel(s) · {b.lockerSize}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-semibold text-warm-900">{formatCurrency(b.totalCharge ?? 0)}</p>
                <p className={`text-xs font-medium ${
                  b.status === 'CONFIRMED' ? 'text-green-600' : b.status === 'CANCELLED' ? 'text-red-500' : b.status === 'COMPLETED' ? 'text-primary' : 'text-amber-500'
                }`}>{b.status}</p>
                {(b.status === 'PENDING' || b.status === 'CONFIRMED') && (
                  <button onClick={() => cancel.mutate(b.id ?? b._id)} className="text-xs text-red-500 underline mt-0.5" disabled={cancel.isPending}>Cancel</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
