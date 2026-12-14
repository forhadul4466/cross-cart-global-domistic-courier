'use client';

import Link from 'next/link';
import { Package, Facebook, Instagram, Linkedin, Youtube, Search } from 'lucide-react';
import Image from 'next/image';

const socials = [
  { icon: Facebook, href: 'https://facebook.com/crosscartbd', label: 'Facebook' },
  { icon: Instagram, href: 'https://instagram.com/crosscartbd', label: 'Instagram' },
  { icon: Linkedin, href: 'https://linkedin.com/company/crosscartbd', label: 'LinkedIn' },
  { icon: Youtube, href: 'https://youtube.com/@crosscartbd', label: 'YouTube' },
];

export function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-slate-50">
      <div className="container-custom py-12">
        <div className="flex flex-col items-center text-center gap-6">
          <Link href="/" className="flex items-center gap-2">
          <Image src="/LOGO_TYPE_MAIN.png" alt="Cross Cart" width={150} height={47} />
            {/* <span className="flex w-9 h-9 items-center justify-center rounded-lg bg-navy-900 text-primary-400">
              <Package className="w-5 h-5" />
            </span>
            <span className="text-xl font-bold text-navy-900 font-display">
              Cross <span className="text-primary-600">Cart</span>
            </span> */}
          </Link>

          <p className="text-sm leading-relaxed text-slate-600 max-w-lg">
            Bangladesh&apos;s most reliable parcel delivery network. Enter your tracking ID to follow your shipment from pickup to delivery in real time.
          </p>

          <Link href="/" className="btn-primary !py-2.5 !text-sm">
            <Search className="w-4 h-4" />
            Track Your Parcel
          </Link>

          <div className="flex gap-2">
            {socials.map(({ icon: Icon, href, label }) => (
              <a key={label} href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className="p-2 rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:border-primary-400 hover:text-primary-600">
                <Icon className="w-4 h-4" />
              </a>
            ))}
          </div>
        </div>
      </div>

      <div className="border-t border-slate-200">
        <div className="container-custom py-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-sm text-slate-500">
            &copy; {new Date().getFullYear()} Cross Cart Bangladesh. All rights reserved.
          </p>
          <p className="text-xs text-slate-400">Track your parcel in real time</p>
        </div>
      </div>
    </footer>
  );
}
