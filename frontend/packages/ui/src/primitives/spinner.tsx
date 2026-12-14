'use client';
import React from 'react';
import { cn } from '@crosscart/utils';
import { Loader2 } from 'lucide-react';

interface SpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  label?: string;
}

const sizeClasses = { sm: 'h-4 w-4', md: 'h-6 w-6', lg: 'h-9 w-9' } as const;

export const Spinner = ({ size = 'md', className, label }: SpinnerProps) => (
  <span className={cn('inline-flex items-center gap-2 text-muted-foreground', className)}>
    <Loader2 className={cn('animate-spin text-primary', sizeClasses[size])} />
    {label && <span className="text-sm">{label}</span>}
  </span>
);

export const LoadingOverlay = ({ className }: { className?: string }) => (
  <div className={cn('fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm', className)}>
    <Spinner size="lg" />
  </div>
);
