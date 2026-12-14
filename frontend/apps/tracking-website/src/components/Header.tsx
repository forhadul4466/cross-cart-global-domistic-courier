'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X, Package, Search, Book, Map, Gift, Users, Phone } from 'lucide-react';
import { cn } from '@crosscart/utils';
import Image from 'next/image';

const navLinks = [
  { href: '/', label: 'Home', icon: Package },
  { href: '/services', label: 'Services', icon: Package },
  { href: '/pricing', label: 'Pricing', icon: Package },
  { href: '/track', label: 'Track', icon: Search },
  { href: '/coverage', label: 'Coverage', icon: Map },
  { href: '/service-points', label: 'Service Points', icon: Package },
  { href: '/merchant', label: 'Merchant', icon: Gift },
  { href: '/rider', label: 'Rider', icon: Users },
];

export function Header() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 10);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => { setMobileOpen(false); }, [pathname]);

  return (
    <header className={cn('sticky top-0 z-50 w-full bg-white transition-shadow', scrolled ? 'shadow-card' : 'border-b border-slate-200')}>
      <div className="container-custom">
        <div className="flex items-center justify-between gap-4 h-16">
          <Link href="/" className="flex items-center gap-2 shrink-0">
            {/* <span className="flex w-9 h-9 items-center justify-center rounded-lg bg-navy-900 text-primary-400">
              <Package className="w-5 h-5" />
            </span> */}
            <Image src="/LOGO_TYPE_MAIN.png" alt="Cross Cart" width={130} height={41} priority />
            {/* <span className="text-xl font-bold text-navy-900 font-display">
              Cross <span className="text-primary-600">Cart</span>
            </span> */}
          </Link>

          <nav className="hidden lg:flex items-center gap-1">
            {navLinks.map((l) => (
              <Link key={l.href} href={l.href} className={cn(
                'px-3 py-2 rounded-lg text-sm font-medium transition-colors',
                pathname === l.href ? 'bg-primary-50 text-primary-700' : 'text-slate-600 hover:bg-slate-100'
              )}>
                {l.label}
              </Link>
            ))}
          </nav>

          <div className="hidden lg:flex items-center gap-3 shrink-0">
            <Link href="/track" className="btn-primary !px-5 !py-2 !text-sm">
              <Search className="w-4 h-4" />
              Track
            </Link>
            <Link href="/merchant" className="btn-outline !px-5 !py-2 !text-sm">
              <Book className="w-4 h-4" />
              Book
            </Link>
          </div>

          <button className="lg:hidden p-2 text-navy-800 hover:text-primary-600" onClick={() => setMobileOpen(!mobileOpen)} aria-label="Toggle menu">
            {mobileOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="lg:hidden border-t border-slate-200 bg-white">
          <div className="container-custom py-4 space-y-1">
            {navLinks.map((l) => (
              <Link key={l.href} href={l.href} onClick={() => setMobileOpen(false)} className={cn(
                'block px-3 py-2 rounded-lg text-sm font-medium',
                pathname === l.href ? 'bg-primary-50 text-primary-700' : 'text-slate-600'
              )}>
                {l.label}
              </Link>
            ))}
            <Link href="/track" onClick={() => setMobileOpen(false)} className="block mt-2 px-3 py-2 rounded-lg text-sm font-medium bg-primary-50 text-primary-700">
              <Search className="w-4 h-4 inline" /> Track
            </Link>
            <Link href="/merchant" onClick={() => setMobileOpen(false)} className="block mb-2 px-3 py-2 rounded-lg text-sm font-medium bg-primary-50 text-primary-700">
              <Book className="w-4 h-4 inline" /> Book
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
