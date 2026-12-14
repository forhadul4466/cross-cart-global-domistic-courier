import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useMyPickups } from '@crosscart/hooks';
import { PageHeader, Card, CardContent, Badge, Spinner, EmptyState } from '@crosscart/ui';
import { ArrowUpToLine, MapPin, Clock, Package, ChevronRight } from 'lucide-react';

const statusColor: Record<string, string> = {
  PENDING: 'yellow',
  ASSIGNED: 'blue',
  IN_PROGRESS: 'yellow',
  PICKED_UP: 'purple',
  COMPLETED: 'green',
  CANCELLED: 'red',
};

export default function MyPickups() {
  const navigate = useNavigate();
  const { data, isLoading } = useMyPickups();

  const myPickups = data?.data ?? [];

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader title="My Pickups" subtitle="Pickup tasks assigned to you" />

      {myPickups.length === 0 ? (
        <EmptyState
          icon={<ArrowUpToLine className="h-12 w-12" />}
          title="No pickups assigned"
          description="Check available pickups to claim new tasks."
        />
      ) : (
        <div className="space-y-3">
          {myPickups.map((pickup: any) => {
            const isCustomerPickup =
              pickup.source === 'CUSTOMER' || (!pickup.merchant && !!pickup.customerId);
            const merchantName = isCustomerPickup
              ? pickup.senderName || 'Customer pickup'
              : pickup.merchant?.companyName || pickup.storeName || pickup.merchantName || pickup.merchant?.name || 'Merchant';
            const address = pickup.address || pickup.merchant?.address || 'No address';
            const items = pickup.totalParcels ?? pickup.parcelCount ?? pickup.items ?? 0;
            const time = pickup.pickupTimeSlot || pickup.timeSlot || (pickup.pickupDate
              ? new Date(pickup.pickupDate).toLocaleDateString()
              : (pickup.scheduledAt
                ? new Date(pickup.scheduledAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                : 'Pending'));
            return (
              <Card key={pickup.id} padding={false} className="cursor-pointer transition-shadow hover:shadow-md" onClick={() => navigate(`/pickups/${pickup.id}`)}>
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="flex-shrink-0 rounded-lg bg-orange-100 p-2">
                        <ArrowUpToLine className="h-5 w-5 text-orange-600" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex min-w-0 items-center gap-2">
                          <p className="truncate text-sm font-semibold text-foreground">{merchantName}</p>
                          {isCustomerPickup && <Badge variant="purple">Customer</Badge>}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1">
                          <MapPin className="h-3 w-3 flex-shrink-0 text-muted-foreground" />
                          <span className="truncate text-xs text-muted-foreground">{address}</span>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                          <div className="flex items-center gap-1 text-xs text-muted-foreground">
                            <Package className="h-3 w-3" />
                            {items} items
                          </div>
                          <div className="flex items-center gap-1 text-xs text-muted-foreground">
                            <Clock className="h-3 w-3" />
                            {time}
                          </div>
                          <Badge variant={(statusColor[pickup.status] || 'gray') as any}>{pickup.status?.replace(/_/g, ' ') || 'Unknown'}</Badge>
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
