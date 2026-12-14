'use client';

import Link from 'next/link';
import { cn } from '@crosscart/utils';
import { Boxes, Handshake, LayoutDashboard, Inbox, RotateCcw, Headphones, MapPin, Code2, KeyRound, ArrowRight, type LucideIcon } from 'lucide-react';

type AudienceCard = {
  title: string;
  href: string;
  external?: boolean;
  icon: LucideIcon;
  bg: string;
  note: string;
};

const businessCards: AudienceCard[] = [
  { title: 'Read more about our services', href: '/features', icon: Boxes, bg: 'bg-primary-50 text-primary-600', note: 'Standard, express, COD & more' },
  { title: 'Find the most suitable way for your company', href: '/contact', icon: Handshake, bg: 'bg-navy-50 text-navy-600', note: 'Onboarding in 1 business day' },
  { title: 'To the merchant portal', href: 'https://merchant.crosscart.com.bd', external: true, icon: LayoutDashboard, bg: 'bg-primary-50 text-primary-600', note: 'Manage orders, labels & settlements' },
];

const privateCards: AudienceCard[] = [
  { title: 'Read more about receiving', href: '/features', icon: Inbox, bg: 'bg-primary-50 text-primary-600', note: 'How deliveries work' },
  { title: 'Read instructions for returning', href: '/about', icon: RotateCcw, bg: 'bg-navy-50 text-navy-600', note: 'Easy return process' },
  { title: 'Go to customer service', href: '/contact', icon: Headphones, bg: 'bg-primary-50 text-primary-600', note: 'Support 7 days a week' },
];

const developerCards: AudienceCard[] = [
  { title: 'Read the API documentation', href: '/developers', icon: Code2, bg: 'bg-primary-50 text-primary-600', note: 'How to work with the API & what you get' },
  { title: 'Create a merchant account', href: 'https://merchant.crosscart.com.bd', external: true, icon: LayoutDashboard, bg: 'bg-navy-50 text-navy-600', note: 'Required to generate an API key' },
  { title: 'Generate your API key', href: 'https://merchant.crosscart.com.bd', external: true, icon: KeyRound, bg: 'bg-primary-50 text-primary-600', note: 'Settings → API Keys in the merchant portal' },
];

function AudienceColumn({ heading, sub, cards, extra }: { heading: string; sub: string; cards: AudienceCard[]; extra?: React.ReactNode }) {
  return (
    <div>
      <h2 className="text-2xl font-bold text-navy-900 font-display">{heading}</h2>
      <p className="text-sm text-slate-500 mt-1 mb-6">{sub}</p>

      <div className="space-y-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.title}
              href={card.href}
              {...(card.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              className="group flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 transition-all hover:border-primary-400 hover:shadow-card-hover"
            >
              <div className={cn('w-16 h-16 shrink-0 rounded-xl flex items-center justify-center', card.bg)}>
                <Icon className="w-8 h-8" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-navy-900 group-hover:text-primary-700 transition-colors">{card.title}</p>
                <p className="text-xs text-slate-500 mt-0.5">{card.note}</p>
              </div>
              <ArrowRight className="w-5 h-5 text-slate-300 group-hover:text-primary-600 group-hover:translate-x-0.5 transition-all shrink-0" />
            </Link>
          );
        })}
        {extra}
      </div>
    </div>
  );
}

export default function AudienceSection() {
  return (
    <section className="py-16 lg:py-20 bg-white">
      <div className="container-custom">
        <div className="grid lg:grid-cols-3 gap-12 lg:gap-10">
          <AudienceColumn
            heading="For businesses"
            sub="Everything you need to run a smooth delivery operation."
            cards={businessCards}
          />
          <AudienceColumn
            heading="For developers"
            sub="Integrate delivery into your own platform with the Cross Cart API."
            cards={developerCards}
          />
          <AudienceColumn
            heading="For private persons"
            sub="Send and receive parcels easily across Bangladesh."
            cards={privateCards}
            extra={
              <Link href="/track" className="group flex items-center gap-4 rounded-xl border-2 border-dashed border-primary-300 bg-primary-50/50 p-4 transition-all hover:border-primary-500 hover:bg-primary-50">
                <div className="w-16 h-16 shrink-0 rounded-xl bg-primary-100 text-primary-700 flex items-center justify-center">
                  <MapPin className="w-8 h-8" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-navy-900 group-hover:text-primary-700 transition-colors">Find your tracking / service point</p>
                  <p className="text-xs text-slate-500 mt-0.5">Live tracking across all 64 districts</p>
                </div>
                <ArrowRight className="w-5 h-5 text-primary-400 group-hover:translate-x-0.5 transition-all shrink-0" />
              </Link>
            }
          />
        </div>
      </div>
    </section>
  );
}
