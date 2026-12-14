'use client';
import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { cn } from '@crosscart/utils';

interface BreadcrumbItemData {
  label: string;
  href?: string;
  to?: string;
}

interface BreadcrumbsProps {
  items: BreadcrumbItemData[];
  className?: string;
}

/** shadcn/ui breadcrumb. */
export const Breadcrumbs = ({ items, className }: BreadcrumbsProps) => (
  <nav aria-label="Breadcrumb" className={cn('text-sm', className)}>
    <ol className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
      {items.map((item, i) => {
        const href = item.to ?? item.href;
        const isLast = i === items.length - 1;
        return (
          <li key={i} className="flex items-center gap-1.5">
            {href && !isLast ? (
              <Link to={href} className="transition-colors hover:text-foreground">{item.label}</Link>
            ) : (
              <span className={isLast ? 'font-medium text-foreground' : undefined}>{item.label}</span>
            )}
            {!isLast && <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />}
          </li>
        );
      })}
    </ol>
  </nav>
);
