'use client';

import { QueryClientProvider } from '@tanstack/react-query';
import { useState, useEffect } from 'react';
import { createQueryClient } from '@crosscart/hooks';
import { Toaster } from '@crosscart/ui';
import { useAuth } from '@crosscart/auth';

function SessionRestore() {
  const loadUser = useAuth((s) => s.loadUser);

  useEffect(() => {
    loadUser();
  }, [loadUser]);

  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => createQueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <SessionRestore />
      {children}
      <Toaster />
    </QueryClientProvider>
  );
}
