import React from 'react';
import { Link } from 'react-router-dom';
import { useMyDeliveries, useMyPickups, useRiderMe } from '@crosscart/hooks';
import { Badge, Card, CardContent, EmptyState, LocationMap, PageHeader, Spinner } from '@crosscart/ui';
import { MapPin, Navigation, Phone, ArrowRight } from 'lucide-react';
import { format } from 'date-fns';

const ACTIVE_DELIVERIES = ['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY'];
const ACTIVE_PICKUPS = ['ASSIGNED', 'IN_PROGRESS', 'PICKED_UP'];

export default function TodayRoute() {
  const { data: rider } = useRiderMe();
  const { data: deliveriesData, isLoading: deliveriesLoading } = useMyDeliveries({ limit: 100 });
  const { data: pickupsData, isLoading: pickupsLoading } = useMyPickups({ limit: 100 });

  if (deliveriesLoading || pickupsLoading) {
    return <div className="flex h-96 items-center justify-center"><Spinner size="lg" /></div>;
  }

  const deliveries = (deliveriesData?.data ?? []).filter((d: any) => ACTIVE_DELIVERIES.includes(d.status));
  const pickups = (pickupsData?.data ?? []).filter((p: any) => ACTIVE_PICKUPS.includes(p.status));
  const stops = [
    ...pickups.map((p: any) => ({
      id: p.id,
      type: 'Pickup' as const,
      title: p.requestNumber || p.senderName || 'Pickup',
      address: p.address || p.storeName || 'No address',
      time: p.pickupTimeSlot || (p.pickupDate ? format(new Date(p.pickupDate), 'hh:mm a') : 'Any time'),
      phone: p.senderPhone || p.contactPhone,
      href: `/pickups/${p.id}`,
      priority: 'STANDARD',
    })),
    ...deliveries.map((d: any) => ({
      id: d.id,
      type: 'Delivery' as const,
      title: d.parcel?.trackingNumber || d.id,
      address: d.parcel?.recipientAddress || d.recipientAddress || 'No address',
      time: d.scheduledAt ? format(new Date(d.scheduledAt), 'hh:mm a') : 'Today',
      phone: d.parcel?.recipientPhone || d.recipientPhone,
      href: `/deliveries/${d.id}`,
      priority: d.parcel?.priority || 'STANDARD',
    })),
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Today's Route"
        subtitle={`${stops.length} active stop(s) · ${format(new Date(), 'MMMM d, yyyy')}`}
      />

      {rider?.currentLatitude && rider?.currentLongitude ? (
        <LocationMap
          latitude={rider.currentLatitude}
          longitude={rider.currentLongitude}
          label="Your current location"
          description={rider.lastLocationUpdate ? `Updated ${format(new Date(rider.lastLocationUpdate), 'hh:mm a')}` : undefined}
          height={200}
        />
      ) : (
        <Card>
          <CardContent className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
            <MapPin className="h-4 w-4" />
            Turn on location sharing from Settings to see your position on the map.
          </CardContent>
        </Card>
      )}

      {stops.length === 0 ? (
        <EmptyState title="No active stops" description="New pickups and deliveries will appear here." />
      ) : (
        <div className="space-y-3">
          {stops.map((stop, index) => (
            <Card key={`${stop.type}-${stop.id}`}>
              <CardContent className="flex items-start gap-3 p-4">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={stop.type === 'Pickup' ? 'blue' : 'green'}>{stop.type}</Badge>
                    <span className="text-sm font-semibold">{stop.title}</span>
                    <span className="text-xs text-muted-foreground">{stop.time}</span>
                    {stop.priority !== 'STANDARD' ? <Badge variant="yellow">{stop.priority}</Badge> : null}
                  </div>
                  <p className="mt-1 flex items-start gap-1 text-sm text-muted-foreground">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {stop.address}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link to={stop.href} className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">
                      Open <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    {stop.phone ? (
                      <a href={`tel:${stop.phone}`} className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-semibold">
                        <Phone className="h-3.5 w-3.5" /> Call
                      </a>
                    ) : null}
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(stop.address)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-semibold"
                    >
                      <Navigation className="h-3.5 w-3.5" /> Navigate
                    </a>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
