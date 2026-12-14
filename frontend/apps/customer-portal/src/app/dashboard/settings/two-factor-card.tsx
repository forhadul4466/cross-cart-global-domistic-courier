'use client';

import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { authApi } from '@/lib/api';
import { ShieldCheck, ShieldOff, Copy, Loader2, KeyRound, AlertCircle, CheckCircle2 } from 'lucide-react';

export default function TwoFactorCard() {
  const [totp, setTotp] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);

  const showSuccess = (msg: string) => {
    setMessage(msg);
    setError('');
  };
  const showError = (msg: string) => {
    setError(msg);
    setMessage('');
  };

  const status = useQuery({
    queryKey: ['customer-2fa-status'],
    queryFn: () => authApi.twoFaStatus(),
  });

  const doSetup = useMutation({
    mutationFn: () => authApi.twoFaSetup(),
    onSuccess: (data) => setSetup(data as any),
    onError: (err: any) => showError(err?.message || '2FA setup failed'),
  });

  const doVerify = useMutation({
    mutationFn: () => authApi.twoFaVerify(totp),
    onSuccess: () => {
      showSuccess('Two-factor authentication is now active.');
      setSetup(null);
      setTotp('');
      status.refetch();
    },
    onError: (err: any) => showError(err?.message || 'Invalid verification code'),
  });

  const doDisable = useMutation({
    mutationFn: () => authApi.twoFaDisable(totp),
    onSuccess: () => {
      showSuccess('Two-factor authentication has been disabled.');
      setTotp('');
      status.refetch();
    },
    onError: (err: any) => showError(err?.message || 'Invalid code'),
  });

  const enabled = (status.data as any)?.enabled === true;

  return (
    <div className="pn-card p-5">
      <div className="flex items-start gap-3">
        <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${enabled ? 'bg-green-50 text-green-600' : 'bg-warm-100 text-warm-500'}`}>
          {enabled ? <ShieldCheck className="h-4 w-4" /> : <KeyRound className="h-4 w-4" />}
        </div>
        <div className="flex-1">
          <h3 className="text-base font-semibold text-warm-900">Two-Factor Authentication</h3>
          <p className="mt-1 text-xs text-warm-400">
            {enabled
              ? 'A 6-digit authenticator code is required at every login.'
              : 'Add an extra login step using Google Authenticator / Authy.'}
          </p>
        </div>
        {status.isLoading && <Loader2 className="h-4 w-4 animate-spin text-warm-400" />}
      </div>

      {error && <div className="mt-3 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700 flex items-start gap-1.5"><AlertCircle className="h-3.5 w-3.5 mt-0.5" />{error}</div>}
      {message && <div className="mt-3 rounded-xl bg-green-50 border border-green-200 p-3 text-xs text-green-700 flex items-start gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 mt-0.5" />{message}</div>}

      <div className="mt-4 space-y-3 text-sm">
        {setup && !enabled && (
          <div className="space-y-3 rounded-xl border border-warm-200 bg-warm-50 p-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-warm-400">Secret key</p>
              <div className="mt-1 flex items-center gap-2">
                <code className="rounded bg-white px-2 py-1 text-xs font-mono break-all">{setup.secret}</code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(setup.secret);
                  }}
                  className="text-warm-400 hover:text-warm-600"
                >
                  <Copy className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-1 text-xs text-warm-400 break-all"><span className="font-mono">{setup.otpauthUrl}</span></p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                value={totp}
                onChange={(e) => setTotp(e.target.value.replace(/\D/g, ''))}
                maxLength={6}
                inputMode="numeric"
                placeholder="6-digit code"
                className="pn-input flex-1"
              />
              <button type="button" onClick={() => doVerify.mutate()} disabled={totp.length !== 6 || doVerify.isPending} className="pn-btn-primary">
                {doVerify.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Verify & Enable'}
              </button>
            </div>
          </div>
        )}

        {status.data && !setup && !enabled && (
          <button type="button" onClick={() => doSetup.mutate()} disabled={doSetup.isPending} className="pn-btn-primary">
            {doSetup.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
            Set up 2FA
          </button>
        )}

        {enabled && (
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={totp}
              onChange={(e) => setTotp(e.target.value.replace(/\D/g, ''))}
              maxLength={6}
              inputMode="numeric"
              placeholder="Current 6-digit code"
              className="pn-input flex-1"
            />
            <button type="button" onClick={() => doDisable.mutate()} disabled={totp.length !== 6 || doDisable.isPending} className="pn-btn-secondary">
              {doDisable.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldOff className="h-4 w-4" />}
              Disable 2FA
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
