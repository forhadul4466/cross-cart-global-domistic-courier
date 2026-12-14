import React, { useEffect, useState } from 'react';
import { Delete, RefreshCcw } from 'lucide-react';
import { Button } from '@crosscart/ui';
import { cn } from '@crosscart/utils';

interface OtpKeypadProps {
  value: string;
  onChange: (value: string) => void;
  onResend?: () => void;
  resending?: boolean;
  length?: number;
  cooldownSeconds?: number;
}

/**
 * Large, one-hand friendly OTP entry. Numeric keypad + resend cooldown.
 * The recipient receives a 4-digit code by SMS from the delivery service.
 */
export function OtpKeypad({
  value,
  onChange,
  onResend,
  resending,
  length = 4,
  cooldownSeconds = 60,
}: OtpKeypadProps) {
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => setCooldown((current) => Math.max(0, current - 1)), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const press = (digit: string) => {
    if (value.length >= length) return;
    onChange(`${value}${digit}`.slice(0, length));
  };
  const backspace = () => onChange(value.slice(0, -1));

  const resend = () => {
    if (cooldown > 0 || resending) return;
    onResend?.();
    setCooldown(cooldownSeconds);
  };

  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">Recipient OTP</p>
          <p className="text-xs text-muted-foreground">Ask the recipient for the SMS code.</p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          icon={<RefreshCcw className="h-4 w-4" />}
          onClick={resend}
          loading={resending}
          disabled={cooldown > 0}
        >
          {cooldown > 0 ? `${cooldown}s` : 'Resend'}
        </Button>
      </div>

      <div className="mb-4 flex justify-center gap-2" role="group" aria-label="OTP digits">
        {Array.from({ length }).map((_, index) => (
          <div
            key={index}
            className={cn(
              'flex h-12 w-11 items-center justify-center rounded-xl border text-xl font-semibold',
              value[index] ? 'border-primary bg-primary/5 text-foreground' : 'border-input bg-background text-muted-foreground',
            )}
          >
            {value[index] ? '•' : ''}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-2">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
          <button
            key={digit}
            type="button"
            onClick={() => press(digit)}
            className="h-12 rounded-xl border border-border bg-background text-lg font-semibold transition-colors hover:bg-accent active:scale-[0.98]"
          >
            {digit}
          </button>
        ))}
        <button
          type="button"
          onClick={() => onChange('')}
          className="h-12 rounded-xl border border-border bg-background text-xs font-semibold uppercase tracking-wide text-muted-foreground transition-colors hover:bg-accent"
        >
          Clear
        </button>
        <button
          type="button"
          onClick={() => press('0')}
          className="h-12 rounded-xl border border-border bg-background text-lg font-semibold transition-colors hover:bg-accent active:scale-[0.98]"
        >
          0
        </button>
        <button
          type="button"
          onClick={backspace}
          aria-label="Delete last digit"
          className="flex h-12 items-center justify-center rounded-xl border border-border bg-background transition-colors hover:bg-accent"
        >
          <Delete className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
