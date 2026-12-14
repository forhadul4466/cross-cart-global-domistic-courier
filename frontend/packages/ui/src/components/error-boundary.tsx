'use client';
import React from 'react';
import { AlertOctagon } from 'lucide-react';
import { Button } from '../primitives/button';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  /** Optional custom fallback rendered instead of the default card. */
  fallback?: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('ErrorBoundary caught an error', error, info?.componentStack);
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;

      return (
        <div className="min-h-[40vh] flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center shadow-card">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
              <AlertOctagon className="h-6 w-6" />
            </div>
            <h2 className="text-lg font-semibold text-foreground">Something went wrong</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              An unexpected error occurred. Please try again.
            </p>
            {this.state.error?.message && (
              <p className="mt-3 rounded-lg bg-muted p-2 text-xs text-muted-foreground break-all">
                {this.state.error.message}
              </p>
            )}
            <Button variant="primary" onClick={this.handleReload} className="mt-5">
              Try again
            </Button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
