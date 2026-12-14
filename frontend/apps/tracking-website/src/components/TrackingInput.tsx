'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Search, ArrowRight } from 'lucide-react';

export function TrackingInput() {
  const [trackingId, setTrackingId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const id = trackingId.trim();

    if (!id) {
      setError('Please enter a tracking ID.');
      return;
    }

    if (id.length < 4) {
      setError('Tracking ID must be at least 4 characters.');
      return;
    }

    setError(null);
    router.push(`/track/${encodeURIComponent(id)}`);
  }

  return (
    <form onSubmit={handleSubmit} className="w-full max-w-2xl mx-auto">
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={trackingId}
            onChange={(e) => {
              setTrackingId(e.target.value);
              if (error) setError(null);
            }}
            placeholder="Enter tracking ID (e.g., CC-1234567890)"
            className="input-base !py-4 pl-12 !text-base"
          />
        </div>
        <button
          type="submit"
          className="btn-primary !px-8 !py-4"
        >
          <Search className="w-5 h-5" />
          Track
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </form>
  );
}
