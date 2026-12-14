'use client';

import Link from 'next/link';
import { Package, Clock, Shield, Banknote, ArrowRight, Truck, Smartphone } from 'lucide-react';
import { Button, Badge } from '@crosscart/ui';

const serviceIcons: Record<string, React.ElementType> = {
  'Same Day': Clock,
  'Next Day': Truck,
  'Regular': Package,
  'Express': ArrowRight,
  'Economy': Banknote,
  'Document': Shield,
  'Fragile': Package,
  'Heavy': Truck,
};

export default function ServicesPage() {
  const serviceTypes = ['Same Day', 'Next Day', 'Regular', 'Express', 'Economy', 'Document', 'Fragile', 'Heavy'];

  return (
    <div className="container-custom py-16 max-w-6xl mx-auto">
      <h1 className="text-3xl font-bold text-navy-900 mb-4">Our Delivery Services</h1>
      <p className="text-lg text-slate-600 mb-12">Choose the service that fits your shipment needs across Bangladesh.</p>

      {/* Rate calculator lives on the pricing page (public, no login needed) */}
      <div className="card p-8 mb-12 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-navy-900 mb-1">Calculate your exact rate</h2>
          <p className="text-sm text-slate-600">Zone-based pricing with live VAT and COD fee breakdown — no account required.</p>
        </div>
        <Link href="/pricing" className="shrink-0">
          <Button>Open Rate Calculator</Button>
        </Link>
      </div>

      {/* Service Cards */}
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {serviceTypes.map((name) => {
          const Icon = serviceIcons[name] || Package;
          return (
            <div key={name} className="card p-6 hover:shadow-md transition-shadow cursor-pointer">
              <div className="flex w-12 h-12 items-center justify-center rounded-xl bg-primary-50 border border-primary-100 mb-3">
                <Icon className="w-6 h-6 text-primary-600" />
              </div>
              <h3 className="font-bold text-navy-900 mb-1">{name}</h3>
              <p className="text-sm text-slate-600">
                {name === 'Same Day' && 'Delivery within the same day. Perfect for urgent documents and parcels.'}
                {name === 'Next Day' && 'Delivered by the next business day. Affordable and reliable.'}
                {name === 'Regular' && 'Standard delivery 2–5 business days. Best value for non-urgent shipments.'}
                {name === 'Express' && 'Priority handling and faster transit. For time-sensitive deliveries.'}
                {name === 'Economy' && 'Budget-friendly option for non-urgent, lower-value shipments.'}
                {name === 'Document' && 'Secure handling for important documents with signature confirmation.'}
                {name === 'Fragile' && 'Extra padding and careful handling for breakable items.'}
                {name === 'Heavy' && 'Specialized service for oversized and heavy parcels above 30kg.'}
              </p>
              {name === 'Popular' && <Badge variant="indigo" className="mt-2">Popular</Badge>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
