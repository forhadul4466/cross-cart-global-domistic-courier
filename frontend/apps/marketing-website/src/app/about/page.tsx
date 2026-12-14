import Link from 'next/link';
import { fetchSiteStats, fetchSiteConfig, fetchKbArticles, groupArticlesByCategory } from '@/lib/api';
import CTASection from '@/components/CTASection';
import FAQAccordion from '@/components/FAQAccordion';
import { Shield, MessageSquare, Phone, Mail, ArrowRight } from 'lucide-react';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'About Us',
  description: 'Learn about Cross Cart Bangladesh — our mission, our journey and the team behind the nationwide delivery network.',
};

const values = [
  { icon: Shield, title: 'Reliability', description: 'We deliver on our promises. Every parcel, every time.' },
  { icon: Shield, title: 'Innovation', description: 'Leveraging technology to make delivery smarter and faster.' },
  { icon: Shield, title: 'Customer First', description: 'Every decision starts with what is best for our customers.' },
  { icon: Shield, title: 'Excellence', description: 'We strive for the highest standards in everything we do.' },
];

export default async function AboutPage() {
  const [stats, config, faqArticles] = await Promise.all([
    fetchSiteStats(),
    fetchSiteConfig(),
    fetchKbArticles({ category: 'FAQ' }),
  ]);

  const content = config?.content;
  const milestones = (content?.milestones ?? []).filter((m) => m.title);
  const team = (content?.team ?? []).filter((m) => m.name);
  const faqCategories = groupArticlesByCategory(faqArticles);

  return (
    <>
      <section className="bg-navy-900 py-20">
        <div className="container-custom text-center">
          <h1 className="text-4xl sm:text-5xl font-bold text-white mb-4">About Cross Cart</h1>
          <p className="text-lg text-white/70 max-w-2xl mx-auto">
            Our mission is to make delivery simple, reliable, and accessible for every business and individual in Bangladesh.
          </p>
        </div>
      </section>

      <section className="py-20 bg-white">
        <div className="container-custom">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            <div>
              <span className="text-sm font-semibold text-primary-600 uppercase tracking-wider">Our Story</span>
              <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 mt-3 mb-6">
                Revolutionizing Delivery in Bangladesh
              </h2>
              <div className="space-y-4 text-gray-600 leading-relaxed">
                <p>
                  Cross Cart Bangladesh was founded with a simple vision: make parcel delivery
                  in Bangladesh fast, reliable, and transparent. What started as a small operation in Dhaka
                  has grown into a nationwide logistics network.
                </p>
                <p>
                  We recognized that Bangladeshi businesses — from Dhaka&apos;s bustling e-commerce brands to
                  rural artisans — needed a delivery partner they could trust. With real-time tracking,
                  COD services, and a commitment to on-time delivery, Cross Cart has become the preferred
                  choice for merchants across the country.
                </p>
                <p>
                  Today we continue to invest in technology, infrastructure, and people to serve Bangladesh better.
                </p>
              </div>
            </div>
            <div className="bg-gray-50 rounded-3xl border border-gray-100 p-12 flex items-center justify-center aspect-square">
              <div className="text-center">
                <Shield className="w-20 h-20 text-primary-200 mx-auto mb-4" />
                <p className="text-gray-400 font-medium">Our Story — Visual</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {milestones.length > 0 && (
        <section className="py-20 bg-white">
          <div className="container-custom">
            <div className="text-center max-w-2xl mx-auto mb-16">
              <span className="text-sm font-semibold text-primary-600 uppercase tracking-wider">Milestones</span>
              <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 mt-3">Our Journey</h2>
            </div>
            <div className="max-w-3xl mx-auto">
              {milestones.map((m, i) => (
                <div key={`${m.year}-${i}`} className="relative pl-10 pb-12 last:pb-0">
                  {i < milestones.length - 1 && (
                    <div className="absolute left-[17px] top-10 bottom-0 w-0.5 bg-primary-100" />
                  )}
                  <div className="absolute left-0 top-1 w-9 h-9 rounded-full bg-primary-100 border-4 border-white flex items-center justify-center shadow-sm">
                    <div className="w-2 h-2 rounded-full bg-primary-600" />
                  </div>
                  <div>
                    <span className="inline-block px-3 py-1 bg-primary-50 text-primary-700 text-xs font-semibold rounded-full mb-2">
                      {m.year}
                    </span>
                    <h3 className="text-lg font-semibold text-gray-900">{m.title}</h3>
                    <p className="text-sm text-gray-600 mt-1">{m.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {team.length > 0 && (
        <section className="py-20 bg-gray-50">
          <div className="container-custom">
            <div className="text-center max-w-2xl mx-auto mb-16">
              <span className="text-sm font-semibold text-primary-600 uppercase tracking-wider">Team</span>
              <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 mt-3">Meet Our Leadership</h2>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-8">
              {team.map((member) => (
                <div key={member.name} className="bg-white rounded-2xl border border-gray-100 p-8 text-center hover:shadow-lg transition-shadow">
                  <div className="w-20 h-20 mx-auto mb-5 rounded-full bg-gradient-to-br from-primary-500 to-primary-700 flex items-center justify-center text-white text-2xl font-bold shadow-lg">
                    {(member.name ?? '').split(' ').map(n => n[0]).join('')}
                  </div>
                  <h3 className="text-lg font-semibold text-gray-900">{member.name}</h3>
                  <p className="text-sm text-primary-600 font-medium mb-3">{member.role}</p>
                  <p className="text-sm text-gray-600">{member.bio}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {stats && (
        <section className="py-20 bg-primary-600">
          <div className="container-custom">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
              <div>
                <div className="text-3xl lg:text-4xl font-bold text-white mb-1">{stats.parcelsDelivered.toLocaleString('en-BD')}+</div>
                <div className="text-sm text-white/70">Parcels Delivered</div>
              </div>
              <div>
                <div className="text-3xl lg:text-4xl font-bold text-white mb-1">{stats.merchants.toLocaleString('en-BD')}+</div>
                <div className="text-sm text-white/70">Active Merchants</div>
              </div>
              <div>
                <div className="text-3xl lg:text-4xl font-bold text-white mb-1">{stats.hubs}+</div>
                <div className="text-sm text-white/70">Hubs Nationwide</div>
              </div>
              <div>
                <div className="text-3xl lg:text-4xl font-bold text-white mb-1">{stats.successRate}%</div>
                <div className="text-sm text-white/70">Delivery Success Rate</div>
              </div>
            </div>
          </div>
        </section>
      )}

      <FAQAccordion categories={faqCategories} />

      <section className="py-16 bg-white">
        <div className="container-custom">
          <div className="max-w-2xl mx-auto bg-gray-50 rounded-2xl border border-gray-100 p-8 lg:p-10 text-center">
            <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-primary-50 flex items-center justify-center">
              <MessageSquare className="w-7 h-7 text-primary-600" />
            </div>
            <h2 className="text-2xl font-bold text-gray-900 mb-3">Still Have Questions?</h2>
            <p className="text-gray-600 mb-6">
              If you couldn&apos;t find the answer you were looking for, please reach out to our support team.
            </p>
            <div className="flex flex-wrap justify-center gap-4">
              <a href={`tel:${config?.supportPhone ?? '09612-123456'}`} className="inline-flex items-center gap-2 px-5 py-3 bg-white border border-gray-200 text-gray-700 font-medium rounded-xl hover:border-primary-200 hover:text-primary-600 transition-all">
                <Phone className="w-4 h-4" />
                {config?.supportPhone ?? '09612-123456'}
              </a>
              <a href={`mailto:${config?.supportEmail ?? 'support@crosscart.com.bd'}`} className="inline-flex items-center gap-2 px-5 py-3 bg-white border border-gray-200 text-gray-700 font-medium rounded-xl hover:border-primary-200 hover:text-primary-600 transition-all">
                <Mail className="w-4 h-4" />
                Email Support
              </a>
              <Link href="/contact" className="inline-flex items-center gap-2 px-5 py-3 bg-primary-600 text-white font-medium rounded-xl hover:bg-primary-700 transition-colors">
                Contact Form <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <CTASection />
    </>
  );
}
