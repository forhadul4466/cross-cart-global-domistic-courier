'use client';

import type { ParcelStatus } from '@crosscart/types';
import { formatDateTime } from '@crosscart/utils';
import { Package } from 'lucide-react';
import { STATUS_META, statusLabel } from '@/lib/status';

interface ParcelStatusCardProps {
  status: ParcelStatus;
  trackingNumber: string;
  createdAt: string;
  estimatedDelivery?: string;
  currentLocation?: string;
}

export function ParcelStatusCard({
  status,
  trackingNumber,
  createdAt,
  estimatedDelivery,
  currentLocation,
}: ParcelStatusCardProps) {
  const meta = STATUS_META[status];

  return (
    <div className="card overflow-hidden">
      <div className={`h-1.5 ${meta?.dot || 'bg-primary-600'}`} />
      <div className="p-6 lg:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
          <div>
            <p className="text-xs text-slate-400 uppercase tracking-wider mb-1">Current Status</p>
            <span className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-sm font-bold ${meta?.badge || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
              <span className={`w-2 h-2 rounded-full ${meta?.dot || 'bg-primary-600'} animate-pulse`} />
              {statusLabel(status)}
            </span>
          </div>
          <span className="flex w-11 h-11 items-center justify-center rounded-xl bg-primary-50 border border-primary-100 text-primary-600">
            <Package className="w-6 h-6" />
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-xs text-slate-400 uppercase tracking-wider mb-0.5">Tracking ID</p>
            <p className="font-mono text-sm font-bold text-navy-900">{trackingNumber}</p>
          </div>
          <div>
            <p className="text-xs text-slate-400 uppercase tracking-wider mb-0.5">Created</p>
            <p className="text-sm text-navy-900">{formatDateTime(createdAt)}</p>
          </div>
          {currentLocation && (
            <div>
              <p className="text-xs text-slate-400 uppercase tracking-wider mb-0.5">Current Location</p>
              <p className="text-sm text-navy-900">{currentLocation}</p>
            </div>
          )}
          {estimatedDelivery && (
            <div>
              <p className="text-xs text-slate-400 uppercase tracking-wider mb-0.5">Estimated Delivery</p>
              <p className="text-sm font-semibold text-navy-900">{formatDateTime(estimatedDelivery)}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
