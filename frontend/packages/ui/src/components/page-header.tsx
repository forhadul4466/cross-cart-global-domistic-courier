'use client';
import React from 'react';
import { cn } from '@crosscart/utils';
import { Button } from '../primitives/button';
import { ArrowLeft } from 'lucide-react';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  onBack?: () => void;
  className?: string;
}

export const PageHeader = ({ title, subtitle, actions, onBack, className }: PageHeaderProps) => (
  <div className={cn('flex flex-wrap items-center justify-between gap-3 mb-4 sm:mb-6', className)}>
    <div className="flex flex-wrap items-center gap-3 sm:gap-4">
      {onBack && (
        <Button variant="ghost" size="sm" icon={<ArrowLeft className="h-5 w-5" />} onClick={onBack} />
      )}
      <div>
        <h1 className="text-xl sm:text-2xl font-semibold text-foreground">{title}</h1>
        {subtitle && <p className="text-sm text-muted-foreground mt-1">{subtitle}</p>}
      </div>
    </div>
    {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
  </div>
);
