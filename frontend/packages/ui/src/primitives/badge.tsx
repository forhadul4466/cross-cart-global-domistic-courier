'use client';
import React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@crosscart/utils';
import { PARCEL_STATUS_COLORS, PARCEL_STATUS_LABELS } from '@crosscart/constants';

// shadcn/ui badge — tinted variants mapped from the API's color names.
const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors whitespace-nowrap',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-secondary text-secondary-foreground',
        blue: 'border-transparent bg-primary/10 text-primary',
        green: 'border-transparent bg-success/15 text-success',
        red: 'border-transparent bg-destructive/10 text-destructive',
        amber: 'border-transparent bg-warning/15 text-warning',
        purple: 'border-transparent bg-primary/10 text-primary',
        gray: 'border-transparent bg-muted text-muted-foreground',
        orange: 'border-transparent bg-warning/10 text-warning',
        yellow: 'border-transparent bg-warning/15 text-warning',
        teal: 'border-transparent bg-info/10 text-info',
        pink: 'border-transparent bg-destructive/10 text-destructive',
        indigo: 'border-transparent bg-info/10 text-info',
        outline: 'border-border text-foreground',
        secondary: 'border-transparent bg-secondary text-secondary-foreground',
        success: 'border-transparent bg-success/15 text-success',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

export interface BadgeProps extends VariantProps<typeof badgeVariants> {
  children: React.ReactNode;
  className?: string;
}

export const Badge = ({ children, variant = 'default', className }: BadgeProps) => (
  <span className={cn(badgeVariants({ variant }), className)}>{children}</span>
);

interface StatusBadgeProps {
  status: string;
  className?: string;
}

const statusVariantMap: Record<string, BadgeProps['variant']> = {
  default: 'default',
  primary: 'blue',
  success: 'success',
  danger: 'red',
  warning: 'amber',
  secondary: 'purple',
};

/**
 * Fallback palette for statuses that are not parcel statuses (settlements,
 * withdrawals, verification, rider/hub states...). Matched from the status
 * string so every domain gets a meaningful color instead of a grey badge.
 */
const KEYWORD_VARIANTS: { variant: BadgeProps['variant']; keywords: string[] }[] = [
  { variant: 'red', keywords: ['reject', 'fail', 'cancel', 'declin', 'revers', 'suspend', 'block', 'expire', 'error', 'inactive', 'deactivate', 'unpaid', 'overdue', 'disabled'] },
  { variant: 'green', keywords: ['approv', 'active', 'activat', 'verif', 'deliver', 'complet', 'paid', 'settle', 'success', 'credit', 'publish', 'resolved', 'closed'] },
  { variant: 'amber', keywords: ['pend', 'await', 'review', 'process', 'partial', 'hold', 'draft', 'due'] },
  { variant: 'blue', keywords: ['assign', 'pick', 'transit', 'out_for', 'ship', 'dispatch', 'schedul', 'open', 'new', 'ready', 'locker'] },
  { variant: 'purple', keywords: ['return', 'refund', 'adjust'] },
];

/** "verif" matches the green list, but a payment awaiting verification is not approved yet. */
const STATUS_VARIANT_OVERRIDES: Record<string, BadgeProps['variant']> = {
  AWAITING_VERIFICATION: 'amber',
};

const variantForStatus = (status: string): BadgeProps['variant'] | undefined => {
  const override = STATUS_VARIANT_OVERRIDES[status.toUpperCase()];
  if (override) return override;
  const s = status.toLowerCase();
  for (const entry of KEYWORD_VARIANTS) {
    if (entry.keywords.some((k) => s.includes(k))) return entry.variant;
  }
  return undefined;
};

const humanizeStatus = (status: string) =>
  status
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

export const StatusBadge = ({ status, className }: StatusBadgeProps) => {
  const parcelColor = (PARCEL_STATUS_COLORS as Record<string, string>)[status];
  const parcelLabel = (PARCEL_STATUS_LABELS as Record<string, string>)[status];
  const variant = (parcelColor && statusVariantMap[parcelColor]) || variantForStatus(status) || 'default';
  const label = parcelLabel || (status ? humanizeStatus(status) : '—');
  return (
    <Badge variant={variant} className={cn('capitalize', className)}>
      {label}
    </Badge>
  );
};
