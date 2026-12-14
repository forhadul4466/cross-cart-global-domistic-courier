'use client';
import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MapPin, Package, Wallet } from 'lucide-react';
import { lockerBookingsApi } from '@crosscart/api-client';
import { Select } from '../primitives/select';
import { cn } from '@crosscart/utils';

export interface AvailableLocker {
  id: string;
  code: string;
  name: string;
  address?: string;
  city?: string;
  district?: string;
  lockerFee?: number;
  availableBySize?: Record<string, number>;
  totalAvailable?: number;
  deliveryArea?: Record<string, any>;
}

export interface LockerPickerProps {
  label: string;
  value?: string;
  onChange: (locker: AvailableLocker | null) => void;
  district?: string;
  city?: string;
  areaId?: string;
  size?: string;
  required?: boolean;
  disabled?: boolean;
  hint?: string;
  className?: string;
}

/**
 * Shared locker picker for the customer and merchant parcel forms.
 * Lists only active lockers with at least one free compartment of `size`.
 */
export function LockerPicker({
  label,
  value,
  onChange,
  district,
  city,
  areaId,
  size,
  required,
  disabled,
  hint,
  className,
}: LockerPickerProps) {
  const params = useMemo(() => ({
    ...(district ? { district } : {}),
    ...(city ? { city } : {}),
    ...(areaId ? { areaId } : {}),
    ...(size ? { size } : {}),
  }), [district, city, areaId, size]);

  const { data: lockers = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['locker-bookings', 'available', params],
    queryFn: () => lockerBookingsApi.available(params),
    enabled: Boolean(district || city),
    staleTime: 30_000,
  });

  const selected = (lockers as AvailableLocker[]).find((locker) => locker.id === value) || null;
  const options = [
    { value: '', label: isLoading ? 'Loading lockers…' : 'Select a locker' },
    ...(lockers as AvailableLocker[]).map((locker) => ({
      value: locker.id,
      label: `${locker.name} (${locker.code})${locker.lockerFee ? ` · ৳${locker.lockerFee}` : ' · Free'}`,
    })),
  ];

  return (
    <div className={cn('space-y-2', className)}>
      <Select
        label={`${label}${required ? ' *' : ''}`}
        options={options}
        value={value || ''}
        onChange={(event) => {
          const next = (lockers as AvailableLocker[]).find((locker) => locker.id === event.target.value) || null;
          onChange(next);
        }}
        disabled={disabled || isLoading || (!district && !city)}
        error={isError ? 'Could not load lockers. Check the district.' : undefined}
      />
      {!district && !city ? (
        <p className="text-xs text-muted-foreground">Select the recipient district first to see available lockers.</p>
      ) : null}
      {isError ? (
        <button type="button" className="text-xs font-medium text-primary underline" onClick={() => void refetch()}>
          Retry locker list
        </button>
      ) : null}
      {selected ? (
        <div className="rounded-xl border border-border bg-background p-3 text-sm">
          <p className="flex items-center gap-2 font-medium text-foreground">
            <MapPin className="h-4 w-4 text-brand" /> {selected.name}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {[selected.address, selected.city, selected.district].filter(Boolean).join(', ')}
          </p>
          <div className="mt-2 flex flex-wrap gap-3 text-xs">
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <Package className="h-3.5 w-3.5" /> {selected.totalAvailable ?? 0} compartments free
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-foreground">
              <Wallet className="h-3.5 w-3.5" /> {selected.lockerFee ? `৳${selected.lockerFee} per leg` : 'Free'}
            </span>
          </div>
        </div>
      ) : null}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export default LockerPicker;
