import type { Metadata } from 'next';
import NewsBanner from '@/components/NewsBanner';
import HeroSection from '@/components/HeroSection';
import AudienceSection from '@/components/AudienceSection';
import StatsSection from '@/components/StatsSection';
import LiveTrackingDemo from '@/components/LiveTrackingDemo';
import AppDownload from '@/components/AppDownload';
import ChatSupport from '@/components/ChatSupport';
import { siteConfig } from '@/lib/constants';

export const metadata: Metadata = {
  title: 'Cross Cart Bangladesh — Fast & Reliable Parcel Delivery',
  description: siteConfig.description,
  openGraph: {
    title: 'Cross Cart Bangladesh — Fast & Reliable Parcel Delivery',
    description: siteConfig.description,
    url: siteConfig.url,
    siteName: siteConfig.name,
    locale: 'en_US',
    type: 'website',
  },
  alternates: { canonical: siteConfig.url },
};

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${siteConfig.url}/#organization`,
      name: siteConfig.name,
      url: siteConfig.url,
      logo: `${siteConfig.url}/logo-mark.png`,
      email: siteConfig.supportEmail,
      telephone: siteConfig.supportPhone,
      address: {
        '@type': 'PostalAddress',
        streetAddress: 'House 12, Road 5, Block C, Banani',
        addressLocality: 'Dhaka',
        postalCode: '1213',
        addressCountry: 'BD',
      },
      sameAs: Object.values(siteConfig.social),
    },
    {
      '@type': 'WebSite',
      '@id': `${siteConfig.url}/#website`,
      url: siteConfig.url,
      name: siteConfig.name,
      publisher: { '@id': `${siteConfig.url}/#organization` },
      inLanguage: 'en',
    },
    {
      '@type': 'CourierService',
      name: 'Cross Cart Bangladesh Delivery',
      url: siteConfig.url,
      provider: { '@id': `${siteConfig.url}/#organization` },
      areaServed: 'Bangladesh',
      availableChannel: { '@type': 'ServiceChannel', serviceUrl: `${siteConfig.url}/track` },
    },
  ],
};

export default function HomePage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <NewsBanner />
      <HeroSection />
      <AudienceSection />
      <StatsSection />
      <LiveTrackingDemo />
      <AppDownload />
      <ChatSupport />
    </>
  );
}
