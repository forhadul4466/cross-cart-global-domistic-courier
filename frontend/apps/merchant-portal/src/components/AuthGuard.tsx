'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAuth } from '@crosscart/auth';

const publicPaths = ['/login', '/register', '/forgot-password'];
const merchantRoles = ['MERCHANT', 'MERCHANT_STAFF', 'SUPER_ADMIN', 'ADMIN'];

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { isAuthenticated, isLoading, user } = useAuth();

  useEffect(() => {
    if (isLoading) return;

    const isPublic = publicPaths.some((p) => pathname.startsWith(p));

    if (!isAuthenticated && !isPublic) {
      router.replace('/login');
      return;
    }

    if (isAuthenticated && user && !merchantRoles.includes(user.role)) {
      router.replace('/login');
      return;
    }

    if (isAuthenticated && isPublic) {
      router.replace('/');
    }
  }, [isAuthenticated, isLoading, pathname, router, user]);

  return <>{children}</>;
}
