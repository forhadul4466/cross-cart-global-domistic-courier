import React from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { deliveriesApi } from '@crosscart/api-client';
import { Card, CardContent, PageHeader, Badge, Spinner, EmptyState, Button } from '@crosscart/ui';
import { format } from 'date-fns';
import { Truck, User, Package, ArrowLeft, MapPin, ShieldCheck } from 'lucide-react';

const statusConfig: Record<string, { label: string; variant: 'blue' | 'amber' | 'green' | 'red' | 'gray' }> = {
  ASSIGNED: { label: 'Assigned', variant: 'blue' },
  IN_TRANSIT: { label: 'In Transit', variant: 'amber' },
  DELIVERED: { label: 'Delivered', variant: 'green' },
  FAILED: { label: 'Failed', variant: 'red' },
};

export default function DeliveryDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data: delivery, isLoading, isError, refetch } = useQuery({
    queryKey: ['deliveries', id],
    queryFn: () => deliveriesApi.getById(id!),
    enabled: !!id,
  });

  if (isLoading) return <div className="flex items-center justify-center h-96"><Spinner size="lg" /></div>;
  if (isError) return <EmptyState title="Failed to load delivery assignment" description="The delivery assignment could not be loaded. Please try again." action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>} />;
  if (!delivery) return <EmptyState title="Delivery not found" description="This delivery assignment does not exist." action={<Button variant="primary" onClick={() => navigate('/deliveries')}>Back to Deliveries</Button>} />;

  const conf = statusConfig[delivery.status] || { label: delivery.status, variant: 'gray' as const };
  const parcel = delivery.parcel || {};

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Delivery ${id?.slice(0, 8)}`}
        subtitle={parcel.trackingNumber ? `Parcel ${parcel.trackingNumber}` : 'Delivery assignment'}
        onBack={() => navigate('/deliveries')}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <div className="text-center">
            <div className="w-16 h-16 rounded-full bg-soft-green flex items-center justify-center mx-auto">
              <Truck className="h-8 w-8 text-primary" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-foreground">{parcel.trackingNumber || 'Delivery'}</h2>
            <div className="mt-3 flex justify-center">
              <Badge variant={conf.variant}>{conf.label}</Badge>
            </div>
          </div>
          <div className="mt-6 space-y-3 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Started</span><span className="text-foreground">{delivery.startedAt ? format(new Date(delivery.startedAt), 'MMM d, yyyy HH:mm') : '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Delivered</span><span className="text-foreground">{delivery.deliveredAt ? format(new Date(delivery.deliveredAt), 'MMM d, yyyy HH:mm') : '—'}</span></div>
            <div className="flex justify-between items-center"><span className="text-muted-foreground">OTP Verified</span><span className="text-foreground">{delivery.otpVerified ? 'Yes' : 'No'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Assigned</span><span className="text-foreground">{delivery.createdAt ? format(new Date(delivery.createdAt), 'MMM d, yyyy HH:mm') : '—'}</span></div>
          </div>
        </Card>

        <div className="lg:col-span-2 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card>
              <CardContent>
                <div className="flex items-center gap-2 mb-3">
                  <Package className="h-4 w-4 text-primary" />
                  <h3 className="font-semibold text-foreground">Parcel</h3>
                </div>
                <div className="space-y-2 text-sm">
                  <p className="font-medium text-foreground">{parcel.recipientName || '—'}</p>
                  <p className="text-muted-foreground">{parcel.recipientPhone || ''}</p>
                  <div className="flex items-start gap-1.5 text-muted-foreground">
                    <MapPin className="h-4 w-4 mt-0.5 text-muted-foreground/70" />
                    <span>{parcel.recipientAddress || parcel.recipientDistrict || '—'}</span>
                  </div>
                  <div className="flex justify-between border-t border-border pt-2 mt-2">
                    <span className="text-muted-foreground">Weight</span><span className="font-medium">{parcel.weight ? `${parcel.weight} kg` : '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">COD</span><span className="font-medium">{parcel.codAmount ? `৳${parcel.codAmount}` : '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Parcel Status</span><span className="font-medium">{parcel.status || '—'}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <div className="flex items-center gap-2 mb-3">
                  <User className="h-4 w-4 text-primary" />
                  <h3 className="font-semibold text-foreground">Rider</h3>
                </div>
                <div className="space-y-2 text-sm">
                  <p className="font-medium text-foreground">{delivery.rider?.phone || '—'}</p>
                  <p className="text-muted-foreground">Rider ID: {delivery.rider?.id?.slice(0, 10) || '—'}</p>
                  {delivery.rider?.hubId && <p className="text-muted-foreground">Hub: {delivery.rider.hubId.slice(0, 10)}</p>}
                </div>
                {delivery.otpVerified && (
                  <div className="mt-4 p-3 bg-soft-green rounded-lg flex items-center gap-2 text-sm text-success">
                    <ShieldCheck className="h-4 w-4" /> OTP verified by recipient
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardContent>
              <h3 className="font-semibold text-foreground mb-3">Tracking Events</h3>
              {(delivery.events?.length ?? 0) === 0 ? (
                <p className="text-sm text-muted-foreground">No tracking events recorded.</p>
              ) : (
                <div className="space-y-3">
                  {delivery.events.map((event: any, i: number) => (
                    <div key={i} className="flex gap-3">
                      <div className="flex flex-col items-center">
                        <div className="w-3 h-3 rounded-full bg-primary mt-1.5" />
                        {i < delivery.events.length - 1 && <div className="w-0.5 flex-1 bg-muted my-1" />}
                      </div>
                      <div className="flex-1 pb-3">
                        <p className="text-sm font-medium text-foreground">{event.status?.replace(/_/g, ' ')}</p>
                        <p className="text-xs text-muted-foreground">
                          {event.location ? `${event.location} — ` : ''}
                          {event.createdAt ? format(new Date(event.createdAt), 'MMM d, yyyy HH:mm') : ''}
                        </p>
                        {event.description && <p className="text-xs text-muted-foreground/70 mt-0.5">{event.description}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
