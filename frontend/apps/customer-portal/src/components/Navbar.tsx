'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { Menu, X, ArrowRight, LayoutDashboard, LogOut, User as UserIcon } from 'lucide-react';
import { useAuth } from '@crosscart/auth';

const navLinks = [
  { href: '/', label: 'Home' },
  { href: '/track', label: 'Track' },
  { href: '/rates', label: 'Rates' },
  { href: '/faq', label: 'FAQ' },
  { href: '/contact', label: 'Contact' },
];

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname.startsWith(href);
  };

  const handleLogout = async () => {
    await logout();
    router.push('/');
  };

  return (
    <nav className="sticky top-0 z-50 border-b border-warm-200 bg-white/90 backdrop-blur-md">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between">
          <Link href="/" className="flex items-center gap-2 group">
            <Image src="/LOGO_TYPE_MAIN.png" alt="Cross Cart" width={130} height={41} priority />
          </Link>

          <div className="hidden md:flex items-center gap-1">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors tracking-pn ${
                  isActive(link.href)
                    ? 'bg-pn-50 text-pn-700'
                    : 'text-warm-600 hover:text-pn-600 hover:bg-warm-50'
                }`}
              >
                {link.label}
              </Link>
            ))}
          </div>

          <div className="hidden md:flex items-center gap-3">
            {user ? (
              <div className="relative">
                <button
                  onClick={() => setUserMenuOpen(!userMenuOpen)}
                  className="flex items-center gap-2.5 pl-1.5 pr-3 py-1.5 rounded-xl border border-warm-200 hover:border-warm-300 hover:bg-warm-50 transition-colors"
                >
                  <div className="w-7 h-7 rounded-lg bg-pn-600 flex items-center justify-center">
                    <span className="text-white text-sm font-medium">
                      {(user.fullName?.[0] || user.email?.[0] || 'U').toUpperCase()}
                    </span>
                  </div>
                  <span className="text-sm font-medium text-warm-700 max-w-[8rem] truncate">
                    {user.fullName?.split(' ')[0] || user.email}
                  </span>
                </button>
                {userMenuOpen && (
                  <div className="absolute right-0 mt-2 w-60 bg-white border border-warm-200 rounded-2xl shadow-xl z-50 p-2">
                    <div className="px-3 py-2.5 mb-1 border-b border-warm-100">
                      <p className="text-sm font-semibold text-warm-900 truncate">{user.fullName || 'Customer'}</p>
                      <p className="text-xs text-warm-400 truncate">{user.email || user.phone}</p>
                    </div>
                    <Link
                      href="/dashboard"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-warm-700 hover:bg-warm-50"
                    >
                      <LayoutDashboard className="h-4 w-4 text-warm-400" /> Dashboard
                    </Link>
                    <Link
                      href="/dashboard/parcels"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-warm-700 hover:bg-warm-50"
                    >
                      <PackageIcon className="h-4 w-4 text-warm-400" /> My Parcels
                    </Link>
                    <Link
                      href="/profile"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-warm-700 hover:bg-warm-50"
                    >
                      <UserIcon className="h-4 w-4 text-warm-400" /> Profile
                    </Link>
                    <button
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-red-600 hover:bg-red-50"
                    >
                      <LogOut className="h-4 w-4" /> Logout
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <Link href="/login" className="pn-btn-ghost tracking-pn">
                  Sign In
                </Link>
                <Link href="/register" className="pn-btn-primary tracking-pn">
                  Get Started <ArrowRight className="h-4 w-4" />
                </Link>
              </>
            )}
          </div>

          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="md:hidden p-2 rounded-lg text-warm-600 hover:bg-warm-100"
          >
            {mobileOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-warm-200 bg-white">
          <div className="space-y-1 px-4 py-4">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className={`block px-4 py-3 rounded-lg text-sm font-medium tracking-pn ${
                  isActive(link.href)
                    ? 'bg-pn-50 text-pn-700'
                    : 'text-warm-600 hover:bg-warm-50'
                }`}
              >
                {link.label}
              </Link>
            ))}
            <hr className="my-3 border-warm-200" />
            {user ? (
              <>
                <div className="px-4 py-3">
                  <p className="text-sm font-semibold text-warm-900 truncate">{user.fullName || 'Customer'}</p>
                  <p className="text-xs text-warm-400 truncate">{user.email || user.phone}</p>
                </div>
                <Link
                  href="/dashboard"
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium tracking-pn text-warm-600 hover:bg-warm-50"
                >
                  <LayoutDashboard className="h-4 w-4" /> Dashboard
                </Link>
                <Link
                  href="/dashboard/parcels"
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium tracking-pn text-warm-600 hover:bg-warm-50"
                >
                  <PackageIcon className="h-4 w-4" /> My Parcels
                </Link>
                <Link
                  href="/profile"
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium tracking-pn text-warm-600 hover:bg-warm-50"
                >
                  <UserIcon className="h-4 w-4" /> Profile
                </Link>
                <button
                  onClick={handleLogout}
                  className="flex w-full items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium tracking-pn text-red-600 hover:bg-red-50"
                >
                  <LogOut className="h-4 w-4" /> Logout
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  onClick={() => setMobileOpen(false)}
                  className="block px-4 py-3 text-sm font-medium tracking-pn text-warm-600"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileOpen(false)}
                  className="block px-4 py-3 text-sm font-medium tracking-pn text-white bg-pn-600 rounded-xl text-center"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </nav>
  );
}

function PackageIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16.5 9.4 7.55 4.24" />
      <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
      <path d="M3.27 6.96 12 12.01l8.73-5.05" />
      <path d="M12 22.08V12" />
    </svg>
  );
}
