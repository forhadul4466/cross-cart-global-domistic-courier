'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useAuth } from '@crosscart/auth';
import { authApi } from '@/lib/api';
import { AlertCircle, Loader2, Trash2 } from 'lucide-react';

const FALLBACK_REASON = 'Your account cannot be deleted yet.';

export default function DeleteAccountCard() {
  const router = useRouter();
  const logout = useAuth((s) => s.logout);
  const [open, setOpen] = useState(false);
  const [reasons, setReasons] = useState<string[]>([]);
  const [error, setError] = useState('');

  const deleteMutation = useMutation({
    mutationFn: () => authApi.deleteAccount(),
    onSuccess: async () => {
      await logout();
      router.push('/');
    },
    onError: (err: any) => {
      if (err?.code === 'ACCOUNT_DELETE_BLOCKED') {
        setReasons(Array.isArray(err.reasons) && err.reasons.length ? err.reasons : [FALLBACK_REASON]);
        setError('');
        return;
      }
      setReasons([]);
      setError(err?.message || 'Could not delete your account. Please try again.');
    },
  });

  const close = () => {
    setOpen(false);
    setReasons([]);
    setError('');
  };

  return (
    <div className="pn-card p-5">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-50 text-red-600">
          <Trash2 className="h-4 w-4" />
        </div>
        <div className="flex-1">
          <h3 className="text-base font-semibold text-warm-900">Delete my account</h3>
          <p className="mt-1 text-xs text-warm-400">
            Removes your personal details and signs you out everywhere. Your wallet must be empty and no parcels can be in progress.
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-4 inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-600 hover:bg-red-100 transition-colors"
      >
        <Trash2 className="h-4 w-4" /> Delete my account
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={close}>
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-semibold text-warm-900">Delete your account?</h3>
            <p className="text-sm text-warm-500">
              This cannot be undone. Parcel, payment and wallet records are kept for accounting, but your personal details are removed.
            </p>

            {reasons.length > 0 && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                <p className="flex items-center gap-1.5 font-semibold">
                  <AlertCircle className="h-4 w-4" /> Resolve these first
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {reasons.map((reason, index) => (
                    <li key={index}>{reason}</li>
                  ))}
                </ul>
              </div>
            )}
            {error && <p className="text-sm text-red-600">{error}</p>}

            <div className="flex gap-3">
              <button type="button" onClick={close} className="pn-btn-secondary flex-1">Cancel</button>
              <button
                type="button"
                onClick={() => deleteMutation.mutate()}
                disabled={deleteMutation.isPending}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50 transition-colors"
              >
                {deleteMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {deleteMutation.isPending ? 'Deleting…' : 'Delete account'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
