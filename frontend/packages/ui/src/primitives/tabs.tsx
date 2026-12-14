'use client';
import React, { useState } from 'react';
import { cn } from '@crosscart/utils';

interface TabsProps {
  selectedKey?: string;
  defaultSelectedKey?: string;
  onSelectionChange?: (key: string) => void;
  value?: string;
  defaultValue?: string;
  onValueChange?: (key: string) => void;
  children: React.ReactNode;
  className?: string;
  variant?: 'solid' | 'underlined' | 'bordered' | 'light';
}

// shadcn-style tabs (Radix-equivalent behavior without extra deps).
const variantStyles: Record<string, string> = {
  underlined: 'border-b-2 border-transparent data-[selected=true]:border-primary data-[selected=true]:text-primary',
  solid: 'rounded-lg data-[selected=true]:bg-primary data-[selected=true]:text-primary-foreground data-[selected=true]:shadow-sm',
  bordered: 'border border-input rounded-lg data-[selected=true]:border-primary data-[selected=true]:text-primary data-[selected=true]:bg-primary/5',
  light: 'data-[selected=true]:text-primary',
};

const variantWrapper: Record<string, string> = {
  underlined: 'border-b border-border',
  solid: 'bg-muted p-1 rounded-xl',
  bordered: 'gap-2',
  light: 'gap-2',
};

export const Tabs = ({ selectedKey, defaultSelectedKey, onSelectionChange, value, defaultValue, onValueChange, children, className, variant = 'underlined' }: TabsProps) => {
  const isControlled = selectedKey !== undefined || value !== undefined;
  const [internalKey, setInternalKey] = useState(defaultSelectedKey || defaultValue || '');

  const activeKey = isControlled ? (selectedKey || value || '') : internalKey;
  const items: { key: string; title: React.ReactNode; content: React.ReactNode }[] = [];

  React.Children.forEach(children, (child) => {
    if (React.isValidElement(child)) {
      if (child.type === TabList) {
        React.Children.forEach(child.props.children, (tabChild) => {
          if (React.isValidElement(tabChild)) {
            const p = tabChild.props as any;
            items.push({
              key: p.value || p.key,
              title: p.title || p.children,
              content: null as any,
            });
          }
        });
      }
    }
  });

  React.Children.forEach(children, (child) => {
    if (React.isValidElement(child) && child.type === TabPanel) {
      const p = child.props as any;
      const idx = items.findIndex((t) => t.key === p.value);
      if (idx >= 0 && items[idx]) {
        items[idx].content = p.children;
      }
    }
  });

  const select = (key: string) => {
    if (!isControlled) setInternalKey(key);
    onSelectionChange?.(key);
    onValueChange?.(key);
  };

  return (
    <div className={cn(className)}>
      <div className={cn('flex overflow-x-auto', variantWrapper[variant])} role="tablist">
        {items.map((item) => (
          <button
            key={item.key}
            role="tab"
            aria-selected={activeKey === item.key}
            data-selected={activeKey === item.key}
            onClick={() => select(item.key)}
            className={cn(
              'flex flex-shrink-0 items-center gap-1.5 whitespace-nowrap px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg sm:px-4',
              activeKey === item.key ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
              variantStyles[variant],
            )}
          >
            {item.title}
          </button>
        ))}
      </div>
      <div className="mt-4">
        {items.map((item) => (
          <div key={item.key} role="tabpanel" hidden={activeKey !== item.key}>
            {item.content}
          </div>
        ))}
      </div>
    </div>
  );
};

export const TabList = ({ children }: { children: React.ReactNode }) => <>{children}</>;
export const TabPanel = ({ children, value }: { children: React.ReactNode; value: string }) => <>{children}</>;
export const Tab = TabPanel;
