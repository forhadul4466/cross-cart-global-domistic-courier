import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { Providers } from './providers';
import { UIProvider } from '@crosscart/ui';

const inter = Inter({ subsets: ['latin'], display: 'swap' });

export const metadata: Metadata = {
  title: 'Cross Cart - Merchant Portal',
  description: 'Manage your parcels, track deliveries, and grow your business with Cross Cart Bangladesh.',
  icons: {
    icon: '/favicon-64.png',
    apple: '/apple-touch-icon.png',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.className}>
      <body>
        <UIProvider>
          <Providers>{children}</Providers>
        </UIProvider>
      </body>
    </html>
  );
}
