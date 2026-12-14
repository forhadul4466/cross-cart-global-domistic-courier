'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { walletApi, customerApi, paymentsApi } from '@/lib/api';
import { formatCurrency, formatDate } from '@crosscart/utils';
import type { InitiatePaymentResponse, PaymentProofInput } from '@crosscart/types';
import { PaymentInstructionsCard, PaymentProofForm } from '@/components/ManualPayment';
import {
  Wallet, Plus, ArrowUpRight, ArrowDownRight, Gift, Loader2, X,
  Smartphone, Landmark, Package, CheckCircle2,
} from 'lucide-react';

const txnLabels: Record<string, string> = {
  TOPUP: 'Top-up',
  PAYMENT_DEDUCT: 'Payment',
  REFUND: 'Refund',
  BONUS: 'Bonus',
  ADMIN_ADJUST: 'Adjustment',
  ADMIN_DEDUCT: 'Deduction',
};

const txnColors: Record<string, string> = {
  TOPUP: 'bg-green-50 text-green-600',
  PAYMENT_DEDUCT: 'bg-amber-50 text-amber-600',
  REFUND: 'bg-muted text-primary',
  BONUS: 'bg-purple-50 text-purple-600',
  ADMIN_ADJUST: 'bg-warm-100 text-warm-600',
  ADMIN_DEDUCT: 'bg-red-50 text-red-600',
};

const methods = [
  { value: 'BKASH', label: 'bKash', icon: Smartphone },
  { value: 'NAGAD', label: 'Nagad', icon: Smartphone },
  { value: 'BANK', label: 'Bank', icon: Landmark },
];

export default function WalletPage() {
  const queryClient = useQueryClient();
  const [showTopUp, setShowTopUp] = useState(false);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('BKASH');
  const [topUp, setTopUp] = useState<InitiatePaymentResponse | null>(null);
  const [topUpSubmitted, setTopUpSubmitted] = useState(false);
  const [topUpError, setTopUpError] = useState('');
  const [payParcelId, setPayParcelId] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const { data: wallet, isLoading } = useQuery({
    queryKey: ['customer-wallet'],
    queryFn: () => walletApi.getWallet(),
  });

  const { data: txns } = useQuery({
    queryKey: ['customer-wallet-transactions', page],
    queryFn: () => walletApi.getTransactions({ page, limit: 10 }),
  });

  // Unpaid parcels (totalCharge > 0 and not already wallet-paid) for "Pay from wallet".
  // Fetch a larger page so customers with more parcels still see all unpaid ones.
  const { data: parcels } = useQuery({
    queryKey: ['customer-parcels-for-wallet'],
    queryFn: () => customerApi.getParcels({ limit: 100 }),
  });
  const unpaidParcels = (parcels || []).filter(
    (p: any) => p.totalCharge > 0 && p.paymentMethod !== 'WALLET' && p.paymentStatus !== 'PAID',
  );

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['customer-wallet'] });
    queryClient.invalidateQueries({ queryKey: ['customer-wallet-transactions'] });
    queryClient.invalidateQueries({ queryKey: ['customer-parcels-for-wallet'] });
  };

  // Manual flow: the payer sends money outside the system and submits the
  // transaction ID. Finance verifies it before the wallet is credited.
  const startTopUpMutation = useMutation({
    mutationFn: (data: { amount: number; method: string }) => walletApi.topUp(data),
    onSuccess: (res) => {
      setTopUp(res);
      setTopUpError('');
    },
    onError: (e: any) => setTopUpError(e.message || 'Top-up could not be started. Please try again.'),
  });

  const proofMutation = useMutation({
    mutationFn: (body: PaymentProofInput) => {
      if (!topUp) throw new Error('No top-up in progress.');
      return paymentsApi.submitProof(topUp.payment.id, body);
    },
    onSuccess: () => {
      setTopUpSubmitted(true);
      setTopUpError('');
    },
    onError: (e: any) => setTopUpError(e.message || 'Could not submit the transaction ID.'),
  });

  const closeTopUp = () => {
    setShowTopUp(false);
    setAmount('');
    setTopUp(null);
    setTopUpSubmitted(false);
    setTopUpError('');
  };

  const startTopUp = () => {
    const value = Number(amount);
    if (!value || value < 10 || value > 100000) {
      setTopUpError('Enter an amount between ৳10 and ৳100,000.');
      return;
    }
    setTopUpError('');
    startTopUpMutation.mutate({ amount: value, method });
  };

  const payMutation = useMutation({
    mutationFn: (parcelId: string) => walletApi.payParcel(parcelId),
    onSuccess: () => {
      setPayParcelId(null);
      invalidate();
    },
    onError: (e: any) => alert(e.message || 'Payment failed'),
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-pn-600" />
      </div>
    );
  }

  const stats = [
    { label: 'Available Balance', value: formatCurrency(wallet?.balance ?? 0), icon: Wallet, color: 'bg-pn-50 text-pn-600' },
    { label: 'Bonus Balance', value: formatCurrency(wallet?.bonusBalance ?? 0), icon: Gift, color: 'bg-purple-50 text-purple-600' },
    { label: 'Total Top-up', value: formatCurrency(wallet?.totalTopUp ?? 0), icon: ArrowDownRight, color: 'bg-green-50 text-green-600' },
    { label: 'Total Spent', value: formatCurrency(wallet?.totalSpent ?? 0), icon: ArrowUpRight, color: 'bg-amber-50 text-amber-600' },
  ];

  const txnList = txns?.data ?? [];
  const meta = txns?.meta;

  return (
    <div className="space-y-8 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-warm-900 tracking-tight">Wallet</h1>
          <p className="text-sm text-warm-400 mt-1">Top up your wallet and pay for parcels instantly.</p>
        </div>
        <button onClick={() => setShowTopUp(true)} className="pn-btn-primary">
          <Plus className="h-4 w-4" /> Add Money
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((s) => (
          <div key={s.label} className="pn-card p-5 pn-card-hover">
            <div className={`w-10 h-10 rounded-xl ${s.color} flex items-center justify-center mb-3`}>
              <s.icon className="h-5 w-5" />
            </div>
            <p className="pn-stat-value">{s.value}</p>
            <p className="text-sm text-warm-400 tracking-pn">{s.label}</p>
          </div>
        ))}
      </div>

      {unpaidParcels.length > 0 && (
        <div className="pn-card p-6">
          <h2 className="text-lg font-semibold text-warm-900 mb-4 tracking-pn">Pay from Wallet</h2>
          <div className="overflow-x-auto">
            <table className="pn-table">
              <thead>
                <tr className="border-b border-warm-200">
                  <th>Tracking #</th>
                  <th>Recipient</th>
                  <th>Amount</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {unpaidParcels.map((p: any) => (
                  <tr key={p.id} className="border-b border-warm-100 last:border-0 hover:bg-warm-50 transition-colors">
                    <td className="font-mono font-medium text-warm-900">{p.trackingNumber}</td>
                    <td className="text-warm-700">{p.recipientName}</td>
                    <td className="font-medium text-warm-900">{formatCurrency(p.totalCharge)}</td>
                    <td className="text-right">
                      <button
                        onClick={() => setPayParcelId(p.id)}
                        disabled={payMutation.isPending}
                        className="pn-btn-primary !py-1.5 !px-3 text-xs"
                      >
                        {payParcelId === p.id && payMutation.isPending ? 'Paying…' : 'Pay Now'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="pn-card p-6">
        <h2 className="text-lg font-semibold text-warm-900 mb-4 tracking-pn">Transaction History</h2>
        {txnList.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="pn-table">
                <thead>
                  <tr className="border-b border-warm-200">
                    <th>Type</th>
                    <th>Description</th>
                    <th>Amount</th>
                    <th>Balance After</th>
                    <th className="hidden sm:table-cell">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {txnList.map((t: any) => {
                    const isCredit = t.amount > 0;
                    return (
                      <tr key={t.id} className="border-b border-warm-100 last:border-0 hover:bg-warm-50 transition-colors">
                        <td>
                          <span className={`pn-badge ${txnColors[t.type] || 'bg-warm-100 text-warm-600'}`}>
                            {txnLabels[t.type] || t.type}
                          </span>
                        </td>
                        <td className="text-warm-700 max-w-xs truncate">{t.description || '—'}</td>
                        <td className={`font-medium ${isCredit ? 'text-green-600' : 'text-red-500'}`}>
                          {isCredit ? '+' : ''}{formatCurrency(Math.abs(t.amount))}
                        </td>
                        <td className="text-warm-700">{formatCurrency(t.balanceAfter ?? 0)}</td>
                        <td className="hidden sm:table-cell text-warm-400">{formatDate(t.createdAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {meta && meta.totalPages > 1 && (
              <div className="flex items-center justify-between mt-4">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={!meta.hasPrev}
                  className="pn-btn-secondary !py-1.5 !px-3 text-xs disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="text-xs text-warm-400">Page {meta.page} of {meta.totalPages}</span>
                <button
                  onClick={() => setPage((p) => p + 1)}
                  disabled={!meta.hasNext}
                  className="pn-btn-secondary !py-1.5 !px-3 text-xs disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="text-center py-12">
            <Wallet className="h-12 w-12 mx-auto text-warm-200 mb-3" />
            <p className="text-warm-400 text-sm">No transactions yet</p>
          </div>
        )}
      </div>

      {showTopUp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={closeTopUp}>
          <div className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-warm-900">Add Money</h3>
              <button onClick={closeTopUp} className="pn-icon-btn"><X className="h-4 w-4" /></button>
            </div>

            {topUp && topUpSubmitted ? (
              <div className="space-y-4 text-center">
                <CheckCircle2 className="h-10 w-10 mx-auto text-pn-600" />
                <p className="font-semibold text-warm-900">Awaiting verification</p>
                <p className="text-sm text-warm-500">
                  Thanks. Our finance team will verify your transfer of {formatCurrency(topUp.payment.amount)} and then credit your wallet.
                  Reference: <span className="font-mono">{topUp.payment.paymentNumber}</span>
                </p>
                <button onClick={closeTopUp} className="pn-btn-primary w-full justify-center">Done</button>
              </div>
            ) : topUp ? (
              <div className="space-y-5">
                <p className="text-sm text-warm-500">Send the money first, then enter the transaction ID from your receipt.</p>
                <PaymentInstructionsCard instructions={topUp.gateway.instructions} amount={topUp.payment.amount} />
                <PaymentProofForm
                  payment={topUp.payment}
                  submitting={proofMutation.isPending}
                  error={topUpError}
                  onSubmit={(body) => proofMutation.mutate(body)}
                />
              </div>
            ) : (
              <>
                <div>
                  <label className="pn-label">Amount (৳)</label>
                  <input
                    type="number"
                    min={10}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="pn-input"
                    placeholder="Minimum ৳10"
                  />
                </div>

                <div>
                  <label className="pn-label">Payment Method</label>
                  <div className="grid grid-cols-2 gap-2">
                    {methods.map((m) => (
                      <button
                        key={m.value}
                        onClick={() => setMethod(m.value)}
                        className={`flex items-center gap-2 p-3 rounded-xl border text-sm font-medium transition-colors ${
                          method === m.value ? 'border-pn-600 bg-pn-50 text-pn-700' : 'border-warm-200 text-warm-600 hover:bg-warm-50'
                        }`}
                      >
                        <m.icon className="h-4 w-4" /> {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {topUpError && <p className="text-sm text-red-600">{topUpError}</p>}

                <button
                  onClick={startTopUp}
                  disabled={!amount || startTopUpMutation.isPending}
                  className="pn-btn-primary w-full disabled:opacity-50"
                >
                  {startTopUpMutation.isPending ? 'Preparing…' : 'Continue'}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {payParcelId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setPayParcelId(null)}>
          <div className="bg-white rounded-2xl w-full max-w-sm p-6 space-y-4 text-center" onClick={(e) => e.stopPropagation()}>
            <CheckCircle2 className="h-10 w-10 mx-auto text-pn-600" />
            <h3 className="text-lg font-semibold text-warm-900">Confirm Payment</h3>
            <p className="text-sm text-warm-400">
              Pay this parcel&apos;s charge from your wallet? Current balance: {formatCurrency(wallet?.balance ?? 0)}
            </p>
            <div className="flex gap-3">
              <button onClick={() => setPayParcelId(null)} className="pn-btn-secondary flex-1">Cancel</button>
              <button
                onClick={() => payMutation.mutate(payParcelId)}
                disabled={payMutation.isPending}
                className="pn-btn-primary flex-1 disabled:opacity-50"
              >
                {payMutation.isPending ? 'Paying…' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
