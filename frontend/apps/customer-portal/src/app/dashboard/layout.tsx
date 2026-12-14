'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AuthGuard } from '@/components/AuthGuard';
import { customerApi } from '@/lib/api';
import {
  LayoutDashboard, Package, Send, MapPin, HeadphonesIcon, Settings, Menu, X, LogOut, Loader2, Wallet,
  Warehouse, Bell, RotateCcw, Inbox, FileWarning,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@crosscart/auth';

const sidebarItems = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/dashboard/parcels', label: 'My Parcels', icon: Package },
  { href: '/dashboard/deliveries', label: 'My Delivery', icon: Inbox },
  { href: '/dashboard/send', label: 'Send a Parcel', icon: Send },
  { href: '/dashboard/bookings', label: 'Hub Bookings', icon: Warehouse },
  { href: '/dashboard/returns', label: 'My Returns', icon: RotateCcw },
  { href: '/dashboard/claims', label: 'My Claims', icon: FileWarning },
  { href: '/dashboard/notifications', label: 'Notifications', icon: Bell },
  { href: '/dashboard/wallet', label: 'Wallet', icon: Wallet },
  { href: '/dashboard/addresses', label: 'Addresses', icon: MapPin },
  { href: '/dashboard/support', label: 'Support', icon: HeadphonesIcon },
  { href: '/dashboard/settings', label: 'Settings', icon: Settings },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Onboarding gate: a customer must save at least one address after sign-up.
  const onAddressesPage = pathname.startsWith('/dashboard/addresses');
  const { data: addresses, isLoading: addressesLoading, isFetching: addressesFetching } = useQuery({
    queryKey: ['customer-addresses'],
    queryFn: () => customerApi.getAddresses(),
    enabled: !!user,
  });
  const needsAddress = !addressesLoading && !addressesFetching && !!addresses && addresses.length === 0;

  useEffect(() => {
    if (needsAddress && !onAddressesPage) {
      router.replace('/dashboard/addresses');
    }
  }, [needsAddress, onAddressesPage, router]);

  const isActive = (href: string) => {
    if (href === '/dashboard') return pathname === '/dashboard';
    return pathname.startsWith(href);
  };

  const handleLogout = async () => {
    await logout();
    router.push('/');
  };

  if (needsAddress && !onAddressesPage) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="h-8 w-8 animate-spin text-pn-600" />
      </div>
    );
  }

  return (
    <AuthGuard>
      <div className="min-h-[calc(100vh-4rem)] lg:grid lg:grid-cols-[16rem_1fr]">
        <aside className={`fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-warm-200 pt-16 lg:pt-0 lg:static lg:translate-x-0 lg:inset-auto transition-transform ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
          <div className="flex lg:hidden items-center gap-2 px-6 py-4 border-b border-warm-100">
            <Image src="/LOGO_TYPE_MAIN.png" alt="Cross Cart" width={112} height={35} />
          </div>
          <div className="hidden lg:flex flex-col gap-1 px-6 py-6">
            <Image src="/LOGO_TYPE_MAIN.png" alt="Cross Cart" width={125} height={39} />
            <p className="text-xs font-semibold uppercase tracking-wider text-warm-400">Customer Portal</p>
          </div>
          <nav className="flex flex-col px-4 pb-4 space-y-1">
            {sidebarItems.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setSidebarOpen(false)}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors tracking-pn ${
                    active ? 'bg-pn-50 text-pn-700' : 'text-warm-600 hover:bg-warm-50 hover:text-warm-900'
                  }`}
                >
                  <item.icon className={`h-5 w-5 shrink-0 ${active ? 'text-pn-600' : 'text-warm-400'}`} />
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="absolute bottom-0 inset-x-0 p-4 border-t border-warm-100 lg:static">
            <div className="flex items-center gap-3 px-3 py-2">
              <div className="w-9 h-9 rounded-xl bg-pn-600 flex items-center justify-center shrink-0">
                <span className="text-white text-sm font-medium">
                  {(user?.fullName?.[0] || user?.email?.[0] || 'U').toUpperCase()}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-warm-900 truncate">{user?.fullName || 'Customer'}</p>
                <p className="text-xs text-warm-400 truncate">{user?.phone || user?.email}</p>
              </div>
              <button onClick={handleLogout} className="pn-icon-btn" title="Logout">
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </aside>

        {sidebarOpen && (
          <div className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setSidebarOpen(false)} />
        )}

        <div className="flex-1 min-w-0">
          <div className="lg:hidden sticky top-16 z-20 bg-white/90 backdrop-blur-md border-b border-warm-200 px-4 py-2.5 flex items-center gap-3">
            <button onClick={() => setSidebarOpen(!sidebarOpen)} className="pn-icon-btn">
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-sm font-semibold text-warm-900 tracking-pn">Customer Portal</span>
          </div>
          <div className="p-4 sm:p-6 lg:p-8">{children}</div>
        </div>
      </div>
    </AuthGuard>
  );
}
