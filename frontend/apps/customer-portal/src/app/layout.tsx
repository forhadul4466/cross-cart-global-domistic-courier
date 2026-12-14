import type { Metadata } from 'next';
import Image from 'next/image';
import { Inter } from 'next/font/google';
import './globals.css';
import { Navbar } from '@/components/Navbar';
import { Providers } from './providers';
import { UIProvider } from '@crosscart/ui';

const inter = Inter({ subsets: ['latin'], display: 'swap' });

export const metadata: Metadata = {
  title: 'Cross Cart Bangladesh — Customer Portal',
  description: 'Track parcels, manage deliveries, and contact support',
  icons: {
    icon: '/favicon-64.png',
    apple: '/apple-touch-icon.png',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <UIProvider>
          <Providers>
            <Navbar />
            <main className="min-h-[calc(100vh-4rem)]">{children}</main>
            <footer className="border-t border-warm-200 bg-white">
              <div className="container-page py-12">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
                  <div className="col-span-2 md:col-span-1">
                    <Image
                      src="/LOGO_TYPE_MAIN.png"
                      alt="Cross Cart"
                      width={132}
                      height={42}
                      className="mb-3"
                    />
                    <p className="text-sm text-warm-400 leading-relaxed">
                      Bangladesh&apos;s trusted delivery partner. Fast, reliable and trackable deliveries across all 64 districts.
                    </p>
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-warm-900 mb-3 tracking-pn">Company</h4>
                    <ul className="space-y-2 text-sm text-warm-500">
                      <li><a href="/track" className="hover:text-pn-600 transition-colors">Track Parcel</a></li>
                      <li><a href="/rates" className="hover:text-pn-600 transition-colors">Delivery Rates</a></li>
                      <li><a href="/faq" className="hover:text-pn-600 transition-colors">FAQ</a></li>
                    </ul>
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-warm-900 mb-3 tracking-pn">Account</h4>
                    <ul className="space-y-2 text-sm text-warm-500">
                      <li><a href="/login" className="hover:text-pn-600 transition-colors">Sign In</a></li>
                      <li><a href="/register" className="hover:text-pn-600 transition-colors">Create Account</a></li>
                      <li><a href="/dashboard" className="hover:text-pn-600 transition-colors">Dashboard</a></li>
                    </ul>
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-warm-900 mb-3 tracking-pn">Support</h4>
                    <ul className="space-y-2 text-sm text-warm-500">
                      <li><a href="/contact" className="hover:text-pn-600 transition-colors">Contact Us</a></li>
                      <li>Hotline: 09612-123456</li>
                      <li>support@crosscart.com.bd</li>
                    </ul>
                  </div>
                </div>
                <div className="mt-10 pt-6 border-t border-warm-100 flex flex-col md:flex-row items-center justify-between gap-3">
                  <p className="text-sm text-warm-400">
                    &copy; {new Date().getFullYear()} Cross Cart Bangladesh Ltd. All rights reserved.
                  </p>
                  <p className="text-sm text-warm-400">Made with care in Bangladesh</p>
                </div>
              </div>
            </footer>
          </Providers>
        </UIProvider>
      </body>
    </html>
  );
}

