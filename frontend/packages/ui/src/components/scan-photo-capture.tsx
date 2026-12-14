'use client';
import React, { useRef, useState } from 'react';
import { Camera, RefreshCw, X } from 'lucide-react';

export interface ScanPhotoCaptureProps {
  value?: string;
  onChange: (value: string) => void;
  label?: string;
  hint?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read image'));
    reader.readAsDataURL(file);
  });
}

async function compress(file: File, maxSize = 1000, quality = 0.7): Promise<string> {
  const dataUrl = await readAsDataUrl(file);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas not supported'));
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => reject(new Error('Could not read image'));
    img.src = dataUrl;
  });
}

/**
 * Camera / file capture used as evidence for a parcel scan. The image is
 * compressed before it is sent to the API so a scan photo stays small.
 */
export function ScanPhotoCapture({
  value,
  onChange,
  label = 'Scan photo',
  hint = 'Take a photo of the parcel at the scan point.',
  required = false,
  disabled = false,
  className = '',
}: ScanPhotoCaptureProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleFile = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      onChange(await compress(file));
    } catch {
      setError('Could not read the photo. Try again.');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className={className}>
      <div className="mb-1 flex items-center justify-between gap-2">
        <label className="block text-sm font-medium text-gray-700">
          {label} {required ? <span className="text-red-500">*</span> : null}
        </label>
        {value ? (
          <button
            type="button"
            className="inline-flex items-center gap-1 text-xs font-medium text-gray-500 hover:text-gray-700"
            onClick={() => onChange('')}
            disabled={disabled || busy}
          >
            <X className="h-3.5 w-3.5" /> Remove
          </button>
        ) : null}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => void handleFile(e.target.files?.[0])}
      />

      {value ? (
        <div className="flex items-start gap-3 rounded-lg border border-gray-200 p-2">
          <img src={value} alt="Scan evidence" className="h-20 w-20 rounded-md object-cover" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-emerald-700">Photo captured</p>
            <p className="mt-0.5 text-xs text-gray-500">Stored against this parcel scan.</p>
            <button
              type="button"
              className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              onClick={() => inputRef.current?.click()}
              disabled={disabled || busy}
            >
              <RefreshCw className="h-3.5 w-3.5" /> Retake
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={disabled || busy}
          className="flex w-full flex-col items-center justify-center rounded-lg border-2 border-dashed border-gray-300 px-4 py-4 text-center transition-colors hover:border-primary disabled:opacity-60"
        >
          <Camera className="mb-1 h-6 w-6 text-gray-400" />
          <span className="text-sm font-medium text-gray-700">{busy ? 'Processing photo…' : 'Take / upload photo'}</span>
          <span className="mt-0.5 text-xs text-gray-500">{hint}</span>
        </button>
      )}
      {error ? <p className="mt-1 text-xs text-red-600">{error}</p> : null}
    </div>
  );
}
