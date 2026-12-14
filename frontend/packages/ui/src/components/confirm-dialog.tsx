'use client';
import React from 'react';
import { AlertTriangle, Info, AlertOctagon } from 'lucide-react';
import { cn } from '@crosscart/utils';
import { Button } from '../primitives/button';
import { Modal } from '../primitives/modal';

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title?: string;
  message?: string;
  variant?: 'danger' | 'warning' | 'info';
  confirmLabel?: string;
  cancelLabel?: string;
  isLoading?: boolean;
}

const icons = {
  danger: { icon: AlertOctagon, className: 'text-destructive bg-destructive/10' },
  warning: { icon: AlertTriangle, className: 'text-warning bg-warning/10' },
  info: { icon: Info, className: 'text-primary bg-primary/10' },
};

export const ConfirmDialog = ({
  open, onClose, onConfirm, title = 'Confirm', message = 'Are you sure?',
  variant = 'danger', confirmLabel = 'Confirm', cancelLabel = 'Cancel', isLoading,
}: ConfirmDialogProps) => {
  const Icon = icons[variant];

  return (
    <Modal open={open} onClose={onClose} size="sm" title={undefined}>
      <div className="pt-4 pb-2">
        <div className="flex flex-col items-center text-center gap-4">
          <div className={cn('w-12 h-12 rounded-full flex items-center justify-center', Icon.className)}>
            <Icon.icon className="h-6 w-6" />
          </div>
          <h3 className="text-lg font-semibold text-foreground">{title}</h3>
          <p className="text-sm text-muted-foreground">{message}</p>
        </div>
        <div className="mt-6 flex items-center justify-center gap-3">
          <Button variant="outline" onClick={onClose} disabled={isLoading}>{cancelLabel}</Button>
          <Button variant={variant === 'danger' ? 'danger' : 'primary'} onClick={onConfirm} isLoading={isLoading}>{confirmLabel}</Button>
        </div>
      </div>
    </Modal>
  );
};
