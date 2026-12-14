'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { locationsApi } from '@crosscart/api-client';
import { cn } from '@crosscart/utils';
import { ChevronDown, Loader2, MapPin, PenLine, Search, X } from 'lucide-react';

/** Partial Bangladesh address chain emitted by the smart address input. */
export interface AddressSelection {
  areaId?: string;
  areaName?: string;
  thanaId?: string;
  thanaName?: string;
  upazilaId?: string;
  upazilaName?: string;
  districtId?: string;
  districtName?: string;
  divisionId?: string;
  divisionName?: string;
  postalCode?: string;
  postOffice?: string;
  /** False when the selected area is outside the active delivery network. */
  deliveryAvailable?: boolean;
}

export interface AddressSearchResult extends AddressSelection {
  id: string;
  label: string;
  matchedOn: string;
  postalCodes?: string[];
  latitude?: number | null;
  longitude?: number | null;
}

export interface SmartAddressInputProps {
  /** Field label shown above the search box. */
  label?: string;
  placeholder?: string;
  helperText?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  /** Label of an already resolved address (for edit forms). */
  selectedLabel?: string;
  /** Called with the resolved hierarchy or with a single manual field edit. */
  onChange: (selection: Partial<AddressSelection>) => void;
  /** Called when the user clears the resolved address. */
  onClear?: () => void;
}

const MATCH_LABELS: Record<string, string> = {
  area: 'Area',
  postal: 'Postal code',
  thana: 'Thana',
  upazila: 'Upazila',
  district: 'District',
  division: 'Division',
};

const manualFields: { key: keyof AddressSelection; label: string; placeholder: string }[] = [
  { key: 'divisionName', label: 'Division', placeholder: 'e.g. Dhaka' },
  { key: 'districtName', label: 'District', placeholder: 'e.g. Dhaka' },
  { key: 'upazilaName', label: 'Upazila', placeholder: 'e.g. Savar' },
  { key: 'thanaName', label: 'Thana', placeholder: 'e.g. Savar' },
  { key: 'areaName', label: 'Area', placeholder: 'e.g. Ashulia' },
  { key: 'postalCode', label: 'Postal code', placeholder: 'e.g. 1340' },
];

export function SmartAddressInput({
  label = 'Area / Thana / District',
  placeholder = 'Type your area, thana, upazila or postal code…',
  helperText = 'Type the area name and we will fill division, district, upazila, thana and postal code for you.',
  required,
  disabled,
  className,
  selectedLabel,
  onChange,
  onClear,
}: SmartAddressInputProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<AddressSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [selected, setSelected] = useState<AddressSearchResult | null>(null);
  const [manual, setManual] = useState(false);
  const [changing, setChanging] = useState(false);
  const [manualValues, setManualValues] = useState<Partial<AddressSelection>>({});
  const [error, setError] = useState('');
  const boxRef = useRef<HTMLDivElement>(null);

  const summary = useMemo(() => {
    if (selected?.label) return selected.label;
    if (changing) return '';
    return selectedLabel || '';
  }, [selected, selectedLabel, changing]);

  const summaryPostal = selected?.postalCode || manualValues.postalCode || '';
  const unavailable = selected?.deliveryAvailable === false;

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setResults([]);
      setLoading(false);
      setError('');
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError('');

    const timer = setTimeout(async () => {
      try {
        const data = await locationsApi.suggestAddress({ q: term, limit: 8 });
        if (cancelled) return;
        setResults(Array.isArray(data?.suggestions) ? data.suggestions : []);
        setActiveIndex(0);
        setOpen(true);
      } catch {
        if (!cancelled) {
          setResults([]);
          setError('Could not load matches. You can enter the address manually.');
          setOpen(true);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    const handler = (event: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const choose = (result: AddressSearchResult) => {
    setSelected(result);
    setChanging(false);
    setManualValues({
      divisionName: result.divisionName,
      districtName: result.districtName,
      upazilaName: result.upazilaName,
      thanaName: result.thanaName,
      areaName: result.areaName,
      postalCode: result.postalCode,
    });
    setQuery('');
    setOpen(false);
    setError('');
    onChange({
      areaId: result.areaId ?? undefined,
      areaName: result.areaName ?? undefined,
      thanaId: result.thanaId ?? undefined,
      thanaName: result.thanaName ?? undefined,
      upazilaId: result.upazilaId ?? undefined,
      upazilaName: result.upazilaName ?? undefined,
      districtId: result.districtId ?? undefined,
      districtName: result.districtName ?? undefined,
      divisionId: result.divisionId ?? undefined,
      divisionName: result.divisionName ?? undefined,
      postalCode: result.postalCode ?? undefined,
      postOffice: result.postOffice ?? undefined,
      deliveryAvailable: result.deliveryAvailable !== false,
    });
  };

  const clear = () => {
    setSelected(null);
    setChanging(false);
    setManual(false);
    setManualValues({});
    setQuery('');
    setResults([]);
    setOpen(false);
    setError('');
    onChange({
      areaId: undefined,
      areaName: '',
      thanaId: undefined,
      thanaName: '',
      upazilaId: undefined,
      upazilaName: '',
      districtId: undefined,
      districtName: '',
      divisionId: undefined,
      divisionName: '',
      postalCode: '',
      postOffice: '',
    });
    onClear?.();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      setOpen(true);
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, Math.max(results.length - 1, 0)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && open && results[activeIndex]) {
      event.preventDefault();
      choose(results[activeIndex]);
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  };

  const updateManual = (key: keyof AddressSelection, value: string) => {
    setManualValues((current) => ({ ...current, [key]: value }));
    onChange({ [key]: value } as Partial<AddressSelection>);
  };

  return (
    <div ref={boxRef} className={cn('relative', className)}>
      <label className="mb-1.5 block text-sm font-medium text-foreground">
        {label} {required && <span className="text-destructive">*</span>}
      </label>

      {summary ? (
        <div
          className={cn(
            'rounded-xl border p-3',
            unavailable ? 'border-warning/30 bg-warning/10' : 'border-success/30 bg-success/5',
          )}
        >
          <div className="flex items-start gap-2">
            <span
              className={cn(
                'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full',
                unavailable ? 'bg-warning/15 text-warning' : 'bg-success/15 text-success',
              )}
            >
              <MapPin className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className={cn('text-sm font-medium', unavailable ? 'text-warning' : 'text-success')}>
                {summary}
              </p>
              <p
                className={cn(
                  'mt-0.5 flex flex-wrap items-center gap-2 text-xs',
                  unavailable ? 'text-warning' : 'text-success',
                )}
              >
                {summaryPostal && <span>Postal code: {summaryPostal}</span>}
                {unavailable ? <span>Delivery not available in this area</span> : null}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setSelected(null);
                  setChanging(true);
                  setQuery('');
                  setResults([]);
                  setOpen(false);
                }}
                className="rounded-md px-2 py-1 text-xs font-medium text-success hover:bg-success/15"
              >
                Change
              </button>
              <button
                type="button"
                onClick={clear}
                aria-label="Clear address"
                className="rounded-md p-1 text-success hover:bg-success/15"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setOpen(true);
              }}
              onFocus={() => {
                if (results.length || query.trim().length >= 2) setOpen(true);
              }}
              onKeyDown={handleKeyDown}
              placeholder={placeholder}
              disabled={disabled}
              className="w-full rounded-lg border border-input bg-card py-2 pl-9 pr-9 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus:outline-none focus:ring-2 focus-visible:ring-ring/30 disabled:bg-muted disabled:text-muted-foreground"
            />
            {loading ? (
              <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-primary" />
            ) : (
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            )}
          </div>

          {open && query.trim().length >= 2 && (
            <div className="absolute z-50 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-border bg-card py-1 shadow-xl">
              {loading && results.length === 0 && (
                <p className="px-3 py-2 text-sm text-muted-foreground">Searching…</p>
              )}
              {!loading && results.length === 0 && !error && (
                <div className="px-3 py-3">
                  <p className="text-sm text-muted-foreground">No area, thana or district matched “{query.trim()}”.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setManual(true);
                      setOpen(false);
                    }}
                    className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                  >
                    <PenLine className="h-3.5 w-3.5" /> Enter address manually
                  </button>
                </div>
              )}
              {error && (
                <div className="px-3 py-2">
                  <p className="text-sm text-destructive">{error}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setManual(true);
                      setOpen(false);
                    }}
                    className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                  >
                    <PenLine className="h-3.5 w-3.5" /> Enter address manually
                  </button>
                </div>
              )}
              {results.map((result, index) => (
                <button
                  key={result.id || `${result.label}-${index}`}
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(result)}
                  onMouseEnter={() => setActiveIndex(index)}
                  className={cn(
                    'flex w-full items-start gap-2.5 px-3 py-2 text-left transition-colors',
                    index === activeIndex ? 'bg-accent' : 'hover:bg-accent',
                  )}
                >
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-foreground">{result.label}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {MATCH_LABELS[result.matchedOn] || result.matchedOn}
                      </span>
                      {result.postalCode && <span>Postal {result.postalCode}</span>}
                      {result.deliveryAvailable === false && (
                        <span className="rounded bg-warning/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-warning">
                          Not deliverable
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              ))}
              {results.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setManual(true);
                    setOpen(false);
                  }}
                  className="flex w-full items-center gap-1.5 border-t border-border px-3 py-2 text-xs font-medium text-primary hover:bg-accent"
                >
                  <PenLine className="h-3.5 w-3.5" /> Can’t find it? Enter manually
                </button>
              )}
            </div>
          )}
        </>
      )}

      {helperText && !summary && <p className="mt-1 text-xs text-muted-foreground">{helperText}</p>}

      {!summary && (
        <div className="mt-1.5 flex items-center gap-3">
          <button
            type="button"
            onClick={() => setManual((value) => !value)}
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <PenLine className="h-3 w-3" />
            {manual ? 'Hide manual entry' : 'No match? Enter address manually'}
          </button>
          {changing && selectedLabel && (
            <button
              type="button"
              onClick={() => {
                setChanging(false);
                setManual(false);
                setQuery('');
                setResults([]);
                setOpen(false);
              }}
              className="text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              Cancel
            </button>
          )}
        </div>
      )}

      {(manual || selected) && (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {manualFields.map((field) => (
            <div key={field.key} className={field.key === 'areaName' ? 'sm:col-span-2' : ''}>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">{field.label}</label>
              <input
                type="text"
                value={String(manualValues[field.key] ?? '')}
                onChange={(event) => updateManual(field.key, event.target.value)}
                placeholder={field.placeholder}
                disabled={disabled}
                className="w-full rounded-lg border border-input bg-card px-3 py-1.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus:outline-none focus:ring-2 focus-visible:ring-ring/30 disabled:bg-muted"
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default SmartAddressInput;
