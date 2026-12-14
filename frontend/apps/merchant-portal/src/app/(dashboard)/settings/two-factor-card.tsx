'use client';

import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { authApi } from '@crosscart/api-client';
import { toast } from '@crosscart/ui';
import { ShieldCheck, ShieldOff, Copy, Loader2, KeyRound } from 'lucide-react';

export function TwoFactorCard() {
  const [totp, setTotp] = useState('');
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);

  const status = useQuery({
    queryKey: ['merchant-2fa-status'],
    queryFn: () => authApi.twoFaStatus(),
  });

  const doSetup = useMutation({
    mutationFn: () => authApi.twoFaSetup(),
    onSuccess: (data) => setSetup(data),
    onError: (err: any) => toast.error('2FA setup failed', err?.response?.data?.message || 'Please try again'),
  });

  const doVerify = useMutation({
    mutationFn: () => authApi.twoFaVerify(totp),
    onSuccess: () => {
      toast.success('2FA enabled', 'Two-factor authentication is now active for your account.');
      setSetup(null);
      setTotp('');
      status.refetch();
    },
    onError: (err: any) => toast.error('Verification failed', err?.response?.data?.message || 'Invalid code'),
  });

  const doDisable = useMutation({
    mutationFn: () => authApi.twoFaDisable(totp),
    onSuccess: () => {
      toast.success('2FA disabled', 'Two-factor authentication has been turned off.');
      setTotp('');
      status.refetch();
    },
    onError: (err: any) => toast.error('Failed to disable', err?.response?.data?.message || 'Invalid code'),
  });

  const enabled = status.data?.enabled === true;

  return (
    <div className="mp-card p-6">
      <div className="flex items-start gap-3">
        <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${enabled ? 'bg-green-50 text-green-600' : 'bg-ink-50 text-ink-500'}`}>
          {enabled ? <ShieldCheck className="h-4 w-4" /> : <KeyRound className="h-4 w-4" />}
        </div>
        <div className="flex-1">
          <h3 className="text-base font-semibold text-ink-900">Two-Factor Authentication</h3>
          <p className="mt-1 text-xs text-ink-500">
            {enabled
              ? 'Your account requires a 6-digit authenticator code at every login.'
              : 'Add an extra login step using Google Authenticator / Authy. Scan nothing — enter the secret manually.'}
          </p>
        </div>
        {status.isLoading && <Loader2 className="h-4 w-4 animate-spin text-ink-400" />}
      </div>

      <div className="mt-4 space-y-3 text-sm">
        {status.data && !setup && !enabled && (
          <button type="button" onClick={() => doSetup.mutate()} disabled={doSetup.isPending} className="mp-btn-primary">
            {doSetup.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
            Set up 2FA
          </button>
        )}

        {setup && !enabled && (
          <div className="space-y-3 rounded-xl border border-ink-200 bg-ink-50/60 p-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Secret key</p>
              <div className="mt-1 flex items-center gap-2">
                <code className="rounded bg-white px-2 py-1 text-xs font-mono break-all">{setup.secret}</code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(setup.secret);
                    toast.success('Copied', 'Secret copied to clipboard.');
                  }}
                  className="text-ink-500 hover:text-ink-900"
                >
                  <Copy className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-1 text-xs text-ink-500 break-all">
                Or open:&nbsp;
                <span className="font-mono">{setup.otpauthUrl}</span>
              </p>
            </div>
            <div className="flex gap-2">
              <input
                value={totp}
                onChange={(e) => setTotp(e.target.value.replace(/\D/g, ''))}
                maxLength={6}
                inputMode="numeric"
                placeholder="6-digit code"
                className="mp-input flex-1"
              />
              <button type="button" onClick={() => doVerify.mutate()} disabled={totp.length !== 6 || doVerify.isPending} className="mp-btn-primary">
                {doVerify.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Verify & Enable'}
              </button>
            </div>
          </div>
        )}

        {enabled && (
          <div className="flex flex-col sm:flex-row items-stretch gap-2">
            <input
              value={totp}
              onChange={(e) => setTotp(e.target.value.replace(/\D/g, ''))}
              maxLength={6}
              inputMode="numeric"
              placeholder="Current 6-digit code"
              className="mp-input flex-1"
            />
            <button type="button" onClick={() => doDisable.mutate()} disabled={totp.length !== 6 || doDisable.isPending} className="mp-btn-secondary">
              {doDisable.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldOff className="h-4 w-4" />}
              Disable 2FA
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
