import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'About Us — Cross Cart',
  description: 'Learn about Cross Cart Bangladesh — your reliable local courier and logistics partner.',
};

// Metadata lives here (server) because the page itself is a client component.
export default function AboutLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
