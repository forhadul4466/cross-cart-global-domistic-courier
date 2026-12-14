'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@crosscart/auth';

/** Backend /customer/* routes are gated to the CUSTOMER role. */
const customerRoles = ['CUSTOMER', 'SUPER_ADMIN', 'ADMIN'];

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const isAuthenticated = useAuth((s) => s.isAuthenticated);
  const isLoading = useAuth((s) => s.isLoading);
  const user = useAuth((s) => s.user);
  const loadUser = useAuth((s) => s.loadUser);

  useEffect(() => {
    loadUser();
  }, [loadUser]);

  useEffect(() => {
    if (isLoading) return;

    if (!isAuthenticated) {
      router.replace('/login');
      return;
    }

    // A logged-in merchant/rider/admin-staff user would 403 on every
    // /customer/* call — send them to login instead of a broken dashboard.
    if (user && !customerRoles.includes(user.role)) {
      router.replace('/login?reason=wrong-portal');
    }
  }, [isLoading, isAuthenticated, user, router]);

  if (isLoading || !isAuthenticated) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="h-8 w-8 animate-spin text-pn-600" />
      </div>
    );
  }

  return <>{children}</>;
}
