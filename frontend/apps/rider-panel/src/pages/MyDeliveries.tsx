import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useMyDeliveries } from '@crosscart/hooks';
import { PageHeader, Card, CardContent, Badge, Spinner, EmptyState } from '@crosscart/ui';
import { Package, Clock, MapPin, ChevronRight } from 'lucide-react';

const statusColor: Record<string, string> = {
  PICKED_UP: 'blue',
  IN_TRANSIT: 'yellow',
  OUT_FOR_DELIVERY: 'purple',
  ASSIGNED: 'blue',
  DELIVERED: 'green',
  FAILED: 'red',
  FAILED_DELIVERY: 'red',
};

export default function MyDeliveries() {
  const navigate = useNavigate();
  const { data, isLoading } = useMyDeliveries();

  const ACTIVE_STATUSES = ['ASSIGNED', 'IN_TRANSIT'];
  const deliveries = (data?.data ?? []).filter((d: any) => ACTIVE_STATUSES.includes(d.status));

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader title="My Deliveries" subtitle="Current delivery tasks" />

      {deliveries.length === 0 ? (
        <EmptyState
          icon={<Package className="h-12 w-12" />}
          title="No deliveries assigned"
          description="You have no active deliveries. Check available deliveries."
        />
      ) : (
        <div className="space-y-3">
          {deliveries.map((delivery: any) => {
            const recipient = delivery.recipientName || delivery.recipient || delivery.parcel?.recipientName || 'Recipient';
            const address = delivery.recipientAddress || delivery.parcel?.recipientAddress || delivery.address || 'No address';
            const time = delivery.scheduledAt
              ? new Date(delivery.scheduledAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              : (delivery.time || 'Pending');
            return (
              <Card key={delivery.id} padding={false} className="cursor-pointer transition-shadow hover:shadow-md" onClick={() => navigate(`/deliveries/${delivery.id}`)}>
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="flex-shrink-0 rounded-lg bg-muted p-2">
                        <Package className="h-5 w-5 text-primary" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">{recipient}</p>
                        <div className="mt-0.5 flex items-center gap-1">
                          <MapPin className="h-3 w-3 flex-shrink-0 text-muted-foreground" />
                          <span className="truncate text-xs text-muted-foreground">{address}</span>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                          <Badge variant={(statusColor[delivery.status] || 'gray') as any}>{delivery.status?.replace(/_/g, ' ') || 'Unknown'}</Badge>
                          <div className="flex items-center gap-1 text-xs text-muted-foreground">
                            <Clock className="h-3 w-3 flex-shrink-0" />
                            {time}
                          </div>
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="h-5 w-5 flex-shrink-0 text-muted-foreground" />
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
