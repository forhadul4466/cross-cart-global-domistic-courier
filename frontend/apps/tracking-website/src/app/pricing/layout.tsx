import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Pricing & Rate Calculator — Cross Cart',
  description: 'Calculate delivery rates for Bangladesh. Zone-based pricing, weight-based, COD fees, and more.',
};

// Metadata lives here (server) because the page itself is a client component.
export default function PricingLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
