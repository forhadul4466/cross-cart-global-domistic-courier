'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Search, ArrowRight } from 'lucide-react';

interface Props {
  defaultValue: string;
}

export function TrackingResultInput({ defaultValue }: Props) {
  const [value, setValue] = useState(defaultValue);
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const id = value.trim();
    if (id) {
      setLoading(true);
      router.push(`/track/${encodeURIComponent(id)}`);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row">
      <div className="relative flex-1">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Enter tracking ID"
          className="input-base pl-10"
        />
      </div>
      <button
        type="submit"
        disabled={loading}
        className="btn-primary shrink-0 !px-6"
      >
        <Search className="w-4 h-4" />
        Track Again
        <ArrowRight className="w-4 h-4" />
      </button>
    </form>
  );
}
