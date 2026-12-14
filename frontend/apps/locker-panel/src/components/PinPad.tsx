import React from 'react';
import { Delete, X } from 'lucide-react';
import { cn } from '@crosscart/utils';

interface PinPadProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  disabled?: boolean;
  maxLength?: number;
  submitLabel?: string;
}

/** Large touch keypad used at the locker display. */
export default function PinPad({
  value,
  onChange,
  onSubmit,
  disabled = false,
  maxLength = 6,
  submitLabel = 'Unlock',
}: PinPadProps) {
  const press = (digit: string) => {
    if (disabled) return;
    if (value.length >= maxLength) return;
    onChange(value + digit);
  };

  return (
    <div className="w-full">
      <div className="mb-[clamp(0.9rem,2.6vh,1.5rem)] flex items-center justify-center gap-[clamp(0.35rem,1.4vw,0.75rem)]" aria-label={`${value.length} of ${maxLength} digits entered`}>
        {Array.from({ length: maxLength }).map((_, index) => (
          <span
            key={index}
            className={cn(
              'pin-slot flex items-center justify-center rounded-xl border-2 text-[clamp(1.25rem,3vh,1.75rem)] font-bold',
              index < value.length
                ? 'border-brand bg-soft-green text-brand'
                : 'border-border bg-background text-transparent',
            )}
          >
            {index < value.length ? '•' : '0'}
          </span>
        ))}
      </div>

      <div className="mx-auto grid w-full max-w-sm grid-cols-3 gap-[clamp(0.4rem,1.4vw,0.75rem)]">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
          <button
            key={digit}
            type="button"
            disabled={disabled}
            onClick={() => press(digit)}
            className="kiosk-key rounded-2xl border border-border bg-card text-[clamp(1.15rem,2.8vh,1.5rem)] font-semibold text-foreground shadow-sm transition active:scale-95 active:bg-soft-green disabled:opacity-50"
          >
            {digit}
          </button>
        ))}
        <button
          type="button"
          disabled={disabled || value.length === 0}
          onClick={() => onChange('')}
          className="kiosk-key flex items-center justify-center rounded-2xl border border-border bg-muted text-muted-foreground transition active:scale-95 disabled:opacity-40"
          aria-label="Clear PIN"
        >
          <X className="h-[clamp(1.1rem,2.6vh,1.5rem)] w-[clamp(1.1rem,2.6vh,1.5rem)]" />
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => press('0')}
          className="kiosk-key rounded-2xl border border-border bg-card text-[clamp(1.15rem,2.8vh,1.5rem)] font-semibold text-foreground shadow-sm transition active:scale-95 active:bg-soft-green disabled:opacity-50"
        >
          0
        </button>
        <button
          type="button"
          disabled={disabled || value.length === 0}
          onClick={() => onChange(value.slice(0, -1))}
          className="kiosk-key flex items-center justify-center rounded-2xl border border-border bg-muted text-muted-foreground transition active:scale-95 disabled:opacity-40"
          aria-label="Delete last digit"
        >
          <Delete className="h-[clamp(1.1rem,2.6vh,1.5rem)] w-[clamp(1.1rem,2.6vh,1.5rem)]" />
        </button>
      </div>

      <button
        type="button"
        disabled={disabled || value.length < maxLength}
        onClick={onSubmit}
        className="mt-[clamp(0.8rem,2.2vh,1.25rem)] min-h-[clamp(3rem,7vh,3.75rem)] w-full rounded-2xl bg-brand px-[clamp(1rem,2vw,1.5rem)] text-[clamp(1rem,2.4vh,1.15rem)] font-bold text-white shadow-brand transition active:scale-[0.99] disabled:opacity-40"
      >
        {submitLabel}
      </button>
    </div>
  );
}
