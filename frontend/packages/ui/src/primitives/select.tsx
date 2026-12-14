'use client';
import React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@crosscart/utils';

interface SelectOption {
  value: string;
  label: string;
}

interface SelectProps {
  label?: string;
  /** Accessible name for selects that have no visible label (toolbar filters). */
  'aria-label'?: string;
  /** Explicit id — auto-generated when omitted. */
  id?: string;
  placeholder?: string;
  value?: string;
  onChange?: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  options?: SelectOption[];
  children?: React.ReactNode;
  error?: string;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  name?: string;
  required?: boolean;
}

const sizeStyles: Record<string, string> = {
  sm: 'h-8 text-xs',
  md: 'h-10 text-sm',
  lg: 'h-11 text-base',
};

// shadcn/ui select trigger — native select keeps the exact same API
// (options array or <option> children) with shadcn trigger styling.
export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, id, placeholder = 'Select...', value, onChange, options, children, error, className, size = 'md', disabled, name, required, ...props }, ref) => {
    const generatedId = React.useId();
    const selectId = id ?? generatedId;
    const errorId = error ? `${selectId}-error` : undefined;
    return (
      <div className="space-y-1">
        {label && (
          <label htmlFor={selectId} className="block text-sm font-medium text-foreground">
            {label} {required && <span className="text-destructive">*</span>}
          </label>
        )}
        <div className="relative">
          <select
            ref={ref}
            id={selectId}
            name={name}
            value={value}
            onChange={onChange}
            disabled={disabled}
            required={required}
            aria-invalid={!!error || undefined}
            aria-describedby={errorId}
            className={cn(
              'w-full appearance-none rounded-xl border border-input bg-background px-3 pr-9 text-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-60',
              sizeStyles[size],
              error && 'border-destructive',
              className,
            )}
            {...props}
          >
            {placeholder && <option value="">{placeholder}</option>}
            {options ? options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>) : children}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        </div>
        {error && <p id={errorId} className="text-sm text-destructive">{error}</p>}
      </div>
    );
  },
);
Select.displayName = 'Select';
