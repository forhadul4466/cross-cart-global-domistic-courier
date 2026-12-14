'use client';
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { Html5Qrcode as Html5QrcodeInstance } from 'html5-qrcode';
import {
  AlertCircle,
  CheckCircle2,
  CornerDownLeft,
  Keyboard,
  Loader2,
  QrCode,
  RefreshCw,
  ScanLine,
  SwitchCamera,
} from 'lucide-react';
import { cn } from '@crosscart/utils';
import { Input } from '../primitives/input';
import { Button } from '../primitives/button';

/** Pull the tracking number out of whatever a scanner emits (labels, URLs, raw codes). */
export const extractTrackingNumber = (raw: string): string => {
  const cleaned = raw.trim().replace(/\*/g, '');
  const match = cleaned.match(/CC[A-Z0-9]+/i);
  return (match ? match[0].toUpperCase() : cleaned).trim();
};

const MAX_CAPTURE_EDGE_PX = 1600;

/** Encode a canvas or bitmap as a JPEG data URL (longest edge capped). */
function encodeJpegFrame(source: CanvasImageSource, width: number, height: number): string {
  const scale = Math.min(1, MAX_CAPTURE_EDGE_PX / Math.max(width, height));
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
 * Photograph the parcel from a live camera video element. The frame is copied
 * synchronously when called, so call it at the moment a code is decoded. Uses
 * ImageCapture when the browser supports it, otherwise the live frame.
 */
export function captureVideoFrame(video: HTMLVideoElement): Promise<string> {
  if (video.readyState < 2 || video.videoWidth === 0) {
    return Promise.reject(new Error('The camera frame is not ready. Hold the parcel steady and try again.'));
  }
  const { videoWidth: width, videoHeight: height } = video;
  try {
    const liveCanvas = document.createElement('canvas');
    liveCanvas.width = width;
    liveCanvas.height = height;
    liveCanvas.getContext('2d')?.drawImage(video, 0, 0, width, height);
    const liveFrame = encodeJpegFrame(liveCanvas, width, height);

    const track = (video.srcObject as MediaStream | null)?.getVideoTracks?.()[0];
    const ImageCaptureCtor = (window as any).ImageCapture;
    if (!track || typeof ImageCaptureCtor !== 'function') return Promise.resolve(liveFrame);

    return new ImageCaptureCtor(track)
      .takePhoto()
      .then((still: Blob) => createImageBitmap(still))
      .then((bitmap: ImageBitmap) => encodeJpegFrame(bitmap, bitmap.width, bitmap.height))
      .catch(() => liveFrame);
  } catch (err) {
    return Promise.reject(err);
  }
}

export type CodeScannerMode = 'manual' | 'barcode' | 'qr';

/** Extra data passed with a scan when `captureFrame` is enabled. */
export interface ScanCapture {
  /** JPEG data URL of the camera frame taken when the code was decoded. */
  photo?: string;
}

export interface CodeScannerProps {
  /**
   * Called with the normalised code. Return a promise to keep the scanner in a
   * loading state until the backend request settles (the spinner starts as soon
   * as a code is captured and stops when this promise resolves/rejects).
   */
  onScan: (code: string, capture?: ScanCapture) => void | Promise<unknown>;
  /**
   * Photograph the parcel from the camera the moment a camera code is decoded.
   * The photo is passed to `onScan` as `capture.photo`. Ignored for manual entry.
   */
  captureFrame?: boolean;
  placeholder?: string;
  /** Custom helper line shown under the field/camera. */
  hint?: string;
  /** Per-mode helper lines; take precedence over `hint` for the active mode. */
  hints?: Partial<Record<CodeScannerMode, string>>;
  disabled?: boolean;
  /** External request that is still in flight (e.g. parcel lookup) — keeps the spinner visible. */
  busy?: boolean;
  /** Modes to show. Defaults to manual + camera barcode + camera QR. */
  modes?: CodeScannerMode[];
  defaultMode?: CodeScannerMode;
  /** Normalises the raw scanner value. Defaults to `extractTrackingNumber`. */
  normalize?: (raw: string) => string;
  /** Ignore the same code within this window (ms). Defaults to 2500. */
  dedupeMs?: number;
  autoFocus?: boolean;
  className?: string;
}

type ScanStatus = 'idle' | 'processing' | 'success' | 'error';

const DEFAULT_MODES: CodeScannerMode[] = ['manual', 'barcode', 'qr'];

const MODE_META: Record<CodeScannerMode, { label: string; icon: React.ReactNode; hint: string }> = {
  manual: {
    label: 'Manual',
    icon: <Keyboard className="h-4 w-4" />,
    hint: 'Keep the cursor in the field and scan with a barcode gun (Enter submits), or type the tracking number.',
  },
  barcode: {
    label: 'Barcode',
    icon: <ScanLine className="h-4 w-4" />,
    hint: 'Point the camera at the parcel label barcode (Code 128, Code 39/93, EAN, UPC, Codabar).',
  },
  qr: {
    label: 'QR code',
    icon: <QrCode className="h-4 w-4" />,
    hint: 'Point the camera at the parcel QR code.',
  },
};

const STATUS_STYLES: Record<Exclude<ScanStatus, 'idle'>, string> = {
  processing: 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200',
  success:
    'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200',
  error: 'border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200',
};

/**
 * Shared barcode / QR scanner used by the hub, operations and rider panels.
 *
 * - Captures a code from a scan gun (manual field), the camera, or keyboard.
 * - Shows a spinner the moment a code is captured and keeps it until `onScan`'s
 *   promise settles (or the external `busy` prop turns false), then reports
 *   success/failure and lets the user rescan.
 */
export function CodeScanner({
  onScan,
  placeholder,
  hint,
  hints,
  disabled,
  busy,
  modes,
  defaultMode = 'manual',
  normalize,
  dedupeMs = 2500,
  autoFocus = true,
  className,
  captureFrame = false,
}: CodeScannerProps) {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const readerId = `cc-code-scanner-${reactId || 'reader'}`;

  const visibleModes = modes && modes.length > 0 ? modes : DEFAULT_MODES;
  const [mode, setMode] = useState<CodeScannerMode>(() => {
    if (defaultMode && visibleModes.includes(defaultMode)) return defaultMode;
    return visibleModes[0] ?? 'manual';
  });
  const [value, setValue] = useState('');
  const [status, setStatus] = useState<ScanStatus>('idle');
  const [lastCode, setLastCode] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [processing, setProcessing] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraAttempt, setCameraAttempt] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const scannerRef = useRef<Html5QrcodeInstance | null>(null);
  const onScanRef = useRef(onScan);
  const busyRef = useRef(!!busy);
  const disabledRef = useRef(!!disabled);
  const modeRef = useRef(mode);
  const lastCodeRef = useRef('');
  const processingRef = useRef(false);
  const cameraReadyRef = useRef(false);
  const mountedRef = useRef(true);
  const lastScanRef = useRef<{ value: string; at: number }>({ value: '', at: 0 });
  const decodedHandlerRef = useRef<(raw: string) => void>(() => undefined);
  const normalizeRef = useRef(normalize);
  const dedupeMsRef = useRef(dedupeMs);
  const captureFrameRef = useRef(captureFrame);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);
  useEffect(() => {
    captureFrameRef.current = captureFrame;
  }, [captureFrame]);
  useEffect(() => {
    busyRef.current = !!busy;
  }, [busy]);
  useEffect(() => {
    disabledRef.current = !!disabled;
  }, [disabled]);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  useEffect(() => {
    lastCodeRef.current = lastCode;
  }, [lastCode]);
  useEffect(() => {
    cameraReadyRef.current = cameraReady;
  }, [cameraReady]);
  useEffect(() => {
    normalizeRef.current = normalize;
    dedupeMsRef.current = dedupeMs;
  }, [normalize, dedupeMs]);

  // Keep the scan-gun field focused once an external lookup finishes, so the
  // next trigger pull lands in the input without an extra tap.
  const wasBusyRef = useRef(false);
  useEffect(() => {
    if (wasBusyRef.current && !busy && !disabled && mode === 'manual') {
      inputRef.current?.focus();
    }
    wasBusyRef.current = !!busy;
  }, [busy, disabled, mode]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  /** Capture a code, show the spinner immediately and wait for the backend. */
  const processCode = useCallback(async (raw: string, force = false) => {
    const normalizeFn = normalizeRef.current ?? extractTrackingNumber;
    const code = normalizeFn(raw);
    if (!code || disabledRef.current || processingRef.current || busyRef.current) return;

    const now = Date.now();
    const cooldown = dedupeMsRef.current ?? 2500;
    if (!force && lastScanRef.current.value === code && now - lastScanRef.current.at < cooldown) return;

    lastScanRef.current = { value: code, at: now };
    processingRef.current = true;
    setProcessing(true);
    setStatus('processing');
    setErrorMessage('');
    setLastCode(code);
    lastCodeRef.current = code;
    if (modeRef.current === 'manual') setValue('');
    try {
      navigator.vibrate?.(60);
    } catch {
      /* vibration is optional */
    }

    // Photograph the parcel first, before the feed is frozen, so the frame is
    // the one the code was read from.
    let capture: ScanCapture | undefined;
    if (captureFrameRef.current && modeRef.current !== 'manual') {
      const video = document.getElementById(readerId)?.querySelector('video') as HTMLVideoElement | null;
      if (video) {
        try {
          capture = { photo: await captureVideoFrame(video) };
        } catch {
          capture = undefined;
        }
      }
    }

    // Freeze the camera feed while the backend is working so the same code
    // cannot be submitted twice from consecutive frames.
    const scanner = scannerRef.current;
    if (scanner && cameraReadyRef.current) {
      try {
        scanner.pause(true);
      } catch {
        /* scanner may already be stopping */
      }
    }

    try {
      await onScanRef.current(code, capture);
      if (mountedRef.current) setStatus('success');
    } catch (err: any) {
      if (mountedRef.current) {
        setStatus('error');
        setErrorMessage(err?.response?.data?.message || err?.message || 'Something went wrong. Please try again.');
      }
    } finally {
      processingRef.current = false;
      if (mountedRef.current) {
        setProcessing(false);
        if (modeRef.current === 'manual') inputRef.current?.focus();
      }
      if (scanner && cameraReadyRef.current && !busyRef.current) {
        try {
          scanner.resume();
        } catch {
          /* scanner may already be stopping */
        }
      }
    }
  }, [readerId]);

  useEffect(() => {
    decodedHandlerRef.current = (raw: string) => {
      void processCode(raw);
    };
  }, [processCode]);

  // Pause the camera whenever an external request is in flight.
  useEffect(() => {
    const scanner = scannerRef.current;
    if (!scanner || !cameraReady) return;
    try {
      if (busy || processing) scanner.pause(true);
      else scanner.resume();
    } catch {
      /* scanner may still be starting or stopping */
    }
  }, [busy, processing, cameraReady]);

  // Auto-clear the success/error banner.
  useEffect(() => {
    if (busy || (status !== 'success' && status !== 'error')) return;
    const timer = window.setTimeout(() => setStatus('idle'), status === 'success' ? 3000 : 5000);
    return () => window.clearTimeout(timer);
  }, [status, busy]);

  // Keep the camera lifecycle in one effect: switching modes (or retrying,
  // flipping the camera) tears the old scanner down before starting a new one.
  useEffect(() => {
    if (mode === 'manual' || disabled) {
      setCameraReady(false);
      return;
    }

    let cancelled = false;
    setCameraReady(false);
    setCameraError('');

    const start = async () => {
      try {
        const mod = await import('html5-qrcode');
        if (cancelled) return;

        const { Html5Qrcode, Html5QrcodeSupportedFormats } = mod;
        const formats =
          mode === 'barcode'
            ? [
                Html5QrcodeSupportedFormats.CODE_128,
                Html5QrcodeSupportedFormats.CODE_39,
                Html5QrcodeSupportedFormats.CODE_93,
                Html5QrcodeSupportedFormats.CODABAR,
                Html5QrcodeSupportedFormats.EAN_13,
                Html5QrcodeSupportedFormats.EAN_8,
                Html5QrcodeSupportedFormats.ITF,
                Html5QrcodeSupportedFormats.UPC_A,
                Html5QrcodeSupportedFormats.UPC_E,
              ]
            : [Html5QrcodeSupportedFormats.QR_CODE];

        const scanner = new Html5Qrcode(readerId, { verbose: false, formatsToSupport: formats });
        scannerRef.current = scanner;

        const qrbox = (viewfinderWidth: number, viewfinderHeight: number) => {
          // html5-qrcode only decodes inside this box, so it must be large
          // enough for a QR code held close to the camera.
          if (mode === 'barcode') {
            return {
              width: Math.max(1, Math.floor(viewfinderWidth * 0.92)),
              height: Math.max(1, Math.floor(viewfinderHeight * 0.6)),
            };
          }
          const size = Math.max(1, Math.floor(Math.min(viewfinderWidth, viewfinderHeight) * 0.92));
          return { width: size, height: size };
        };

        await scanner.start(
          { facingMode },
          { fps: 10, qrbox },
          (decoded) => {
            if (!cancelled) decodedHandlerRef.current(decoded);
          },
          () => {
            /* per-frame "no code found" — silence */
          },
        );

        if (cancelled) {
          try {
            await scanner.stop();
          } catch {
            /* scanner was stopped while starting */
          }
          try {
            scanner.clear();
          } catch {
            /* already cleared */
          }
          return;
        }

        setCameraReady(true);
        cameraReadyRef.current = true;
      } catch (err: any) {
        if (cancelled) return;
        const failedScanner = scannerRef.current;
        scannerRef.current = null;
        if (failedScanner) {
          try {
            failedScanner.clear();
          } catch {
            /* nothing to clear */
          }
        }
        setCameraReady(false);
        cameraReadyRef.current = false;
        setCameraError(err?.message || 'Camera is not available — check permission or use manual entry.');
      }
    };

    void start();

    return () => {
      cancelled = true;
      setCameraReady(false);
      cameraReadyRef.current = false;
      const scanner = scannerRef.current;
      scannerRef.current = null;
      if (scanner) {
        try {
          scanner
            .stop()
            .catch(() => undefined)
            .finally(() => {
              try {
                scanner.clear();
              } catch {
                /* already cleared */
              }
            });
        } catch {
          try {
            scanner.clear();
          } catch {
            /* already cleared */
          }
        }
      }
    };
  }, [mode, disabled, facingMode, cameraAttempt, readerId]);

  const effectiveStatus: ScanStatus = busy ? 'processing' : status;
  const showStatus = effectiveStatus !== 'idle';
  const isProcessing = processing || !!busy;
  const activeHint = hints?.[mode] || hint || MODE_META[mode].hint;

  return (
    <div className={cn('space-y-3', className)}>
      {visibleModes.length > 1 && (
        <div className="inline-flex w-full flex-wrap gap-1 rounded-xl bg-gray-100 p-1 dark:bg-gray-800">
          {visibleModes.map((m) => (
            <button
              key={m}
              type="button"
              disabled={disabled}
              aria-pressed={mode === m}
              onClick={() => {
                setStatus('idle');
                setErrorMessage('');
                setValue('');
                setMode(m);
              }}
              className={cn(
                'inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60',
                mode === m
                  ? 'bg-white text-primary shadow-sm dark:bg-gray-700 dark:text-white'
                  : 'text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white',
              )}
            >
              {MODE_META[m].icon}
              <span className="whitespace-nowrap">{MODE_META[m].label}</span>
            </button>
          ))}
        </div>
      )}

      {mode === 'manual' ? (
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            void processCode(value);
          }}
        >
          <div className="flex-1">
            <Input
              ref={inputRef}
              aria-label="Tracking number"
              placeholder={placeholder || 'Scan barcode / QR or enter tracking number...'}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              icon={
                isProcessing ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanLine className="h-4 w-4" />
              }
              clearable
              onClear={() => setValue('')}
              autoFocus={autoFocus}
              disabled={disabled || isProcessing}
            />
          </div>
          <Button
            type="submit"
            className="sm:w-auto"
            disabled={disabled || isProcessing || !value.trim()}
            loading={isProcessing}
            icon={<CornerDownLeft className="h-4 w-4" />}
          >
            {isProcessing ? 'Processing...' : 'Submit'}
          </Button>
        </form>
      ) : (
        <div className="space-y-2">
          <div
            className="relative mx-auto w-full max-w-sm overflow-hidden rounded-2xl border border-gray-800 bg-gray-950 shadow-sm"
            style={{ minHeight: 260 }}
          >
            <div id={readerId} className="min-h-[clamp(12rem,42vh,26rem)] w-full" style={{ border: 'none' }} />
            <style>{`#${readerId} video { width: 100%; height: auto; display: block; } #${readerId} { border: none !important; }`}</style>

            {cameraReady && !cameraError && !isProcessing && (
              <div className="pointer-events-none absolute inset-x-8 top-1/2 z-10 h-px animate-pulse bg-emerald-400 shadow-[0_0_14px_2px_rgba(52,211,153,0.7)]" />
            )}

            {cameraReady && !cameraError && (
              <button
                type="button"
                title="Switch camera"
                aria-label="Switch camera"
                onClick={() => setFacingMode((current) => (current === 'environment' ? 'user' : 'environment'))}
                className="absolute right-2 top-2 z-10 rounded-full bg-black/60 p-2 text-white backdrop-blur transition hover:bg-black/80"
              >
                <SwitchCamera className="h-4 w-4" />
              </button>
            )}

            {!cameraReady && !cameraError && (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-gray-950/90 text-center">
                <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
                <p className="text-sm text-gray-300">Starting camera...</p>
              </div>
            )}

            {cameraError && (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-gray-950/95 p-6 text-center">
                <AlertCircle className="h-7 w-7 text-red-400" />
                <p className="text-sm text-gray-200">{cameraError}</p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    icon={<RefreshCw className="h-3.5 w-3.5" />}
                    onClick={() => setCameraAttempt((attempt) => attempt + 1)}
                  >
                    Retry camera
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-gray-200 hover:bg-white/10 hover:text-white"
                    onClick={() => setMode('manual')}
                  >
                    Use manual
                  </Button>
                </div>
              </div>
            )}

            {cameraReady && !cameraError && isProcessing && (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-gray-950/75 p-6 text-center backdrop-blur-[2px]">
                <Loader2 className="h-8 w-8 animate-spin text-white" />
                <p className="text-sm font-medium text-white">{busy ? 'Waiting for response...' : 'Processing scan...'}</p>
                {lastCode && (
                  <p className="rounded-md bg-white/10 px-2 py-1 font-mono text-xs text-gray-200">{lastCode}</p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {showStatus && (
        <div
          role="status"
          aria-live="polite"
          className={cn(
            'flex items-start gap-2 rounded-xl border px-3 py-2 text-sm',
            STATUS_STYLES[effectiveStatus as Exclude<ScanStatus, 'idle'>],
          )}
        >
          {effectiveStatus === 'processing' && <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" />}
          {effectiveStatus === 'success' && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
          {effectiveStatus === 'error' && <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />}
          <div className="min-w-0 flex-1">
            <p className="font-medium">
              {effectiveStatus === 'processing'
                ? 'Processing scan...'
                : effectiveStatus === 'success'
                  ? 'Scan captured'
                  : 'Scan failed'}
            </p>
            {effectiveStatus === 'error' ? (
              <p className="mt-0.5 break-words text-xs opacity-90">{errorMessage}</p>
            ) : (
              lastCode && <p className="mt-0.5 break-all font-mono text-xs opacity-80">{lastCode}</p>
            )}
          </div>
          {effectiveStatus === 'error' && lastCode && (
            <button
              type="button"
              onClick={() => void processCode(lastCodeRef.current, true)}
              className="shrink-0 text-xs font-semibold underline underline-offset-2"
            >
              Retry
            </button>
          )}
        </div>
      )}

      <p className={cn('text-xs text-gray-400', mode !== 'manual' && 'text-center')}>{activeHint}</p>
    </div>
  );
}

export default CodeScanner;
