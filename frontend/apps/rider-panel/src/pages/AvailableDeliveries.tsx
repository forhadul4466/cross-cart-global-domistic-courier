import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAvailableDeliveries } from '@crosscart/hooks';
import { PageHeader, Card, CardContent, Badge, EmptyState, Spinner } from '@crosscart/ui';
import { Package, MapPin, ChevronRight, TrendingUp, Banknote, Weight } from 'lucide-react';

const priorityVariant: Record<string, string> = {
  EXPRESS: 'red',
  SAME_DAY: 'purple',
  SCHEDULED: 'yellow',
  STANDARD: 'blue',
};

export default function AvailableDeliveries() {
  const navigate = useNavigate();
  const { data, isLoading } = useAvailableDeliveries();

  const deliveries = (data?.data ?? []).map((p: any) => ({
    id: p.id,
    tracking: p.trackingNumber || '—',
    recipient: p.recipientName || 'Recipient',
    phone: p.recipientPhone || '',
    address: p.recipientAddress || 'No address',
    area: p.recipientCity || p.recipientDistrict || '—',
    cod: Number(p.codAmount || 0),
    weight: p.weight,
    priority: p.priority || 'STANDARD',
  }));

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Available Deliveries" subtitle="Tap a delivery to review details and claim it" />

      {deliveries.length === 0 ? (
        <EmptyState
          icon={<Package className="h-12 w-12" />}
          title="No deliveries available"
          description="Check back later for new delivery tasks."
        />
      ) : (
        <div className="space-y-3">
          {deliveries.map((delivery) => (
            <Card
              key={delivery.id}
              padding={false}
              className="cursor-pointer transition-shadow hover:shadow-md"
              onClick={() => navigate(`/deliveries/${delivery.id}`)}
            >
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <p className="truncate text-sm font-semibold text-foreground">{delivery.recipient}</p>
                      <Badge variant={(priorityVariant[delivery.priority] || 'blue') as any}>
                        {delivery.priority.replace(/_/g, ' ')}
                      </Badge>
                    </div>
                    <div className="mt-1 flex items-center gap-1">
                      <MapPin className="h-3 w-3 flex-shrink-0 text-muted-foreground" />
                      <span className="truncate text-xs text-muted-foreground">{delivery.address}</span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <div className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Package className="h-3 w-3 flex-shrink-0" />
                        <span className="max-w-[140px] truncate font-mono">{delivery.tracking}</span>
                      </div>
                      <div className="flex items-center gap-1 text-xs text-muted-foreground">
                        <TrendingUp className="h-3 w-3 flex-shrink-0" />
                        <span className="truncate">{delivery.area}</span>
                      </div>
                      {delivery.weight ? (
                        <div className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Weight className="h-3 w-3 flex-shrink-0" />
                          {delivery.weight} kg
                        </div>
                      ) : null}
                      {delivery.cod > 0 && (
                        <div className="flex items-center gap-1 text-xs font-medium text-green-600">
                          <Banknote className="h-3 w-3 flex-shrink-0" />
                          COD ৳{delivery.cod.toLocaleString()}
                        </div>
                      )}
                    </div>
                  </div>
                  <ChevronRight className="mt-1 h-5 w-5 flex-shrink-0 text-muted-foreground" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
