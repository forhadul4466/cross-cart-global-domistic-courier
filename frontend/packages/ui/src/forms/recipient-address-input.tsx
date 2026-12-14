'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { locationsApi } from '@crosscart/api-client';
import { cn } from '@crosscart/utils';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Loader2,
  MapPin,
  PenLine,
  Search,
  X,
} from 'lucide-react';

/** Verified delivery area emitted by the recipient address input. */
export interface RecipientAddressSelection {
  areaId: string;
  areaName: string;
  areaNameBn?: string;
  thanaId?: string;
  thanaName?: string;
  thanaNameBn?: string;
  upazilaId?: string;
  upazilaName?: string;
  upazilaNameBn?: string;
  districtId?: string;
  districtName?: string;
  districtNameBn?: string;
  divisionId?: string;
  divisionName?: string;
  divisionNameBn?: string;
  postalCode?: string;
  postalCodes?: string[];
  breadcrumb: string;
  label?: string;
  deliveryAvailable: boolean;
  zoneId?: string | null;
  zoneCode?: string | null;
  zoneType?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

export interface RecipientAddressInputProps {
  /** Raw multiline address exactly as typed by the merchant. */
  value: string;
  onValueChange: (value: string) => void;
  /** Currently verified area (null until one is selected). */
  selection?: RecipientAddressSelection | null;
  onSelectionChange: (selection: RecipientAddressSelection | null) => void;
  label?: string;
  placeholder?: string;
  helperText?: string;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  className?: string;
  /** District/division already known from the order form, used as match hints. */
  hints?: {
    divisionName?: string;
    districtName?: string;
    postalCode?: string;
  };
}

const MANUAL_RESULT_LIMIT = 30;

function selectionFromResult(result: any): RecipientAddressSelection | null {
  if (!result?.areaId) return null;
  const breadcrumb = result.breadcrumb
    || [result.divisionName, result.thanaName, result.areaName].filter(Boolean).join(' > ');
  return {
    areaId: String(result.areaId),
    areaName: result.areaName || '',
    areaNameBn: result.areaNameBn || undefined,
    thanaId: result.thanaId || undefined,
    thanaName: result.thanaName || undefined,
    thanaNameBn: result.thanaNameBn || undefined,
    upazilaId: result.upazilaId || undefined,
    upazilaName: result.upazilaName || undefined,
    upazilaNameBn: result.upazilaNameBn || undefined,
    districtId: result.districtId || undefined,
    districtName: result.districtName || undefined,
    districtNameBn: result.districtNameBn || undefined,
    divisionId: result.divisionId || undefined,
    divisionName: result.divisionName || undefined,
    divisionNameBn: result.divisionNameBn || undefined,
    postalCode: result.postalCode || undefined,
    postalCodes: result.postalCodes || undefined,
    breadcrumb,
    label: result.label || undefined,
    deliveryAvailable: result.deliveryAvailable !== false,
    zoneId: result.zoneId ?? null,
    zoneCode: result.zoneCode ?? null,
    zoneType: result.zoneType ?? null,
    latitude: result.latitude ?? null,
    longitude: result.longitude ?? null,
  };
}

/**
 * Multiline recipient address input with automatic delivery-area detection.
 *
 * The merchant always keeps the full raw address; the selected area is stored
 * separately as stable ids and rendered as a removable breadcrumb. Nothing is
 * auto-selected unless the backend returns a confident, unique match.
 */
export function RecipientAddressInput({
  value,
  onValueChange,
  selection = null,
  onSelectionChange,
  label = 'Recipient Address',
  placeholder = 'House / road, area, thana, district, postal code…\nExample: SKS Tower, Mohakhali DOHS, Dhaka 1206',
  helperText = 'Type the full address. We will detect the delivery area automatically.',
  required,
  disabled,
  error,
  className,
  hints,
}: RecipientAddressInputProps) {
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [resolution, setResolution] = useState<any>(null);
  const [searching, setSearching] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [searchError, setSearchError] = useState('');
  const [manualOpen, setManualOpen] = useState(false);
  const [manualQuery, setManualQuery] = useState('');
  const [manualResults, setManualResults] = useState<any[]>([]);
  const [manualLoading, setManualLoading] = useState(false);
  const [manualError, setManualError] = useState('');
  const [suppressAuto, setSuppressAuto] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const selectionRef = useRef<RecipientAddressSelection | null>(selection);
  const hintsKey = JSON.stringify(hints || {});

  useEffect(() => {
    selectionRef.current = selection;
  }, [selection]);

  // Close the dropdown when clicking outside the component.
  useEffect(() => {
    const handler = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Suggestion search (prefix friendly, works for Bangla + English).
  useEffect(() => {
    const term = value.trim();
    if (disabled || term.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    setSearchError('');
    const timer = setTimeout(async () => {
      try {
        const data = await locationsApi.suggestAddress({ q: term.slice(-160), limit: 8 });
        if (cancelled) return;
        setSearchResults((Array.isArray(data?.suggestions) ? data.suggestions : []).filter((item: any) => item?.areaId));
      } catch {
        if (cancelled) return;
        setSearchResults([]);
        setSearchError('Could not load address suggestions.');
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [value, disabled]);

  // Automatic area detection on the complete address.
  useEffect(() => {
    const term = value.trim();
    if (disabled || suppressAuto || term.length < 5) {
      setResolution(null);
      setResolving(false);
      return;
    }

    let cancelled = false;
    setResolving(true);
    const timer = setTimeout(async () => {
      try {
        const result = await locationsApi.resolveAddress({
          address: term,
          hints: hints || undefined,
          limit: 6,
        });
        if (cancelled) return;
        setResolution(result || null);

        if (result?.status === 'confident' && result.match?.areaId) {
          const next = selectionFromResult(result.match);
          if (next && selectionRef.current?.areaId !== next.areaId) {
            onSelectionChange(next);
            setOpen(false);
          }
        }
      } catch {
        if (cancelled) return;
        setResolution(null);
      } finally {
        if (!cancelled) setResolving(false);
      }
    }, 650);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, disabled, suppressAuto, hintsKey]);

  // Manual area picker search.
  useEffect(() => {
    if (!manualOpen) return;
    const term = manualQuery.trim();
    if (term.length < 2) {
      setManualResults([]);
      setManualLoading(false);
      setManualError('');
      return;
    }

    let cancelled = false;
    setManualLoading(true);
    setManualError('');
    const timer = setTimeout(async () => {
      try {
        const data = await locationsApi.getAreas({
          search: term,
          isActive: 'true',
          deliveryAvailable: 'true',
          limit: MANUAL_RESULT_LIMIT,
        });
        if (!cancelled) setManualResults(Array.isArray(data) ? data : []);
      } catch {
        if (!cancelled) {
          setManualResults([]);
          setManualError('Could not load areas.');
        }
      } finally {
        if (!cancelled) setManualLoading(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [manualOpen, manualQuery]);

  const candidates = useMemo(() => {
    const map = new Map<string, any>();
    for (const item of resolution?.candidates || []) {
      if (item?.areaId) map.set(String(item.areaId), item);
    }
    for (const item of searchResults) {
      if (item?.areaId) map.set(String(item.areaId), item);
    }
    for (const item of manualResults) {
      if (item?.areaId) map.set(String(item.areaId), item);
    }
    return [...map.values()].slice(0, 10);
  }, [resolution, searchResults, manualResults]);

  const applySelection = (result: any) => {
    const next = selectionFromResult(result);
    if (!next) return;
    onSelectionChange(next);
    setSuppressAuto(true);
    setResolution(null);
    setOpen(false);
    setManualOpen(false);
    setManualQuery('');
    setManualResults([]);
  };

  const clearSelection = () => {
    onSelectionChange(null);
    setSuppressAuto(true);
    setResolution(null);
    setOpen(false);
  };

  const startChanging = () => {
    onSelectionChange(null);
    setSuppressAuto(true);
    setResolution(null);
    setOpen(true);
    setManualOpen(false);
    textareaRef.current?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!open || candidates.length === 0) {
      if (event.key === 'Escape') setOpen(false);
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, candidates.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, -1));
    } else if (event.key === 'Enter' && activeIndex >= 0) {
      // Plain Enter keeps inserting newlines; Enter only selects once the user
      // has explicitly moved into the suggestion list with ArrowDown.
      event.preventDefault();
      applySelection(candidates[activeIndex]);
    } else if (event.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
    }
  };

  const status = (() => {
    if (resolving) return { tone: 'neutral', text: 'Checking delivery area…' };
    if (resolution?.status === 'confident' && resolution.match?.areaId) {
      return { tone: 'success', text: 'Delivery area verified automatically.' };
    }
    if (resolution?.status === 'ambiguous' || resolution?.candidates?.length > 1) {
      return { tone: 'warning', text: 'Multiple areas match. Choose the correct one.' };
    }
    if (resolution?.status === 'not_found' && value.trim().length >= 5) {
      return { tone: 'warning', text: 'No automatic match. Choose the delivery area manually.' };
    }
    return null;
  })();

  const showDropdown = open && !disabled && value.trim().length >= 2;

  return (
    <div ref={containerRef} className={cn('relative', className)}>
      <label className="mb-1.5 block text-sm font-medium text-foreground">
        {label} {required && <span className="text-destructive">*</span>}
      </label>

      <div
        className={cn(
          'rounded-xl border bg-card transition-colors focus-within:ring-2',
          error
            ? 'border-destructive focus-within:ring-destructive/20'
            : 'border-input focus-within:border-primary focus-within:ring-ring/30',
          disabled && 'bg-muted',
        )}
      >
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(event) => {
            onValueChange(event.target.value);
            setSuppressAuto(false);
            setActiveIndex(-1);
            setOpen(true);
          }}
          onFocus={() => {
            if (value.trim().length >= 2) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={disabled}
          rows={3}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showDropdown}
          aria-controls="recipient-address-suggestions"
          className="block w-full resize-y rounded-xl bg-transparent px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none disabled:text-muted-foreground"
        />
        <div className="flex items-center justify-between gap-2 border-t border-border px-3 py-1.5">
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            {searching || resolving ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                {resolving ? 'Checking delivery area…' : 'Searching…'}
              </>
            ) : selection ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                Area selected
              </>
            ) : (
              <>
                <Search className="h-3.5 w-3.5" />
                Start typing to see matches
              </>
            )}
          </span>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setManualOpen((current) => !current);
                setOpen(false);
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              <PenLine className="h-3 w-3" />
              {manualOpen ? 'Hide area picker' : 'Choose area manually'}
            </button>
            {value && !disabled && (
              <button
                type="button"
                onClick={() => onValueChange('')}
                className="text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </div>

      {showDropdown && (
        <div
          id="recipient-address-suggestions"
          role="listbox"
          className="absolute z-50 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-border bg-card py-1 shadow-xl"
        >
          {searching && candidates.length === 0 && (
            <p className="px-3 py-2 text-sm text-muted-foreground">Searching…</p>
          )}
          {!searching && searchError && (
            <div className="px-3 py-2">
              <p className="text-sm text-destructive">{searchError}</p>
              <p className="mt-1 text-xs text-muted-foreground">You can still choose the area manually.</p>
            </div>
          )}
          {!searching && !searchError && candidates.length === 0 && (
            <p className="px-3 py-2 text-sm text-muted-foreground">
              No delivery area matched “{value.trim().slice(0, 60)}”.
            </p>
          )}
          {candidates.map((candidate, index) => {
            const available = candidate.deliveryAvailable !== false;
            return (
              <button
                key={candidate.areaId || candidate.id || index}
                type="button"
                role="option"
                aria-selected={index === activeIndex}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => applySelection(candidate)}
                onMouseEnter={() => setActiveIndex(index)}
                className={cn(
                  'flex w-full items-start gap-2.5 px-3 py-2 text-left transition-colors',
                  index === activeIndex ? 'bg-accent' : 'hover:bg-accent',
                )}
              >
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-foreground">
                    {candidate.breadcrumb || candidate.label || candidate.areaName}
                  </span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    {candidate.postalCode && <span>Postal {candidate.postalCode}</span>}
                    {!available && (
                      <span className="rounded bg-warning/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-warning">
                        Not deliverable
                      </span>
                    )}
                  </span>
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setManualOpen(true);
              setOpen(false);
            }}
            className="flex w-full items-center gap-1.5 border-t border-border px-3 py-2 text-xs font-medium text-primary hover:bg-accent"
          >
            <PenLine className="h-3.5 w-3.5" /> Can’t find it? Choose area manually
          </button>
        </div>
      )}

      {selection && (
        <div
          className={cn(
            'mt-2 flex items-start gap-2 rounded-xl border p-3',
            selection.deliveryAvailable
              ? 'border-success/30 bg-success/5'
              : 'border-warning/30 bg-warning/10',
          )}
        >
          <span
            className={cn(
              'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full',
              selection.deliveryAvailable
                ? 'bg-success/15 text-success'
                : 'bg-warning/15 text-warning',
            )}
          >
            <MapPin className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-success">
              Selected delivery area
            </p>
            <p className="mt-0.5 break-words text-sm font-medium text-foreground">
              {selection.breadcrumb}
            </p>
            <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {selection.postalCode && <span>Postal code: {selection.postalCode}</span>}
              {selection.deliveryAvailable ? (
                <span className="inline-flex items-center gap-1 text-success">
                  <CheckCircle2 className="h-3 w-3" /> Delivery available
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-warning">
                  <AlertTriangle className="h-3 w-3" /> Delivery unavailable
                </span>
              )}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={startChanging}
              className="rounded-md px-2 py-1 text-xs font-medium text-success hover:bg-success/15"
            >
              Change
            </button>
            <button
              type="button"
              onClick={clearSelection}
              aria-label="Remove selected area"
              className="rounded-md p-1 text-success hover:bg-success/15"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {status && !selection && (
        <p
          className={cn(
            'mt-1.5 flex items-center gap-1.5 text-xs',
            status.tone === 'success' && 'text-success',
            status.tone === 'warning' && 'text-warning',
            status.tone === 'neutral' && 'text-muted-foreground',
          )}
        >
          {status.tone === 'warning' && <AlertTriangle className="h-3.5 w-3.5" />}
          {status.text}
        </p>
      )}

      {manualOpen && (
        <div className="mt-2 rounded-xl border border-border bg-muted/70 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Choose delivery area manually
          </p>
          <div className="relative mt-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={manualQuery}
              onChange={(event) => setManualQuery(event.target.value)}
              placeholder="Type a thana, area or postal code…"
              className="w-full rounded-lg border border-input bg-card py-2 pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus:outline-none focus:ring-2 focus-visible:ring-ring/30"
            />
            {manualLoading && (
              <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-primary" />
            )}
          </div>

          {manualError && <p className="mt-2 text-sm text-destructive">{manualError}</p>}
          {!manualError && manualQuery.trim().length >= 2 && !manualLoading && manualResults.length === 0 && (
            <p className="mt-2 text-sm text-muted-foreground">No deliverable area matched that search.</p>
          )}

          {manualResults.length > 0 && (
            <ul className="mt-2 max-h-56 overflow-auto rounded-lg border border-border bg-card">
              {manualResults.map((area) => (
                <li key={area.areaId || area.id}>
                  <button
                    type="button"
                    onClick={() => applySelection(area)}
                    className="flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-accent"
                  >
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-foreground">
                        {area.breadcrumb || [area.divisionName, area.thanaName, area.areaName].filter(Boolean).join(' > ')}
                      </span>
                      {area.postalCode && <span className="text-xs text-muted-foreground">Postal {area.postalCode}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            onClick={() => setManualOpen(false)}
            className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ChevronDown className="h-3.5 w-3.5" /> Close area picker
          </button>
        </div>
      )}

      {helperText && <p className="mt-1 text-xs text-muted-foreground">{helperText}</p>}
      {error && <p className="mt-1 text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}

export default RecipientAddressInput;
