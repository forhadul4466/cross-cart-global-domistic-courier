'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { customerApi, ratesApi, walletApi } from '@/lib/api';
import { Send, Loader2, CheckCircle2, MapPin, Wallet } from 'lucide-react';
import Link from 'next/link';
import { PACKAGE_TYPES, DELIVERY_PRIORITIES } from '@crosscart/constants';
import { LocationMap, LockerPicker, RecipientAddressInput, ReceiverHistoryCard } from '@crosscart/ui';
import type { AvailableLocker, RecipientAddressSelection } from '@crosscart/ui';
import { formatCurrency } from '@crosscart/utils';

export default function SendParcelPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    recipientName: '', recipientPhone: '', recipientAddress: '',
    recipientCity: '', recipientDistrict: '', recipientDivision: '', weight: '',
    packageType: 'DOCUMENT', priority: 'STANDARD', codAmount: '0',
  });
  const [payWithWallet, setPayWithWallet] = useState(false);
  const [recipientSelection, setRecipientSelection] = useState<RecipientAddressSelection | null>(null);
  const [receiverConfirmed, setReceiverConfirmed] = useState(false);
  const [success, setSuccess] = useState(false);
  const [created, setCreated] = useState<any>(null);
  const [lockerMode, setLockerMode] = useState<'NONE' | 'ORIGIN_ONLY' | 'DESTINATION_ONLY' | 'BOTH'>('NONE');
  const [originLocker, setOriginLocker] = useState<AvailableLocker | null>(null);
  const [destinationLocker, setDestinationLocker] = useState<AvailableLocker | null>(null);
  const [lockerSize, setLockerSize] = useState<'SMALL' | 'MEDIUM' | 'LARGE' | 'XLARGE'>('MEDIUM');
  const [lockerFeePayer, setLockerFeePayer] = useState<'SENDER' | 'RECEIVER'>('SENDER');
  const [lockerError, setLockerError] = useState('');
  const lockerFeeTotal = (originLocker?.lockerFee || 0) + (destinationLocker?.lockerFee || 0);
  const needsOriginLocker = lockerMode === 'ORIGIN_ONLY' || lockerMode === 'BOTH';
  const needsDestinationLocker = lockerMode === 'DESTINATION_ONLY' || lockerMode === 'BOTH';

  // Sender details always come from the customer's saved address.
  const { data: addresses = [], isLoading: addressesLoading } = useQuery({
    queryKey: ['customer-addresses'],
    queryFn: () => customerApi.getAddresses(),
  });
  const senderAddress = addresses.find((a: any) => a.isDefault) || addresses[0];

  const { data: wallet } = useQuery({
    queryKey: ['customer-wallet'],
    queryFn: () => walletApi.getWallet(),
  });

  // Live price preview as the customer types. The public quote endpoint
  // resolves the district to its delivery zone server-side.
  const weightNum = parseFloat(form.weight) || 0;
  const { data: quote } = useQuery({
    queryKey: ['customer-quote', form.recipientDistrict, weightNum, form.codAmount, form.priority],
    queryFn: () => ratesApi.quote({
      district: form.recipientDistrict || undefined,
      weight: weightNum,
      codAmount: parseFloat(form.codAmount) || 0,
      serviceType: form.priority === 'SCHEDULED' ? 'STANDARD' : form.priority,
    }),
    enabled: weightNum > 0,
  });

  const mutation = useMutation({
    mutationFn: (data: any) => customerApi.createParcel(data),
    onSuccess: (result) => {
      setCreated(result);
      setSuccess(true);
      if (!result?.lockerPayment || result.lockerPayment.status !== 'PENDING') {
        setTimeout(() => router.push(`/dashboard/parcels/${result.id}`), 1600);
      }
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!senderAddress) return;
    if (!receiverConfirmed) {
      setLockerError('Review the receiver history and confirm the receiver’s identity before booking.');
      return;
    }
    if (needsOriginLocker && !originLocker) {
      setLockerError('Select an origin locker or choose normal pickup.');
      return;
    }
    if (needsDestinationLocker && !destinationLocker) {
      setLockerError('Select a destination locker or choose normal delivery.');
      return;
    }
    setLockerError('');
    mutation.mutate({
      ...form,
      ...(lockerMode !== 'NONE'
        ? {
            originLockerId: needsOriginLocker ? originLocker?.id : undefined,
            destinationLockerId: needsDestinationLocker ? destinationLocker?.id : undefined,
            lockerSize,
            lockerFeePayer,
          }
        : {}),
      senderName: senderAddress.fullName,
      senderPhone: senderAddress.phone,
      senderAddress: [senderAddress.address, senderAddress.city, senderAddress.district].filter(Boolean).join(', '),
      recipientAreaId: recipientSelection?.areaId,
      recipientThanaId: recipientSelection?.thanaId,
      recipientUpazilaId: recipientSelection?.upazilaId,
      recipientDistrictId: recipientSelection?.districtId,
      recipientDivisionId: recipientSelection?.divisionId,
      recipientZoneId: recipientSelection?.zoneId || undefined,
      recipientThana: recipientSelection?.thanaName,
      recipientArea: recipientSelection?.areaName,
      recipientPostalCode: recipientSelection?.postalCode,
      recipientLatitude: recipientSelection?.latitude ?? undefined,
      recipientLongitude: recipientSelection?.longitude ?? undefined,
      receiverConfirmed,
      weight: parseFloat(form.weight),
      codAmount: parseFloat(form.codAmount),
      paymentMethod: payWithWallet ? 'WALLET' : 'COD',
      deliveryChargePaymentMethod: payWithWallet ? 'WALLET' : 'CASH',
    });
  };

  if (success) {
    const pendingPayment = created?.lockerPayment?.status === 'PENDING' ? created.lockerPayment : null;
    return (
      <div className="text-center py-20 max-w-xl mx-auto">
        <div className="w-16 h-16 rounded-2xl bg-green-50 flex items-center justify-center mx-auto mb-4">
          <CheckCircle2 className="h-8 w-8 text-green-600" />
        </div>
        <h2 className="text-2xl font-bold text-warm-900 mb-2 tracking-tight">Parcel Created!</h2>
        {pendingPayment ? (
          <>
            <p className="text-warm-500">
              A locker fee of <span className="font-semibold text-warm-800">{formatCurrency(pendingPayment.amount)}</span> is pending.
            </p>
            <p className="mt-1 text-sm text-warm-400">
              {pendingPayment.payer === 'RECEIVER'
                ? 'The payment link has been sent to the receiver by SMS.'
                : 'Pay the link below to release your locker booking.'}
            </p>
            <div className="mt-6 flex flex-col sm:flex-row justify-center gap-3">
              <a href={pendingPayment.paymentUrl} className="pn-btn-primary justify-center">
                Pay locker fee
              </a>
              <button type="button" onClick={() => router.push(`/dashboard/parcels/${created.id}`)} className="pn-btn-secondary justify-center">
                View parcel
              </button>
            </div>
            <p className="mt-4 text-xs text-warm-400 break-all">{pendingPayment.paymentUrl}</p>
          </>
        ) : (
          <p className="text-warm-400">Redirecting to parcel details...</p>
        )}
      </div>
    );
  }

  const update = (field: string, value: string) => setForm((f) => ({ ...f, [field]: value }));

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-warm-900 tracking-tight">Send a Parcel</h1>
        <p className="text-sm text-warm-400 mt-1">Fill in the details to create a new shipment.</p>
      </div>

      <form onSubmit={handleSubmit} className="pn-card p-6 sm:p-8 space-y-6">
        {mutation.error && (
          <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-sm text-red-700">
            {(mutation.error as any).message || 'Failed to create parcel'}
          </div>
        )}

        {!addressesLoading && !senderAddress && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-sm text-amber-800">
            Add a delivery address first — it is used as your sender / pickup address.{' '}
            <Link href="/dashboard/addresses" className="font-semibold underline">Add address</Link>
          </div>
        )}

        {senderAddress && (
          <fieldset>
            <legend className="text-sm font-semibold text-warm-900 mb-4 tracking-pn">Sender (You)</legend>
            <div className="rounded-xl border border-warm-200 bg-warm-50 p-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-pn-50 flex items-center justify-center shrink-0">
                  <MapPin className="h-4 w-4 text-pn-600" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-warm-900">
                    {senderAddress.fullName} · {senderAddress.phone}
                  </p>
                  <p className="text-sm text-warm-600 mt-0.5">
                    {[senderAddress.address, senderAddress.city, senderAddress.district].filter(Boolean).join(', ')}
                  </p>
                  {senderAddress.label && <p className="text-xs text-warm-400 mt-1">{senderAddress.label}</p>}
                </div>
                <Link href="/dashboard/addresses" className="ml-auto text-xs font-medium text-pn-600 hover:underline shrink-0">
                  Change
                </Link>
              </div>
              <LocationMap
                latitude={senderAddress.latitude}
                longitude={senderAddress.longitude}
                height={150}
                className="mt-3"
              />
            </div>
          </fieldset>
        )}

        <fieldset>
          <legend className="text-sm font-semibold text-warm-900 mb-4 tracking-pn">Recipient Information</legend>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="pn-label">Full Name</label>
              <input type="text" value={form.recipientName} onChange={(e) => update('recipientName', e.target.value)} required className="pn-input" />
            </div>
            <div>
              <label className="pn-label">Phone</label>
              <input
                type="tel"
                value={form.recipientPhone}
                onChange={(e) => {
                  update('recipientPhone', e.target.value);
                  setReceiverConfirmed(false);
                }}
                required
                placeholder="01XXXXXXXXX"
                className="pn-input"
              />
            </div>
            <div className="sm:col-span-2">
              <ReceiverHistoryCard
                phone={form.recipientPhone}
                name={form.recipientName}
                confirmed={receiverConfirmed}
                onConfirmedChange={setReceiverConfirmed}
              />
            </div>
            <div className="sm:col-span-2">
              <RecipientAddressInput
                label="Recipient Address"
                required
                value={form.recipientAddress}
                onValueChange={(value) => update('recipientAddress', value)}
                selection={recipientSelection}
                onSelectionChange={(selection) => {
                  setRecipientSelection(selection);
                  if (!selection) return;
                  setForm((f) => ({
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
              <input type="text" value={form.recipientDistrict} onChange={(e) => update('recipientDistrict', e.target.value)} placeholder="District" required className="pn-input" />
            </div>
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-semibold text-warm-900 mb-4 tracking-pn">Package Details</legend>
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="pn-label">Weight (kg)</label>
              <input type="number" value={form.weight} onChange={(e) => update('weight', e.target.value)} required min="0.1" step="0.1" className="pn-input" />
            </div>
            <div>
              <label className="pn-label">Package Type</label>
              <select value={form.packageType} onChange={(e) => update('packageType', e.target.value)} className="pn-input">
                {PACKAGE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
            <div>
              <label className="pn-label">Priority</label>
              <select value={form.priority} onChange={(e) => update('priority', e.target.value)} className="pn-input">
                {DELIVERY_PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
              </select>
            </div>
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-semibold text-warm-900 mb-4 tracking-pn">Locker Booking (optional)</legend>
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="pn-label">Locker option</label>
              <select
                value={lockerMode}
                onChange={(e) => {
                  const next = e.target.value as typeof lockerMode;
                  setLockerMode(next);
                  if (!next.includes('ORIGIN')) setOriginLocker(null);
                  if (!next.includes('DESTINATION')) setDestinationLocker(null);
                }}
                className="pn-input"
              >
                <option value="NONE">Normal pickup / delivery</option>
                <option value="ORIGIN_ONLY">Sender drops at origin locker</option>
                <option value="DESTINATION_ONLY">Recipient collects from locker</option>
                <option value="BOTH">Both origin and destination lockers</option>
              </select>
            </div>
            <div>
              <label className="pn-label">Compartment size</label>
              <select value={lockerSize} onChange={(e) => setLockerSize(e.target.value as typeof lockerSize)} className="pn-input" disabled={lockerMode === 'NONE'}>
                <option value="SMALL">Small</option>
                <option value="MEDIUM">Medium</option>
                <option value="LARGE">Large</option>
                <option value="XLARGE">Extra large</option>
              </select>
            </div>
            <div>
              <label className="pn-label">Locker fee payer</label>
              <select value={lockerFeePayer} onChange={(e) => setLockerFeePayer(e.target.value as typeof lockerFeePayer)} className="pn-input" disabled={lockerMode === 'NONE'}>
                <option value="SENDER">Sender pays</option>
                <option value="RECEIVER">Receiver pays</option>
              </select>
            </div>
          </div>

          {lockerMode !== 'NONE' ? (
            <div className="mt-4 grid sm:grid-cols-2 gap-4">
              {needsOriginLocker ? (
                <LockerPicker
                  label="Origin locker (you drop the parcel)"
                  value={originLocker?.id || ''}
                  onChange={setOriginLocker}
                  district={senderAddress?.district || form.recipientDistrict}
                  city={senderAddress?.city}
                  size={lockerSize}
                  required
                  hint="Only lockers with a free matching compartment are shown."
                />
              ) : null}
              {needsDestinationLocker ? (
                <LockerPicker
                  label="Destination locker (recipient pickup)"
                  value={destinationLocker?.id || ''}
                  onChange={setDestinationLocker}
                  district={form.recipientDistrict}
                  city={form.recipientCity}
                  areaId={recipientSelection?.areaId}
                  size={lockerSize}
                  required
                  hint="The recipient receives a pickup PIN by SMS."
                />
              ) : null}
            </div>
          ) : null}

          {lockerMode !== 'NONE' ? (
            <div className="mt-4 rounded-xl border border-warm-200 bg-warm-50 p-4 text-sm">
              <div className="flex justify-between">
                <span className="text-warm-600">Locker fee</span>
                <span className="font-bold text-pn-700">{formatCurrency(lockerFeeTotal)}</span>
              </div>
              <p className="mt-1 text-xs text-warm-400">
                {lockerFeePayer === 'RECEIVER' ? 'The receiver pays from the payment link.' : 'The sender pays at booking.'} Origin holds the compartment 3 days; destination holds it 7 days in transit, then the recipient has 3 days to collect.
              </p>
            </div>
          ) : null}
          {lockerError ? <p className="mt-2 text-xs text-red-600">{lockerError}</p> : null}
        </fieldset>

        <fieldset>
          <legend className="text-sm font-semibold text-warm-900 mb-4 tracking-pn">Payment</legend>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="pn-label">COD Amount (৳)</label>
              <input type="number" value={form.codAmount} onChange={(e) => update('codAmount', e.target.value)} min="0" className="pn-input" />
              <p className="text-xs text-warm-400 mt-1.5">
                COD is auto-debited from the recipient&apos;s wallet when they have an account; otherwise the rider collects cash. Set to 0 if not applicable.
              </p>
            </div>
            <div className="rounded-xl border border-warm-200 bg-warm-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-warm-400 mb-2">Estimated Price</p>
              {quote ? (() => {
                const charges = (quote as any).charges ?? quote;
                return (
                  <div className="space-y-1 text-sm">
                    <div className="flex justify-between"><span className="text-warm-600">Delivery</span><span className="font-medium text-warm-900">{formatCurrency(charges.deliveryCharge ?? 0)}</span></div>
                    <div className="flex justify-between"><span className="text-warm-600">COD fee</span><span className="font-medium text-warm-900">{formatCurrency(charges.codFee ?? 0)}</span></div>
                    <div className="flex justify-between"><span className="text-warm-600">VAT</span><span className="font-medium text-warm-900">{formatCurrency(charges.vatAmount ?? 0)}</span></div>
                    <div className="flex justify-between border-t border-warm-200 pt-1.5 mt-1.5">
                      <span className="font-semibold text-warm-900">Total</span>
                      <span className="font-bold text-pn-700">{formatCurrency(charges.totalCharge ?? 0)}</span>
                    </div>
                  </div>
                );
              })() : (
                <p className="text-xs text-warm-400">Enter weight to see the price.</p>
              )}
            </div>
          </div>

          <div className="mt-4">
            <p className="pn-label">Payment Method</p>
            <div className="grid sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPayWithWallet(false)}
                className={`flex items-center gap-2 p-3 rounded-xl border text-sm font-medium transition-colors ${
                  !payWithWallet ? 'border-pn-600 bg-pn-50 text-pn-700' : 'border-warm-200 text-warm-600 hover:bg-warm-50'
                }`}
              >
                <Send className="h-4 w-4" /> Cash to pickup rider
              </button>
              <button
                type="button"
                onClick={() => setPayWithWallet(true)}
                className={`flex items-start gap-2 p-3 rounded-xl border text-sm font-medium transition-colors ${
                  payWithWallet ? 'border-pn-600 bg-pn-50 text-pn-700' : 'border-warm-200 text-warm-600 hover:bg-warm-50'
                }`}
              >
                <Wallet className="h-4 w-4 mt-0.5 shrink-0" />
                <span>
                  Pay with Wallet
                  <span className="block text-xs font-normal text-warm-400">
                    Balance: {formatCurrency(wallet?.balance ?? 0)}
                  </span>
                </span>
              </button>
            </div>
            {payWithWallet && quote && (wallet?.balance ?? 0) < (((quote as any).charges ?? quote).totalCharge ?? 0) && (
              <p className="text-xs text-red-500 mt-2">
                Insufficient wallet balance. <Link href="/dashboard/wallet" className="underline font-medium">Add money</Link>.
              </p>
            )}
          </div>
        </fieldset>

        <button type="submit" disabled={mutation.isPending || !senderAddress} className="pn-btn-primary w-full">
          {mutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          {mutation.isPending ? 'Creating...' : 'Create Parcel'}
        </button>
      </form>
    </div>
  );
}
