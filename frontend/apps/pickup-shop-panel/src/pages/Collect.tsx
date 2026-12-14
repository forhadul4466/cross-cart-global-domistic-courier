import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { pickupShopsApi } from '@crosscart/api-client';
import {
  Badge, Button, Card, CardContent, CardHeader, Input, PageHeader, Select, toast,
} from '@crosscart/ui';
import { format } from 'date-fns';
import { CheckCircle2, PackageCheck, Search, ShieldCheck } from 'lucide-react';

const ID_TYPES = [
  { value: 'NID', label: 'National ID (NID)' },
  { value: 'PASSPORT', label: 'Passport' },
  { value: 'DRIVING_LICENCE', label: 'Driving licence' },
  { value: 'OTHER', label: 'Other photo ID' },
];

function fmt(value?: string | null) {
  if (!value) return '—';
  try {
    return format(new Date(value), 'dd MMM yyyy');
  } catch {
    return '—';
  }
}

export default function Collect() {
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const [trackingNumber, setTrackingNumber] = useState(searchParams.get('tracking') || '');
  const [pickupCode, setPickupCode] = useState('');
  const [idType, setIdType] = useState('NID');
  const [idNumber, setIdNumber] = useState('');
  const [codCollected, setCodCollected] = useState(false);
  const [result, setResult] = useState<any>(null);

  const lookup = useQuery({
    queryKey: ['pickup-shop', 'stock-lookup', trackingNumber.trim()],
    queryFn: () => pickupShopsApi.stock({ search: trackingNumber.trim(), limit: 5 }),
    enabled: trackingNumber.trim().length >= 4,
  });

  const parcel = useMemo(() => {
    const items = lookup.data?.data || [];
    const needle = trackingNumber.trim().toLowerCase();
    return items.find((row: any) => String(row.trackingNumber || '').toLowerCase() === needle) || null;
  }, [lookup.data, trackingNumber]);

  const codDue = parcel && parcel.paymentMethod === 'COD' && parcel.paymentStatus !== 'PAID'
    ? Number(parcel.codAmount || 0)
    : 0;

  useEffect(() => {
    setCodCollected(false);
  }, [parcel?.id]);

  const collect = useMutation({
    mutationFn: (data: Record<string, any>) => pickupShopsApi.collect(data),
    onSuccess: (data: any) => {
      setResult(data);
      setTrackingNumber('');
      setPickupCode('');
      setIdNumber('');
      setCodCollected(false);
      queryClient.invalidateQueries({ queryKey: ['pickup-shop'] });
      toast.success('Parcel handed over', `${data?.parcel?.trackingNumber || 'Parcel'} marked as delivered.`);
    },
    onError: (err: any) => {
      toast.error('Could not hand over parcel', err?.response?.data?.message || 'Check the tracking number and pickup code.');
    },
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const tracking = trackingNumber.trim();
    if (!tracking) {
      toast.error('Enter the tracking number');
      return;
    }
    if (!pickupCode.trim() && !idNumber.trim()) {
      toast.error('Enter the pickup code or a photo ID number');
      return;
    }
    if (codDue > 0 && !codCollected) {
      toast.error('Confirm the COD cash has been collected');
      return;
    }
    collect.mutate({
      trackingNumber: tracking,
      pickupCode: pickupCode.trim() || undefined,
      idType: idNumber.trim() ? idType : undefined,
      idNumber: idNumber.trim() || undefined,
      codCollected: codDue > 0 ? codCollected : undefined,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hand Over Parcel"
        subtitle="Verify the recipient and collect any cash-on-delivery amount."
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <div>
              <h2 className="text-lg font-semibold text-foreground">Recipient hand-over</h2>
              <p className="text-sm text-muted-foreground">
                The parcel must be in your shop's stock. The hand-over is recorded immediately and the parcel is
                marked delivered.
              </p>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="space-y-4">
              <Input
                label="Tracking number"
                placeholder="Scan or type the tracking number"
                value={trackingNumber}
                onChange={(e) => setTrackingNumber(e.target.value)}
                autoFocus
                required
              />

              {trackingNumber.trim().length >= 4 && (
                <div className="rounded-xl border border-border bg-muted/40 p-4">
                  {lookup.isLoading ? (
                    <p className="text-sm text-muted-foreground">Looking up stock…</p>
                  ) : parcel ? (
                    <div className="space-y-2 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold text-foreground">{parcel.recipientName}</p>
                        <Badge variant="blue">IN STOCK</Badge>
                      </div>
                      <p className="text-muted-foreground">{parcel.recipientPhone} · {parcel.recipientAddress}</p>
                      <p className="text-xs text-muted-foreground">
                        Received {fmt(parcel.pickupShopIntakeAt)} · {parcel.recipientDistrict || parcel.recipientCity}
                      </p>
                      {codDue > 0 ? (
                        <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm font-medium text-warning">
                          COD due: ৳{codDue}. Collect the cash before handing over.
                        </p>
                      ) : (
                        <p className="text-xs text-success">No COD due for this parcel.</p>
                      )}
                    </div>
                  ) : lookup.data ? (
                    <p className="text-sm text-muted-foreground">
                      This tracking number is not in your shop's stock. Receive it first from the Receive Parcel page.
                    </p>
                  ) : null}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  label="Pickup code"
                  placeholder="6-digit code given to recipient"
                  value={pickupCode}
                  onChange={(e) => setPickupCode(e.target.value.replace(/\s/g, ''))}
                  maxLength={12}
                />
                <Select
                  label="Photo ID type"
                  value={idType}
                  onChange={(e) => setIdType(e.target.value)}
                  options={ID_TYPES}
                />
              </div>

              <Input
                label="Photo ID number (used when pickup code is unavailable)"
                placeholder="Recipient's ID number"
                value={idNumber}
                onChange={(e) => setIdNumber(e.target.value)}
              />

              {codDue > 0 && (
                <label className="flex items-start gap-3 rounded-xl border border-border p-4 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 rounded border-border"
                    checked={codCollected}
                    onChange={(e) => setCodCollected(e.target.checked)}
                  />
                  <span className="text-foreground">
                    I have collected <strong>৳{codDue}</strong> cash from the recipient for this parcel.
                  </span>
                </label>
              )}

              <div className="flex flex-wrap gap-3">
                <Button
                  type="submit"
                  loading={collect.isPending}
                  disabled={!parcel}
                  icon={<PackageCheck className="h-4 w-4" />}
                >
                  Complete hand-over
                </Button>
                {result && (
                  <Button type="button" variant="outline" onClick={() => setResult(null)}>
                    Clear receipt
                  </Button>
                )}
              </div>
              {!parcel && trackingNumber.trim().length >= 4 && !lookup.isLoading && lookup.data && (
                <p className="text-xs text-muted-foreground">Only in-stock parcels from your shop can be handed over.</p>
              )}
            </form>

            {result && (
              <div className="mt-6 rounded-xl border border-success/30 bg-success/5 p-4">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-6 w-6 text-success" />
                  <div>
                    <p className="font-semibold text-foreground">Parcel delivered</p>
                    <p className="text-sm text-muted-foreground">
                      {result.parcel?.trackingNumber} handed to {result.parcel?.recipientName}.
                    </p>
                    {Number(result.codAmount || 0) > 0 && (
                      <p className="mt-1 text-sm font-medium text-foreground">
                        COD cash recorded: ৳{result.codAmount}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-foreground">Hand-over rules</h2>
          </CardHeader>
          <CardContent>
            <ul className="space-y-3 text-sm text-muted-foreground">
              <li className="flex gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 flex-shrink-0 text-primary" />
                Verify the 6-digit pickup code issued at intake, or a valid photo ID.
              </li>
              <li className="flex gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 flex-shrink-0 text-primary" />
                Collect the full COD amount in cash before releasing a COD parcel.
              </li>
              <li className="flex gap-2">
                <Search className="mt-0.5 h-4 w-4 flex-shrink-0 text-primary" />
                If the recipient has lost their code, record the ID type and number; only the last four digits are
                stored.
              </li>
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
