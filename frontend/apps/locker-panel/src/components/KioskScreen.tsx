import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { lockerKioskApi } from '@crosscart/api-client';
import { config } from '@crosscart/config';
import { Button, CodeScanner, Input, Select, Spinner } from '@crosscart/ui';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  DoorOpen,
  Expand,
  KeyRound,
  ListChecks,
  Lock,
  LogOut,
  Monitor,
  Package,
  QrCode,
  RefreshCw,
  ScanLine,
  Settings,
  ShieldCheck,
  Smartphone,
  Truck,
  UserCog,
  Wifi,
  WifiOff,
  Wrench,
} from 'lucide-react';
import CompartmentGrid from './CompartmentGrid';
import PinPad from './PinPad';
import { errorMessage, formatClock, formatDate, maskTracking, timeAgo } from '../lib/format';
import { hasHardwareBridge, openCompartment } from '../lib/hardware';
import type { LockerDevice } from '../lib/device';
import type { AccessLog, DropoffResult, KioskInfo, UnlockResult } from '../types';

type View = 'home' | 'pickup' | 'dropoff' | 'courier' | 'staffPin' | 'staff';
type StaffTab = 'overview' | 'dropoff' | 'activity' | 'settings';
type StaffTabMeta = { id: StaffTab; label: string; icon: React.ReactNode };

const STAFF_TABS: StaffTabMeta[] = [
  { id: 'overview', label: 'Overview', icon: <Monitor className="h-4 w-4" /> },
  { id: 'dropoff', label: 'Drop off', icon: <Package className="h-4 w-4" /> },
  { id: 'activity', label: 'Activity', icon: <ListChecks className="h-4 w-4" /> },
  { id: 'settings', label: 'Settings', icon: <Settings className="h-4 w-4" /> },
];

const SIZE_OPTIONS = [
  { value: '', label: 'Any available size' },
  { value: 'SMALL', label: 'Small' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'LARGE', label: 'Large' },
  { value: 'XLARGE', label: 'Extra large' },
];

interface KioskScreenProps {
  device: LockerDevice;
  onUnpaired: () => void;
  onDeviceUpdate: (device: LockerDevice) => void;
}

export default function KioskScreen({ device, onUnpaired, onDeviceUpdate }: KioskScreenProps) {
  const [info, setInfo] = useState<KioskInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [now, setNow] = useState(() => new Date());
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [fullscreen, setFullscreen] = useState(false);

  const [view, setView] = useState<View>('home');
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<UnlockResult | null>(null);
  const [shake, setShake] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);

  const [senderTracking, setSenderTracking] = useState('');
  const [senderDropCode, setSenderDropCode] = useState('');
  const [senderBusy, setSenderBusy] = useState(false);
  const [senderError, setSenderError] = useState('');
  const [senderSuccess, setSenderSuccess] = useState<{ compartment: string; trackingNumber: string } | null>(null);

  const [courierCode, setCourierCode] = useState('');
  const [courierBusy, setCourierBusy] = useState(false);
  const [courierError, setCourierError] = useState('');
  const [courierResult, setCourierResult] = useState<{
    action: string;
    compartment: string;
    trackingNumber: string;
    pickupSent?: boolean;
    hardwareMode?: 'hardware' | 'software';
    hardwareOpened?: boolean;
    hardwareError?: string;
  } | null>(null);

  const [staffPin, setStaffPin] = useState('');
  const [staffPinError, setStaffPinError] = useState('');
  const [staffBusy, setStaffBusy] = useState(false);
  const [staffTab, setStaffTab] = useState<StaffTab>('overview');
  const [logs, setLogs] = useState<AccessLog[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [dropTracking, setDropTracking] = useState('');
  const [dropSize, setDropSize] = useState('');
  const [dropBusy, setDropBusy] = useState(false);
  const [dropResult, setDropResult] = useState<DropoffResult | null>(null);
  const [dropError, setDropError] = useState('');
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsError, setSettingsError] = useState('');
  const [confirmUnpair, setConfirmUnpair] = useState(false);
  const [bridgeDraft, setBridgeDraft] = useState(device.bridgeUrl || '');
  const [bridgeSaved, setBridgeSaved] = useState(false);

  const lastActivityRef = useRef(Date.now());

  const loadInfo = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await lockerKioskApi.me(device.key);
      setInfo(data);
      setLoadError('');
    } catch (err: any) {
      if (err?.response?.status === 401) {
        onUnpaired();
        return;
      }
      setLoadError(errorMessage(err, 'Could not load locker status.'));
    } finally {
      if (!silent) setLoading(false);
    }
  }, [device.key, onUnpaired]);

  const loadLogs = useCallback(async () => {
    if (!staffPin) return;
    setLogsLoading(true);
    try {
      const data = await lockerKioskApi.accessLogs(device.key, { staffPin, limit: 30 });
      setLogs(data.logs || []);
    } catch (err: any) {
      if (err?.response?.status === 401) {
        setStaffPin('');
        setView('staffPin');
        setStaffPinError('Staff session expired. Enter the staff PIN again.');
      } else {
        setSettingsError(errorMessage(err, 'Could not load activity.'));
      }
    } finally {
      setLogsLoading(false);
    }
  }, [device.key, staffPin]);

  const resetToHome = useCallback(() => {
    setView('home');
    setPin('');
    setPinError('');
    setResult(null);
    setQrOpen(false);
    setSenderTracking('');
    setSenderDropCode('');
    setSenderError('');
    setSenderSuccess(null);
    setCourierCode('');
    setCourierError('');
    setCourierResult(null);
    setStaffPin('');
    setStaffPinError('');
    setStaffTab('overview');
    setLogs([]);
    setDropTracking('');
    setDropSize('');
    setDropResult(null);
    setDropError('');
    setSettingsError('');
    setConfirmUnpair(false);
  }, []);

  useEffect(() => {
    void loadInfo();
  }, [loadInfo]);

  useEffect(() => {
    const infoTimer = window.setInterval(() => void loadInfo(true), 20_000);
    const heartbeatTimer = window.setInterval(() => {
      void lockerKioskApi.heartbeat(device.key).catch(() => undefined);
    }, 60_000);
    return () => {
      window.clearInterval(infoTimer);
      window.clearInterval(heartbeatTimer);
    };
  }, [device.key, loadInfo]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    const onFullscreen = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFullscreen);
    return () => document.removeEventListener('fullscreenchange', onFullscreen);
  }, []);

  // Wall-mounted displays should not go to sleep while the pickup screen is open.
  useEffect(() => {
    let wakeLock: any = null;
    const requestWakeLock = async () => {
      try {
        wakeLock = await (navigator as any).wakeLock?.request?.('screen');
      } catch {
        /* wake lock is best effort */
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void requestWakeLock();
    };
    void requestWakeLock();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      try { void wakeLock?.release?.(); } catch { /* ignore */ }
    };
  }, []);

  useEffect(() => {
    if (view !== 'pickup' || qrOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (/^\d$/.test(event.key)) {
        event.preventDefault();
        setPin((current) => (current.length >= 6 ? current : current + event.key));
      } else if (event.key === 'Backspace') {
        event.preventDefault();
        setPin((current) => current.slice(0, -1));
      } else if (event.key === 'Enter') {
        event.preventDefault();
        void submitPin();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view, qrOpen, pin]);

  // Idle screens must not leave a pickup or staff session open on the wall.
  useEffect(() => {
    const mark = () => {
      lastActivityRef.current = Date.now();
    };
    window.addEventListener('pointerdown', mark, true);
    window.addEventListener('keydown', mark, true);
    const timer = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current > 120_000) {
        resetToHome();
        lastActivityRef.current = Date.now();
      }
    }, 5_000);
    return () => {
      window.removeEventListener('pointerdown', mark, true);
      window.removeEventListener('keydown', mark, true);
      window.clearInterval(timer);
    };
  }, [resetToHome]);

  useEffect(() => {
    if (!result) return;
    const timer = window.setTimeout(() => {
      setResult(null);
      resetToHome();
    }, 20_000);
    return () => window.clearTimeout(timer);
  }, [result, resetToHome]);

  useEffect(() => {
    if (view === 'staff' && staffTab === 'activity') void loadLogs();
  }, [view, staffTab, loadLogs]);

  const submitPin = async (codeOverride?: string) => {
    const code = (codeOverride ?? pin).trim();
    if (submitting || code.length < 6) return;
    setSubmitting(true);
    setPinError('');
    try {
      const unlocked = await lockerKioskApi.unlock(device.key, { otp: code });
      const hardware = await openCompartment(device.lockerCode, unlocked.compartment, device.bridgeUrl);
      setResult({
        ...unlocked,
        hardwareOpened: hardware.opened,
        hardwareMode: hardware.mode,
        hardwareError: hardware.error,
      });
      setPin('');
      void loadInfo(true);
    } catch (err: any) {
      setPinError(errorMessage(err, 'Invalid PIN or QR code. Please check and try again.'));
      setPin('');
      setShake(true);
      window.setTimeout(() => setShake(false), 400);
    } finally {
      setSubmitting(false);
    }
  };

  const submitQr = async (raw: string) => {
    setQrOpen(false);
    const digits = raw.replace(/\D/g, '');
    await submitPin(digits.length >= 6 ? digits.slice(0, 6) : raw.trim());
  };

  const submitSenderDropoff = async (event: React.FormEvent) => {
    event.preventDefault();
    if (senderBusy) return;
    const trackingNumber = senderTracking.trim().toUpperCase();
    const code = senderDropCode.replace(/\D/g, '').slice(0, 6);
    if (!trackingNumber || code.length !== 6) {
      setSenderError('Enter the tracking number and the 6-digit drop code.');
      return;
    }
    setSenderBusy(true);
    setSenderError('');
    setSenderSuccess(null);
    try {
      const data = await lockerKioskApi.dropOff(device.key, { trackingNumber, dropCode: code });
      setSenderSuccess({ compartment: data.compartment, trackingNumber: data.trackingNumber });
      setSenderTracking('');
      setSenderDropCode('');
      void loadInfo(true);
    } catch (err: any) {
      setSenderError(errorMessage(err, 'Could not drop this parcel. Check the tracking number and drop code.'));
    } finally {
      setSenderBusy(false);
    }
  };

  const submitCourierAccess = async () => {
    if (courierBusy || courierCode.length !== 6) return;
    setCourierBusy(true);
    setCourierError('');
    setCourierResult(null);
    try {
      const data = await lockerKioskApi.courierAccess(device.key, { code: courierCode });
      const hardware = await openCompartment(device.lockerCode, data.compartment, device.bridgeUrl);
      setCourierResult({
        ...data,
        hardwareMode: hardware.mode,
        hardwareOpened: hardware.opened,
        hardwareError: hardware.error,
      });
      setCourierCode('');
      void loadInfo(true);
    } catch (err: any) {
      setCourierError(errorMessage(err, 'Invalid or expired courier code. Generate a new code in the rider panel.'));
      setCourierCode('');
    } finally {
      setCourierBusy(false);
    }
  };

  const submitStaffLogin = async () => {
    if (staffBusy) return;
    if (!/^\d{6}$/.test(staffPin)) {
      setStaffPinError('Enter the 6-digit staff PIN.');
      return;
    }
    setStaffBusy(true);
    setStaffPinError('');
    try {
      const data = await lockerKioskApi.accessLogs(device.key, { staffPin, limit: 30 });
      setLogs(data.logs || []);
      setView('staff');
      setStaffTab('overview');
    } catch (err: any) {
      setStaffPinError(errorMessage(err, 'Invalid staff PIN.'));
      setStaffPin('');
    } finally {
      setStaffBusy(false);
    }
  };

  const submitDropoff = async (event: React.FormEvent) => {
    event.preventDefault();
    if (dropBusy) return;
    if (!dropTracking.trim()) {
      setDropError('Enter the parcel tracking number.');
      return;
    }
    setDropBusy(true);
    setDropError('');
    setDropResult(null);
    try {
      const data = await lockerKioskApi.assign(device.key, {
        staffPin,
        trackingNumber: dropTracking.trim(),
        ...(dropSize ? { size: dropSize } : {}),
      });
      setDropResult(data as DropoffResult);
      setDropTracking('');
      setDropSize('');
      void loadInfo(true);
      void loadLogs();
    } catch (err: any) {
      setDropError(errorMessage(err, 'Could not store this parcel.'));
    } finally {
      setDropBusy(false);
    }
  };

  const setLockerStatus = async (status: 'AVAILABLE' | 'MAINTENANCE') => {
    if (settingsBusy) return;
    setSettingsBusy(true);
    setSettingsError('');
    try {
      await lockerKioskApi.maintenance(device.key, { staffPin, status });
      await loadInfo(true);
    } catch (err: any) {
      setSettingsError(errorMessage(err, 'Could not update locker status.'));
    } finally {
      setSettingsBusy(false);
    }
  };

  const unpair = async () => {
    if (settingsBusy) return;
    setSettingsBusy(true);
    setSettingsError('');
    try {
      await lockerKioskApi.unpair(device.key, { staffPin });
      onUnpaired();
    } catch (err: any) {
      setSettingsError(errorMessage(err, 'Could not unpair this display.'));
      setConfirmUnpair(false);
    } finally {
      setSettingsBusy(false);
    }
  };

  const saveBridgeUrl = () => {
    const next = bridgeDraft.trim();
    onDeviceUpdate({ ...device, ...(next ? { bridgeUrl: next } : { bridgeUrl: undefined }) });
    setBridgeSaved(true);
    window.setTimeout(() => setBridgeSaved(false), 2500);
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      /* browser may block fullscreen outside a user gesture */
    }
  };

  const locker = info?.locker;
  const compartments = info?.compartments ?? [];
  const stats = info?.stats ?? { total: 0, occupied: 0, available: 0 };
  const maintenance = locker?.status === 'MAINTENANCE' || locker?.status === 'OFFLINE';

  const homeStats = useMemo(() => ([
    { label: 'Available', value: stats.available, tone: 'text-emerald-600' },
    { label: 'In use', value: stats.occupied, tone: 'text-amber-600' },
    { label: 'Total', value: stats.total, tone: 'text-foreground' },
  ]), [stats]);

  if (loading && !info) {
    return (
      <div className="kiosk-viewport flex flex-col items-center justify-center kiosk-pad gap-[clamp(0.75rem,2vh,1rem)] bg-brand-dark text-white">
        <Spinner size="lg" />
        <p className="kiosk-body text-emerald-100/80">Starting locker display…</p>
      </div>
    );
  }

  if (!info) {
    return (
      <div className="kiosk-viewport flex flex-col items-center justify-center kiosk-pad gap-[clamp(0.75rem,2vh,1rem)] bg-brand-dark text-center text-white">
        <AlertTriangle className="h-[clamp(2rem,5vh,2.5rem)] w-[clamp(2rem,5vh,2.5rem)] text-amber-300" />
        <h1 className="kiosk-title font-heading font-bold">Locker display is offline</h1>
        <p className="kiosk-body max-w-md text-emerald-100/80">{loadError || 'Could not reach the locker service.'}</p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button variant="outline" onClick={() => void loadInfo()}>Retry</Button>
          <Button variant="ghost" className="text-white" onClick={onUnpaired}>Pair again</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="kiosk-viewport flex flex-col overflow-x-hidden bg-[radial-gradient(circle_at_top,_#e8f5ee_0,_#f8faf9_42%)]">
      <header className="bg-brand-dark text-white shadow-lg">
        <div className="kiosk-pad-x mx-auto flex max-w-[105rem] flex-wrap items-center gap-[clamp(0.6rem,1.6vw,1rem)] py-[clamp(0.55rem,1.4vh,1rem)]">
          <img
            src="/LOGO_TYPE_MAIN.png"
            alt="Cross Cart"
            className="h-[clamp(1.7rem,4.5vh,2.35rem)] w-auto brightness-0 invert"
          />
          <div className="min-w-0 flex-1">
            <p className="kiosk-eyebrow font-semibold uppercase text-emerald-200">
              Smart Locker · {locker?.code}
            </p>
            <h1 className="kiosk-title truncate font-heading font-bold">{locker?.name}</h1>
            <p className="kiosk-small truncate text-emerald-100/80">
              {[locker?.address, locker?.city, locker?.district].filter(Boolean).join(', ')}
            </p>
          </div>
          <div className="hidden text-right sm:block">
            <p className="font-mono text-[clamp(1.1rem,2.6vh,1.55rem)] font-semibold tabular-nums">{formatClock(now)}</p>
            <p className="kiosk-small text-emerald-100/70">{formatDate(now)}</p>
          </div>
          <div className="flex items-center gap-[clamp(0.35rem,1vw,0.55rem)]">
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="rounded-xl border border-white/15 bg-white/5 p-[clamp(0.45rem,1.2vh,0.7rem)] text-white/80 transition hover:bg-white/15 hover:text-white"
              title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            >
              <Expand className="h-[clamp(1rem,2.4vh,1.3rem)] w-[clamp(1rem,2.4vh,1.3rem)]" />
            </button>
            {view !== 'staffPin' && view !== 'staff' ? (
              <button
                type="button"
                onClick={() => { setStaffPin(''); setStaffPinError(''); setView('staffPin'); }}
                className="rounded-xl border border-white/15 bg-white/5 p-[clamp(0.45rem,1.2vh,0.7rem)] text-white/80 transition hover:bg-white/15 hover:text-white"
                title="Staff access"
              >
                <UserCog className="h-[clamp(1rem,2.4vh,1.3rem)] w-[clamp(1rem,2.4vh,1.3rem)]" />
              </button>
            ) : null}
          </div>
        </div>
      </header>

      <main className="kiosk-pad-x kiosk-pad-y mx-auto w-full max-w-[105rem] flex-1">
        {!online ? (
          <div className="mb-5 flex items-center gap-2 kiosk-small rounded-xl border border-red-200 bg-red-50 px-[clamp(0.7rem,1.8vw,1rem)] py-[clamp(0.55rem,1.4vh,0.75rem)] text-red-700">
            <WifiOff className="h-5 w-5 shrink-0" />
            The display is offline. Pickup and staff actions will work again when the connection returns.
          </div>
        ) : null}

        {loadError && online ? (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <span className="flex items-center gap-2"><AlertTriangle className="h-5 w-5 shrink-0" /> {loadError}</span>
            <button type="button" className="inline-flex items-center gap-1 font-semibold underline" onClick={() => void loadInfo()}>
              <RefreshCw className="h-4 w-4" /> Retry
            </button>
          </div>
        ) : null}

        {maintenance ? (
          <div className="mb-5 flex items-center gap-2 rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-800">
            <Wrench className="h-5 w-5 shrink-0" />
            This locker is marked {String(locker?.status).toLowerCase()}. Parcels already inside can still be collected.
          </div>
        ) : null}

        {view === 'home' ? (
          <div className="kiosk-gap grid xl:grid-cols-[1.45fr_1fr]">
            <section className="kiosk-pad order-2 rounded-3xl border border-border bg-white/80 shadow-card backdrop-blur xl:order-1">
              <CompartmentGrid compartments={compartments} lockerStatus={locker?.status || 'AVAILABLE'} />
            </section>

            <section className="kiosk-gap order-1 flex flex-col xl:order-2">
              <div className="kiosk-pad rounded-3xl border border-border bg-white shadow-card">
                <div className="flex items-center gap-[clamp(0.55rem,1.5vw,0.75rem)]">
                  <div className="flex h-[clamp(2.4rem,6vh,3rem)] w-[clamp(2.4rem,6vh,3rem)] items-center justify-center rounded-2xl bg-soft-green text-brand">
                    <Package className="h-[clamp(1.2rem,3vh,1.5rem)] w-[clamp(1.2rem,3vh,1.5rem)]" />
                  </div>
                  <div className="min-w-0">
                    <p className="kiosk-eyebrow font-semibold uppercase text-muted-foreground">Parcel pickup</p>
                    <h2 className="kiosk-hero font-heading font-bold text-foreground">Collect your parcel</h2>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!online}
                  onClick={() => { setPin(''); setPinError(''); setView('pickup'); }}
                  className="kiosk-primary-action mt-[clamp(1rem,2.5vh,1.5rem)] flex w-full flex-col items-center justify-center rounded-3xl bg-brand text-white shadow-brand transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <KeyRound className="mb-[clamp(0.4rem,1.2vh,0.75rem)] h-[clamp(1.75rem,4.5vh,2.5rem)] w-[clamp(1.75rem,4.5vh,2.5rem)]" />
                  <span className="kiosk-hero font-heading font-bold">Enter pickup PIN</span>
                  <span className="kiosk-body mt-1 text-emerald-100/90">6-digit code sent by SMS</span>
                </button>

                <button
                  type="button"
                  disabled={!online}
                  onClick={() => setQrOpen(true)}
                  className="kiosk-body mt-[clamp(0.6rem,1.5vh,0.75rem)] flex min-h-[clamp(2.7rem,6.5vh,3.5rem)] w-full items-center justify-center gap-2 rounded-2xl border border-border bg-background px-[clamp(0.75rem,2vw,1rem)] font-semibold text-foreground transition hover:border-brand hover:bg-soft-green disabled:opacity-50"
                >
                  <QrCode className="h-[clamp(1rem,2.4vh,1.25rem)] w-[clamp(1rem,2.4vh,1.25rem)]" /> Scan QR code instead
                </button>

                <div className="mt-[clamp(0.6rem,1.5vh,0.75rem)] grid grid-cols-2 gap-[clamp(0.5rem,1.4vw,0.75rem)]">
                  <button
                    type="button"
                    disabled={!online}
                    onClick={() => { setSenderError(''); setSenderSuccess(null); setView('dropoff'); }}
                    className="kiosk-small flex min-h-[clamp(2.7rem,6.5vh,3.5rem)] items-center justify-center gap-[clamp(0.3rem,1vw,0.5rem)] rounded-2xl border border-border bg-background px-[clamp(0.5rem,1.5vw,0.75rem)] font-semibold text-foreground transition hover:border-brand hover:bg-soft-green disabled:opacity-50"
                  >
                    <Package className="h-[clamp(0.85rem,2vh,1rem)] w-[clamp(0.85rem,2vh,1rem)] shrink-0" /> Drop off parcel
                  </button>
                  <button
                    type="button"
                    disabled={!online}
                    onClick={() => { setCourierError(''); setCourierResult(null); setCourierCode(''); setView('courier'); }}
                    className="kiosk-small flex min-h-[clamp(2.7rem,6.5vh,3.5rem)] items-center justify-center gap-[clamp(0.3rem,1vw,0.5rem)] rounded-2xl border border-border bg-background px-[clamp(0.5rem,1.5vw,0.75rem)] font-semibold text-foreground transition hover:border-brand hover:bg-soft-green disabled:opacity-50"
                  >
                    <Truck className="h-[clamp(0.85rem,2vh,1rem)] w-[clamp(0.85rem,2vh,1rem)] shrink-0" /> Courier access
                  </button>
                </div>

                <div className="mt-[clamp(1rem,2.5vh,1.5rem)] grid grid-cols-3 gap-[clamp(0.4rem,1.2vw,0.75rem)]">
                  {homeStats.map((stat) => (
                    <div key={stat.label} className="rounded-2xl border border-border bg-background px-[clamp(0.4rem,1.2vw,0.75rem)] py-[clamp(0.5rem,1.4vh,0.75rem)] text-center">
                      <p className={`font-heading text-[clamp(1.1rem,3vh,1.5rem)] font-bold ${stat.tone}`}>{stat.value}</p>
                      <p className="kiosk-small font-medium uppercase tracking-wide text-muted-foreground">{stat.label}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="kiosk-pad rounded-3xl border border-border bg-white shadow-card">
                <div className="flex items-start gap-[clamp(0.55rem,1.5vw,0.75rem)]">
                  <ShieldCheck className="mt-0.5 h-[clamp(1rem,2.4vh,1.25rem)] w-[clamp(1rem,2.4vh,1.25rem)] shrink-0 text-brand" />
                  <div>
                    <p className="kiosk-body font-semibold text-foreground">Pickup is protected by your PIN</p>
                    <p className="kiosk-body mt-1 text-muted-foreground">
                      Never share your pickup PIN. If it is missing or expired, call support at{' '}
                      <span className="font-medium text-foreground">{config.supportPhone}</span>.
                    </p>
                  </div>
                </div>
                <div className="kiosk-small mt-[clamp(0.75rem,1.8vh,1rem)] flex flex-wrap items-center gap-[clamp(0.35rem,1vw,0.5rem)] text-muted-foreground">
                  <span className={`inline-flex items-center gap-1 rounded-full px-[clamp(0.5rem,1.4vw,0.65rem)] py-1 ${online ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                    {online ? <Wifi className="h-[clamp(0.75rem,1.8vh,0.9rem)] w-[clamp(0.75rem,1.8vh,0.9rem)]" /> : <WifiOff className="h-[clamp(0.75rem,1.8vh,0.9rem)] w-[clamp(0.75rem,1.8vh,0.9rem)]" />}
                    {online ? 'Online' : 'Offline'}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-muted px-[clamp(0.5rem,1.4vw,0.65rem)] py-1">
                    {hasHardwareBridge(device.bridgeUrl) ? <DoorOpen className="h-[clamp(0.75rem,1.8vh,0.9rem)] w-[clamp(0.75rem,1.8vh,0.9rem)]" /> : <Smartphone className="h-[clamp(0.75rem,1.8vh,0.9rem)] w-[clamp(0.75rem,1.8vh,0.9rem)]" />}
                    {hasHardwareBridge(device.bridgeUrl) ? 'Lock controller connected' : 'Software release mode'}
                  </span>
                  {locker?.temperature ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-[clamp(0.5rem,1.4vw,0.65rem)] py-1 text-sky-700">
                      {locker.temperature}°C
                    </span>
                  ) : null}
                </div>
              </div>
            </section>
          </div>
        ) : null}

        {view === 'pickup' ? (
          <div className="mx-auto w-full max-w-[36rem]">
            <div className="kiosk-pad rounded-3xl border border-border bg-white shadow-card">
              <button
                type="button"
                onClick={() => { setView('home'); setPin(''); setPinError(''); }}
                className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft className="h-4 w-4" /> Back
              </button>
              <div className="text-center">
                <div className="mx-auto mb-[clamp(0.4rem,1.2vh,0.75rem)] flex h-[clamp(2.6rem,6.5vh,3.5rem)] w-[clamp(2.6rem,6.5vh,3.5rem)] items-center justify-center rounded-2xl bg-soft-green text-brand">
                  <Lock className="h-7 w-7" />
                </div>
                <h2 className="kiosk-title font-heading font-bold text-foreground">Enter your pickup PIN</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Use the 6-digit code from the SMS. Compartment code is not the PIN.
                </p>
              </div>

              <div className={`mt-7 ${shake ? 'locker-shake' : ''}`}>
                <PinPad
                  value={pin}
                  onChange={(value) => { setPin(value); if (pinError) setPinError(''); }}
                  onSubmit={() => void submitPin()}
                  disabled={submitting || !online}
                  submitLabel={submitting ? 'Checking…' : 'Unlock compartment'}
                />
              </div>

              {pinError ? (
                <div className="mt-4 kiosk-small rounded-xl border border-red-200 bg-red-50 px-[clamp(0.7rem,1.8vw,1rem)] py-[clamp(0.55rem,1.4vh,0.75rem)] text-red-700" role="alert">
                  {pinError}
                </div>
              ) : null}

              <button
                type="button"
                disabled={submitting || !online}
                onClick={() => setQrOpen(true)}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border border-border bg-background px-4 py-3 text-sm font-semibold text-foreground transition hover:border-brand disabled:opacity-50"
              >
                <ScanLine className="h-4 w-4" /> Scan the QR code on the SMS instead
              </button>
            </div>
          </div>
        ) : null}

        {view === 'dropoff' ? (
          <div className="mx-auto w-full max-w-[36rem]">
            <div className="kiosk-pad rounded-3xl border border-border bg-white shadow-card">
              <button
                type="button"
                onClick={() => { setView('home'); setSenderError(''); setSenderSuccess(null); }}
                className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft className="h-4 w-4" /> Back
              </button>

              {senderSuccess ? (
                <div className="space-y-4 text-center">
                  <div className="mx-auto flex h-[clamp(2.8rem,7vh,4rem)] w-[clamp(2.8rem,7vh,4rem)] items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                    <CheckCircle2 className="h-9 w-9" />
                  </div>
                  <h2 className="kiosk-title font-heading font-bold text-foreground">Parcel dropped off</h2>
                  <p className="text-sm text-muted-foreground">
                    {senderSuccess.trackingNumber} is in compartment <span className="font-mono font-bold text-foreground">{senderSuccess.compartment}</span>.
                    Our pickup rider will collect it from this locker.
                  </p>
                  <Button variant="primary" onClick={() => { setSenderSuccess(null); setView('home'); }}>Done</Button>
                </div>
              ) : (
                <form onSubmit={submitSenderDropoff} className="space-y-4">
                  <div className="text-center">
                    <div className="mx-auto mb-[clamp(0.4rem,1.2vh,0.75rem)] flex h-[clamp(2.6rem,6.5vh,3.5rem)] w-[clamp(2.6rem,6.5vh,3.5rem)] items-center justify-center rounded-2xl bg-soft-green text-brand">
                      <Package className="h-7 w-7" />
                    </div>
                    <h2 className="kiosk-title font-heading font-bold text-foreground">Drop off your parcel</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Enter the tracking number and the 6-digit drop code from your booking.
                    </p>
                  </div>
                  <Input
                    label="Tracking number"
                    placeholder="e.g. CCMWWF0U699F9BA2"
                    value={senderTracking}
                    onChange={(e) => { setSenderTracking(e.target.value.toUpperCase()); if (senderError) setSenderError(''); }}
                    disabled={senderBusy}
                    autoComplete="off"
                  />
                  <Input
                    label="6-digit drop code"
                    placeholder="000000"
                    type="tel"
                    value={senderDropCode}
                    onChange={(e) => { setSenderDropCode(e.target.value.replace(/\D/g, '').slice(0, 6)); if (senderError) setSenderError(''); }}
                    autoComplete="one-time-code"
                    className="text-center font-mono text-[clamp(1.2rem,3vh,1.5rem)] tracking-[0.35em]"
                  />
                  {senderError ? (
                    <div className="kiosk-small rounded-xl border border-red-200 bg-red-50 px-[clamp(0.7rem,1.8vw,1rem)] py-[clamp(0.55rem,1.4vh,0.75rem)] text-red-700" role="alert">
                      {senderError}
                    </div>
                  ) : null}
                  <Button type="submit" variant="primary" className="min-h-[clamp(2.8rem,6.5vh,3.5rem)] w-full text-[clamp(0.9rem,2.2vh,1rem)]" loading={senderBusy} disabled={!online}>
                    {senderBusy ? 'Storing…' : 'Open locker and drop off'}
                  </Button>
                </form>
              )}
            </div>
          </div>
        ) : null}

        {view === 'courier' ? (
          <div className="mx-auto w-full max-w-[36rem]">
            <div className="kiosk-pad rounded-3xl border border-border bg-white shadow-card">
              <button
                type="button"
                onClick={() => { setView('home'); setCourierError(''); setCourierResult(null); }}
                className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft className="h-4 w-4" /> Back
              </button>

              {courierResult ? (
                <div className="space-y-4 text-center">
                  <div className="mx-auto flex h-[clamp(2.8rem,7vh,4rem)] w-[clamp(2.8rem,7vh,4rem)] items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                    <CheckCircle2 className="h-9 w-9" />
                  </div>
                  <h2 className="kiosk-title font-heading font-bold text-foreground">
                    {courierResult.action === 'ORIGIN_COLLECTED'
                      ? 'Parcel collected'
                      : courierResult.action === 'RETURN_COLLECTED'
                        ? 'Overdue parcel collected'
                        : 'Parcel stored'}
                  </h2>
                  <p className="kiosk-body font-semibold text-foreground">
                    Compartment <span className="font-mono text-[clamp(1.5rem,4vh,1.9rem)] font-bold text-brand">{courierResult.compartment}</span>
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {courierResult.action === 'ORIGIN_COLLECTED'
                      ? 'Locker released. Take the parcel and scan it in the rider app to mark the pickup.'
                      : courierResult.action === 'RETURN_COLLECTED'
                        ? 'Locker released. Take the parcel to the hub for return processing.'
                        : 'Parcel stored. The pickup PIN has been sent to the recipient and sender.'}
                  </p>
                  {courierResult.hardwareMode === 'hardware' && courierResult.hardwareOpened === false ? (
                    <p className="text-sm text-amber-700">Door did not open. Contact locker staff.</p>
                  ) : null}
                  <Button variant="primary" onClick={() => { setCourierResult(null); setView('home'); }}>Done</Button>
                </div>
              ) : (
                <>
                  <div className="text-center">
                    <div className="mx-auto mb-[clamp(0.4rem,1.2vh,0.75rem)] flex h-[clamp(2.6rem,6.5vh,3.5rem)] w-[clamp(2.6rem,6.5vh,3.5rem)] items-center justify-center rounded-2xl bg-slate-900 text-white">
                      <Truck className="h-7 w-7" />
                    </div>
                    <h2 className="kiosk-title font-heading font-bold text-foreground">Courier access</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Enter the 6-digit authorization code from the rider panel.
                    </p>
                  </div>
                  <div className="mt-[clamp(0.9rem,2.4vh,1.75rem)]">
                    <PinPad
                      value={courierCode}
                      onChange={(value) => { setCourierCode(value); if (courierError) setCourierError(''); }}
                      onSubmit={() => void submitCourierAccess()}
                      disabled={courierBusy || !online}
                      submitLabel={courierBusy ? 'Checking…' : 'Open locker'}
                    />
                  </div>
                  {courierError ? (
                    <div className="mt-4 kiosk-small rounded-xl border border-red-200 bg-red-50 px-[clamp(0.7rem,1.8vw,1rem)] py-[clamp(0.55rem,1.4vh,0.75rem)] text-red-700" role="alert">
                      {courierError}
                    </div>
                  ) : null}
                </>
              )}
            </div>
          </div>
        ) : null}

        {view === 'staffPin' ? (
          <div className="mx-auto w-full max-w-[36rem]">
            <div className="kiosk-pad rounded-3xl border border-border bg-white shadow-card">
              <button
                type="button"
                onClick={() => { setView('home'); setStaffPin(''); setStaffPinError(''); }}
                className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft className="h-4 w-4" /> Back
              </button>
              <div className="text-center">
                <div className="mx-auto mb-[clamp(0.4rem,1.2vh,0.75rem)] flex h-[clamp(2.6rem,6.5vh,3.5rem)] w-[clamp(2.6rem,6.5vh,3.5rem)] items-center justify-center rounded-2xl bg-slate-900 text-white">
                  <UserCog className="h-7 w-7" />
                </div>
                <h2 className="kiosk-title font-heading font-bold text-foreground">Staff access</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Enter the 6-digit staff PIN created in Admin → Lockers.
                </p>
              </div>

              <div className="mt-[clamp(0.9rem,2.4vh,1.75rem)]">
                <PinPad
                  value={staffPin}
                  onChange={(value) => { setStaffPin(value); if (staffPinError) setStaffPinError(''); }}
                  onSubmit={() => void submitStaffLogin()}
                  disabled={staffBusy || !online}
                  submitLabel={staffBusy ? 'Checking…' : 'Staff login'}
                />
              </div>

              {staffPinError ? (
                <div className="mt-4 kiosk-small rounded-xl border border-red-200 bg-red-50 px-[clamp(0.7rem,1.8vw,1rem)] py-[clamp(0.55rem,1.4vh,0.75rem)] text-red-700" role="alert">
                  {staffPinError}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {view === 'staff' ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-white px-[clamp(0.75rem,1.8vw,1.25rem)] py-[clamp(0.7rem,1.8vh,1rem)] shadow-sm">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
                  <UserCog className="h-5 w-5" />
                </div>
                <div>
                  <p className="font-heading text-lg font-bold text-foreground">Staff mode</p>
                  <p className="text-xs text-muted-foreground">Actions are logged against this display</p>
                </div>
              </div>
              <button
                type="button"
                onClick={resetToHome}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                <LogOut className="h-4 w-4" /> Exit staff mode
              </button>
            </div>

            <div className="kiosk-gap grid xl:grid-cols-[1.1fr_1fr]">
              <section className="kiosk-pad rounded-3xl border border-border bg-white shadow-card">
                <div className="mb-4 flex flex-wrap gap-2">
                  {STAFF_TABS.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setStaffTab(tab.id)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-[clamp(0.55rem,1.5vw,0.75rem)] py-[clamp(0.4rem,1.2vh,0.55rem)] text-[clamp(0.75rem,1.6vh,0.875rem)] font-medium transition ${
                        staffTab === tab.id ? 'bg-brand text-white shadow-sm' : 'bg-muted text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {tab.icon}
                      {tab.label}
                    </button>
                  ))}
                </div>

                {staffTab === 'overview' ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-3 gap-3">
                      {homeStats.map((stat) => (
                        <div key={stat.label} className="rounded-2xl border border-border bg-background px-[clamp(0.4rem,1.2vw,0.75rem)] py-[clamp(0.6rem,1.6vh,1rem)] text-center">
                          <p className={`font-heading text-[clamp(1.35rem,3.4vh,1.9rem)] font-bold ${stat.tone}`}>{stat.value}</p>
                          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{stat.label}</p>
                        </div>
                      ))}
                    </div>
                    <dl className="divide-y divide-border rounded-2xl border border-border">
                      <div className="flex justify-between gap-3 px-4 py-3 text-sm">
                        <dt className="text-muted-foreground">Locker code</dt>
                        <dd className="font-mono font-medium text-foreground">{locker?.code}</dd>
                      </div>
                      <div className="flex justify-between gap-3 px-4 py-3 text-sm">
                        <dt className="text-muted-foreground">Status</dt>
                        <dd className="font-medium text-foreground">{locker?.status}</dd>
                      </div>
                      <div className="flex justify-between gap-3 px-4 py-3 text-sm">
                        <dt className="text-muted-foreground">Last heartbeat</dt>
                        <dd className="font-medium text-foreground">{locker?.lastPingAt ? timeAgo(locker.lastPingAt) : '—'}</dd>
                      </div>
                      <div className="flex justify-between gap-3 px-4 py-3 text-sm">
                        <dt className="text-muted-foreground">Lock controller</dt>
                        <dd className="font-medium text-foreground">{hasHardwareBridge(device.bridgeUrl) ? 'Configured' : 'Software mode'}</dd>
                      </div>
                    </dl>
                  </div>
                ) : null}

                {staffTab === 'dropoff' ? (
                  <form onSubmit={submitDropoff} className="space-y-4">
                    <div>
                      <h3 className="font-heading text-lg font-bold text-foreground">Store a parcel</h3>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Use this after the parcel reaches the locker. COD parcels are rejected — collect COD by rider.
                      </p>
                    </div>
                    <Input
                      label="Tracking number"
                      placeholder="e.g. CCMWWF0U699F9BA2"
                      value={dropTracking}
                      onChange={(e) => { setDropTracking(e.target.value.toUpperCase()); if (dropError) setDropError(''); }}
                      disabled={dropBusy}
                      autoComplete="off"
                    />
                    <Select
                      label="Compartment size"
                      options={SIZE_OPTIONS}
                      value={dropSize}
                      onChange={(e) => setDropSize(e.target.value)}
                      disabled={dropBusy}
                    />
                    {dropError ? (
                      <div className="kiosk-small rounded-xl border border-red-200 bg-red-50 px-[clamp(0.7rem,1.8vw,1rem)] py-[clamp(0.55rem,1.4vh,0.75rem)] text-red-700" role="alert">
                        {dropError}
                      </div>
                    ) : null}
                    <Button type="submit" variant="primary" className="w-full" loading={dropBusy} disabled={!online || maintenance}>
                      {dropBusy ? 'Storing…' : 'Store parcel and create pickup PIN'}
                    </Button>
                  </form>
                ) : null}

                {staffTab === 'activity' ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h3 className="font-heading text-lg font-bold text-foreground">Recent activity</h3>
                        <p className="text-sm text-muted-foreground">Successful and failed access attempts</p>
                      </div>
                      <Button size="sm" variant="outline" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={() => void loadLogs()} loading={logsLoading}>
                        Refresh
                      </Button>
                    </div>
                    {logs.length === 0 ? (
                      <p className="kiosk-small rounded-2xl border border-dashed border-border px-4 py-[clamp(1.5rem,5vh,2.5rem)] text-center text-muted-foreground">
                        No activity recorded yet.
                      </p>
                    ) : (
                      <div className="kiosk-list-scroll divide-y divide-border overflow-y-auto rounded-2xl border border-border">
                        {logs.map((log) => (
                          <div key={log.id} className="flex items-center gap-3 px-4 py-3">
                            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${log.status === 'SUCCESS' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>
                              {log.status === 'SUCCESS' ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium text-foreground">
                                {log.compartmentCode ? `Compartment ${log.compartmentCode}` : 'Locker'} · {log.accessType}
                              </p>
                              <p className="truncate text-xs text-muted-foreground">
                                {log.trackingNumber ? maskTracking(log.trackingNumber) : log.source || 'Kiosk'} · {timeAgo(log.createdAt)}
                              </p>
                            </div>
                            <span className={`shrink-0 text-xs font-semibold ${log.status === 'SUCCESS' ? 'text-emerald-600' : 'text-red-600'}`}>
                              {log.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}

                {staffTab === 'settings' ? (
                  <div className="space-y-5">
                    <div>
                      <h3 className="font-heading text-lg font-bold text-foreground">Locker status</h3>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Maintenance stops new drop-offs. Existing parcels can still be collected.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          variant={locker?.status === 'AVAILABLE' ? 'primary' : 'outline'}
                          size="sm"
                          loading={settingsBusy}
                          onClick={() => void setLockerStatus('AVAILABLE')}
                          disabled={!online}
                        >
                          Available
                        </Button>
                        <Button
                          variant={locker?.status === 'MAINTENANCE' ? 'danger' : 'outline'}
                          size="sm"
                          loading={settingsBusy}
                          onClick={() => void setLockerStatus('MAINTENANCE')}
                          disabled={!online}
                        >
                          Maintenance
                        </Button>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-border bg-background p-4">
                      <p className="text-sm font-semibold text-foreground">Lock controller bridge</p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Local address of the door controller (for example `http://192.168.1.50:8080`).
                        Leave empty for software release mode.
                      </p>
                      <div className="mt-3">
                        <Input
                          label="Bridge URL"
                          placeholder="http://192.168.1.50:8080"
                          value={bridgeDraft}
                          onChange={(e) => { setBridgeDraft(e.target.value); setBridgeSaved(false); }}
                          autoComplete="off"
                        />
                      </div>
                      <div className="mt-3 flex items-center gap-3">
                        <Button size="sm" variant="outline" onClick={saveBridgeUrl}>
                          Save bridge
                        </Button>
                        {bridgeSaved ? <span className="text-xs font-medium text-emerald-600">Saved for this display</span> : null}
                      </div>
                    </div>

                    {settingsError ? (
                      <div className="kiosk-small rounded-xl border border-red-200 bg-red-50 px-[clamp(0.7rem,1.8vw,1rem)] py-[clamp(0.55rem,1.4vh,0.75rem)] text-red-700" role="alert">
                        {settingsError}
                      </div>
                    ) : null}

                    <div className="rounded-2xl border border-red-200 bg-red-50/60 p-4">
                      <p className="text-sm font-semibold text-red-800">Unpair this display</p>
                      <p className="mt-1 text-sm text-red-700/80">
                        This removes the display key and staff PIN. The locker and all parcels stay intact. You will need a new pairing code from Admin → Lockers.
                      </p>
                      <Button variant="danger" size="sm" className="mt-3" onClick={() => setConfirmUnpair(true)}>
                        Unpair display
                      </Button>
                    </div>
                  </div>
                ) : null}
              </section>

              <section className="kiosk-pad rounded-3xl border border-border bg-white shadow-card">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-heading text-xl font-bold text-foreground">Compartment map</h2>
                    <p className="text-sm text-muted-foreground">Live grid</p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
                    {stats.occupied} in use
                  </span>
                </div>
                <CompartmentGrid compartments={compartments} lockerStatus={locker?.status || 'AVAILABLE'} />

                {dropResult ? (
                  <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                    <p className="flex items-center gap-2 text-sm font-semibold text-emerald-800">
                      <CheckCircle2 className="h-4 w-4" /> Parcel stored in compartment {dropResult.compartment}
                    </p>
                    <p className="mt-2 text-xs text-emerald-700">Tracking {dropResult.trackingNumber}</p>
                    <p className="mt-1 text-xs text-emerald-700">
                      Pickup PIN <span className="font-mono text-lg font-bold tracking-widest">{dropResult.code}</span>
                    </p>
                    <p className="mt-1 text-xs text-emerald-700/80">
                      The recipient is notified by SMS when the SMS provider is configured. Otherwise hand this PIN to the recipient.
                    </p>
                  </div>
                ) : null}
              </section>
            </div>
          </div>
        ) : null}
      </main>

      <footer className="kiosk-pad-x mx-auto flex w-full max-w-[105rem] flex-wrap items-center justify-between gap-2 py-[clamp(0.55rem,1.5vh,1rem)] text-[clamp(0.6rem,1.25vh,0.75rem)] text-muted-foreground">
        <span>{config.companyName} · Smart Locker Display</span>
        <span className="inline-flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5" /> Refreshed {info ? timeAgo(info.serverTime) : '—'}
        </span>
      </footer>

      {qrOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-[clamp(0.5rem,2vw,1rem)] backdrop-blur-sm">
          <div className="kiosk-modal kiosk-pad w-full max-w-md rounded-3xl bg-white shadow-2xl">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-heading text-lg font-bold text-foreground">Scan pickup QR</h2>
                <p className="text-xs text-muted-foreground">Hold the QR code from the SMS in front of the camera.</p>
              </div>
              <button type="button" onClick={() => setQrOpen(false)} className="rounded-xl border border-border p-2 text-muted-foreground hover:text-foreground">
                <ArrowLeft className="h-4 w-4" />
              </button>
            </div>
            <CodeScanner
              onScan={(raw) => submitQr(raw)}
              modes={['qr']}
              defaultMode="qr"
              autoFocus={false}
              normalize={(raw) => raw.replace(/\D/g, '').slice(0, 6) || raw.trim()}
              hint="The QR contains the same pickup code as the SMS."
            />
          </div>
        </div>
      ) : null}

      {result ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-dark/95 p-[clamp(0.75rem,2.5vw,1.25rem)] text-white">
          <div className="locker-pop kiosk-modal kiosk-pad w-full max-w-lg rounded-3xl border border-white/10 bg-white/[0.06] text-center shadow-2xl backdrop-blur">
            <div className="mx-auto mb-4 flex h-[clamp(2.8rem,7vh,4rem)] w-[clamp(2.8rem,7vh,4rem)] items-center justify-center rounded-full bg-emerald-400/20 text-emerald-300">
              <CheckCircle2 className="h-9 w-9" />
            </div>
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-emerald-200">Compartment</p>
            <p className="kiosk-result-number mt-2 font-heading font-extrabold tracking-tight">{result.compartment}</p>
            <p className="kiosk-body mt-4 font-semibold">
              {result.hardwareMode === 'hardware'
                ? (result.hardwareOpened ? 'Door opened. Please take your parcel.' : 'The door did not open.')
                : 'Compartment released. Please take your parcel and close the door.'}
            </p>
            {result.hardwareError ? (
              <p className="mt-2 text-sm text-amber-200">Lock controller error: {result.hardwareError}. Please contact staff.</p>
            ) : null}
            <p className="mt-2 text-sm text-emerald-100/80">
              Tracking {maskTracking(result.trackingNumber)} · Thank you for choosing Cross Cart.
            </p>
            <Button
              variant="outline"
              className="mt-7 border-white/30 bg-white/10 text-white hover:bg-white/20"
              onClick={() => { setResult(null); resetToHome(); }}
            >
              Done
            </Button>
          </div>
        </div>
      ) : null}

      {confirmUnpair ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-[clamp(0.5rem,2vw,1rem)] backdrop-blur-sm">
          <div className="kiosk-modal kiosk-pad w-full max-w-md rounded-3xl bg-white shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-red-50 text-red-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-heading text-lg font-bold text-foreground">Unpair this display?</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  The display will stop working until an admin generates a new pairing code.
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-3">
              <Button variant="outline" onClick={() => setConfirmUnpair(false)} disabled={settingsBusy}>Cancel</Button>
              <Button variant="danger" onClick={() => void unpair()} loading={settingsBusy}>Unpair</Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
