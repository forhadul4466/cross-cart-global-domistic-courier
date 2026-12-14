import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { authApi } from '@crosscart/api-client';
import { Button, Input, toast, Spinner } from '@crosscart/ui';
import { ShieldCheck, ShieldOff, Copy, KeyRound, MonitorSmartphone } from 'lucide-react';
import { format } from 'date-fns';

const TwoFactorCard: React.FC = () => {
  const qc = useQueryClient();
  const [totp, setTotp] = useState('');
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);

  const status = useQuery({
    queryKey: ['support-2fa-status'],
    queryFn: () => authApi.twoFaStatus(),
  });

  const doSetup = useMutation({
    mutationFn: () => authApi.twoFaSetup(),
    onSuccess: (data) => setSetup(data),
    onError: (err: any) => toast({ title: '2FA setup failed', description: err?.response?.data?.message || 'Please try again', type: 'error' }),
  });

  const doVerify = useMutation({
    mutationFn: () => authApi.twoFaVerify(totp),
    onSuccess: () => {
      toast({ title: '2FA enabled', description: 'Two-factor authentication is now active.', type: 'success' });
      setSetup(null);
      setTotp('');
      qc.invalidateQueries({ queryKey: ['support-2fa-status'] });
    },
    onError: (err: any) => toast({ title: 'Verification failed', description: err?.response?.data?.message || 'Invalid code', type: 'error' }),
  });

  const doDisable = useMutation({
    mutationFn: () => authApi.twoFaDisable(totp),
    onSuccess: () => {
      toast({ title: '2FA disabled', description: 'Two-factor authentication has been turned off.', type: 'success' });
      setTotp('');
      qc.invalidateQueries({ queryKey: ['support-2fa-status'] });
    },
    onError: (err: any) => toast({ title: 'Failed to disable', description: err?.response?.data?.message || 'Invalid code', type: 'error' }),
  });

  const enabled = status.data?.enabled === true;

  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <div className="flex items-start gap-3">
        <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${enabled ? 'bg-green-50 text-green-600' : 'bg-muted text-muted-foreground'}`}>
          {enabled ? <ShieldCheck className="h-4 w-4" /> : <KeyRound className="h-4 w-4" />}
        </div>
        <div className="flex-1">
          <h3 className="text-base font-semibold text-foreground">Two-Factor Authentication</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {enabled
              ? 'A 6-digit authenticator code is required at every login.'
              : 'Add an extra login step using Google Authenticator / Authy.'}
          </p>
        </div>
        {status.isLoading && <Spinner className="h-4 w-4 text-muted-foreground" />}
      </div>

      <div className="mt-4 space-y-3 text-sm">
        {status.data && !setup && !enabled && (
          <Button variant="primary" onClick={() => doSetup.mutate()} disabled={doSetup.isPending}>
            <ShieldCheck className="h-4 w-4" /> Set up 2FA
          </Button>
        )}

        {setup && !enabled && (
          <div className="space-y-3 rounded-xl border border-border bg-muted/50 p-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Secret key</p>
              <div className="mt-1 flex items-center gap-2">
                <code className="rounded bg-card px-2 py-1 text-xs font-mono break-all">{setup.secret}</code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(setup.secret);
                    toast({ title: 'Copied', description: 'Secret copied to clipboard', type: 'success' });
                  }}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <Copy className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-1 text-xs text-muted-foreground break-all"><span className="font-mono">{setup.otpauthUrl}</span></p>
            </div>
            <div className="flex gap-2">
              <Input
                value={totp}
                onChange={(e) => setTotp(e.target.value.replace(/\D/g, ''))}
                maxLength={6}
                placeholder="6-digit code"
              />
              <Button variant="primary" onClick={() => doVerify.mutate()} disabled={totp.length !== 6 || doVerify.isPending}>
                Verify & Enable
              </Button>
            </div>
          </div>
        )}

        {enabled && (
          <div className="flex flex-col sm:flex-row gap-2">
            <Input
              value={totp}
              onChange={(e) => setTotp(e.target.value.replace(/\D/g, ''))}
              maxLength={6}
              placeholder="Current 6-digit code"
            />
            <Button
              variant="outline"
              onClick={() => doDisable.mutate()}
              disabled={totp.length !== 6 || doDisable.isPending}
            >
              <ShieldOff className="h-4 w-4" /> Disable 2FA
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};

const SessionsCard: React.FC = () => {
  const qc = useQueryClient();

  const sessions = useQuery({
    queryKey: ['auth-sessions'],
    queryFn: () => authApi.sessions(),
  });

  const revoke = useMutation({
    mutationFn: (id: string) => authApi.revokeSession(id),
    onSuccess: () => {
      toast({ title: 'Session revoked', description: 'That device has been signed out.', type: 'success' });
      qc.invalidateQueries({ queryKey: ['auth-sessions'] });
    },
    onError: (err: any) => toast({ title: 'Revoke failed', description: err?.response?.data?.message || 'Please try again', type: 'error' }),
  });

  const rawSessions: any = sessions.data;
  const list: any[] = Array.isArray(rawSessions) ? rawSessions : (rawSessions?.data ?? []);

  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted text-primary">
          <MonitorSmartphone className="h-4 w-4" />
        </div>
        <div className="flex-1">
          <h3 className="text-base font-semibold text-foreground">Active Sessions</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Devices currently signed in with your account. Sign out any device you don't recognise.
          </p>
        </div>
      </div>

      <div className="mt-4 space-y-2">
        {sessions.isLoading ? (
          <div className="py-4 flex justify-center"><Spinner className="h-4 w-4 text-muted-foreground" /></div>
        ) : list.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4 text-center">No other active sessions.</p>
        ) : (
          list.map((s: any, i: number) => (
            <div key={s.id ?? s._id ?? i} className="flex items-center justify-between rounded-lg border border-border bg-muted/50 px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground truncate">
                  {s.device || s.userAgent || 'Unknown device'}
                </p>
                <p className="text-xs text-muted-foreground truncate">
                  {[s.ipAddress || s.ip, s.createdAt ? format(new Date(s.createdAt), 'MMM d, yyyy hh:mm a') : null].filter(Boolean).join(' • ') || '—'}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => s.id && revoke.mutate(s.id)}
                disabled={revoke.isPending}
              >
                Revoke
              </Button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default function Security() {
  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Security</h1>
        <p className="text-sm text-muted-foreground mt-1">Protect your account with two-factor authentication and manage your sessions.</p>
      </div>
      <TwoFactorCard />
      <SessionsCard />
    </div>
  );
}
