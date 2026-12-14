import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Merchant Portal — Cross Cart',
  description:
    'Merchant dashboard for creating shipments, managing orders, tracking COD settlements, and analytics.',
};

// Metadata lives here (server) because the page itself is a client component.
export default function MerchantLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
