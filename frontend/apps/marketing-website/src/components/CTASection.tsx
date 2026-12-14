'use client';

import Link from 'next/link';
import { ArrowRight, Sparkles } from 'lucide-react';

export default function CTASection({
  title = 'Start Shipping with Cross Cart Today',
  subtitle = 'Sign up for free and get your first 10 deliveries at no cost.',
  primaryLabel = 'Become a Merchant',
  primaryHref = '/contact',
  secondaryLabel = 'View Pricing',
  secondaryHref = '/pricing',
}: {
  title?: string;
  subtitle?: string;
  primaryLabel?: string;
  primaryHref?: string;
  secondaryLabel?: string;
  secondaryHref?: string;
}) {
  return (
    <section className="py-16 lg:py-20 bg-navy-900">
      <div className="container-custom">
        <div className="text-center max-w-3xl mx-auto">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-primary-500/15 text-primary-300 text-sm mb-6">
            <Sparkles className="w-4 h-4" />
            <span>Limited Time Offer — First 10 Deliveries Free</span>
          </div>

          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-white font-display leading-tight">
            {title}
          </h2>
          <p className="mt-5 text-lg text-slate-300 max-w-xl mx-auto">{subtitle}</p>

          <div className="mt-9 flex flex-wrap justify-center gap-4">
            <Link href={primaryHref} className="btn-primary !px-8 !py-3.5 !bg-primary-500 hover:!bg-primary-400 !text-navy-900">
              {primaryLabel} <ArrowRight className="w-4 h-4" />
            </Link>
            <Link href={secondaryHref} className="inline-flex items-center gap-2 px-8 py-3.5 rounded-lg border border-slate-600 text-white font-semibold transition-colors hover:border-primary-400 hover:text-primary-300">
              {secondaryLabel}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
