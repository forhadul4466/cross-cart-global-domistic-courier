'use client';
import React from 'react';
import { cn } from '@crosscart/utils';
import { Search, X } from 'lucide-react';

interface InputProps {
  label?: string;
  /** Accessible name for inputs that have no visible label (search boxes, inline fields). */
  'aria-label'?: string;
  /** Explicit id — useful for `aria-describedby`. Auto-generated when omitted. */
  id?: string;
  placeholder?: string;
  error?: string;
  value?: string;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  onClear?: () => void;
  type?: string;
  isClearable?: boolean;
  clearable?: boolean;
  autoFocus?: boolean;
  icon?: React.ReactNode;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  required?: boolean;
  name?: string;
  min?: number | string;
  max?: number | string;
  step?: number | string;
  maxLength?: number;
  autoComplete?: string;
  readOnly?: boolean;
}

// shadcn/ui input: a styled native input with label + error message slots.
const sizeStyles = { sm: 'h-8 text-sm', md: 'h-10 text-sm', lg: 'h-11 text-base' } as const;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    { label, id, placeholder, error, value, onChange, onKeyDown, onClear, type = 'text', isClearable: isClearableProp, clearable: clearableProp, autoFocus, icon, className, size = 'md', disabled, required, ...props },
    ref,
  ) => {
    const clearable = isClearableProp ?? clearableProp;
    const showClear = clearable && !!value && !!onClear;
    const generatedId = React.useId();
    const inputId = id ?? generatedId;
    const errorId = error ? `${inputId}-error` : undefined;
    return (
      <div className="w-full">
        {label && (
          <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-foreground">
            {label}
            {required && <span className="text-danger"> *</span>}
          </label>
        )}
        <div className="relative">
          {icon && (
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">{icon}</span>
          )}
          <input
            ref={ref}
            id={inputId}
            type={type}
            placeholder={placeholder}
            value={value}
            onChange={onChange}
            onKeyDown={onKeyDown}
            autoFocus={autoFocus}
            disabled={disabled}
            required={required}
            aria-invalid={!!error || undefined}
            aria-describedby={errorId}
            className={cn(
              'w-full rounded-xl border border-input bg-background px-3 text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-60',
              icon && 'pl-9',
              showClear && 'pr-8',
              error && 'border-destructive',
              sizeStyles[size],
              className,
            )}
            {...props}
          />
          {showClear && (
            <button
              type="button"
              onClick={onClear}
              aria-label="Clear input"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        {error && <p id={errorId} className="mt-1 text-sm text-destructive">{error}</p>}
      </div>
    );
  },
);
Input.displayName = 'Input';

interface SearchInputProps {
  placeholder?: string;
  value?: string;
  onChange?: (value: string) => void;
  className?: string;
}

export const SearchInput = ({ placeholder = 'Search...', value, onChange, className }: SearchInputProps) => (
  <Input
    placeholder={placeholder}
    value={value}
    onChange={(e) => onChange?.(e.target.value)}
    onClear={() => onChange?.('')}
    clearable
    icon={<Search className="h-4 w-4" />}
    size="sm"
    className={cn('max-w-sm', className)}
  />
);
