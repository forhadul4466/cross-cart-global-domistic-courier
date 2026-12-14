'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { Menu, X, Package, Search, ChevronDown, Store, UserRound, ShieldCheck, Bike, Headphones, Wallet, Warehouse, Settings2, } from 'lucide-react';
import { cn } from '@crosscart/utils';
import Image from 'next/image';

const navLinks = [
  { label: 'Home', href: '/' },
  { label: 'Features', href: '/features' },
  { label: 'Pricing', href: '/pricing' },
  { label: 'About', href: '/about' },
  { label: 'Developers', href: '/developers' },
  { label: 'Blog', href: '/blog' },
  { label: 'Contact', href: '/contact' },
];

const panels = [
  { label: 'Merchant', href: 'https://merchant.crosscart.com.bd', icon: Store },
  { label: 'Customer', href: 'https://customer.crosscart.com.bd', icon: UserRound },
  { label: 'Tracking', href: 'https://track.crosscart.com.bd', icon: Search },
  { label: 'Admin', href: 'https://admin.crosscart.com.bd', icon: ShieldCheck },
  { label: 'Rider', href: 'https://rider.crosscart.com.bd', icon: Bike },
  { label: 'Support', href: 'https://support.crosscart.com.bd', icon: Headphones },
  { label: 'Finance', href: 'https://finance.crosscart.com.bd', icon: Wallet },
  { label: 'Hub', href: 'https://hub.crosscart.com.bd', icon: Warehouse },
  { label: 'Operations', href: 'https://operations.crosscart.com.bd', icon: Settings2 },
];

export default function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 10);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setLoginOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <header className={cn('sticky top-0 z-50 w-full bg-white transition-shadow', scrolled ? 'shadow-card' : 'border-b border-slate-200')}>
      <div className="container-custom">
        <div className="flex items-center justify-between gap-6 h-16 lg:h-18">
          <Link href="/" className="flex items-center gap-2 shrink-0">
            {/* <span className="flex w-9 h-9 items-center justify-center rounded-lg bg-navy-900 text-primary-400">
              <Package className="w-5 h-5" />
            </span>
            <span className="text-xl font-bold text-navy-900 font-display">
              Cross <span className="text-primary-600">Cart</span>
            </span> */}
            
            <Image src="/LOGO_TYPE_MAIN.png" alt="Cross Cart" width={130} height={41} priority />
          </Link>

          <nav className="hidden lg:flex items-center gap-1">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="px-3 py-2 text-sm font-medium text-slate-600 hover:text-primary-600 rounded-lg hover:bg-primary-50 transition-colors"
              >
                {link.label}
              </Link>
            ))}
          </nav>

          <div className="hidden lg:flex items-center gap-3 shrink-0">
            <Link href="/track" aria-label="Track parcel" className="p-2.5 text-slate-500 hover:text-primary-600 rounded-lg hover:bg-primary-50 transition-colors">
              <Search className="w-5 h-5" />
            </Link>
            <Link href="/track" className="px-4 py-2 text-sm font-semibold text-navy-800 border border-slate-300 rounded-lg hover:border-primary-500 hover:text-primary-600 transition-colors">
              Track Parcel
            </Link>
            <div className="relative" ref={dropdownRef}>
              <button
                onClick={() => setLoginOpen(!loginOpen)}
                aria-haspopup="menu"
                aria-expanded={loginOpen}
                className={cn('btn-primary !px-5 !py-2 !text-sm inline-flex items-center gap-1.5', loginOpen && 'ring-2 ring-primary-300')}
              >
                Login
                <ChevronDown className={cn('w-4 h-4 transition-transform duration-200', loginOpen && 'rotate-180')} />
              </button>
              {loginOpen && (
                <div role="menu" className="absolute right-0 top-full mt-2 w-64 bg-white rounded-xl border border-slate-200 shadow-card-hover p-2 z-50 animate-fade-in">
                  <p className="px-3 py-2 text-xs font-semibold text-slate-400 uppercase tracking-wider">Choose your portal</p>
                  {panels.map((panel) => {
                    const Icon = panel.icon;
                    return (
                      <Link
                        key={panel.href}
                        href={panel.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        role="menuitem"
                        onClick={() => setLoginOpen(false)}
                        className="flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-slate-700 hover:text-primary-700 hover:bg-primary-50 rounded-lg transition-colors"
                      >
                        <span className="flex w-8 h-8 items-center justify-center rounded-lg bg-slate-100 text-slate-500 group-hover:bg-primary-100">
                          <Icon className="w-4 h-4" />
                        </span>
                        {panel.label}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <button className="lg:hidden p-2 text-navy-800 hover:text-primary-600" onClick={() => setMobileOpen(!mobileOpen)} aria-label="Toggle menu">
            {mobileOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="lg:hidden border-t border-slate-200 bg-white">
          <div className="container-custom py-4 space-y-1">
            {navLinks.map((link) => (
              <Link key={link.href} href={link.href} onClick={() => setMobileOpen(false)} className="block px-3 py-2.5 text-sm font-medium text-slate-600 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors">
                {link.label}
              </Link>
            ))}
            <hr className="my-3 border-slate-200" />
            <Link href="/track" onClick={() => setMobileOpen(false)} className="btn-outline w-full !py-2.5">
              Track Parcel
            </Link>
            <button onClick={() => setLoginOpen(!loginOpen)} className="btn-primary w-full !py-2.5 inline-flex items-center justify-center gap-1.5">
              Login
              <ChevronDown className={cn('w-4 h-4 transition-transform duration-200', loginOpen && 'rotate-180')} />
            </button>
            {loginOpen && (
              <div className="pt-1 space-y-1">
                {panels.map((panel) => {
                  const Icon = panel.icon;
                  return (
                    <Link
                      key={panel.href}
                      href={panel.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setMobileOpen(false)}
                      className="flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-slate-700 hover:text-primary-700 hover:bg-primary-50 rounded-lg transition-colors"
                    >
                      <span className="flex w-8 h-8 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                        <Icon className="w-4 h-4" />
                      </span>
                      {panel.label}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
