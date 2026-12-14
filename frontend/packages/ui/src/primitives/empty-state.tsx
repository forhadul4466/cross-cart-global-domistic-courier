'use client';
import React from 'react';
import { cn } from '@crosscart/utils';
import { PackageSearch } from 'lucide-react';

interface EmptyStateProps {
  icon?: React.ReactNode;
  title?: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

export const EmptyState = ({ icon, title = 'No data found', description, action, className }: EmptyStateProps) => (
  <div className={cn('flex flex-col items-center justify-center px-4 py-12', className)}>
    <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-muted">
      {icon || <PackageSearch className="h-8 w-8 text-muted-foreground" />}
    </div>
    <h3 className="mb-1 text-lg font-semibold text-foreground">{title}</h3>
    {description && <p className="mb-4 max-w-sm text-center text-sm text-muted-foreground">{description}</p>}
    {action}
  </div>
);
