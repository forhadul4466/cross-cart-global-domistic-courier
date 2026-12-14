'use client';
import React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@crosscart/utils';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}

// shadcn/ui dialog. Radix handles focus trap, escape and scroll lock.
// Centering uses the inset-0 + margin-auto pattern so the zoom animation's
// transform can never fight with a translate-based centering.
const sizeStyles = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  full: 'max-w-[95vw]',
} as const;

export const Modal = ({ open, onClose, title, description, size = 'md', children, footer, className }: ModalProps) => (
  <DialogPrimitive.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-[fade-in_150ms_ease-out]" />
      <DialogPrimitive.Content
        className={cn(
          'fixed inset-0 z-50 m-auto h-fit max-h-[90vh] w-[calc(100%-1.5rem)] overflow-y-auto rounded-2xl border border-border bg-card p-4 shadow-xl outline-none data-[state=open]:animate-[zoom-in_150ms_ease-out] sm:w-[calc(100%-2rem)] sm:p-6',
          sizeStyles[size],
          className,
        )}
        aria-describedby={undefined}
      >
        {!title && !description && (
          <DialogPrimitive.Title className="sr-only">Dialog</DialogPrimitive.Title>
        )}
        <div className="mb-4 flex items-start justify-between gap-3 sm:gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            {title && (
              <DialogPrimitive.Title className="text-base font-semibold text-foreground sm:text-lg">
                {title}
              </DialogPrimitive.Title>
            )}
            {description && (
              <DialogPrimitive.Description className="text-sm text-muted-foreground font-normal">
                {description}
              </DialogPrimitive.Description>
            )}
          </div>
          <DialogPrimitive.Close
            aria-label="Close dialog"
            className="shrink-0 rounded-lg p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </DialogPrimitive.Close>
        </div>
        <div className="dialog-body">{children}</div>
        {footer && <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end sm:gap-3 [&>*]:w-full sm:[&>*]:w-auto">{footer}</div>}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>
);

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  side?: 'left' | 'right';
  width?: string;
}

export const Drawer = ({ open, onClose, title, children, side = 'right', width = '480px' }: DrawerProps) => (
  <DialogPrimitive.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm data-[state=open]:animate-[fade-in_150ms_ease-out]" />
      <DialogPrimitive.Content
        aria-label={title || 'Panel'}
        className={cn(
          'fixed top-0 z-50 h-full overflow-y-auto border-border bg-card shadow-xl outline-none transition-transform duration-300',
          side === 'right' ? 'right-0 border-l' : 'left-0 border-r',
        )}
        style={{ width, maxWidth: '85vw' }}
      >
        {!title && <DialogPrimitive.Title className="sr-only">Panel</DialogPrimitive.Title>}
        <div className="flex items-center justify-between border-b border-border p-4">
          {title ? <DialogPrimitive.Title className="text-lg font-semibold">{title}</DialogPrimitive.Title> : <span />}
          <DialogPrimitive.Close aria-label="Close panel" className="rounded-lg p-1 hover:bg-accent">
            <X className="h-5 w-5" />
          </DialogPrimitive.Close>
        </div>
        <div className="p-4">{children}</div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>
);
