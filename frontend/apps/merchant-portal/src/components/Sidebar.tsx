'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@crosscart/utils';
import {
  LayoutDashboard, Package, Truck, Wallet, TrendingUp, Calculator, FileText, LifeBuoy, Settings, Plus, Boxes, X, Bell, MapPin, Clock, Store, Users, RotateCcw, PlugZap, Inbox, CalendarClock, BookUser, ClipboardList, FileWarning, FileSignature, KeyRound,
  type LucideIcon,
} from 'lucide-react';
import { useMerchantVerification } from './useMerchantVerification';

interface SidebarProps {
  onClose?: () => void;
  className?: string;
}

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

const navSections: NavSection[] = [
  {
    title: 'Shipment',
    items: [
      { href: '/', label: 'Dashboard', icon: LayoutDashboard },
      { href: '/parcels', label: 'My Parcels', icon: Package },
      { href: '/parcels/incoming', label: 'My Delivery', icon: Inbox },
      { href: '/parcels/bulk', label: 'Bulk Import', icon: Boxes },
      { href: '/address-book', label: 'Address Book', icon: BookUser },
      { href: '/pickups', label: 'Pickups', icon: Truck },
      { href: '/pickups/recurring', label: 'Recurring Pickups', icon: CalendarClock },
      { href: '/manifests/eod', label: 'EOD Manifest', icon: ClipboardList },
      { href: '/returns', label: 'Returns', icon: RotateCcw },
      { href: '/claims', label: 'Claims', icon: FileWarning },
      { href: '/stores', label: 'My Stores', icon: Store },
      { href: '/rates', label: 'Rate Calculator', icon: Calculator },
    ],
  },
  {
    title: 'Finance',
    items: [
      { href: '/wallet', label: 'Wallet', icon: Wallet },
      { href: '/earnings', label: 'Earnings', icon: TrendingUp },
      { href: '/invoices', label: 'Invoices', icon: FileText },
      { href: '/contracts', label: 'Contract & Credit', icon: FileSignature },
    ],
  },
  {
    title: 'Account',
    items: [
      { href: '/staff', label: 'Staff Accounts', icon: Users },
      { href: '/integrations', label: 'Integrations', icon: PlugZap },
      { href: '/developer', label: 'API Keys & Webhooks', icon: KeyRound },
      { href: '/notifications', label: 'Notifications', icon: Bell },
      { href: '/settings', label: 'Settings', icon: Settings },
      { href: '/support', label: 'Support', icon: LifeBuoy },
    ],
  },
];

export function Sidebar({ onClose, className }: SidebarProps) {
  const pathname = usePathname();
  const { isVerified, status, isLoading } = useMerchantVerification();
  const canCreate = isVerified;

  // Pick the single most specific match so `/parcels` is not highlighted while
  // the user is on `/parcels/bulk` or `/parcels/create`.
  const activeHref = navSections
    .flatMap((section) => section.items)
    .filter((item) => (item.href === '/' ? pathname === '/' : pathname === item.href || pathname.startsWith(`${item.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  const isActive = (href: string) => href === activeHref;

  return (
    <aside
      className={cn(
        'fixed left-0 top-0 z-40 flex h-full w-[268px] flex-col bg-ink-900',
        className,
      )}
    >
      <div className="flex h-20 items-center justify-between gap-3 border-b border-white/10 px-6">
        <Link href="/" onClick={onClose} className="flex flex-col gap-1.5">
          <span className="w-fit rounded-lg bg-white px-2.5 py-1.5 shadow-lg shadow-black/20">
            <img src="/LOGO_TYPE_MAIN.png" alt="Cross Cart" className="h-6 w-auto" />
          </span>
          <span className="text-[11px] font-medium uppercase tracking-wider text-ink-400">Merchant Portal</span>
        </Link>
        {onClose && (
          <button onClick={onClose} className="rounded-lg p-2 text-ink-400 hover:bg-white/10 lg:hidden">
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-5">
        {navSections.map((section) => (
          <div key={section.title}>
            <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-widest text-ink-500">{section.title}</p>
            <div className="space-y-1">
              {section.items.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onClose}
                    className={cn(
                      'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                      active
                        ? 'bg-brand-600 text-white shadow-sm shadow-brand-600/30'
                        : 'text-ink-400 hover:bg-white/5 hover:text-white',
                    )}
                  >
                    <item.icon className="h-5 w-5 shrink-0" />
                    <span className="truncate">{item.label}</span>
                    {active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-white/80" />}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="space-y-4 p-4">
        {!isVerified && !isLoading && (
          <div className="flex items-center gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5">
            <Clock className="h-4 w-4 shrink-0 text-amber-400" />
            <p className="text-[11px] leading-snug text-amber-200">
              {status === 'REJECTED' || status === 'SUSPENDED'
                ? 'Account not approved'
                : 'Pending admin approval'}
            </p>
          </div>
        )}
        {canCreate ? (
          <Link
            href="/parcels/create"
            className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-500 to-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-brand-600/20 transition-opacity hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
            Create Parcel
          </Link>
        ) : (
          <div className="flex cursor-not-allowed items-center justify-center gap-2 rounded-xl bg-ink-800 px-4 py-2.5 text-sm font-semibold text-ink-500">
            <Plus className="h-4 w-4" />
            Create Parcel
          </div>
        )}
        <Link
          href="/settings"
          className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-4 py-3 transition-colors hover:bg-white/10"
        >
          <MapPin className="h-5 w-5 text-brand-400" />
          <div className="leading-tight">
            <p className="text-xs font-medium text-white">Saved Addresses</p>
            <p className="text-[11px] text-ink-500">Manage return / pickup locations</p>
          </div>
        </Link>
        <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-4 py-3">
          <Boxes className="h-5 w-5 text-brand-400" />
          <div className="leading-tight">
            <p className="text-xs font-medium text-white">Ship with Cross Cart</p>
            <p className="text-[11px] text-ink-500">Fast, nationwide delivery</p>
          </div>
        </div>
      </div>
    </aside>
  );
}
