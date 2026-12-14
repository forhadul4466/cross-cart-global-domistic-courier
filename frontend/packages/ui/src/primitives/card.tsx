'use client';
import React from 'react';
import { cn } from '@crosscart/utils';

interface CardProps {
  className?: string;
  children: React.ReactNode;
  padding?: boolean;
  hover?: boolean;
  onClick?: () => void;
}

// shadcn/ui card.
export const Card = ({ className, children, padding = true, hover = false, onClick }: CardProps) => (
  <div
    onClick={onClick}
    className={cn(
      'w-full max-w-full rounded-2xl border border-border bg-card text-card-foreground shadow-card',
      onClick && 'cursor-pointer transition-colors hover:bg-accent/30',
      hover && 'transition-shadow hover:shadow-lg cursor-pointer',
      padding && 'p-4 sm:p-6',
      className,
    )}
  >
    {children}
  </div>
);

export const CardHeader = ({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('flex flex-wrap items-start sm:items-center justify-between gap-x-4 gap-y-1 mb-4', className)} {...props}>
    {children}
  </div>
);

export const CardContent = ({ className, children, padding = true, ...props }: React.HTMLAttributes<HTMLDivElement> & { padding?: boolean }) => (
  <div className={cn(padding ? 'space-y-4' : '', className)} {...props}>
    {children}
  </div>
);

export const CardFooter = ({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('flex items-center justify-end gap-3 mt-4', className)} {...props}>
    {children}
  </div>
);
