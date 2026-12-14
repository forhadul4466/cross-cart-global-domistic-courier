import Link from 'next/link';
import { cn } from '@crosscart/utils';
import { Check, ArrowRight, Sparkles } from 'lucide-react';

type PricingTier = {
  name: string;
  price: string;
  period: string;
  description: string;
  features: string[];
  highlighted: boolean;
};

export default function PricingCards({ tiers }: { tiers: PricingTier[] }) {
  if (!tiers?.length) return null;

  return (
    <section className="py-16 lg:py-20 bg-slate-50">
      <div className="container-custom">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <p className="eyebrow">Pricing</p>
          <h2 className="section-heading mt-3">Simple, Transparent Pricing</h2>
          <p className="section-sub max-w-xl mx-auto">
            Choose the plan that fits your delivery needs. No hidden fees, no surprises.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-8 max-w-5xl mx-auto">
          {tiers.map((tier) => (
            <div
              key={tier.name}
              className={cn(
                'relative rounded-2xl p-8 border-2 transition-all duration-300 flex flex-col bg-white',
                tier.highlighted
                  ? 'border-primary-600 shadow-card-hover md:-translate-y-2'
                  : 'border-slate-200 hover:border-primary-300 shadow-card hover:shadow-card-hover'
              )}
            >
              {tier.highlighted && (
                <div className="absolute -top-3.5 left-1/2 -translate-x-1/2">
                  <span className="inline-flex items-center gap-1 px-4 py-1.5 bg-primary-600 text-white text-xs font-bold rounded-full shadow-card">
                    <Sparkles className="w-3 h-3" /> Most Popular
                  </span>
                </div>
              )}

              <div className="mb-6">
                <h3 className="text-xl font-bold text-navy-900">{tier.name}</h3>
                <p className="text-sm text-slate-500 mt-1">{tier.description}</p>
              </div>

              <div className="mb-6">
                <span className="text-4xl font-extrabold text-navy-900 font-display">{tier.price}</span>
                <span className="text-sm text-slate-500 ml-1">{tier.period}</span>
              </div>

              <ul className="space-y-3 mb-8 flex-1">
                {tier.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-3 text-sm">
                    <Check className={cn('w-4 h-4 mt-0.5 shrink-0', tier.highlighted ? 'text-primary-600' : 'text-primary-500')} />
                    <span className="text-slate-600">{feature}</span>
                  </li>
                ))}
              </ul>

              <Link
                href={tier.highlighted ? '/contact' : '/pricing'}
                className={cn(
                  'inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl font-semibold text-sm transition-all',
                  tier.highlighted
                    ? 'btn-primary'
                    : 'border border-slate-300 bg-white text-navy-800 hover:border-primary-500 hover:text-primary-600'
                )}
              >
                Get Started <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          ))}
        </div>

        <p className="text-center text-sm text-slate-500 mt-8">
          Outside Dhaka rates start at ৳100/parcel. Contact us for bulk discounts and custom enterprise plans.
        </p>
      </div>
    </section>
  );
}
