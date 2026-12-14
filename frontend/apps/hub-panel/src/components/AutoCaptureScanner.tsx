import React, { useEffect, useId, useRef, useState } from 'react';
import type { Html5Qrcode as Html5QrcodeInstance } from 'html5-qrcode';
import { parcelsApi } from '@crosscart/api-client';
import { useCreateScanCapture } from '@crosscart/hooks';
import { Button, Card, CardContent, CardHeader, extractTrackingNumber, toast } from '@crosscart/ui';
import { AlertCircle, Camera, Loader2, Pause, Play, RefreshCw, X } from 'lucide-react';
import { format } from 'date-fns';

/** Same window as the backend SCAN_CAPTURE_COOLDOWN_SECONDS default. */
const DEFAULT_COOLDOWN_MS = 120_000;
/** A code must leave the camera view this long before the next scan event counts. */
const DEFAULT_RELEASE_MS = 2_500;
const MAX_EDGE_PX = 1600;
const MAX_FEED = 12;
const CAMERA_START_TIMEOUT_MS = 20_000;

type ScanMode = 'qr' | 'barcode';

type Phase = 'starting' | 'scanning' | 'paused' | 'processing' | 'saved' | 'already' | 'failed' | 'upload_failed';

interface PendingCapture {
  hubId: string;
  scanEventId: string;
  photo: string;
  parcelId?: string;
  trackingNumber: string;
  latitude?: number;
  longitude?: number;
}

interface FeedEntry {
  id: string;
  trackingNumber: string;
  state: 'saved' | 'already' | 'failed' | 'upload_failed';
  photoUrl?: string;
  detail: string;
  at: number;
}

export interface AutoCaptureScannerProps {
  hubId: string;
  /** Shows a Close button when provided. */
  onClose?: () => void;
  /** Called with the saved photo URL after each successful capture. */
  onPhotoSaved?: (photoUrl: string) => void;
  /** Minimum gap between two photos of the same parcel in this session. */
  cooldownMs?: number;
  /** How long a code must be out of view before the same parcel counts as a new scan. */
  releaseMs?: number;
}

const PHASE_META: Record<Phase, { label: string; tone: 'primary' | 'muted' | 'warning' | 'danger' }> = {
  starting: { label: 'Starting camera…', tone: 'muted' },
  scanning: { label: 'Scanning for parcels', tone: 'primary' },
  paused: { label: 'Paused', tone: 'muted' },
  processing: { label: 'Capturing photo…', tone: 'primary' },
  saved: { label: 'Photo saved', tone: 'primary' },
  already: { label: 'Already photographed', tone: 'warning' },
  failed: { label: 'Scan failed', tone: 'danger' },
  upload_failed: { label: 'Photo not saved', tone: 'danger' },
};

const TONE_CLASS: Record<'primary' | 'muted' | 'warning' | 'danger', string> = {
  primary: 'bg-soft-green text-primary',
  muted: 'bg-muted text-muted-foreground',
  warning: 'bg-secondary text-warning',
  danger: 'bg-destructive/10 text-destructive',
};

const newScanEventId = (): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

const getCurrentPosition = (): Promise<{ latitude: number; longitude: number } | null> =>
  new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 3000, maximumAge: 60_000 },
    );
  });

/** Draw a frame (canvas or bitmap) to a JPEG data URL, scaled so the longest edge is MAX_EDGE_PX. */
function encodeJpeg(source: CanvasImageSource, width: number, height: number): string {
  const scale = Math.min(1, MAX_EDGE_PX / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
  if (dataUrl.length < 2000) throw new Error('The camera frame is blank. Check the lens and lighting.');
  return dataUrl;
}

/**
 * Capture the parcel from the live camera stream at the moment its code is
 * decoded. The live frame is copied synchronously; when ImageCapture is
 * supported the still photo replaces it, falling back to the live frame if
 * the still fails. Throws synchronously if no frame is available yet.
 */
function captureParcelFrame(readerId: string): Promise<string> {
  const video = document.querySelector<HTMLVideoElement>(`#${readerId} video`);
  if (!video || video.readyState < 2 || video.videoWidth === 0) {
    throw new Error('The camera frame is not ready. Hold the parcel steady and try again.');
  }
  const { videoWidth: width, videoHeight: height } = video;
  const liveCanvas = document.createElement('canvas');
  liveCanvas.width = width;
  liveCanvas.height = height;
  liveCanvas.getContext('2d')?.drawImage(video, 0, 0, width, height);
  const liveFrame = encodeJpeg(liveCanvas, width, height);

  const track = (video.srcObject as MediaStream | null)?.getVideoTracks?.()[0];
  const ImageCaptureCtor = (window as any).ImageCapture;
  if (!track || typeof ImageCaptureCtor !== 'function') return Promise.resolve(liveFrame);

  return new ImageCaptureCtor(track)
    .takePhoto()
    .then((still: Blob) => createImageBitmap(still))
    .then((bitmap: ImageBitmap) => encodeJpeg(bitmap, bitmap.width, bitmap.height))
    .catch(() => liveFrame);
}

function describeCameraError(err: any): string {
  const name = String(err?.name || '');
  const text = String(err?.message || err || '');
  if (name === 'NotAllowedError' || /permission|denied/i.test(text)) {
    return 'Camera permission was denied. Allow camera access for this site in your browser, then retry.';
  }
  if (name === 'NotFoundError' || /no camera|requested device not found/i.test(text)) {
    return 'No camera was found on this device.';
  }
  if (name === 'NotReadableError' || /in use|could not start/i.test(text)) {
    return 'The camera is in use by another app. Close it and retry.';
  }
  return text && text !== '[object Object]' ? text : 'The camera could not start. Retry, or check the browser settings.';
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(new Error('The camera did not start in time. Allow the camera prompt, then retry.')),
      ms,
    );
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

async function teardown(scanner: Html5QrcodeInstance | null) {
  if (!scanner) return;
  try {
    await scanner.stop();
  } catch {
    /* not running */
  }
  try {
    scanner.clear();
  } catch {
    /* already cleared */
  }
}

/**
 * Continuous parcel scanner for the hub. The camera decodes QR codes and
 * barcodes without any button press. When a parcel's code is read, the
 * current frame is captured, the parcel is validated against the backend,
 * and the photo is saved to that parcel. Closing this component stops the
 * camera. Nothing is dispatched: the outgoing workflow stays manual.
 */
export function AutoCaptureScanner({
  hubId,
  onClose,
  onPhotoSaved,
  cooldownMs = DEFAULT_COOLDOWN_MS,
  releaseMs = DEFAULT_RELEASE_MS,
}: AutoCaptureScannerProps) {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const readerId = `cc-auto-capture-${reactId || 'reader'}`;
  const createCapture = useCreateScanCapture();

  const [phase, setPhase] = useState<Phase>('starting');
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [cameraAttempt, setCameraAttempt] = useState(0);
  const [paused, setPaused] = useState(false);
  const [mode, setMode] = useState<ScanMode>('qr');
  const [lastCode, setLastCode] = useState('');
  const [message, setMessage] = useState('');
  const [latestPhoto, setLatestPhoto] = useState('');
  const [sessionCount, setSessionCount] = useState(0);
  const [feed, setFeed] = useState<FeedEntry[]>([]);
  const [retryable, setRetryable] = useState<PendingCapture | null>(null);

  const scannerRef = useRef<Html5QrcodeInstance | null>(null);
  const decodeRef = useRef<(raw: string) => void>(() => undefined);
  const pausedRef = useRef(false);
  const processingRef = useRef(false);
  const activeCodeRef = useRef('');
  const lastSeenRef = useRef(0);
  const capturedAtRef = useRef(new Map<string, number>());

  const addFeed = (entry: FeedEntry) => setFeed((prev) => [entry, ...prev].slice(0, MAX_FEED));

  const save = async (pending: PendingCapture) => {
    setPhase('processing');
    try {
      const capture = await createCapture.mutateAsync(pending);
      capturedAtRef.current.set(pending.trackingNumber, Date.now());
      setRetryable(null);
      setLatestPhoto(capture.photoUrl);
      onPhotoSaved?.(capture.photoUrl);
      if (!capture.duplicate) setSessionCount((n) => n + 1);
      const detail = capture.duplicate ? 'Photo already saved for this scan.' : 'Photo saved to the parcel.';
      addFeed({ id: pending.scanEventId, trackingNumber: pending.trackingNumber, state: 'saved', photoUrl: capture.photoUrl, detail, at: Date.now() });
      setMessage(`${pending.trackingNumber}: ${detail}`);
      setPhase('saved');
      if (!capture.duplicate) toast.success(`${pending.trackingNumber} photo saved`);
    } catch (err: any) {
      const serverMessage = err?.response?.status === 404
        ? 'Photo saving is not on this server yet. The latest backend must be deployed.'
        : err?.response?.data?.message || err?.message || 'Could not save the photo.';
      if (err?.response?.status === 409) {
        capturedAtRef.current.set(pending.trackingNumber, Date.now());
        setRetryable(null);
        addFeed({ id: pending.scanEventId, trackingNumber: pending.trackingNumber, state: 'already', detail: serverMessage, at: Date.now() });
        setMessage(serverMessage);
        setPhase('already');
        return;
      }
      setRetryable(pending);
      setLatestPhoto(pending.photo);
      addFeed({ id: pending.scanEventId, trackingNumber: pending.trackingNumber, state: 'upload_failed', photoUrl: pending.photo, detail: serverMessage, at: Date.now() });
      setMessage(`${serverMessage} Retry to save this photo.`);
      setPhase('upload_failed');
      toast.error(`${pending.trackingNumber} photo not saved`, serverMessage);
    }
  };

  const runScan = async (code: string) => {
    processingRef.current = true;
    setPhase('processing');
    setLastCode(code);
    setMessage('');

    // Capture first: the frame is grabbed the moment the code was decoded.
    let frame: Promise<string>;
    try {
      frame = captureParcelFrame(readerId);
    } catch (err) {
      frame = Promise.reject(err);
    }
    frame.catch(() => undefined);
    const location = getCurrentPosition();

    try {
      let parcel: any;
      try {
        parcel = await parcelsApi.track(code);
      } catch (err: any) {
        const detail = err?.response?.status === 404
          ? `No parcel found for ${code}.`
          : err?.response?.data?.message || 'Parcel lookup failed. Try again.';
        addFeed({ id: newScanEventId(), trackingNumber: code, state: 'failed', detail, at: Date.now() });
        setMessage(detail);
        setPhase('failed');
        return;
      }

      const trackingNumber: string = parcel?.trackingNumber || code;
      let photo: string;
      try {
        photo = await frame;
      } catch (err: any) {
        const detail = `Photo could not be captured: ${err?.message || 'camera error'}`;
        addFeed({ id: newScanEventId(), trackingNumber, state: 'failed', detail, at: Date.now() });
        setMessage(detail);
        setPhase('failed');
        return;
      }

      const coords = await location;
      await save({
        hubId,
        scanEventId: newScanEventId(),
        photo,
        parcelId: parcel?.id,
        trackingNumber,
        ...(coords ?? {}),
      });
    } finally {
      processingRef.current = false;
    }
  };

  const handleDecode = (raw: string) => {
    if (pausedRef.current || processingRef.current) return;
    const code = extractTrackingNumber(raw);
    if (!code) return;

    const now = Date.now();
    // The same parcel still in front of the camera is one scan event.
    if (code === activeCodeRef.current && now - lastSeenRef.current < releaseMs) {
      lastSeenRef.current = now;
      return;
    }
    activeCodeRef.current = code;
    lastSeenRef.current = now;

    const lastCaptured = capturedAtRef.current.get(code);
    if (lastCaptured && now - lastCaptured < cooldownMs) {
      setLastCode(code);
      setMessage(`${code} was photographed moments ago. Move on to the next parcel.`);
      setPhase('already');
      return;
    }

    try {
      navigator.vibrate?.(60);
    } catch {
      /* vibration is optional */
    }
    void runScan(code);
  };

  useEffect(() => {
    decodeRef.current = handleDecode;
  });

  useEffect(() => {
    let cancelled = false;
    setCameraError('');
    setCameraReady(false);
    setPhase(pausedRef.current ? 'paused' : 'starting');

    const start = async () => {
      let scanner: Html5QrcodeInstance | null = null;
      try {
        const mod = await import('html5-qrcode');
        if (cancelled) return;
        const { Html5Qrcode, Html5QrcodeSupportedFormats: F } = mod;
        const formats = mode === 'qr'
          ? [F.QR_CODE]
          : [F.CODE_128, F.CODE_39, F.CODE_93, F.CODABAR, F.EAN_13, F.EAN_8, F.ITF, F.UPC_A, F.UPC_E];
        scanner = new Html5Qrcode(readerId, { verbose: false, formatsToSupport: formats });
        scannerRef.current = scanner;
        await withTimeout(
          scanner.start(
            { facingMode: 'environment' },
            {
              fps: 10,
              // QR: square area (close codes fit, small decode image). Barcode: wide area.
              qrbox: (w: number, h: number) => {
                if (mode === 'barcode') {
                  return {
                    width: Math.max(1, Math.floor(w * 0.92)),
                    height: Math.max(1, Math.floor(h * 0.6)),
                  };
                }
                const size = Math.max(1, Math.floor(Math.min(w, h) * 0.92));
                return { width: size, height: size };
              },
            },
            (decoded) => {
              if (!cancelled) decodeRef.current(decoded);
            },
            () => undefined,
          ),
          CAMERA_START_TIMEOUT_MS,
        );
        if (cancelled) {
          await teardown(scanner);
          return;
        }
        setCameraReady(true);
        setPhase(pausedRef.current ? 'paused' : 'scanning');
      } catch (err) {
        if (cancelled) return;
        scannerRef.current = null;
        void teardown(scanner);
        setCameraError(describeCameraError(err));
      }
    };

    void start();

    return () => {
      cancelled = true;
      const scanner = scannerRef.current;
      scannerRef.current = null;
      setCameraReady(false);
      void teardown(scanner);
    };
  }, [cameraAttempt, readerId, mode]);

  const togglePause = () => {
    const next = !pausedRef.current;
    pausedRef.current = next;
    setPaused(next);
    try {
      if (next) scannerRef.current?.pause(true);
      else scannerRef.current?.resume();
    } catch {
      /* camera not running */
    }
    if (!processingRef.current) setPhase(next ? 'paused' : 'scanning');
  };

  const retryUpload = async () => {
    if (!retryable || processingRef.current) return;
    processingRef.current = true;
    try {
      await save(retryable);
    } finally {
      processingRef.current = false;
    }
  };

  const meta = PHASE_META[phase];
  const showOverlay = !cameraReady || !!cameraError;

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold text-foreground">Automatic parcel photo scanner</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Point the camera at a parcel. Its photo is taken when the code is read and saved to that parcel.
          </p>
        </div>
        {onClose && (
          <Button variant="ghost" size="sm" icon={<X className="h-4 w-4" />} onClick={onClose}>
            Close
          </Button>
        )}
      </CardHeader>

      <CardContent className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="relative mx-auto min-h-[300px] w-full max-w-sm overflow-hidden rounded-2xl border border-border bg-black shadow-card">
          <div id={readerId} className="min-h-[300px] w-full" style={{ border: 'none' }} />
          {/* Natural video aspect (no object-fit crop): html5-qrcode maps the decode box from the displayed size to the stream. */}
          <style>{`#${readerId} video { width: 100%; height: auto; display: block; } #${readerId} { border: none !important; }`}</style>

          {cameraReady && !cameraError && (
            <div className="pointer-events-none absolute inset-x-8 top-1/2 z-10 h-px animate-pulse bg-primary shadow-[0_0_14px_2px_rgba(0,107,69,0.7)]" />
          )}

          {showOverlay && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/90 p-6 text-center">
              {cameraError ? (
                <>
                  <AlertCircle className="h-7 w-7 text-destructive" />
                  <p className="text-sm text-white">{cameraError}</p>
                  <Button size="sm" variant="outline" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={() => setCameraAttempt((n) => n + 1)}>
                    Retry camera
                  </Button>
                </>
              ) : (
                <>
                  <Loader2 className="h-6 w-6 animate-spin text-white" />
                  <p className="text-sm text-white">Starting camera…</p>
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium ${TONE_CLASS[meta.tone]}`}>
              {phase === 'scanning' && <span className="h-2 w-2 animate-pulse rounded-full bg-primary" aria-hidden />}
              {phase === 'processing' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {meta.label}
            </span>
            <span className="text-sm text-muted-foreground">
              Photos saved this session: <span className="font-semibold text-foreground">{sessionCount}</span>
            </span>
          </div>

          <div className="inline-flex w-full rounded-xl bg-muted p-1" role="group" aria-label="Code type">
            {(['qr', 'barcode'] as ScanMode[]).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
                className={`flex-1 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  mode === m ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {m === 'qr' ? 'QR code' : 'Barcode'}
              </button>
            ))}
          </div>

          <div className="rounded-xl border border-border bg-background p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Last scanned</p>
            <p className="mt-1 break-all font-mono text-sm font-medium text-primary">{lastCode || '—'}</p>
            {message && (
              <p className={`mt-2 text-sm ${phase === 'failed' || phase === 'upload_failed' ? 'text-destructive' : 'text-muted-foreground'}`}>{message}</p>
            )}
          </div>

          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-border bg-muted">
            {latestPhoto ? (
              <img src={latestPhoto} alt="Latest captured parcel" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
                <Camera className="h-6 w-6" />
                The captured parcel photo appears here after each scan.
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              icon={paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              onClick={togglePause}
              disabled={!cameraReady || !!cameraError}
            >
              {paused ? 'Resume scanning' : 'Pause scanning'}
            </Button>
            {retryable && (
              <Button variant="primary" size="sm" icon={<RefreshCw className="h-4 w-4" />} onClick={retryUpload} disabled={createCapture.isPending}>
                Retry save
              </Button>
            )}
          </div>

          <div className="min-h-0 flex-1">
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Session log</p>
            {feed.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground">
                No parcels scanned yet.
              </p>
            ) : (
              <ul className="max-h-64 divide-y divide-border overflow-y-auto rounded-xl border border-border bg-card">
                {feed.map((entry) => (
                  <li key={entry.id} className="flex items-center gap-3 px-3 py-2">
                    {entry.photoUrl ? (
                      <img src={entry.photoUrl} alt="" className="h-10 w-14 shrink-0 rounded-md border border-border object-cover" />
                    ) : (
                      <div className="flex h-10 w-14 shrink-0 items-center justify-center rounded-md border border-dashed border-border text-muted-foreground">
                        <Camera className="h-4 w-4" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-mono text-sm font-medium text-foreground">{entry.trackingNumber}</p>
                      <p className="truncate text-xs text-muted-foreground">{entry.detail}</p>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">{format(new Date(entry.at), 'hh:mm:ss a')}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default AutoCaptureScanner;
