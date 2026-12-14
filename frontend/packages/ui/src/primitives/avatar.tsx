'use client';
import React from 'react';
import { cn } from '@crosscart/utils';

interface AvatarProps {
  src?: string;
  fallback?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const sizes = { sm: 'h-8 w-8 text-xs', md: 'h-10 w-10 text-sm', lg: 'h-12 w-12 text-base', xl: 'h-20 w-20 text-2xl' } as const;

// shadcn/ui avatar (image with initials fallback — no image loads when src is absent).
export const Avatar = ({ src, fallback, size = 'md', className }: AvatarProps) => {
  const name = fallback?.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2);
  return (
    <span className={cn('inline-flex flex-shrink-0 select-none items-center justify-center overflow-hidden rounded-full border border-border', sizes[size], className)}>
      {src ? (
        <img src={src} alt={fallback || 'avatar'} className="h-full w-full object-cover" />
      ) : (
        <span className="flex h-full w-full items-center justify-center bg-primary/10 font-semibold text-primary">
          {name || 'CC'}
        </span>
      )}
    </span>
  );
};
