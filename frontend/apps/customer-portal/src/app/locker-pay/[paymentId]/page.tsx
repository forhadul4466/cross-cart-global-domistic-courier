'use client';

import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, Loader2, LockKeyhole, ShieldCheck } from 'lucide-react';
import { lockerPaymentsApi } from '@/lib/api';
import { formatCurrency } from '@crosscart/utils';
import type { PaymentProofInput } from '@crosscart/types';
import { PaymentInstructionsCard, PaymentProofForm } from '@/components/ManualPayment';

export default function LockerPaymentPage() {
  const params = useParams();
  const id = params.paymentId as string;
  const queryClient = useQueryClient();

  const { data: payment, isLoading, error } = useQuery({
    queryKey: ['locker-payment', id],
    queryFn: () => lockerPaymentsApi.get(id),
    enabled: !!id,
    retry: false,
  });

  const proofMutation = useMutation({
    mutationFn: (body: PaymentProofInput) => lockerPaymentsApi.submitProof(id, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['locker-payment', id] });
    },
  });

  if (isLoading) {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="h-8 w-8 animate-spin text-pn-600" />
      </div>
    );
  }

  if (error || !payment) {
    return (
      <div className="container-page py-20 max-w-xl text-center">
        <div className="w-16 h-16 rounded-2xl bg-warm-100 flex items-center justify-center mx-auto mb-4">
          <LockKeyhole className="h-8 w-8 text-warm-400" />
        </div>
        <h1 className="text-2xl font-bold text-warm-900 tracking-tight">Payment link not found</h1>
        <p className="mt-2 text-sm text-warm-500">
          This link is invalid or has expired. Ask the sender to share a fresh locker payment link.
        </p>
        <Link href="/track" className="pn-btn-secondary mt-6 inline-flex">
          <ArrowLeft className="h-4 w-4" /> Track a parcel
        </Link>
      </div>
    );
  }

  const paid = payment.status === 'COMPLETED';
  const cancelled = ['CANCELLED', 'RETURNED'].includes(String(payment.parcelStatus));
  const awaiting = payment.status === 'AWAITING_VERIFICATION';
  const rejected = payment.status === 'REJECTED';
  const instructions = payment.gateway?.instructions;

  return (
    <div className="container-page py-12 max-w-2xl">
      <Link href="/dashboard" className="inline-flex items-center gap-1 text-sm text-warm-400 hover:text-warm-600">
        <ArrowLeft className="h-4 w-4" /> Back to dashboard
      </Link>

      <div className="pn-card p-6 sm:p-8 mt-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${paid ? 'bg-green-50' : 'bg-pn-50'}`}>
              {paid
                ? <CheckCircle2 className="h-6 w-6 text-green-600" />
                : <LockKeyhole className="h-6 w-6 text-pn-600" />}
            </div>
            <div>
              <p className="text-xs text-warm-400 uppercase tracking-wider">Locker fee</p>
              <h1 className="text-xl font-bold text-warm-900 tracking-tight">
                {paid ? 'Payment complete' : awaiting ? 'Awaiting verification' : rejected ? 'Payment rejected' : 'Payment due'}
              </h1>
            </div>
          </div>
          <span className={`pn-badge px-3 py-1 text-sm ${
            paid ? 'bg-green-100 text-green-700' : rejected ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'
          }`}>
            {paid ? 'PAID' : String(payment.status).replace(/_/g, ' ')}
          </span>
        </div>

        <p className="mt-6 text-3xl font-bold text-warm-900">{formatCurrency(payment.amount)}</p>
        <p className="text-sm text-warm-500">
          Parcel <span className="font-mono font-semibold">{payment.trackingNumber}</span>
          {payment.recipientName ? ` · ${payment.recipientName}` : ''}
        </p>
        <p className="mt-1 text-xs text-warm-400">
          {payment.payer === 'RECEIVER' ? 'Receiver pays' : 'Sender pays'} · {String(payment.method || 'Manual transfer').replace('_', ' ')}
        </p>

        {payment.bookings?.length ? (
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {payment.bookings.map((booking: any, index: number) => (
              <div key={`${booking.direction}-${index}`} className="rounded-xl border border-warm-200 p-4 text-sm">
                <p className="font-semibold text-warm-900">
                  {booking.direction === 'ORIGIN_DROP' ? 'Origin drop' : 'Destination pickup'}
                </p>
                <p className="mt-1 text-warm-600">
                  {booking.locker?.name || 'Locker'}
                  {booking.compartmentCode ? ` · ${booking.compartmentCode}` : ''}
                </p>
                <p className="mt-1 text-xs text-warm-400">{booking.locker?.address || booking.locker?.city || ''}</p>
              </div>
            ))}
          </div>
        ) : null}

        {paid ? (
          <div className="mt-6 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">
            <p className="flex items-center gap-2 font-semibold"><ShieldCheck className="h-4 w-4" /> Locker fee cleared</p>
            <p className="mt-1">The locker can now be opened when the parcel arrives and the pickup PIN is entered.</p>
          </div>
        ) : cancelled ? (
          <div className="mt-6 rounded-xl border border-warm-200 bg-warm-50 p-4 text-sm text-warm-600">
            This parcel was cancelled or returned. No further payment is required.
          </div>
        ) : rejected ? (
          <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <p className="font-semibold">This payment was rejected</p>
            <p className="mt-1">{payment.rejectionReason || 'Ask the sender for a new payment link or contact support.'}</p>
          </div>
        ) : (
          <div className="mt-6 space-y-5">
            {awaiting ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                <p className="font-semibold">Awaiting verification</p>
                <p className="mt-1">We received your transaction ID. The locker fee is cleared once our team verifies the transfer.</p>
              </div>
            ) : null}

            {instructions ? (
              <>
                <PaymentInstructionsCard instructions={instructions} amount={payment.amount} />
                <div className="rounded-xl border border-warm-200 p-4">
                  <p className="mb-4 text-sm font-semibold text-warm-900">
                    {awaiting ? 'Update the transaction ID' : 'Submit the transaction ID'}
                  </p>
                  <PaymentProofForm
                    key={payment.proof?.submittedAt ?? 'new'}
                    payment={payment}
                    submitting={proofMutation.isPending}
                    error={proofMutation.error?.message}
                    onSubmit={(body) => proofMutation.mutate(body)}
                  />
                </div>
              </>
            ) : (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                Payment instructions are not available yet. Contact support before paying.
              </div>
            )}
          </div>
        )}

        <p className="mt-6 break-all text-xs text-warm-400">
          Payment reference: <span className="font-mono">{payment.paymentNumber}</span>
        </p>
      </div>
    </div>
  );
}
