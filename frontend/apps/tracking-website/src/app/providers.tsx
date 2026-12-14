'use client';

import { QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { createQueryClient } from '@crosscart/hooks';
import { Toaster } from '@crosscart/ui';

/**
 * Client-side providers for the tracking website. Several marketing/tracking
 * pages consume react-query hooks, so the app must sit inside a
 * QueryClientProvider.
 */
export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => createQueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <Toaster />
    </QueryClientProvider>
  );
}
