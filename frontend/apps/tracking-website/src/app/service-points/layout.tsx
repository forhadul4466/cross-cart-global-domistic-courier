import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Service Points — Cross Cart',
  description: 'Find nearby hubs, lockers, pickup points, and service centers across Bangladesh.',
};

// Metadata lives here (server) because the page itself is a client component.
export default function ServicePointsLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
