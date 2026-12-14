'use client';

import { fetchSiteConfig, subscribeNewsletter } from '@/lib/api';
import { siteConfig } from '@/lib/constants';
import {
  ArrowRight,
  CheckCircle,
  Facebook,
  Instagram,
  Linkedin,
  Mail,
  MapPin,
  Phone,
  Youtube,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';

const quickLinks = [
  { label: 'Home', href: '/' },
  { label: 'Features', href: '/features' },
  { label: 'Pricing', href: '/pricing' },
  { label: 'About Us', href: '/about' },
  { label: 'Developers', href: '/developers' },
  { label: 'Blog', href: '/blog' },
  { label: 'Contact', href: '/contact' },
];

const services = [
  { label: 'Standard Delivery', href: '/features' },
  { label: 'Express Delivery', href: '/features' },
  { label: 'Same Day Delivery', href: '/features' },
  { label: 'COD Collection', href: '/features' },
  { label: 'Bulk Shipping', href: '/pricing' },
  { label: 'Reverse Logistics', href: '/features' },
];

const legal = [
  { label: 'Terms & Conditions', href: '/terms' },
  { label: 'Privacy Policy', href: '/privacy' },
  { label: 'Refund Policy', href: '/terms' },
];

function NewsletterForm() {
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    const result = await subscribeNewsletter({ email: email.trim() });
    if (result) {
      setSubmitted(true);
      setEmail('');
      setError(false);
    } else {
      setError(true);
    }
  };

  if (submitted) {
    return (
      <div className="flex items-center gap-2 text-sm font-medium text-primary-600">
        <CheckCircle className="w-4 h-4" />
        <span>Thank you for subscribing!</span>
      </div>
    );
  }

  return (
    <div>
      <form onSubmit={handleSubmit} className="flex gap-2">
        <div className="relative flex-1">
          <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Your email"
            required
            className="input-base !py-2.5 pl-9 !text-sm"
          />
        </div>
        <button
          type="submit"
          aria-label="Subscribe"
          className="shrink-0 rounded-lg bg-primary-600 px-4 text-white transition-colors hover:bg-primary-700"
        >
          <ArrowRight className="w-4 h-4" />
        </button>
      </form>
      {error && <p className="mt-2 text-xs font-medium text-red-500">Subscription failed. Please try again.</p>}
    </div>
  );
}

export default function Footer() {
  // Hotline / email / address come from the admin-managed site config.
  const [contact, setContact] = useState<{ supportPhone?: string; supportEmail?: string; address?: string } | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    fetchSiteConfig().then((config) => {
      if (!cancelled && config) setContact(config);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const supportPhone = contact?.supportPhone || siteConfig.supportPhone;
  const supportEmail = contact?.supportEmail || siteConfig.supportEmail;
  const address = contact?.address || siteConfig.address;

  return (
    <footer className="border-t border-slate-200 bg-slate-50">
      <div className="container-custom py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
          <div className="space-y-5">
            <Link href="/" className="flex items-center gap-2">
              {/* <span className="flex w-9 h-9 items-center justify-center rounded-lg bg-navy-900 text-primary-400">
                <Package className="w-5 h-5" />
              </span>
              <span className="text-xl font-bold text-navy-900 font-display">
                Cross <span className="text-primary-600">Cart</span>
              </span> */}
              <Image src="/LOGO_TYPE_MAIN.png" alt="Cross Cart" width={130} height={41} />
            </Link>
            <p className="text-sm leading-relaxed text-slate-600">{siteConfig.description}</p>
            <div className="flex gap-2">
              {[
                { icon: Facebook, href: siteConfig.social.facebook, label: 'Facebook' },
                { icon: Instagram, href: siteConfig.social.instagram, label: 'Instagram' },
                { icon: Linkedin, href: siteConfig.social.linkedin, label: 'LinkedIn' },
                { icon: Youtube, href: siteConfig.social.youtube, label: 'YouTube' },
              ].map(({ icon: Icon, href, label }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={label}
                  className="p-2 rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:border-primary-400 hover:text-primary-600"
                >
                  <Icon className="w-4 h-4" />
                </a>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-navy-900 mb-5">Quick Links</h3>
            <ul className="space-y-3">
              {quickLinks.map((link) => (
                <li key={link.label}>
                  <Link href={link.href} className="text-sm text-slate-600 hover:text-primary-600 transition-colors">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-navy-900 mb-5">Services</h3>
            <ul className="space-y-3">
              {services.map((link) => (
                <li key={link.label}>
                  <Link href={link.href} className="text-sm text-slate-600 hover:text-primary-600 transition-colors">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-navy-900 mb-5">Contact & Newsletter</h3>
            <div className="space-y-3 mb-6">
              <a
                href={`tel:${supportPhone}`}
                className="flex items-center gap-2 text-sm text-slate-600 hover:text-primary-600 transition-colors"
              >
                <Phone className="w-4 h-4 text-primary-600" /> {supportPhone}
              </a>
              <a
                href={`mailto:${supportEmail}`}
                className="flex items-center gap-2 text-sm text-slate-600 hover:text-primary-600 transition-colors break-all"
              >
                <Mail className="w-4 h-4 text-primary-600" /> {supportEmail}
              </a>
              <div className="flex items-start gap-2 text-sm text-slate-600">
                <MapPin className="w-4 h-4 text-primary-600 mt-0.5 shrink-0" />
                <span>{address}</span>
              </div>
            </div>
            <NewsletterForm />
            <div className="mt-6 space-y-2">
              {legal.map((link) => (
                <div key={link.label}>
                  <Link href={link.href} className="text-xs text-slate-500 hover:text-primary-600 transition-colors">
                    {link.label}
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="border-t border-slate-200">
        <div className="container-custom py-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-sm text-slate-500">
            &copy; {new Date().getFullYear()} {siteConfig.name}. All rights reserved.
          </p>
          <p className="text-xs text-slate-400">Built with care for Bangladesh</p>
        </div>
      </div>
    </footer>
  );
}
