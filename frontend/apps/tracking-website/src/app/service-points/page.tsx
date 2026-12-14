'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { publicServicePointsApi } from '@crosscart/api-client';
import { MapPin, Package, Clock, Users, Phone, CheckCircle2 } from 'lucide-react';
import { Badge, SmartAddressInput, Spinner, type AddressSelection } from '@crosscart/ui';

const typeIcons: Record<string, React.ElementType> = {
  HUB: Package,
  SORTING_CENTER: Clock,
  LOCKER: MapPin,
  SERVICE_CENTER: Users,
  DELIVERY_STATION: MapPin,
  PICKUP_POINT: CheckCircle2,
};

/**
 * Public service-point directory — uses the unauthenticated
 * `/address/service-points` endpoint, so visitors don't hit a 401.
 */
export default function ServicePointsPage() {
  const [area, setArea] = React.useState<AddressSelection | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['public-service-points', area?.districtId, area?.areaId],
    queryFn: () =>
      publicServicePointsApi.list({
        limit: 60,
        districtId: area?.districtId || undefined,
        areaId: area?.areaId || undefined,
      }),
  });

  if (isLoading) return <div className="container-custom py-16"><Spinner size="lg" /></div>;

  // The public endpoint is paginated, so the API client returns the array
  // directly; guard against both wrapped and unwrapped shapes.
  const points = Array.isArray(data) ? data : ((data as any)?.data ?? []);

  return (
    <div className="container-custom py-16 max-w-6xl mx-auto">
      <h1 className="text-3xl font-bold text-navy-900 mb-4">Service Points</h1>
      <p className="text-lg text-slate-600 mb-8">Find a nearby pickup, delivery, or service point across Bangladesh.</p>

      <div className="mb-8 max-w-xl">
        <SmartAddressInput
          label="Filter by area"
          placeholder="Search an area, thana or district…"
          helperText="Choose your area to see the closest hubs, lockers and pickup points."
          selectedLabel={
            area
              ? [area.areaName, area.thanaName, area.districtName].filter(Boolean).join(', ')
              : undefined
          }
          onChange={(selection) => setArea(selection)}
        />
      </div>

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {points.map((p: any) => {
          const Icon = typeIcons[p.type] || Package;
          const hours = p.hours || {};
          return (
            <div key={p.id || p.code} className="card p-6">
              <div className="flex items-start justify-between mb-3">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <Icon className="w-5 h-5 text-primary" />
                    <h3 className="font-bold text-navy-900">{p.name}</h3>
                  </div>
                  <Badge variant="blue">{String(p.type || '').replace('_', ' ')}</Badge>
                </div>
              </div>
              <div className="grid gap-2 text-sm text-slate-600 mt-4">
                <p><span className="font-medium">Address:</span> {p.address || '—'}</p>
                <p><span className="font-medium">Code:</span> {p.code}</p>
                <p><span className="font-medium">Hours:</span> {hours.open && hours.close ? `${hours.open} – ${hours.close}` : '08:00 – 20:00'}</p>
                <p className="flex items-center gap-1"><Phone className="h-3.5 w-3.5" /> {p.phone || 'N/A'}</p>
                {Array.isArray(p.facilities) && p.facilities.length > 0 && (
                  <p className="text-xs text-slate-500">{p.facilities.join(' · ')}</p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {points.length === 0 && (
        <div className="text-center py-12 text-slate-500">No service points found. Check back soon!</div>
      )}
    </div>
  );
}
