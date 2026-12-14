'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { parcelsApi } from '@crosscart/api-client';
import { Badge } from '../primitives/badge';
import { Button } from '../primitives/button';
import { Card, CardContent, CardHeader } from '../primitives/card';
import { Input } from '../primitives/input';
import { Select } from '../primitives/select';
import { Textarea } from '../primitives/textarea';
import { Spinner } from '../primitives/spinner';
import { toast } from '../feedback/toast';
import { MapPin, PackageCheck, Save, ShieldCheck } from 'lucide-react';

type Preference = 'DOOR' | 'SAFE_PLACE' | 'NEIGHBOUR' | 'PICKUP_SHOP';

const PREFERENCE_LABELS: Record<Preference, string> = {
  DOOR: 'Door delivery',
  SAFE_PLACE: 'Leave in a safe place',
  NEIGHBOUR: 'Leave with a neighbour',
  PICKUP_SHOP: 'Collect from a pickup shop',
};

const PREFERENCE_OPTIONS = (Object.keys(PREFERENCE_LABELS) as Preference[]).map((value) => ({
  value,
  label: PREFERENCE_LABELS[value],
}));

function toLocalInput(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export interface DeliveryOptionsCardProps {
  parcelId: string;
  /** Called after a successful change so the host page can refresh the parcel. */
  onUpdated?: () => void;
  className?: string;
  /** Short helper line shown under the title (varies by host app). */
  description?: string;
}

/**
 * Recipient/merchant control for how a parcel is handed over. Shared by the
 * customer and merchant web portals so both use the same cut-off, district and
 * COD rules as the API.
 */
export function DeliveryOptionsCard({ parcelId, onUpdated, className, description }: DeliveryOptionsCardProps) {
  const queryClient = useQueryClient();
  const [preference, setPreference] = useState<Preference>('DOOR');
  const [safePlace, setSafePlace] = useState('');
  const [neighbourName, setNeighbourName] = useState('');
  const [neighbourPhone, setNeighbourPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [shopId, setShopId] = useState('');
  const [windowStart, setWindowStart] = useState('');
  const [windowEnd, setWindowEnd] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['delivery-options', parcelId],
    queryFn: () => parcelsApi.getDeliveryOptions(parcelId),
    enabled: !!parcelId,
  });

  useEffect(() => {
    if (!data) return;
    setPreference((data.preference || 'DOOR') as Preference);
    setSafePlace(data.safePlaceInstructions || '');
    setNeighbourName(data.preferredNeighbourName || '');
    setNeighbourPhone(data.preferredNeighbourPhone || '');
    setConsent(!!data.neighbourConsentAt);
    setShopId(data.pickupShop?.id || '');
    setWindowStart(toLocalInput(data.deliveryWindowStart));
    setWindowEnd(toLocalInput(data.deliveryWindowEnd));
  }, [data]);

  const save = useMutation({
    mutationFn: () => {
      const payload: Record<string, any> = { preference };
      if (preference === 'SAFE_PLACE') payload.safePlaceInstructions = safePlace.trim();
      if (preference === 'NEIGHBOUR') {
        payload.preferredNeighbourName = neighbourName.trim();
        payload.preferredNeighbourPhone = neighbourPhone.trim();
        payload.neighbourConsent = consent;
      }
      if (preference === 'PICKUP_SHOP') payload.pickupShopId = shopId;
      payload.deliveryWindowStart = windowStart ? new Date(windowStart).toISOString() : '';
      payload.deliveryWindowEnd = windowEnd ? new Date(windowEnd).toISOString() : '';
      return parcelsApi.updateDeliveryOptions(parcelId, payload);
    },
    onSuccess: () => {
      toast({ title: 'Delivery options updated', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['delivery-options', parcelId] });
      onUpdated?.();
    },
    onError: (err: any) => {
      toast({
        title: 'Could not update delivery options',
        description: err?.response?.data?.message || err?.message || 'Please check the form and try again.',
        type: 'error',
      });
    },
  });

  if (isLoading) {
    return (
      <Card className={className}>
        <CardContent className="flex justify-center py-10"><Spinner /></CardContent>
      </Card>
    );
  }

  if (isError || !data) {
    return (
      <Card className={className}>
        <CardHeader>
          <h3 className="text-lg font-semibold text-foreground">Delivery options</h3>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-muted-foreground">Delivery options could not be loaded.</p>
            <Button variant="outline" size="sm" onClick={() => refetch()}>Retry</Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const canChange = !!data.canChange;
  const selectedShop = (data.pickupShops || []).find((shop: any) => shop.id === shopId)
    || (data.pickupShop?.id === shopId ? data.pickupShop : null);
  const isBusy = save.isPending;
  const needsSafePlace = preference === 'SAFE_PLACE' && safePlace.trim().length < 5;
  const needsNeighbour = preference === 'NEIGHBOUR'
    && (!neighbourName.trim() || !neighbourPhone.trim() || !consent);
  const needsShop = preference === 'PICKUP_SHOP' && !shopId;
  const invalid = needsSafePlace || needsNeighbour || needsShop;

  return (
    <Card className={className}>
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-foreground">Delivery options</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {description || 'Choose how the rider should hand over this parcel.'}
          </p>
        </div>
        <Badge variant={data.preference === 'PICKUP_SHOP' ? 'blue' : 'gray'}>
          {PREFERENCE_LABELS[(data.preference || 'DOOR') as Preference]}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-5">
        {data.pickupShop?.name && (
          <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-3 text-sm">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <div>
              <p className="font-medium text-foreground">{data.pickupShop.name}</p>
              <p className="text-xs text-muted-foreground">
                {data.pickupShop.code ? `Code ${data.pickupShop.code} · ` : ''}
                {data.pickupShop.status ? data.pickupShop.status.replace(/_/g, ' ').toLowerCase() : 'assigned'}
              </p>
            </div>
          </div>
        )}

        {!canChange ? (
          <div className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm text-warning">
            {data.reason || 'Delivery options can no longer be changed for this parcel.'}
          </div>
        ) : (
          <>
            {data.cutoff?.afterCutoff && (
              <div className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm text-warning">
                It is past today's cut-off. Changes made now take effect from{' '}
                {new Date(data.cutoff.effectiveFrom).toLocaleDateString()}.
              </div>
            )}

            <Select
              label="Hand-over preference"
              value={preference}
              onChange={(e) => setPreference(e.target.value as Preference)}
              options={PREFERENCE_OPTIONS}
            />

            {preference === 'SAFE_PLACE' && (
              <>
                <Textarea
                  label="Where should the rider leave it?"
                  value={safePlace}
                  onChange={(e) => setSafePlace(e.target.value)}
                  rows={2}
                  placeholder="e.g. Inside the gate, with the security guard"
                />
                <p className="text-xs text-muted-foreground">
                  Minimum 5 characters. Be specific so the rider can find the spot.
                </p>
              </>
            )}

            {preference === 'NEIGHBOUR' && (
              <div className="space-y-3 rounded-lg border border-border p-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input
                    label="Neighbour's name"
                    value={neighbourName}
                    onChange={(e) => setNeighbourName(e.target.value)}
                  />
                  <Input
                    label="Neighbour's phone"
                    value={neighbourPhone}
                    onChange={(e) => setNeighbourPhone(e.target.value)}
                    placeholder="01XXXXXXXXX"
                  />
                </div>
                <label className="flex items-start gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                    className="mt-0.5 rounded border-border text-primary focus:ring-primary"
                  />
                  <span>
                    The neighbour agreed to receive this parcel and to share their name and phone
                    with the courier.
                  </span>
                </label>
              </div>
            )}

            {preference === 'PICKUP_SHOP' && (
              <div className="space-y-3">
                <Select
                  label="Pickup shop"
                  value={shopId}
                  onChange={(e) => setShopId(e.target.value)}
                  options={[
                    { value: '', label: data.pickupShops?.length ? 'Select a pickup shop' : 'No pickup shops in this district' },
                    ...(data.pickupShops || []).map((shop: any) => ({
                      value: shop.id,
                      label: `${shop.name} — ${shop.address || shop.city || shop.district}${shop.availableSlots != null ? ` (${shop.availableSlots} spaces)` : ''}`,
                    })),
                  ]}
                />
                {selectedShop && (
                  <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-3 text-sm">
                    <PackageCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <div>
                      <p className="font-medium text-foreground">{selectedShop.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {[selectedShop.address, selectedShop.city, selectedShop.district].filter(Boolean).join(', ')}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Bring the tracking number and a photo ID when collecting.
                        {data.pickupShop?.id === selectedShop.id ? ' This shop is already assigned.' : ''}
                      </p>
                    </div>
                  </div>
                )}
                {Number(data.codAmount || 0) > 0 && (
                  <p className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 p-3 text-xs text-warning">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    This is a cash-on-delivery parcel. The shop will collect ৳{data.codAmount} before hand-over.
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label="Preferred window starts (optional)"
                type="datetime-local"
                value={windowStart}
                onChange={(e) => setWindowStart(e.target.value)}
              />
              <Input
                label="Preferred window ends (optional)"
                type="datetime-local"
                value={windowEnd}
                onChange={(e) => setWindowEnd(e.target.value)}
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                {data.redirectCount > 0
                  ? `Redirected ${data.redirectCount} time${data.redirectCount === 1 ? '' : 's'} before.`
                  : 'No redirects yet.'}
              </p>
              <Button
                onClick={() => save.mutate()}
                loading={isBusy}
                isDisabled={isBusy || invalid}
                icon={<Save className="h-4 w-4" />}
              >
                Save delivery options
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
