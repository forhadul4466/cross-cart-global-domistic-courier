export const dynamic = 'force-dynamic';

import type { Metadata } from 'next';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { UIProvider } from '@crosscart/ui';
import { Providers } from './providers';
import './globals.css';

const site = {
  name: 'Cross Cart Local Courier',
  url: 'https://crosscart.com.bd',
};

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: {
    default: 'Cross Cart Local Courier — Fast Delivery. Secure Handling. Trusted Service.',
    template: '%s | Cross Cart',
  },
  description:
    'Bangladesh&apos;s most reliable courier and logistics platform. Track parcels, book shipments, manage COD settlements.',
  keywords: [
    'track parcel bangladesh',
    'parcel tracking dhaka',
    'cross cart tracking',
    'shipment tracking',
    'courier tracking bangladesh',
    'delivery status',
    'COD tracking',
  ],
  authors: [{ name: site.name, url: site.url }],
  alternates: { canonical: site.url },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: site.url,
    siteName: site.name,
    title: 'Cross Cart Tracking — Track Your Parcel in Real Time',
    description:
      'Track your parcel in real-time with Cross Cart Bangladesh. Enter your tracking ID to get live updates on your shipment status.',
    images: [{ url: '/og.png', width: 1200, height: 630, alt: 'Cross Cart Bangladesh' }],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 },
  },
  icons: {
    icon: '/favicon-64.png',
    apple: '/apple-touch-icon.png',
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#2563eb',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col">
        <UIProvider>
          <Providers>
            <Header />
            <main className="flex-1">{children}</main>
            <Footer />
          </Providers>
        </UIProvider>
      </body>
    </html>
  );
}
