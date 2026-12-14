'use client';
import React from 'react';
import { cn } from '@crosscart/utils';
import { Search, X } from 'lucide-react';
import { Button } from '../primitives/button';
import { Input } from '../primitives/input';
import { Select } from '../primitives/select';

interface FilterOption {
  key: string;
  label: string;
  type: 'select' | 'date' | 'text';
  options?: { value: string; label: string }[];
  /** Shown as the empty option. Leave '' when an option already carries the "all" value. */
  placeholder?: string;
  value?: string;
  onChange?: (value: string) => void;
}

interface FilterBarProps {
  searchPlaceholder?: string;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  filters?: FilterOption[];
  onClearFilters?: () => void;
  activeFilterCount?: number;
  className?: string;
}

/** Shared card shell for toolbars and filter panels (matches the Users page). */
export const ToolbarCard = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <div className={cn('flex flex-col gap-3 rounded-xl border border-border bg-card p-3 shadow-card sm:flex-row sm:flex-wrap sm:items-center md:p-4', className)}>
    {children}
  </div>
);

const GRID_COLUMNS: Record<number, string> = {
  1: 'xl:grid-cols-1',
  2: 'xl:grid-cols-2',
  3: 'xl:grid-cols-3',
  4: 'xl:grid-cols-4',
  5: 'xl:grid-cols-5',
  6: 'xl:grid-cols-6',
  7: 'xl:grid-cols-7',
  8: 'xl:grid-cols-8',
};

export const FilterBar = ({
  searchPlaceholder = 'Search...',
  searchValue,
  onSearchChange,
  filters,
  onClearFilters,
  activeFilterCount,
  className,
}: FilterBarProps) => {
  const filterList = filters ?? [];
  const slots = (onSearchChange ? 2 : 0) + filterList.length;
  const active = activeFilterCount ?? 0;

  return (
    <div className={cn('rounded-xl border border-border bg-card p-3 shadow-card md:p-4', className)}>
      <div className={cn('grid grid-cols-1 gap-3 md:grid-cols-2', GRID_COLUMNS[Math.min(Math.max(slots, 1), 8)])}>
        {onSearchChange && (
          <div className="md:col-span-2 xl:col-span-2">
            <Input
              placeholder={searchPlaceholder}
              value={searchValue ?? ''}
              onChange={(e) => onSearchChange(e.target.value)}
              onClear={() => onSearchChange('')}
              clearable
              icon={<Search className="h-4 w-4" />}
              size="md"
            />
          </div>
        )}
        {filterList.map((filter) =>
          filter.type === 'select' ? (
            <Select
              key={filter.key}
              aria-label={filter.label}
              placeholder={filter.placeholder ?? filter.label}
              value={filter.value ?? ''}
              onChange={(e) => filter.onChange?.(e.target.value)}
              options={filter.options ?? []}
              size="md"
            />
          ) : (
            <Input
              key={filter.key}
              type={filter.type === 'date' ? 'date' : 'text'}
              placeholder={filter.placeholder || filter.label}
              value={filter.value ?? ''}
              onChange={(e) => filter.onChange?.(e.target.value)}
              size="md"
            />
          ),
        )}
      </div>

      {onClearFilters && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            {active > 0 ? `${active} filter${active > 1 ? 's' : ''} applied` : 'No filters applied'}
          </p>
          <Button
            variant="outline"
            size="sm"
            icon={<X className="h-3.5 w-3.5" />}
            onClick={onClearFilters}
            isDisabled={active === 0}
          >
            Clear filters
          </Button>
        </div>
      )}
    </div>
  );
};
