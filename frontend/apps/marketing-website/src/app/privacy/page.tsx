import { siteConfig } from '@/lib/constants';
import { Shield, Lock, Eye, Database } from 'lucide-react';

export const metadata = {
  title: 'Privacy Policy',
  description: 'How Cross Cart Bangladesh collects, uses and protects your personal data.',
};

export default function PrivacyPage() {
  return (
    <>
      <section className="bg-navy-900 py-16">
        <div className="container-custom text-center">
          <h1 className="text-4xl sm:text-5xl font-bold text-white mb-4">Privacy Policy</h1>
          <p className="text-lg text-white/70 max-w-2xl mx-auto">
            How we collect, use, and protect your personal information.
          </p>
        </div>
      </section>

      <section className="py-16 bg-white">
        <div className="container-custom max-w-3xl">
          <div className="flex flex-wrap gap-4 mb-12">
            {[
              { icon: Shield, label: 'Data Protection' },
              { icon: Lock, label: 'Secure Processing' },
              { icon: Eye, label: 'Transparency' },
              { icon: Database, label: 'Data Control' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.label} className="flex items-center gap-2 px-4 py-2 bg-primary-50 rounded-lg text-sm font-medium text-primary-700">
                  <Icon className="w-4 h-4" />
                  {item.label}
                </div>
              );
            })}
          </div>

          <div className="prose prose-gray max-w-none">
            <p className="text-sm text-gray-500 mb-8">Last updated: January 1, 2024</p>

            <h2 className="text-xl font-bold text-gray-900 mt-10 mb-4">1. Introduction</h2>
            <p className="text-gray-700 leading-relaxed mb-4">
              {siteConfig.name} (&ldquo;we,&rdquo; &ldquo;our,&rdquo; &ldquo;us&rdquo;) is committed to 
              protecting your privacy. This Privacy Policy explains how we collect, use, disclose, and safeguard 
              your information when you use our services.
            </p>

            <h2 className="text-xl font-bold text-gray-900 mt-10 mb-4">2. Information We Collect</h2>
            <p className="text-gray-700 leading-relaxed mb-4">We may collect the following types of information:</p>
            <h3 className="text-lg font-semibold text-gray-900 mt-6 mb-3">Personal Information</h3>
            <ul className="list-disc pl-6 text-gray-700 space-y-2 mb-4">
              <li>Name, phone number, and email address</li>
              <li>Delivery and pickup addresses</li>
              <li>Company name and business details</li>
              <li>Bank account information (for COD settlement)</li>
              <li>Government-issued identification (when required)</li>
            </ul>

            <h3 className="text-lg font-semibold text-gray-900 mt-6 mb-3">Usage Information</h3>
            <ul className="list-disc pl-6 text-gray-700 space-y-2 mb-4">
              <li>Tracking data and delivery history</li>
              <li>Device information and IP address</li>
              <li>Browser type and operating system</li>
              <li>Pages visited and interactions with our platform</li>
            </ul>

            <h2 className="text-xl font-bold text-gray-900 mt-10 mb-4">3. How We Use Your Information</h2>
            <p className="text-gray-700 leading-relaxed mb-4">We use your information to:</p>
            <ul className="list-disc pl-6 text-gray-700 space-y-2 mb-4">
              <li>Process and deliver parcels</li>
              <li>Provide real-time tracking updates</li>
              <li>Process COD payments and settlements</li>
              <li>Send notifications about your shipments</li>
              <li>Improve our services and user experience</li>
              <li>Comply with legal and regulatory requirements</li>
              <li>Send marketing communications (with your consent)</li>
            </ul>

            <h2 className="text-xl font-bold text-gray-900 mt-10 mb-4">4. Data Sharing</h2>
            <p className="text-gray-700 leading-relaxed mb-4">
              We do not sell your personal information. We may share your data with:
            </p>
            <ul className="list-disc pl-6 text-gray-700 space-y-2 mb-4">
              <li>Delivery partners and riders involved in fulfilling your shipment</li>
              <li>Payment processors for COD settlement</li>
              <li>Service providers who help us operate our platform</li>
              <li>Law enforcement agencies when required by law</li>
            </ul>

            <h2 className="text-xl font-bold text-gray-900 mt-10 mb-4">5. Data Security</h2>
            <p className="text-gray-700 leading-relaxed mb-4">
              We implement industry-standard security measures to protect your data, including:
            </p>
            <ul className="list-disc pl-6 text-gray-700 space-y-2 mb-4">
              <li>SSL/TLS encryption for all data in transit</li>
              <li>Encrypted storage for sensitive information</li>
              <li>Regular security audits and penetration testing</li>
              <li>Access controls and authentication protocols</li>
              <li>Employee training on data protection</li>
            </ul>

            <h2 className="text-xl font-bold text-gray-900 mt-10 mb-4">6. Your Rights</h2>
            <p className="text-gray-700 leading-relaxed mb-4">You have the right to:</p>
            <ul className="list-disc pl-6 text-gray-700 space-y-2 mb-4">
              <li>Access your personal data held by us</li>
              <li>Request correction of inaccurate data</li>
              <li>Request deletion of your data (subject to legal requirements)</li>
              <li>Withdraw consent for marketing communications</li>
              <li>Export your data in a portable format</li>
            </ul>

            <h2 className="text-xl font-bold text-gray-900 mt-10 mb-4">7. Data Retention</h2>
            <p className="text-gray-700 leading-relaxed mb-4">
              We retain your personal information for as long as necessary to provide our services and comply 
              with legal obligations. Typically, we retain shipment data for 3 years and account information 
              for the duration of your account plus 1 year.
            </p>

            <h2 className="text-xl font-bold text-gray-900 mt-10 mb-4">8. Cookies</h2>
            <p className="text-gray-700 leading-relaxed mb-4">
              Our website uses cookies to improve user experience, analyze traffic, and personalize content. 
              You can control cookie settings through your browser preferences.
            </p>

            <h2 className="text-xl font-bold text-gray-900 mt-10 mb-4">9. Contact</h2>
            <p className="text-gray-700 leading-relaxed mb-4">
              If you have questions about this Privacy Policy or wish to exercise your data rights, please contact 
              us at{' '}
              <a href={`mailto:${siteConfig.supportEmail}`} className="text-primary-600 hover:underline">
                {siteConfig.supportEmail}
              </a>{' '}
              or write to us at {siteConfig.address}.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
