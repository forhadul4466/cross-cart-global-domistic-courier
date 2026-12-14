import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Rider Portal — Cross Cart',
  description: 'Rider dashboard for managing pickups, deliveries, tracking earnings, and GPS location.',
};

// Metadata lives here (server) because the page itself is a client component.
export default function RiderLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
