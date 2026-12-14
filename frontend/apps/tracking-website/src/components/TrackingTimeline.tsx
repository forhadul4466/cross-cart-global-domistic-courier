'use client';

import type { TrackingEvent } from '@crosscart/types';
import { MapPin, Package } from 'lucide-react';
import { formatDateTime } from '@crosscart/utils';
import { STATUS_META, statusLabel } from '@/lib/status';

interface TrackingTimelineProps {
  events: TrackingEvent[];
}

export function TrackingTimeline({ events }: TrackingTimelineProps) {
  const sorted = [...events].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );

  return (
    <div className="card p-6 lg:p-8">
      <h3 className="text-lg font-bold text-navy-900 mb-6">Delivery Timeline</h3>
      {sorted.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-10 text-center">
          <Package className="w-10 h-10 text-slate-300 mb-3" />
          <p className="text-sm text-slate-500">No tracking events recorded yet. Check back soon.</p>
        </div>
      ) : (
        <ol className="relative">
          {sorted.map((event, index) => {
            const isLast = index === sorted.length - 1;
            const meta = STATUS_META[event.status];

            return (
              <li key={event.id} className="relative pl-10 pb-8 last:pb-0">
                {!isLast && <div className="absolute left-[11px] top-7 bottom-0 w-0.5 bg-slate-200" />}
                <div className={`absolute left-0 top-0 w-6 h-6 rounded-full border-2 border-white shadow-card flex items-center justify-center ${meta?.dot || 'bg-primary-600'} ${isLast ? 'animate-pulse' : ''}`}>
                  <div className="w-2 h-2 rounded-full bg-white" />
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-bold text-sm text-navy-900">
                    {meta?.label || statusLabel(event.status)}
                  </span>
                  <span className="text-xs text-slate-500">{formatDateTime(event.createdAt)}</span>
                </div>
                {event.location && (
                  <p className="text-xs text-slate-600 mt-1 flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-slate-400" /> {event.location}
                  </p>
                )}
                {event.note && (
                  <p className="text-xs text-slate-500 mt-1 italic">{event.note}</p>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
