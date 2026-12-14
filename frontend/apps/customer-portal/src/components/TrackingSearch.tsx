'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Search, Package } from 'lucide-react';

export function TrackingSearch({
  large = false,
  variant = 'light',
  className = '',
}: {
  large?: boolean;
  variant?: 'light' | 'dark';
  className?: string;
}) {
  const router = useRouter();
  const [trackingId, setTrackingId] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = trackingId.trim();
    if (val) router.push(`/track/${val}`);
  };

  const dark = variant === 'dark';

  return (
    <form onSubmit={handleSubmit} className={className}>
      <div className={`relative ${large ? 'max-w-xl mx-auto' : 'max-w-md'}`}>
        <div className="absolute inset-y-0 left-0 flex items-center pl-5 pointer-events-none">
          <Package className={`${large ? 'h-6 w-6' : 'h-5 w-5'} ${dark ? 'text-white/50' : 'text-warm-400'}`} />
        </div>
        <input
          type="text"
          value={trackingId}
          onChange={(e) => setTrackingId(e.target.value)}
          placeholder="Enter tracking number"
          className={`block w-full rounded-2xl pl-14 pr-28 focus:outline-none transition-shadow ${
            large ? 'h-16 text-lg' : 'h-12 text-sm'
          } ${
            dark
              ? 'bg-white/10 backdrop-blur-sm text-white placeholder:text-white/50 border border-white/20 focus:ring-2 focus:ring-white/30'
              : 'bg-white text-warm-900 placeholder:text-warm-400 border border-warm-200 shadow-lg shadow-warm-900/5 focus:border-pn-500 focus:ring-2 focus:ring-pn-500/20'
          }`}
        />
        <button
          type="submit"
          className={`absolute inset-y-1.5 right-1.5 flex items-center justify-center gap-1.5 rounded-xl text-sm font-medium transition-colors ${
            large ? 'px-6' : 'px-4'
          } ${
            dark
              ? 'bg-white/20 text-white hover:bg-white/30'
              : 'bg-pn-600 text-white hover:bg-pn-700'
          }`}
        >
          <Search className={`${large ? 'h-5 w-5' : 'h-4 w-4'}`} />
          {large && <span className="hidden sm:inline">Track</span>}
        </button>
      </div>
    </form>
  );
}
