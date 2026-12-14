import Link from 'next/link';
import CTASection from '@/components/CTASection';
import ContactForm from '@/components/ContactForm';
import { siteConfig } from '@/lib/constants';
import { fetchSiteConfig } from '@/lib/api';
import { Phone, Mail, MapPin, Clock, Send, MessageSquare, Headphones } from 'lucide-react';

export const metadata = {
  title: 'Contact Us',
  description: 'Reach Cross Cart Bangladesh support 7 days a week by phone, email or contact form.',
};

export default async function ContactPage() {
  // Contact details are admin-managed; fall back to the built-in defaults
  // only when the public site-config is unreachable.
  const config = await fetchSiteConfig();
  const supportPhone = config?.supportPhone || siteConfig.supportPhone;
  const supportEmail = config?.supportEmail || siteConfig.supportEmail;
  const address = config?.address || siteConfig.address;

  return (
    <>
      <section className="bg-navy-900 py-20">
        <div className="container-custom text-center">
          <h1 className="text-4xl sm:text-5xl font-bold text-white mb-4">Contact Us</h1>
          <p className="text-lg text-white/70 max-w-2xl mx-auto">
            Have a question? We are here to help. Reach out to our team.
          </p>
        </div>
      </section>

      <section className="py-20 bg-white">
        <div className="container-custom">
          <div className="grid lg:grid-cols-5 gap-12">
            <div className="lg:col-span-2 space-y-8">
              <div>
                <h2 className="text-2xl font-bold text-gray-900 mb-6">Get in Touch</h2>
                <p className="text-gray-600 mb-8">
                  Whether you have a question about our services, pricing, or anything else, 
                  our team is ready to help.
                </p>
              </div>

              <div className="space-y-6">
                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 rounded-lg bg-primary-50 flex items-center justify-center shrink-0">
                    <Phone className="w-5 h-5 text-primary-600" />
                  </div>
                  <div>
                    <p className="font-semibold text-gray-900 text-sm">Phone</p>
                    <a href={`tel:${supportPhone}`} className="text-gray-600 hover:text-primary-600 transition-colors">
                      {supportPhone}
                    </a>
                    <p className="text-xs text-gray-400">Daily: 8 AM — 10 PM</p>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 rounded-lg bg-primary-50 flex items-center justify-center shrink-0">
                    <Mail className="w-5 h-5 text-primary-600" />
                  </div>
                  <div>
                    <p className="font-semibold text-gray-900 text-sm">Email</p>
                    <a href={`mailto:${supportEmail}`} className="text-gray-600 hover:text-primary-600 transition-colors break-all">
                      {supportEmail}
                    </a>
                    <p className="text-xs text-gray-400">We reply within 4 hours</p>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 rounded-lg bg-primary-50 flex items-center justify-center shrink-0">
                    <MapPin className="w-5 h-5 text-primary-600" />
                  </div>
                  <div>
                    <p className="font-semibold text-gray-900 text-sm">Office</p>
                    <p className="text-gray-600 text-sm">{address}</p>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 rounded-lg bg-primary-50 flex items-center justify-center shrink-0">
                    <Clock className="w-5 h-5 text-primary-600" />
                  </div>
                  <div>
                    <p className="font-semibold text-gray-900 text-sm">Business Hours</p>
                    <p className="text-gray-600 text-sm">Saturday — Thursday: 8 AM — 10 PM</p>
                    <p className="text-gray-600 text-sm">Friday: 9 AM — 5 PM</p>
                  </div>
                </div>
              </div>

              <div className="pt-6 border-t border-gray-100">
                <h3 className="font-semibold text-gray-900 mb-4">Quick Links</h3>
                <div className="space-y-3">
                  <Link href="/about" className="flex items-center gap-2 text-sm text-gray-600 hover:text-primary-600 transition-colors">
                    <MessageSquare className="w-4 h-4" />
                    Visit our FAQ section
                  </Link>
                  <Link href="/pricing" className="flex items-center gap-2 text-sm text-gray-600 hover:text-primary-600 transition-colors">
                    <Send className="w-4 h-4" />
                    View pricing details
                  </Link>
                  <Link href="/track" className="flex items-center gap-2 text-sm text-gray-600 hover:text-primary-600 transition-colors">
                    <Headphones className="w-4 h-4" />
                    Track your parcel
                  </Link>
                </div>
              </div>
            </div>

            <div className="lg:col-span-3">
              <ContactForm />

              <div className="mt-8 bg-gray-50 rounded-2xl border border-gray-100 p-8 flex items-center justify-center aspect-[3/1]">
                <div className="text-center">
                  <MapPin className="w-10 h-10 text-primary-200 mx-auto mb-2" />
                  <p className="text-gray-400 text-sm">Map embed — {address}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <CTASection />
    </>
  );
}
