'use client';
import React from 'react';
import { toast as sonnerToast, Toaster as SonnerToaster } from 'sonner';
import { CheckCircle, XCircle, AlertTriangle, Info } from 'lucide-react';

type ToastType = 'success' | 'error' | 'warning' | 'info';

interface ToastOptions {
  title: string;
  description?: string;
  type?: ToastType;
  duration?: number;
}

const icons: Record<ToastType, React.ReactNode> = {
  success: <CheckCircle className="h-5 w-5 text-success" />,
  error: <XCircle className="h-5 w-5 text-danger" />,
  warning: <AlertTriangle className="h-5 w-5 text-warning" />,
  info: <Info className="h-5 w-5 text-primary" />,
};

function showToast({ title, description, type = 'info', duration = 4000 }: ToastOptions) {
  sonnerToast.custom(
    (id) => (
      <div className="flex items-start gap-3 bg-card rounded-xl shadow-lg border border-border p-4">
        <div className="flex-shrink-0 mt-0.5">{icons[type]}</div>
        <div>
          <p className="text-sm font-medium text-foreground">{title}</p>
          {description && <p className="text-xs text-muted-foreground mt-0.5">{description}</p>}
        </div>
      </div>
    ),
    { duration },
  );
}

const toastBase = (options: ToastOptions) => showToast(options);

export const toast = Object.assign(toastBase, {
  success: (title: string, description?: string, duration?: number) => showToast({ title, description, type: 'success', duration }),
  error: (title: string, description?: string, duration?: number) => showToast({ title, description, type: 'error', duration }),
  warning: (title: string, description?: string, duration?: number) => showToast({ title, description, type: 'warning', duration }),
  info: (title: string, description?: string, duration?: number) => showToast({ title, description, type: 'info', duration }),
  message: (title: string, description?: string, type: ToastType = 'info', duration?: number) => showToast({ title, description, type, duration }),
});

export const Toaster = () => (
  <SonnerToaster
    position="top-right"
    toastOptions={{
      style: { background: 'transparent', border: 'none', boxShadow: 'none', padding: 0 },
    }}
  />
);

export const Toast = ({ children }: { children: React.ReactNode }) => <>{children}</>;
