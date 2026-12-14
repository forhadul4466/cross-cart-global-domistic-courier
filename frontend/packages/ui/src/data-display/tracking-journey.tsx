'use client';

import {
  Package,
  PackageOpen,
  ClipboardList,
  UserCheck,
  PackageCheck,
  Warehouse,
  Boxes,
  Send,
  Truck,
  Building2,
  Navigation,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  PackageX,
  Ban,
  Circle,
  MapPin,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  PARCEL_STATUS_LABELS,
  PARCEL_STATUS_ORDER,
  PARCEL_TERMINAL_STATUSES,
} from '@crosscart/constants';
import { formatDateTime } from '@crosscart/utils';

/** Distinct icon for every status in the journey. */
export const STATUS_ICONS: Record<string, LucideIcon> = {
  CREATED: Package,
  PICKUP_REQUESTED: ClipboardList,
  PICKUP_ASSIGNED: UserCheck,
  PICKED_UP: PackageCheck,
  ARRIVED_HUB: Warehouse,
  SORTED: Boxes,
  DISPATCHED: Send,
  IN_TRANSIT: Truck,
  ARRIVED_DESTINATION_HUB: Building2,
  OUT_FOR_DELIVERY: Navigation,
  LOCKER_BOOKED: ClipboardList,
  AT_ORIGIN_LOCKER: PackageOpen,
  AT_DESTINATION_LOCKER: PackageCheck,
  DELIVERED: CheckCircle2,
  FAILED_DELIVERY: AlertTriangle,
  RETURN_REQUESTED: RotateCcw,
  RETURNED: PackageX,
  CANCELLED: Ban,
};

export interface TrackingJourneyEvent {
  status: string;
  createdAt?: string;
  location?: string;
  note?: string;
  remark?: string;
}

export interface TrackingJourneyProps {
  /** Current parcel status (parcel.status). */
  currentStatus?: string | null;
  /** Recorded tracking events (used to show timestamps/locations per step). */
  events?: TrackingJourneyEvent[] | null;
  /** Card heading. */
  title?: string;
  className?: string;
}

/**
 * Full shipment journey roadmap: renders every status from Order Created to
 * Cancelled with reached / current / pending state plus the recorded event
 * data (date, location, note) for each step. Used on all tracking views so
 * the whole parcel lifecycle is visible everywhere.
 */
export function TrackingJourney({
  currentStatus,
  events,
  title = 'Shipment Journey',
  className = '',
}: TrackingJourneyProps) {
  const list: TrackingJourneyEvent[] = (events ?? []).filter(Boolean);
  const currentIdx = currentStatus
    ? PARCEL_STATUS_ORDER.indexOf(currentStatus as (typeof PARCEL_STATUS_ORDER)[number])
    : -1;
  const isTerminal = !!currentStatus && PARCEL_TERMINAL_STATUSES.includes(currentStatus as (typeof PARCEL_STATUS_ORDER)[number]);

  const reachedAt = (idx: number): boolean => {
    const status = PARCEL_STATUS_ORDER[idx];
    const hasEvent = list.some((e) => e.status === status);
    if (isTerminal) return hasEvent || status === currentStatus;
    if (currentIdx >= 0) return currentIdx >= idx;
    return hasEvent;
  };

  return (
    <div className={`rounded-xl border border-border bg-card p-5 sm:p-6 ${className}`}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">{title}</h3>
        {!!currentStatus && (
          <span className="text-xs font-semibold text-muted-foreground">
            Current: {PARCEL_STATUS_LABELS[currentStatus as keyof typeof PARCEL_STATUS_LABELS] || currentStatus.replace(/_/g, ' ')}
          </span>
        )}
      </div>

      <ol className="relative">
        {PARCEL_STATUS_ORDER.map((status, idx) => {
          const reached = reachedAt(idx);
          const nextReached = idx < PARCEL_STATUS_ORDER.length - 1 ? reachedAt(idx + 1) : false;
          const isCurrent = isTerminal
            ? status === currentStatus
            : currentIdx >= 0 && currentIdx === idx;
          const event = list.find((e) => e.status === status);
          const isLast = idx === PARCEL_STATUS_ORDER.length - 1;
          const StatusIcon = STATUS_ICONS[status] ?? Circle;

          return (
            <li key={status} className="relative flex gap-4 pb-7 last:pb-0">
              {!isLast && (
                <span
                  className={`absolute left-[15px] top-8 bottom-0 w-0.5 ${
                    reached && nextReached ? 'bg-success/60' : 'bg-border'
                  }`}
                />
              )}
              <span
                className={`relative z-10 mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ring-4 ring-card ${
                  isCurrent
                    ? 'bg-primary text-primary-foreground'
                    : reached
                      ? 'bg-success/10 text-success'
                      : 'bg-muted text-muted-foreground'
                }`}
              >
                <StatusIcon className="h-4 w-4" />
              </span>

              <div className="min-w-0 flex-1 pt-1">
                <p
                  className={`text-sm font-medium ${
                    isCurrent ? 'text-primary' : reached ? 'text-foreground' : 'text-muted-foreground'
                  }`}
                >
                  {PARCEL_STATUS_LABELS[status as keyof typeof PARCEL_STATUS_LABELS] || status.replace(/_/g, ' ')}
                  {isCurrent && (
                    <span className="ml-2 inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                      Now
                    </span>
                  )}
                </p>
                {event && (
                  <div className="mt-1 space-y-0.5">
                    {event.createdAt && (
                      <p className="text-xs text-muted-foreground/80">{formatDateTime(event.createdAt)}</p>
                    )}
                    {event.location && (
                      <p className="flex items-center gap-1 text-xs text-muted-foreground">
                        <MapPin className="h-3 w-3 shrink-0 text-muted-foreground" />
                        {event.location}
                      </p>
                    )}
                    {(event.note || event.remark) && (
                      <p className="text-xs italic text-muted-foreground">{event.note || event.remark}</p>
                    )}
                  </div>
                )}
                {!event && !reached && (
                  <p className="text-xs text-muted-foreground/50">Pending</p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
