'use client';
import React from 'react';
import { useFormContext, Controller } from 'react-hook-form';
import { cn } from '@crosscart/utils';
import { Input } from '../primitives/input';

interface FormFieldProps {
  name?: string;
  label?: string;
  required?: boolean;
  className?: string;
  children:
    | ((props: { value: any; onChange: (...event: any[]) => void; error?: string }) => React.ReactNode)
    | React.ReactNode;
}

const labelCls = 'block text-sm font-medium text-foreground';
const errorCls = 'text-sm text-destructive';

export const FormField = ({ name, label, required, className, children }: FormFieldProps) => {
  const { control, formState: { errors } } = useFormContext();
  const error = (name && errors[name]?.message) as string | undefined;

  const labelEl = label ? (
    <label className={labelCls}>
      {label} {required && <span className="text-destructive">*</span>}
    </label>
  ) : null;

  const errorEl = error ? <p className={errorCls}>{error}</p> : null;

  if (typeof children === 'function') {
    return (
      <div className={cn('space-y-1', className)}>
        {labelEl}
        <Controller
          name={name || ''}
          control={control}
          render={({ field: { value, onChange } }) => <>{children({ value, onChange, error })}</>}
        />
        {errorEl}
      </div>
    );
  }

  return (
    <div className={cn('space-y-1', className)}>
      {labelEl}
      {children}
      {errorEl}
    </div>
  );
};

interface FormInputProps {
  name: string;
  label?: string;
  required?: boolean;
  type?: string;
  placeholder?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
  className?: string;
  min?: number | string;
  max?: number | string;
  step?: number | string;
  /** Optional helper line shown below the input when there is no error. */
  helperText?: string;
}

export const FormInput = ({ name, label, required, type = 'text', placeholder, icon, disabled, className, min, max, step, helperText }: FormInputProps) => {
  const { register, formState: { errors } } = useFormContext();
  const error = errors[name]?.message as string | undefined;
  const inputId = React.useId();

  return (
    <div className="space-y-1">
      {label && <label htmlFor={inputId} className={labelCls}>{label} {required && <span className="text-destructive">*</span>}</label>}
      <Input
        {...(register(name) as any)}
        id={inputId}
        type={type}
        placeholder={placeholder}
        icon={icon}
        disabled={disabled}
        error={error || undefined}
        min={min}
        max={max}
        step={step}
        className={cn(className)}
      />
      {error ? <p className={errorCls}>{error}</p> : helperText ? <p className="text-xs text-muted-foreground">{helperText}</p> : null}
    </div>
  );
};

interface FormSelectProps {
  name: string;
  label?: string;
  required?: boolean;
  options: { value: string; label: string }[];
  placeholder?: string;
  className?: string;
}

export const FormSelect = ({ name, label, required, options, placeholder, className }: FormSelectProps) => {
  const { register, formState: { errors } } = useFormContext();
  const error = errors[name]?.message as string | undefined;

  return (
    <div className="space-y-1">
      {label && <label className={labelCls}>{label} {required && <span className="text-destructive">*</span>}</label>}
      <select
        {...(register(name) as any)}
        className={cn('w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring', error && 'border-destructive', className)}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {error && <p className={errorCls}>{error}</p>}
    </div>
  );
};

interface FormTextareaProps {
  name: string;
  label?: string;
  required?: boolean;
  placeholder?: string;
  disabled?: boolean;
  rows?: number;
  className?: string;
}

// shadcn/ui textarea.
export const FormTextarea = ({ name, label, required, placeholder, disabled, rows = 4, className }: FormTextareaProps) => {
  const { register, formState: { errors } } = useFormContext();
  const error = errors[name]?.message as string | undefined;

  return (
    <div className="space-y-1">
      {label && <label className={labelCls}>{label} {required && <span className="text-destructive">*</span>}</label>}
      <textarea
        {...(register(name) as any)}
        rows={rows}
        placeholder={placeholder}
        disabled={disabled}
        className={cn(
          'w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-60',
          error && 'border-destructive',
          className,
        )}
      />
      {error && <p className={errorCls}>{error}</p>}
    </div>
  );
};
