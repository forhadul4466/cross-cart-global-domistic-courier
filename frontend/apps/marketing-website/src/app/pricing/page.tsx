import RateCalculator from '@/components/RateCalculator';
import DeliveryRates from '@/components/DeliveryRates';
import CTASection from '@/components/CTASection';

export const metadata = {
  title: 'Pricing',
  description: 'Transparent courier pricing in Bangladesh — live rates from our pricing engine. No hidden fees.',
};

// All rates on this page are fetched live from the public pricing API
// (admin-managed rules and delivery-charge settings) — nothing is hardcoded.
export default function PricingPage() {
  return (
    <>
      <section className="bg-navy-900 py-20">
        <div className="container-custom text-center">
          <h1 className="text-4xl sm:text-5xl font-bold text-white mb-4 font-display">Pricing</h1>
          <p className="text-lg text-white/70 max-w-2xl mx-auto">
            Transparent pricing with no hidden fees. Pay only for what you use.
          </p>
        </div>
      </section>

      <section className="py-20 bg-white">
        <div className="container-custom">
          <div className="text-center max-w-2xl mx-auto mb-4">
            <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 mb-4">Live Delivery Rates</h2>
            <p className="text-gray-600">Current advertised rates, straight from our system.</p>
          </div>

          <DeliveryRates />

          <RateCalculator />

          <p className="text-center text-sm text-gray-500 mt-10">
            For weights above 2kg, volume weight, or custom requirements, please contact our sales team.
          </p>
        </div>
      </section>

      <CTASection />
    </>
  );
}
