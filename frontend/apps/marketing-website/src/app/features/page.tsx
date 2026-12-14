import { features, services } from '@/lib/constants';
import CTASection from '@/components/CTASection';
import { MapPin, Banknote, Bell, Globe, Route, Shield, Boxes, Code, Package, Zap, Clock, RotateCcw, CheckCircle } from 'lucide-react';

export const metadata = {
  title: 'Features',
  description: 'Real-time tracking, COD with 48-hour settlement, nationwide 64-district coverage, bulk pickup, API integration and more.',
};

const featureDetails = [
  { ...features[0], details: ['Live GPS tracking from pickup to delivery', 'Automatic status updates every step of the way', 'Share tracking link with recipients', 'Mobile app and web tracking', 'Historical tracking data for 90 days'] },
  { ...features[1], details: ['Collect payments at delivery', '48-hour settlement to your bank account', 'Transparent COD fee structure', 'Automated reconciliation reports', 'Secure cash handling and transport'] },
  { ...features[2], details: ['SMS alerts at every status change', 'Email notifications with tracking links', 'WhatsApp notifications', 'Customizable notification preferences', 'Delivery confirmation alerts'] },
  { ...features[3], details: ['Service in all 64 districts', 'Hubs in all 8 divisional cities', 'Last-mile delivery to upazila level', 'International forwarding services', 'Strategic hub network for fast transit'] },
  { ...features[4], details: ['AI-powered route planning', 'Optimized delivery sequences', 'Real-time traffic avoidance', 'Reduced fuel costs and transit time', 'Dynamic rerouting for disruptions'] },
  { ...features[5], details: ['Professional packaging materials', 'Fragile item handling protocols', 'Insurance coverage available', 'Temperature-controlled options', 'Secure tamper-evident seals'] },
  { ...features[6], details: ['Schedule recurring pickups', 'Bulk label generation', 'Volume-based discounts', 'Dedicated pickup fleet', 'Real-time pickup status tracking'] },
  { ...features[7], details: ['RESTful API documentation', 'Shopify & WooCommerce plugins', 'Webhook notifications', 'Custom integration support', 'Sandbox testing environment'] },
];

export default function FeaturesPage() {
  return (
    <>
      <section className="bg-navy-900 py-20">
        <div className="container-custom text-center">
          <h1 className="text-4xl sm:text-5xl font-bold text-white mb-4 font-display">Features</h1>
          <p className="text-lg text-white/70 max-w-2xl mx-auto">
            Everything you need to run a smooth delivery operation — from pickup to final mile.
          </p>
        </div>
      </section>

      <section className="py-20 bg-white">
        <div className="container-custom">
          <div className="space-y-24">
            {featureDetails.map((feature, i) => {
              const iconMap: Record<string, React.ElementType> = { MapPin, Banknote, Bell, Globe, Route, Shield, Boxes, Code };
              const Icon = iconMap[feature.icon] || Shield;
              const isReversed = i % 2 === 1;

              return (
                <div key={feature.title} className={`grid lg:grid-cols-2 gap-12 items-center ${isReversed ? 'lg:grid-flow-dense' : ''}`}>
                  <div className={isReversed ? 'lg:col-start-2' : ''}>
                    <div className="w-14 h-14 rounded-2xl bg-primary-50 flex items-center justify-center mb-6">
                      <Icon className="w-7 h-7 text-primary-600" />
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-4">{feature.title}</h2>
                    <p className="text-gray-600 mb-6">{feature.description}</p>
                    <ul className="space-y-3">
                      {feature.details.map((detail) => (
                        <li key={detail} className="flex items-start gap-3 text-sm text-gray-600">
                          <CheckCircle className="w-5 h-5 text-green-500 mt-0.5 shrink-0" />
                          <span>{detail}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className={`bg-gray-50 rounded-2xl border border-gray-100 p-8 flex items-center justify-center aspect-video ${isReversed ? 'lg:col-start-1' : ''}`}>
                    <div className="text-center">
                      <Icon className="w-16 h-16 text-primary-200 mx-auto mb-4" />
                      <p className="text-gray-400 text-sm">{feature.title} — Visual</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="py-20 bg-gray-50">
        <div className="container-custom">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 mb-4">All Services</h2>
            <p className="text-gray-600">Comprehensive delivery solutions for every need.</p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {services.map((service) => {
              const iconMap: Record<string, React.ElementType> = { Package, Zap, Clock, Banknote, Boxes, RotateCcw };
              const Icon = iconMap[service.icon] || Package;
              return (
                <div key={service.title} className="flex items-start gap-4 p-6 bg-white rounded-xl border border-gray-100 hover:shadow-md transition-shadow">
                  <div className="w-10 h-10 rounded-lg bg-primary-50 flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5 text-primary-600" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-gray-900 mb-1">{service.title}</h3>
                    <p className="text-sm text-gray-600">{service.description}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <CTASection />
    </>
  );
}
