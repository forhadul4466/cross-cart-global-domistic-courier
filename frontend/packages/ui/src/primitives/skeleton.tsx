'use client';
import React from 'react';
import { cn } from '@crosscart/utils';

// shadcn/ui skeleton.
export const Skeleton = ({ className }: { className?: string }) => (
  <div className={cn('animate-pulse rounded-xl bg-accent', className)}>
    <div className="h-4 w-full" />
  </div>
);
