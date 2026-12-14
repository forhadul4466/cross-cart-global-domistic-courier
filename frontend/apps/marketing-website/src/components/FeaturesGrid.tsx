import { cn } from '@crosscart/utils';
import { MapPin, Banknote, Bell, Globe, Route, Shield, Boxes, Code, type LucideIcon } from 'lucide-react';

const iconMap: Record<string, LucideIcon> = {
  MapPin, Banknote, Bell, Globe, Route, Shield, Boxes, Code,
};

type Feature = {
  title: string;
  description: string;
  icon: string;
};

export default function FeaturesGrid({ features, className }: { features: Feature[]; className?: string }) {
  if (!features?.length) return null;

  return (
    <section className={cn('py-16 lg:py-20 bg-white', className)}>
      <div className="container-custom">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <p className="eyebrow">Features</p>
          <h2 className="section-heading mt-3">Everything You Need for Hassle-Free Delivery</h2>
          <p className="section-sub max-w-xl mx-auto">
            From real-time tracking to nationwide coverage — we provide all the tools to make shipping simple.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {features.map((feature) => {
            const Icon = iconMap[feature.icon] || Shield;
            return (
              <div key={feature.title} className="group card p-6">
                <div className="w-12 h-12 rounded-xl bg-primary-50 text-primary-600 flex items-center justify-center mb-4 transition-colors group-hover:bg-primary-600 group-hover:text-white">
                  <Icon className="w-6 h-6" />
                </div>
                <h3 className="text-lg font-bold text-navy-900 mb-2">{feature.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{feature.description}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
