import React from 'react';
import { Box, Lock, Wrench } from 'lucide-react';
import { cn } from '@crosscart/utils';
import type { LockerCompartment } from '../types';

interface CompartmentGridProps {
  compartments: LockerCompartment[];
  lockerStatus: string;
}

const sizeLabel: Record<string, string> = {
  SMALL: 'S',
  MEDIUM: 'M',
  LARGE: 'L',
  XLARGE: 'XL',
};

export default function CompartmentGrid({ compartments, lockerStatus }: CompartmentGridProps) {
  const maintenance = lockerStatus === 'MAINTENANCE' || lockerStatus === 'OFFLINE';

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="kiosk-title font-heading font-bold text-foreground">Compartments</h2>
          <p className="kiosk-body text-muted-foreground">Live occupancy for this locker</p>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded border border-border bg-card" /> Available</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded border border-amber-300 bg-amber-100" /> Occupied</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded border border-gray-300 bg-gray-100" /> Inactive</span>
        </div>
      </div>

      {compartments.length === 0 ? (
        <div className="flex min-h-[clamp(6rem,18vh,12rem)] flex-col items-center justify-center rounded-2xl border border-dashed border-border text-[clamp(0.75rem,1.6vh,0.875rem)] text-muted-foreground">
          <Box className="mb-2 h-8 w-8" />
          No compartments configured.
        </div>
      ) : (
        <div className="grid grid-cols-4 gap-[clamp(0.35rem,1vh,0.65rem)] sm:grid-cols-5 lg:grid-cols-6 2xl:grid-cols-8">
          {compartments.map((compartment) => {
            const occupied = compartment.status === 'OCCUPIED';
            const inactive = compartment.isActive === false || (!occupied && maintenance);
            return (
              <div
                key={compartment.id}
                className={cn(
                  'kiosk-compartment relative flex flex-col items-center justify-center rounded-2xl border text-center transition',
                  occupied && 'border-amber-300 bg-amber-50 text-amber-900',
                  !occupied && !inactive && 'border-border bg-card text-foreground',
                  inactive && !occupied && 'border-gray-200 bg-gray-50 text-gray-400',
                )}
                title={`${compartment.code} · ${compartment.size}`}
              >
                <span className="font-mono text-[clamp(0.95rem,2.2vh,1.25rem)] font-bold">{compartment.code}</span>
                <span className="mt-0.5 text-[clamp(0.55rem,1.2vh,0.65rem)] font-semibold uppercase tracking-wide opacity-70">
                  {sizeLabel[compartment.size] || compartment.size}
                </span>
                <div className="absolute right-1.5 top-1.5">
                  {occupied ? (
                    <Lock className="h-3.5 w-3.5 text-amber-600" />
                  ) : inactive ? (
                    <Wrench className="h-3.5 w-3.5 text-gray-400" />
                  ) : (
                    <span className="block h-2 w-2 rounded-full bg-emerald-400" />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
