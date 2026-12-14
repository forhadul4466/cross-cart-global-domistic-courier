'use client';
import React from 'react';
import { cn } from '@crosscart/utils';
import { TrendingUp, TrendingDown } from 'lucide-react';

interface StatCardProps {
  label: string;
  value: string | number;
  trend?: 'up' | 'down';
  trendValue?: string;
  icon?: React.ReactNode;
  className?: string;
}

// shadcn/ui stat card.
export const StatCard = ({ label, value, trend, trendValue, icon, className }: StatCardProps) => (
  <div className={cn('rounded-2xl border border-border bg-card p-4 sm:p-6 text-card-foreground shadow-card', className)}>
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0 space-y-1.5 sm:space-y-2">
        <p className="text-xs sm:text-sm text-muted-foreground leading-snug">{label}</p>
        <p className="text-xl sm:text-2xl font-bold text-foreground truncate">{value}</p>
        {trend && (
          <div className="flex items-center gap-1">
            {trend === 'up' ? (
              <TrendingUp className="h-4 w-4 text-success" />
            ) : (
              <TrendingDown className="h-4 w-4 text-destructive" />
            )}
            <span className={cn('text-xs font-medium', trend === 'up' ? 'text-success' : 'text-destructive')}>
              {trendValue}
            </span>
          </div>
        )}
      </div>
      {icon && (
        <div className="flex-shrink-0 flex h-9 w-9 sm:h-12 sm:w-12 items-center justify-center rounded-xl sm:rounded-2xl bg-primary/10">
          <div className="text-primary">{icon}</div>
        </div>
      )}
    </div>
  </div>
);
