'use client';

import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { Modal, Input, Select, toast } from '@crosscart/ui';
import { paymentsApi } from '@crosscart/api-client';
import type { InitiatePaymentResponse, PaymentProofInput } from '@crosscart/types';
import { formatCurrency, sanitizePhone, validatePhone, validateTransactionId } from '@crosscart/utils';

const METHOD_OPTIONS = [
  { value: 'BKASH', label: 'bKash' },
  { value: 'NAGAD', label: 'Nagad' },
  { value: 'BANK', label: 'Bank transfer' },
];

const MIN_TOP_UP = 10;
const MAX_TOP_UP = 100000;

interface ManualTopUpDialogProps {
  open: boolean;
  merchantId: string;
  onClose: () => void;
}

export function ManualTopUpDialog({ open, merchantId, onClose }: ManualTopUpDialogProps) {
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('BKASH');
  const [started, setStarted] = useState<InitiatePaymentResponse | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [senderNumber, setSenderNumber] = useState('');
  const [proofAmount, setProofAmount] = useState('');
  const [note, setNote] = useState('');

  const startMutation = useMutation({
    mutationFn: (data: { amount: number; method: string }) =>
      paymentsApi.initiate({ merchantId, ...data, purpose: 'WALLET_TOPUP' }),
    onSuccess: (res) => {
      setStarted(res);
      setProofAmount(String(res.payment.amount));
      setError('');
    },
    onError: (err: any) => setError(err?.response?.data?.message || 'Could not start the top-up. Please try again.'),
  });

  const proofMutation = useMutation({
    mutationFn: (body: PaymentProofInput) => {
      if (!started) throw new Error('No top-up in progress.');
      return paymentsApi.submitProof(started.payment.id, body);
    },
    onSuccess: () => {
      setSubmitted(true);
      setError('');
      toast.success('Transaction ID submitted', 'Our finance team will verify the transfer and credit your wallet.');
    },
    onError: (err: any) => setError(err?.response?.data?.message || 'Could not submit the transaction ID. Please try again.'),
  });

  const close = () => {
    setAmount('');
    setMethod('BKASH');
    setStarted(null);
    setSubmitted(false);
    setError('');
    setTransactionId('');
    setSenderNumber('');
    setProofAmount('');
    setNote('');
    onClose();
  };

  const startTopUp = () => {
    const value = Number(amount);
    if (!value || value < MIN_TOP_UP || value > MAX_TOP_UP) {
      setError(`Enter an amount between ৳${MIN_TOP_UP} and ৳${MAX_TOP_UP.toLocaleString('en-BD')}.`);
      return;
    }
    setError('');
    startMutation.mutate({ amount: value, method });
  };

  const submitProof = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!started) return;
    const trimmedId = transactionId.trim();
    const idError = validateTransactionId(trimmedId);
    if (idError) {
      setError(idError);
      return;
    }
    if (senderNumber.trim() && !validatePhone(senderNumber)) {
      setError('Enter the sender number as 01XXXXXXXXX.');
      return;
    }
    if (proofAmount.trim() && Number(proofAmount) !== started.payment.amount) {
      setError(`The amount must be ${formatCurrency(started.payment.amount)}.`);
      return;
    }
    setError('');
    proofMutation.mutate({
      transactionId: trimmedId,
      senderNumber: senderNumber.trim() ? sanitizePhone(senderNumber) : undefined,
      amount: started.payment.amount,
      note: note.trim() || undefined,
    });
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="Add money to wallet"
      description="Send the money outside the system, then submit the transaction ID. Your wallet is credited after finance verifies it."
    >
      {started && submitted ? (
        <div className="space-y-4 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-brand-600" />
          <p className="font-semibold text-ink-900">Awaiting verification</p>
          <p className="text-sm text-ink-500">
            Your transfer of {formatCurrency(started.payment.amount)} is with our finance team. Quote reference{' '}
            <span className="font-mono">{started.payment.paymentNumber}</span> if you contact support.
          </p>
          <button type="button" onClick={close} className="mp-btn-primary w-full justify-center">Done</button>
        </div>
      ) : started ? (
        <form onSubmit={submitProof} className="space-y-4">
          <div className="space-y-3 rounded-xl border border-ink-200 bg-ink-50 p-4 text-sm">
            <div className="flex items-center justify-between gap-3">
              <p className="font-semibold text-ink-900">{started.gateway.instructions.title}</p>
              <p className="font-semibold text-ink-900">{formatCurrency(started.payment.amount)}</p>
            </div>
            <ol className="list-decimal space-y-1 pl-5 text-ink-600">
              {started.gateway.instructions.steps.map((step, index) => (
                <li key={index}>{step}</li>
              ))}
            </ol>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg bg-white p-3">
              <dt className="text-ink-500">Account type</dt>
              <dd className="text-ink-900">{started.gateway.instructions.accountType}</dd>
              <dt className="text-ink-500">Number</dt>
              <dd className="break-all font-mono font-semibold text-ink-900">
                {started.gateway.instructions.accountNumber || 'Not set yet. Contact support.'}
              </dd>
              <dt className="text-ink-500">Account name</dt>
              <dd className="text-ink-900">{started.gateway.instructions.accountName || '—'}</dd>
              <dt className="text-ink-500">Quote as reference</dt>
              <dd className="break-all font-mono font-semibold text-ink-900">{started.gateway.instructions.reference}</dd>
            </dl>
          </div>

          <Input
            label="Transaction ID"
            required
            value={transactionId}
            onChange={(e) => setTransactionId(e.target.value)}
            maxLength={64}
            placeholder="From your bKash, Nagad or bank receipt"
          />
          <Input
            label="Sender number (optional)"
            value={senderNumber}
            onChange={(e) => setSenderNumber(e.target.value)}
            placeholder="01XXXXXXXXX"
          />
          <Input
            label="Amount (৳)"
            type="number"
            value={proofAmount}
            onChange={(e) => setProofAmount(e.target.value)}
          />
          <div>
            <label className="mb-1.5 block text-sm font-medium text-ink-900">Note (optional)</label>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              rows={2}
              className="w-full rounded-xl border border-ink-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/40"
            />
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <button type="submit" disabled={proofMutation.isPending} className="mp-btn-primary w-full justify-center">
            {proofMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {proofMutation.isPending ? 'Submitting…' : 'Submit transaction ID'}
          </button>
        </form>
      ) : (
        <div className="space-y-4">
          <Input
            label="Amount (৳)"
            type="number"
            min={MIN_TOP_UP}
            placeholder={`Minimum ৳${MIN_TOP_UP}`}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          <Select
            label="Payment method"
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            options={METHOD_OPTIONS}
          />

          {error && <p className="text-sm text-red-600">{error}</p>}

          <button
            type="button"
            onClick={startTopUp}
            disabled={!amount || startMutation.isPending}
            className="mp-btn-primary w-full justify-center"
          >
            {startMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {startMutation.isPending ? 'Preparing…' : 'Continue'}
          </button>
        </div>
      )}
    </Modal>
  );
}
