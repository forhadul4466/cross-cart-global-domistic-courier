'use client';

import { useState, useEffect } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@crosscart/ui';
import { createQueryClient } from '@crosscart/hooks';
import { useAuth } from '@crosscart/auth';
import { AuthGuard } from '@/components/AuthGuard';

function AuthLoader({ children }: { children: React.ReactNode }) {
  const { isLoading, loadUser } = useAuth();

  useEffect(() => {
    loadUser();
  }, [loadUser]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-ink-50">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand-600 border-t-transparent" />
          <p className="text-sm text-ink-500">Loading...</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => createQueryClient({
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: false,
      },
    },
  }));

  return (
    <QueryClientProvider client={queryClient}>
      <AuthLoader>
        <AuthGuard>
          {children}
        </AuthGuard>
      </AuthLoader>
      <Toaster />
    </QueryClientProvider>
  );
}
