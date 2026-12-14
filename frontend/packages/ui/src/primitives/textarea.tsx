'use client';
import React from 'react';
import { cn } from '@crosscart/utils';

interface TextareaProps {
  label?: string;
  /** Explicit id — auto-generated when omitted. */
  id?: string;
  placeholder?: string;
  error?: string;
  value?: string;
  onChange?: (e: React.ChangeEvent<HTMLTextAreaElement>) => void;
  onKeyDown?: React.KeyboardEventHandler<HTMLTextAreaElement>;
  rows?: number;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  readOnly?: boolean;
  maxLength?: number;
  name?: string;
}

/**
 * shadcn/ui textarea: multi-line variant of `Input` with the same
 * label + error slots, so long-form content (articles, news bodies, notes)
 * is editable in a resizable box instead of a single-line field.
 */
export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  (
    { label, id, placeholder, error, value, onChange, onKeyDown, rows = 5, className, disabled, required, readOnly, maxLength, name },
    ref,
  ) => {
    const generatedId = React.useId();
    const textareaId = id ?? generatedId;
    const errorId = error ? `${textareaId}-error` : undefined;

    return (
      <div className="w-full">
        {label && (
          <label htmlFor={textareaId} className="mb-1.5 block text-sm font-medium text-foreground">
            {label}
            {required && <span className="text-destructive"> *</span>}
          </label>
        )}
        <textarea
          ref={ref}
          id={textareaId}
          name={name}
          value={value}
          onChange={onChange}
          onKeyDown={onKeyDown}
          rows={rows}
          placeholder={placeholder}
          disabled={disabled}
          required={required}
          readOnly={readOnly}
          maxLength={maxLength}
          aria-invalid={!!error || undefined}
          aria-describedby={errorId}
          className={cn(
            'w-full resize-y rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-60',
            error && 'border-destructive',
            className,
          )}
        />
        {error && <p id={errorId} className="mt-1 text-sm text-destructive">{error}</p>}
      </div>
    );
  },
);
Textarea.displayName = 'Textarea';
