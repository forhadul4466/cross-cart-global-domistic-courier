'use client';

import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import type { ManualPaymentInstructions, PaymentProofInput, PaymentView } from '@crosscart/types';
import { formatCurrency, sanitizePhone, validatePhone, validateTransactionId } from '@crosscart/utils';

export function PaymentInstructionsCard({ instructions, amount }: { instructions: ManualPaymentInstructions; amount: number }) {
  return (
    <div className="rounded-xl border border-warm-200 bg-warm-50 p-4 space-y-4 text-sm">
      <div className="flex items-center justify-between gap-3">
        <p className="font-semibold text-warm-900">{instructions.title}</p>
        <p className="font-semibold text-warm-900">{formatCurrency(amount)}</p>
      </div>
      <ol className="list-decimal space-y-1 pl-5 text-warm-600">
        {instructions.steps.map((step, index) => (
          <li key={index}>{step}</li>
        ))}
      </ol>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg bg-white p-3">
        <dt className="text-warm-400">Account type</dt>
        <dd className="text-warm-900">{instructions.accountType}</dd>
        <dt className="text-warm-400">Number</dt>
        <dd className="font-mono font-semibold text-warm-900 break-all">{instructions.accountNumber || 'Not set yet. Contact support.'}</dd>
        <dt className="text-warm-400">Account name</dt>
        <dd className="text-warm-900">{instructions.accountName || '—'}</dd>
        <dt className="text-warm-400">Quote as reference</dt>
        <dd className="font-mono font-semibold text-warm-900 break-all">{instructions.reference}</dd>
      </dl>
    </div>
  );
}

export function PaymentProofForm({
  payment,
  submitting,
  error,
  onSubmit,
}: {
  payment: PaymentView;
  submitting: boolean;
  error?: string;
  onSubmit: (body: PaymentProofInput) => void;
}) {
  const proof = payment.proof;
  const [transactionId, setTransactionId] = useState(proof?.transactionId ?? '');
  const [senderNumber, setSenderNumber] = useState(proof?.senderNumber ?? '');
  const [amount, setAmount] = useState(String(proof?.amount ?? payment.amount));
  const [note, setNote] = useState(proof?.note ?? '');
  const [localError, setLocalError] = useState('');

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedId = transactionId.trim();
    const idError = validateTransactionId(trimmedId);
    if (idError) {
      setLocalError(idError);
      return;
    }
    if (senderNumber.trim() && !validatePhone(senderNumber)) {
      setLocalError('Enter the sender number as 01XXXXXXXXX');
      return;
    }
    if (amount.trim() && Number(amount) !== payment.amount) {
      setLocalError(`The amount must be ${formatCurrency(payment.amount)}`);
      return;
    }
    setLocalError('');
    onSubmit({
      transactionId: trimmedId,
      senderNumber: senderNumber.trim() ? sanitizePhone(senderNumber) : undefined,
      amount: payment.amount,
      note: note.trim() || undefined,
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label className="pn-label">Transaction ID</label>
        <input
          value={transactionId}
          onChange={(e) => setTransactionId(e.target.value)}
          maxLength={64}
          placeholder="From your bKash, Nagad or bank receipt"
          className="pn-input"
        />
      </div>
      <div>
        <label className="pn-label">Sender number (optional)</label>
        <input
          type="tel"
          value={senderNumber}
          onChange={(e) => setSenderNumber(e.target.value)}
          placeholder="01XXXXXXXXX"
          className="pn-input"
        />
      </div>
      <div>
        <label className="pn-label">Amount (৳)</label>
        <input
          type="number"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="pn-input"
        />
      </div>
      <div>
        <label className="pn-label">Note (optional)</label>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={500}
          rows={2}
          className="pn-input"
        />
      </div>
      {(localError || error) && <p className="text-sm text-red-600">{localError || error}</p>}
      <button type="submit" disabled={submitting} className="pn-btn-primary w-full justify-center disabled:opacity-50">
        {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        {submitting ? 'Submitting…' : 'Submit transaction ID'}
      </button>
    </form>
  );
}
