'use client';

import { useEffect, useState } from 'react';
import { Banknote } from 'lucide-react';
import { fetchSiteConfig } from '@/lib/api';

export default function DeliveryRates() {
  const [rates, setRates] = useState<{ insideDhaka: number; outsideDhaka: number; codFeePercent: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchSiteConfig().then((config) => {
      if (cancelled) return;
      setRates(config?.deliveryCharges ?? null);
    });
    return () => { cancelled = true; };
  }, []);

  const inside = rates?.insideDhaka ?? 60;
  const outside = rates?.outsideDhaka ?? 100;
  const cod = rates?.codFeePercent ?? 1;

  return (
    <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4 text-sm">
      <span className="inline-flex items-center gap-2 rounded-full bg-primary-50 border border-primary-200 px-4 py-1.5 font-semibold text-primary-700">
        <Banknote className="w-4 h-4" />
        Inside Dhaka from ৳{inside}
      </span>
      <span className="inline-flex items-center gap-2 rounded-full bg-primary-50 border border-primary-200 px-4 py-1.5 font-semibold text-primary-700">
        Outside Dhaka from ৳{outside}
      </span>
      <span className="inline-flex items-center gap-2 rounded-full bg-gray-50 border border-gray-200 px-4 py-1.5 font-semibold text-gray-700">
        COD fee {cod}%
      </span>
      <span className="text-xs text-gray-400">Live rates from our system</span>
    </div>
  );
}
