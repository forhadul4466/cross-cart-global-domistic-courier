import React, { useState } from 'react';
import { lockerKioskApi } from '@crosscart/api-client';
import { config } from '@crosscart/config';
import { Button, Input } from '@crosscart/ui';
import { LockKeyhole, MonitorCheck, ShieldCheck, Wifi } from 'lucide-react';
import { errorMessage } from '../lib/format';
import type { LockerDevice } from '../lib/device';

interface SetupScreenProps {
  onPaired: (device: LockerDevice) => void;
  initialError?: string;
}

export default function SetupScreen({ onPaired, initialError }: SetupScreenProps) {
  const [code, setCode] = useState('');
  const [pairingCode, setPairingCode] = useState('');
  const [bridgeUrl, setBridgeUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError || '');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const lockerCode = code.trim().toUpperCase();
    const pin = pairingCode.replace(/\D/g, '').slice(0, 6);
    if (!lockerCode || pin.length !== 6) {
      setError('Enter the locker code and the 6-digit pairing code from Admin → Lockers.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const result = await lockerKioskApi.pair({ code: lockerCode, pairingCode: pin });
      onPaired({
        key: result.deviceKey,
        lockerId: result.lockerId,
        lockerCode: result.lockerCode,
        lockerName: result.lockerName,
        pairedAt: new Date().toISOString(),
        ...(bridgeUrl.trim() ? { bridgeUrl: bridgeUrl.trim() } : {}),
      });
    } catch (err: any) {
      setError(errorMessage(err, 'Pairing failed. Check the code and try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="kiosk-viewport kiosk-pad relative flex items-center justify-center overflow-x-hidden bg-brand-dark">
      <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-emerald-500/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 -right-24 h-[28rem] w-[28rem] rounded-full bg-emerald-300/10 blur-3xl" />

      <div className="relative grid w-full max-w-5xl overflow-hidden rounded-3xl border border-white/10 bg-white shadow-2xl lg:grid-cols-[1.05fr_1fr]">
        <div className="kiosk-pad flex flex-col justify-between gap-[clamp(1.25rem,3vh,2.5rem)] bg-brand text-white">
          <div>
            <img src="/LOGO_TYPE_MAIN.png" alt="Cross Cart" className="h-[clamp(1.9rem,5vh,2.5rem)] w-auto brightness-0 invert" />
            <p className="kiosk-eyebrow mt-[clamp(1rem,3vh,2rem)] font-semibold uppercase text-emerald-100">Smart Locker Display</p>
            <h1 className="mt-3 font-heading text-[clamp(1.8rem,5vh,3rem)] font-extrabold leading-tight">
              Parcel locker
              <br />
              control screen
            </h1>
            <p className="kiosk-body mt-[clamp(0.75rem,2vh,1.25rem)] max-w-md leading-relaxed text-emerald-50/90">
              This screen runs at one locker location. Pair it once with the locker code and a one-time code
              from the admin panel. After pairing, customers collect parcels with their pickup PIN.
            </p>
          </div>

          <div className="kiosk-body space-y-[clamp(0.45rem,1.2vh,0.75rem)] text-emerald-50/90">
            <p className="flex items-center gap-3"><ShieldCheck className="h-[clamp(1rem,2.4vh,1.25rem)] w-[clamp(1rem,2.4vh,1.25rem)] shrink-0" /> Staff actions stay behind the 6-digit staff PIN.</p>
            <p className="flex items-center gap-3"><Wifi className="h-[clamp(1rem,2.4vh,1.25rem)] w-[clamp(1rem,2.4vh,1.25rem)] shrink-0" /> Live occupancy refreshes automatically.</p>
            <p className="flex items-center gap-3"><MonitorCheck className="h-[clamp(1rem,2.4vh,1.25rem)] w-[clamp(1rem,2.4vh,1.25rem)] shrink-0" /> One display per locker; re-pairing replaces the old device key.</p>
          </div>
        </div>

        <div className="kiosk-pad flex flex-col justify-center">
          <div className="mx-auto w-full max-w-sm">
            <div className="mb-[clamp(1rem,3vh,2rem)]">
              <div className="mb-4 inline-flex h-[clamp(2.4rem,6vh,3rem)] w-[clamp(2.4rem,6vh,3rem)] items-center justify-center rounded-2xl bg-soft-green text-brand">
                <LockKeyhole className="h-[clamp(1.2rem,3vh,1.5rem)] w-[clamp(1.2rem,3vh,1.5rem)]" />
              </div>
              <h2 className="kiosk-title font-heading font-bold text-foreground">Pair this display</h2>
              <p className="kiosk-body mt-1 text-muted-foreground">
                Get both codes from <span className="font-medium text-foreground">Admin → Lockers → Pair display</span>.
              </p>
            </div>

            <form onSubmit={submit} className="space-y-[clamp(0.7rem,1.8vh,1rem)]">
              <Input
                label="Locker code"
                placeholder="e.g. LKR-DHK-001"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                autoFocus
                autoComplete="off"
              />
              <div>
                <Input
                  label="6-digit pairing code"
                  placeholder="000000"
                  type="tel"
                  value={pairingCode}
                  onChange={(e) => setPairingCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  autoComplete="one-time-code"
                  className="text-center font-mono text-[clamp(1.25rem,3vh,1.6rem)] tracking-[0.35em]"
                />
                <p className="mt-1 text-xs text-muted-foreground">The code expires 15 minutes after it is generated.</p>
              </div>

              <div>
                <Input
                  label="Lock controller URL (optional)"
                  placeholder="http://192.168.1.50:8080"
                  value={bridgeUrl}
                  onChange={(e) => setBridgeUrl(e.target.value)}
                  autoComplete="off"
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  Leave empty for software release mode. You can change it later in Staff → Settings.
                </p>
              </div>

              {error ? (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
                  {error}
                </div>
              ) : null}

              <Button type="submit" variant="primary" className="min-h-[clamp(2.8rem,6.5vh,3.5rem)] w-full text-[clamp(0.9rem,2.2vh,1rem)]" loading={busy}>
                {busy ? 'Pairing…' : 'Pair display'}
              </Button>
            </form>

            <p className="kiosk-small mt-[clamp(1rem,2.5vh,1.5rem)] text-center text-muted-foreground">
              {config.companyName} · Support {config.supportPhone}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
