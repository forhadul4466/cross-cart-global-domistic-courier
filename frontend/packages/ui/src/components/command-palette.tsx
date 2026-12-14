'use client';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Loader2, CornerDownLeft } from 'lucide-react';
import { cn } from '@crosscart/utils';

export interface CommandResult {
  id: string;
  type: string;
  title: string;
  subtitle?: string;
  url?: string;
  meta?: string;
}

export interface CommandGroup {
  label: string;
  items: CommandResult[];
}

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSearch: (query: string) => Promise<CommandGroup[]>;
  placeholder?: string;
  emptyLabel?: string;
}

/**
 * Keyboard-first global search. Opens with Cmd/Ctrl+K, supports arrow keys,
 * Enter to navigate and Escape to close.
 */
export function CommandPalette({
  open,
  onOpenChange,
  onSearch,
  placeholder = 'Search parcels, merchants, riders, tickets…',
  emptyLabel = 'No results found',
}: CommandPaletteProps) {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [groups, setGroups] = useState<CommandGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const requestId = useRef(0);

  const flat = useMemo(() => groups.flatMap((group) => group.items), [groups]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        onOpenChange(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onOpenChange]);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => inputRef.current?.focus(), 30);
    return () => clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setGroups([]);
      setActive(0);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const term = query.trim();
    if (term.length < 2) {
      setGroups([]);
      setLoading(false);
      return;
    }
    const id = ++requestId.current;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const result = await onSearch(term);
        if (id === requestId.current) {
          setGroups(result);
          setActive(0);
        }
      } catch {
        if (id === requestId.current) setGroups([]);
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [query, open, onSearch]);

  const select = useCallback(
    (item: CommandResult | undefined) => {
      if (!item) return;
      onOpenChange(false);
      if (item.url) navigate(item.url);
    },
    [navigate, onOpenChange],
  );

  if (!open) return null;

  let index = -1;

  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center bg-black/45 p-4 pt-[10vh] backdrop-blur-sm" role="presentation" onMouseDown={() => onOpenChange(false)}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Global search"
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-2xl"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-border px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setActive((current) => Math.min(current + 1, Math.max(flat.length - 1, 0)));
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setActive((current) => Math.max(current - 1, 0));
              } else if (event.key === 'Enter') {
                event.preventDefault();
                select(flat[active]);
              } else if (event.key === 'Escape') {
                onOpenChange(false);
              }
            }}
            placeholder={placeholder}
            aria-label={placeholder}
            className="h-9 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          {loading ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden="true" /> : null}
          <kbd className="hidden rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground sm:inline">ESC</kbd>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2">
          {!loading && query.trim().length >= 2 && flat.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">{emptyLabel}</p>
          ) : null}
          {query.trim().length < 2 ? (
            <p className="px-3 py-6 text-center text-xs text-muted-foreground">
              Type at least 2 characters. Use ↑ ↓ to move, Enter to open.
            </p>
          ) : null}
          {groups.map((group) => (
            <div key={group.label} className="mb-1">
              <p className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{group.label}</p>
              {group.items.map((item) => {
                index += 1;
                const isActive = index === active;
                return (
                  <button
                    key={`${item.type}-${item.id}`}
                    type="button"
                    onMouseEnter={() => setActive(index)}
                    onClick={() => select(item)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors',
                      isActive ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60',
                    )}
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-[10px] font-bold uppercase text-muted-foreground">
                      {item.type.slice(0, 3)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{item.title}</span>
                      {item.subtitle ? <span className="block truncate text-xs text-muted-foreground">{item.subtitle}</span> : null}
                    </span>
                    {isActive ? <CornerDownLeft className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" /> : null}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
