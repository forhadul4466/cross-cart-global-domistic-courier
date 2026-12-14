import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { usePickups, useAssignPickup, useRiderMe } from '@crosscart/hooks';
import { PageHeader, Card, CardContent, Badge, Button, EmptyState, Spinner, toast } from '@crosscart/ui';
import { ArrowUpToLine, MapPin, Package, DollarSign, Navigation, ExternalLink } from 'lucide-react';

export default function AvailablePickups() {
  const { data: rider } = useRiderMe();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data, isLoading } = usePickups({
    status: 'PENDING',
    hubId: rider?.hub?.id ?? rider?.hubId ?? undefined,
  });
  const assignPickup = useAssignPickup();

  const pickupsData = data?.data ?? [];

  const handleClaim = async (pickupId: string) => {
    if (!rider) return;
    try {
      await assignPickup.mutateAsync({ id: pickupId, riderId: rider.id });
      toast.success('Pickup claimed');
      queryClient.invalidateQueries({ queryKey: ['pickups'] });
      navigate(`/pickups/${pickupId}`);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to claim pickup');
    }
  };

  const pickups = pickupsData.map((p: any) => {
    const isCustomer = p.source === 'CUSTOMER' || (!p.merchant && !!p.customerId);
    const address = p.address || p.store?.address || p.merchant?.address || p.senderAddress || [p.city, p.district].filter(Boolean).join(', ') || 'No address';
    const lat = p.latitude ?? p.lat ?? p.store?.latitude ?? p.merchant?.latitude;
    const lng = p.longitude ?? p.lng ?? p.store?.longitude ?? p.merchant?.longitude;
    const mapsUrl = lat && lng ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}` : address !== 'No address' ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}` : null;
    return {
      id: p.id || p._id,
      requestNumber: p.requestNumber,
      source: isCustomer ? 'CUSTOMER' : 'MERCHANT',
      merchant: isCustomer
        ? p.senderName || 'Customer pickup'
        : p.merchant?.companyName || p.storeName || p.merchantName || p.merchant?.name || p.senderName || 'Merchant',
      address,
      lat,
      lng,
      mapsUrl,
      items: p.totalParcels ?? p.parcelCount ?? p.items ?? 0,
      distance: p.city || p.merchant?.city || p.district || '—',
      earnings: p.earnings || 0,
      slot: p.pickupTimeSlot || p.timeSlot || (p.pickupDate ? new Date(p.pickupDate).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'),
    };
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Available Pickups" subtitle="Pickup tasks ready to claim" />

      {pickups.length === 0 ? (
        <EmptyState
          icon={<ArrowUpToLine className="h-12 w-12" />}
          title="No pickups available"
          description="Check back later for new pickup tasks."
        />
      ) : (
        <div className="space-y-3">
          {pickups.map((pickup) => (
            <Card key={pickup.id} padding={false}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-2">
                      <p className="truncate text-sm font-semibold text-foreground">{pickup.merchant}</p>
                      {pickup.source === 'CUSTOMER' && <Badge variant="purple">Customer</Badge>}
                    </div>
                    <div className="mt-1.5 space-y-1">
                      <div className="flex items-start gap-1.5">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-orange-500" />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-foreground line-clamp-2">{pickup.address}</p>
                          {(pickup.lat && pickup.lng) && (
                            <p className="mt-0.5 text-[11px] text-muted-foreground">Lat: {pickup.lat}, Lng: {pickup.lng}</p>
                          )}
                        </div>
                      </div>
                      {pickup.mapsUrl && (
                        <a
                          href={pickup.mapsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:text-primary"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Navigation className="h-3 w-3" />
                          View on Map
                          <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <div className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Package className="h-3 w-3" />
                        {pickup.items} items
                      </div>
                      <Badge variant="blue">{pickup.slot}</Badge>
                      {pickup.earnings > 0 && (
                        <div className="flex items-center gap-1 text-xs font-medium text-green-600">
                          <DollarSign className="h-3 w-3" />
                          ৳{pickup.earnings.toLocaleString()}
                        </div>
                      )}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    className="ml-2 flex-shrink-0"
                    loading={assignPickup.isPending}
                    disabled={!rider}
                    onClick={() => handleClaim(pickup.id)}
                  >
                    Claim
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
