'use client';
import React from 'react';
import { cn } from '@crosscart/utils';
import { CheckCircle2, Circle, LucideIcon } from 'lucide-react';

interface TimelineItem {
  status: string;
  label: string;
  description?: string;
  date?: string;
  icon?: React.ReactNode;
}

interface TimelineProps {
  items: TimelineItem[];
  className?: string;
}

export const Timeline = ({ items, className }: TimelineProps) => {
  const lastIndex = items.length - 1;

  return (
    <div className={cn('space-y-0', className)}>
      {items.map((item, index) => {
        const isCompleted = index < lastIndex;
        const isCurrent = index === lastIndex;

        return (
          <div key={index} className="relative flex gap-4 pb-6">
            {/* Line */}
            {index < lastIndex && (
              <div className="absolute left-[11px] top-6 bottom-0 w-0.5 bg-border" />
            )}

            {/* Icon */}
            <div className="flex-shrink-0 relative z-10">
              {isCompleted ? (
                <CheckCircle2 className="h-6 w-6 text-success" />
              ) : isCurrent ? (
                <div className="h-6 w-6 rounded-full bg-primary flex items-center justify-center">
                  <div className="h-2 w-2 rounded-full bg-white" />
                </div>
              ) : (
                <Circle className="h-6 w-6 text-muted-foreground/60" />
              )}
            </div>

            {/* Content */}
            <div className="flex-1 min-w-0">
              <p className={cn('text-sm font-medium', isCurrent ? 'text-primary' : 'text-foreground')}>
                {item.label}
              </p>
              {item.description && (
                <p className="text-xs text-muted-foreground mt-0.5">{item.description}</p>
              )}
              {item.date && (
                <p className="text-xs text-muted-foreground/80 mt-0.5">{item.date}</p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
