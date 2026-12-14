export const dynamic = 'force-dynamic';

import { TrackingInput } from '@/components/TrackingInput';
import { Package, Clock, MapPin } from 'lucide-react';

export async function generateMetadata() {
  return {
    title: 'Track Shipment — Cross Cart',
    description: 'Track your Cross Cart shipment by AWB/tracking number. Get real-time status updates.',
  };
}

export default function TrackPage() {
  return (
    <div className="container-custom py-16 max-w-3xl mx-auto">
      <h1 className="text-3xl font-bold text-navy-900 mb-4">Track Your Parcel</h1>
      <p className="text-lg text-slate-600 mb-8">Enter your AWB/tracking number to see the current status and full timeline.</p>

      <div className="card p-8 mb-8">
        <TrackingInput />
      </div>

      <div className="grid gap-6 sm:grid-cols-3 mt-8">
        {[
          { icon: Package, title: 'Find a Shipment', desc: 'Look up by AWB number, phone, or merchant order ID.' },
          { icon: Clock, title: 'View Timeline', desc: 'See every status change from pickup to delivery.' },
          { icon: MapPin, title: 'Live Location', desc: 'Real-time GPS tracking on the map.' },
        ].map((s) => {
          const Icon = s.icon;
          return (
            <div key={s.title} className="card p-6">
              <div className="flex w-10 h-10 items-center justify-center rounded-lg bg-primary-50 border border-primary-100 mb-3">
                <Icon className="w-5 h-5 text-primary-600" />
              </div>
              <h3 className="font-semibold text-navy-900">{s.title}</h3>
              <p className="mt-1.5 text-sm text-slate-600">{s.desc}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}