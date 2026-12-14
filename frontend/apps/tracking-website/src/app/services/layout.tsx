import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Services — Cross Cart Local Courier',
  description:
    'Explore our delivery services: Same Day, Next Day, Regular, Express, Economy, Document, Fragile, and Heavy.',
};

// Metadata lives here (server) because the page itself is a client component.
export default function ServicesLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
