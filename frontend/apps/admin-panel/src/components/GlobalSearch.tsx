import React, { useState } from 'react';
import { CommandPalette } from '@crosscart/ui';
import { Search } from 'lucide-react';
import { searchApi } from '@crosscart/api-client';

/**
 * Header search trigger + Cmd/Ctrl+K palette. The API is role-scoped, so the
 * same component is safe for every admin/finance/support user.
 */
export function GlobalSearch() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-9 w-full items-center gap-2 rounded-xl border border-border bg-background px-3 text-left text-sm text-muted-foreground transition-colors hover:bg-accent"
        aria-label="Open global search"
      >
        <Search className="h-4 w-4" />
        <span className="flex-1 truncate">Search parcels, merchants, riders…</span>
        <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-semibold">⌘K</kbd>
      </button>
      <CommandPalette
        open={open}
        onOpenChange={setOpen}
        onSearch={async (query) => {
          const result = await searchApi.global(query, { limit: 5 });
          return result.groups ?? [];
        }}
      />
    </>
  );
}
