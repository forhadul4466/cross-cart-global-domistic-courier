'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Box, Lock, Wrench } from 'lucide-react';
import { cn } from '@crosscart/utils';
import { Button } from '../primitives/button';

export interface EditableLockerCompartment {
  id: string;
  code: string;
  size: string;
  status: string;
  isActive?: boolean;
}

export interface LockerCompartmentsEditorProps {
  compartments: EditableLockerCompartment[];
  saving?: boolean;
  onSave: (updates: Array<{ id: string; size?: string; isActive?: boolean }>) => void | Promise<void>;
}

const SIZES = [
  { value: 'SMALL', label: 'Small' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'LARGE', label: 'Large' },
  { value: 'XLARGE', label: 'Extra large' },
];

type Draft = { id: string; code: string; size: string; status: string; isActive: boolean };

function sortCompartments(rows: EditableLockerCompartment[]): EditableLockerCompartment[] {
  return [...rows].sort((a, b) => String(a.code).localeCompare(String(b.code), undefined, { numeric: true }));
}

/**
 * Shared admin/support compartment setup. Each physical cell (A1, A10, ...)
 * gets its own size and active state without touching the parcel lifecycle.
 */
export function LockerCompartmentsEditor({ compartments, saving = false, onSave }: LockerCompartmentsEditorProps) {
  const [drafts, setDrafts] = useState<Draft[]>([]);

  useEffect(() => {
    setDrafts(
      sortCompartments(compartments).map((compartment) => ({
        id: compartment.id,
        code: compartment.code,
        size: compartment.size,
        status: compartment.status,
        isActive: compartment.isActive !== false,
      })),
    );
  }, [compartments]);

  const counts = useMemo<Record<string, number>>(() => {
    const bySize = SIZES.reduce<Record<string, number>>((acc, size) => {
      acc[size.value] = drafts.filter((draft) => draft.size === size.value).length;
      return acc;
    }, {});
    return {
      ...bySize,
      inactive: drafts.filter((draft) => !draft.isActive).length,
    };
  }, [drafts]);

  const update = (id: string, patch: Partial<Draft>) => {
    setDrafts((current) => current.map((draft) => (draft.id === id ? { ...draft, ...patch } : draft)));
  };

  const handleSave = () => {
    void onSave(
      drafts.map((draft) => ({
        id: draft.id,
        size: draft.size,
        isActive: draft.isActive,
      })),
    );
  };

  if (drafts.length === 0) {
    return (
      <div className="flex min-h-40 flex-col items-center justify-center rounded-2xl border border-dashed border-border text-sm text-muted-foreground">
        <Box className="mb-2 h-8 w-8" />
        No compartments configured for this locker.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="rounded-full bg-muted px-2.5 py-1">{drafts.length} total</span>
        {SIZES.map((size) => (
          <span key={size.value} className="rounded-full bg-muted px-2.5 py-1">
            {size.label}: {counts[size.value] || 0}
          </span>
        ))}
        {(counts.inactive ?? 0) > 0 ? (
          <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-700">{counts.inactive ?? 0} inactive</span>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {drafts.map((draft) => {
          const occupied = draft.status === 'OCCUPIED';
          const cannotDeactivate = draft.status !== 'AVAILABLE';
          return (
            <div
              key={draft.id}
              className={cn(
                'rounded-xl border p-3 transition',
                occupied
                  ? 'border-amber-200 bg-amber-50/60'
                  : !draft.isActive
                    ? 'border-border bg-muted/50'
                    : 'border-border bg-background',
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-base font-bold text-foreground">{draft.code}</p>
                  <p className="mt-0.5 text-[11px] uppercase tracking-wide text-muted-foreground">
                    {draft.status}
                  </p>
                </div>
                <span
                  className={cn(
                    'inline-flex h-8 w-8 items-center justify-center rounded-lg',
                    occupied ? 'bg-amber-100 text-amber-700' : draft.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-muted text-muted-foreground',
                  )}
                >
                  {occupied ? <Lock className="h-4 w-4" /> : draft.isActive ? <Box className="h-4 w-4" /> : <Wrench className="h-4 w-4" />}
                </span>
              </div>

              <label className="mt-3 block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                Compartment size
                <select
                  value={draft.size}
                  onChange={(event) => update(draft.id, { size: event.target.value })}
                  disabled={saving}
                  className="mt-1 w-full rounded-lg border border-border bg-card px-2.5 py-2 text-sm font-medium text-foreground outline-none focus:border-primary"
                >
                  {SIZES.map((size) => (
                    <option key={size.value} value={size.value}>
                      {size.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={draft.isActive}
                  onChange={(event) => update(draft.id, { isActive: event.target.checked })}
                  disabled={saving || cannotDeactivate}
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                Active
                {cannotDeactivate ? <span className="text-[10px]">({draft.status.toLowerCase()})</span> : null}
              </label>
            </div>
          );
        })}
      </div>

      <div className="flex justify-end">
        <Button variant="primary" onClick={handleSave} isLoading={saving}>
          Save compartment setup
        </Button>
      </div>
    </div>
  );
}

export default LockerCompartmentsEditor;
