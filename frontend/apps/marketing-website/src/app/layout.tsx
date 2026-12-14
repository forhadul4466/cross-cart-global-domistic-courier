import type { Metadata } from 'next';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { UIProvider } from '@crosscart/ui';
import { siteConfig } from '@/lib/constants';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: 'Cross Cart Bangladesh — Fast & Reliable Parcel Delivery',
    template: '%s | Cross Cart Bangladesh',
  },
  description: siteConfig.description,
  keywords: [
    'courier service Bangladesh',
    'parcel delivery Dhaka',
    'COD delivery Bangladesh',
    'e-commerce logistics Bangladesh',
    'track parcel online',
    'same day delivery Dhaka',
    'cross cart',
    'nationwide courier 64 districts',
  ],
  authors: [{ name: siteConfig.name, url: siteConfig.url }],
  creator: siteConfig.name,
  publisher: siteConfig.name,
  category: 'logistics',
  alternates: { canonical: siteConfig.url },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: siteConfig.url,
    siteName: siteConfig.name,
    title: 'Cross Cart Bangladesh — Fast & Reliable Parcel Delivery',
    description: siteConfig.description,
    images: [{ url: '/og.png', width: 1200, height: 630, alt: 'Cross Cart Bangladesh' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Cross Cart Bangladesh — Fast & Reliable Parcel Delivery',
    description: siteConfig.description,
    images: ['/og.png'],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 },
  },
  icons: {
    icon: [{ url: '/favicon-64.png', type: 'image/png' }],
    apple: [{ url: '/apple-touch-icon.png' }],
  },
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: siteConfig.name, statusBarStyle: 'default' },
  formatDetection: { telephone: false },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#1e293b',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col">
        <UIProvider>
          <Navbar />
          <main className="flex-1">{children}</main>
          <Footer />
        </UIProvider>
      </body>
    </html>
  );
}
