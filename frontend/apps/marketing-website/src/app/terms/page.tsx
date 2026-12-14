import { siteConfig } from '@/lib/constants';

export const metadata = {
  title: 'Terms & Conditions',
  description: 'Terms of service for using Cross Cart Bangladesh delivery services and website.',
};

export default function TermsPage() {
  return (
    <>
      <section className="bg-navy-900 py-16">
        <div className="container-custom text-center">
          <h1 className="text-4xl sm:text-5xl font-bold text-white mb-4">Terms & Conditions</h1>
          <p className="text-lg text-white/70 max-w-2xl mx-auto">
            Please read these terms carefully before using our services.
          </p>
        </div>
      </section>

      <section className="py-16 bg-white">
        <div className="container-custom max-w-3xl">
          <div className="prose prose-gray max-w-none">
            <p className="text-sm text-gray-500 mb-8">Last updated: January 1, 2024</p>

            <h2 className="text-xl font-bold text-gray-900 mt-10 mb-4">1. Introduction</h2>
            <p className="text-gray-700 leading-relaxed mb-4">
              Welcome to {siteConfig.name}. By using our delivery services, website, and mobile applications, 
              you agree to these terms and conditions. Please read them carefully.
            </p>
            <p className="text-gray-700 leading-relaxed mb-4">
              These terms govern your use of {siteConfig.name}&apos;s services, including parcel delivery, 
              cash on delivery, tracking, and all related features.
            </p>

            <h2 className="text-xl font-bold text-gray-900 mt-10 mb-4">2. Definitions</h2>
            <p className="text-gray-700 leading-relaxed mb-4">
              &ldquo;We,&rdquo; &ldquo;us,&rdquo; &ldquo;our&rdquo; refers to {siteConfig.name}. 
              &ldquo;You,&rdquo; &ldquo;your,&rdquo; &ldquo;merchant,&rdquo; &ldquo;customer&rdquo; refers to the user of our services. 
              &ldquo;Parcel&rdquo; refers to any item shipped through our network.
            </p>

            <h2 className="text-xl font-bold text-gray-900 mt-10 mb-4">3. Services</h2>
            <p className="text-gray-700 leading-relaxed mb-4">
              {siteConfig.name} provides parcel delivery, cash on delivery collection and settlement, 
              real-time tracking, and related logistics services across Bangladesh.
            </p>
            <p className="text-gray-700 leading-relaxed mb-4">
              We reserve the right to modify, suspend, or discontinue any aspect of our services at any time 
              with reasonable notice to our users.
            </p>

            <h2 className="text-xl font-bold text-gray-900 mt-10 mb-4">4. User Obligations</h2>
            <p className="text-gray-700 leading-relaxed mb-4">As a user of our services, you agree to:</p>
            <ul className="list-disc pl-6 text-gray-700 space-y-2 mb-4">
              <li>Provide accurate and complete information for all shipments</li>
              <li>Ensure parcels do not contain prohibited items (see Section 5)</li>
              <li>Comply with all applicable laws and regulations</li>
              <li>Maintain the confidentiality of your account credentials</li>
              <li>Pay all applicable fees and charges on time</li>
            </ul>

            <h2 className="text-xl font-bold text-gray-900 mt-10 mb-4">5. Prohibited Items</h2>
            <p className="text-gray-700 leading-relaxed mb-4">
              The following items are strictly prohibited from shipment through our network:
            </p>
            <ul className="list-disc pl-6 text-gray-700 space-y-2 mb-4">
              <li>Drugs, narcotics, and controlled substances</li>
              <li>Weapons, explosives, and ammunition</li>
              <li>Flammable liquids and hazardous materials</li>
              <li>Counterfeit goods and stolen property</li>
              <li>Perishable items requiring special handling (unless arranged)</li>
              <li>Live animals</li>
              <li>Human remains</li>
            </ul>

            <h2 className="text-xl font-bold text-gray-900 mt-10 mb-4">6. Cash on Delivery (COD)</h2>
            <p className="text-gray-700 leading-relaxed mb-4">
              COD amounts are collected by our riders at the time of delivery. Settlement is made to the 
              merchant&apos;s registered bank account within 48 hours of successful delivery, minus applicable fees.
            </p>
            <p className="text-gray-700 leading-relaxed mb-4">
              A COD fee of 1% (minimum ৳10) of the collected amount will be charged. For failed deliveries 
              due to customer refusal, a return fee may apply.
            </p>

            <h2 className="text-xl font-bold text-gray-900 mt-10 mb-4">7. Liability</h2>
            <p className="text-gray-700 leading-relaxed mb-4">
              Our liability for lost or damaged parcels is limited to the declared value of the items, up to 
              a maximum of ৳5,000 for standard shipments. Additional insurance can be purchased for higher-value items.
            </p>
            <p className="text-gray-700 leading-relaxed mb-4">
              We are not liable for delays caused by natural disasters, strikes, government actions, or other 
              force majeure events beyond our reasonable control.
            </p>

            <h2 className="text-xl font-bold text-gray-900 mt-10 mb-4">8. Payment Terms</h2>
            <p className="text-gray-700 leading-relaxed mb-4">
              Delivery charges must be paid in advance for prepaid shipments. For COD shipments, charges are 
              deducted from the collected amount before settlement. All prices are in Bangladeshi Taka (৳).
            </p>

            <h2 className="text-xl font-bold text-gray-900 mt-10 mb-4">9. Account Termination</h2>
            <p className="text-gray-700 leading-relaxed mb-4">
              We reserve the right to suspend or terminate accounts that violate these terms, engage in 
              fraudulent activity, or fail to pay applicable fees.
            </p>

            <h2 className="text-xl font-bold text-gray-900 mt-10 mb-4">10. Changes to Terms</h2>
            <p className="text-gray-700 leading-relaxed mb-4">
              We may update these terms from time to time. Users will be notified of material changes via 
              email or through our platform. Continued use of our services after changes constitutes acceptance.
            </p>

            <h2 className="text-xl font-bold text-gray-900 mt-10 mb-4">11. Contact</h2>
            <p className="text-gray-700 leading-relaxed mb-4">
              For questions about these terms, please contact us at{' '}
              <a href={`mailto:${siteConfig.supportEmail}`} className="text-primary-600 hover:underline">
                {siteConfig.supportEmail}
              </a>{' '}
              or call {siteConfig.supportPhone}.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
