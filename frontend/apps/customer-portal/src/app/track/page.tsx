'use client';

import { Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { TrackingSearch } from '@/components/TrackingSearch';
import { Package } from 'lucide-react';

function TrackContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const trackingParam = searchParams.get('tracking');

  useEffect(() => {
    if (trackingParam?.trim()) {
      router.replace(`/track/${trackingParam.trim()}`);
    }
  }, [trackingParam, router]);

  return (
    <div className="container-page py-20">
      <div className="max-w-2xl mx-auto text-center">
        <div className="w-16 h-16 rounded-2xl bg-pn-50 flex items-center justify-center mx-auto mb-6">
          <Package className="h-8 w-8 text-pn-600" />
        </div>
        <h1 className="text-3xl sm:text-4xl font-bold text-warm-900 mb-4 tracking-tight">Track Your Parcel</h1>
        <p className="text-warm-400 mb-10 text-lg">
          Enter your tracking number to see the current status and delivery timeline.
        </p>
        <TrackingSearch large />
      </div>
    </div>
  );
}

export default function TrackPage() {
  return (
    <Suspense fallback={<div className="container-page py-20 text-center text-warm-400">Loading...</div>}>
      <TrackContent />
    </Suspense>
  );
}
