import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { pickupShopsApi } from '@crosscart/api-client';
import {
  Badge, Button, Card, CardContent, CardHeader, Input, PageHeader, Spinner, Textarea, toast,
} from '@crosscart/ui';
import { format } from 'date-fns';
import { CheckCircle2, Copy, PackageCheck, ScanLine } from 'lucide-react';

function fmt(value?: string | null) {
  if (!value) return '—';
  try {
    return format(new Date(value), 'dd MMM yyyy, hh:mm a');
  } catch {
    return '—';
  }
}

export default function Intake() {
  const queryClient = useQueryClient();
  const [trackingNumber, setTrackingNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [result, setResult] = useState<any>(null);

  const recent = useQuery({
    queryKey: ['pickup-shop', 'scans', 'INTAKE'],
    queryFn: () => pickupShopsApi.scans({ action: 'INTAKE', limit: 8 }),
  });

  const intake = useMutation({
    mutationFn: (data: { trackingNumber: string; notes?: string }) => pickupShopsApi.intake(data),
    onSuccess: (data: any) => {
      setResult(data);
      setTrackingNumber('');
      setNotes('');
      queryClient.invalidateQueries({ queryKey: ['pickup-shop'] });
      toast.success('Parcel received', `${data?.parcel?.trackingNumber || 'Parcel'} is now in shop stock.`);
    },
    onError: (err: any) => {
      toast.error('Could not receive parcel', err?.response?.data?.message || 'Please check the tracking number and try again.');
    },
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = trackingNumber.trim();
    if (!value) {
      toast.error('Enter a tracking number');
      return;
    }
    intake.mutate({ trackingNumber: value, notes: notes.trim() || undefined });
  };

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success('Pickup code copied');
    } catch {
      toast.error('Could not copy the code');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Receive Parcel"
        subtitle="Scan or type the tracking number of a parcel dropped at your counter."
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <div>
              <h2 className="text-lg font-semibold text-foreground">Counter intake</h2>
              <p className="text-sm text-muted-foreground">
                The parcel must be routed to your shop or redirected by the recipient. A 6-digit collection code is
                generated for the recipient.
              </p>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="space-y-4">
              <Input
                label="Tracking number"
                placeholder="e.g. CCG-DHK-000123"
                value={trackingNumber}
                onChange={(e) => setTrackingNumber(e.target.value)}
                autoFocus
                required
              />
              <Textarea
                label="Notes (optional)"
                placeholder="Damaged box, rider name, remarks..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
              />
              <div className="flex flex-wrap gap-3">
                <Button type="submit" loading={intake.isPending} icon={<ScanLine className="h-4 w-4" />}>
                  Receive parcel
                </Button>
                {result && (
                  <Button type="button" variant="outline" onClick={() => setResult(null)}>
                    Clear result
                  </Button>
                )}
              </div>
            </form>

            {result && (
              <div className="mt-6 rounded-xl border border-success/30 bg-success/5 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 h-6 w-6 text-success" />
                    <div>
                      <p className="font-semibold text-foreground">Parcel received</p>
                      <p className="text-sm text-muted-foreground">
                        {result.parcel?.trackingNumber} · {result.parcel?.recipientName} · {result.parcel?.recipientPhone}
                      </p>
                    </div>
                  </div>
                  <Badge variant="green">IN STOCK</Badge>
                </div>
                <div className="mt-4 rounded-lg bg-card border border-border p-4">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Recipient pickup code
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-3">
                    <p className="text-3xl font-bold tracking-[0.3em] text-primary">{result.pickupCode}</p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      icon={<Copy className="h-4 w-4" />}
                      onClick={() => copyCode(result.pickupCode)}
                    >
                      Copy
                    </Button>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Share this code with the recipient. They can also collect with a valid photo ID.
                  </p>
                </div>
                {result.parcel?.codAmount > 0 && (
                  <p className="mt-3 text-sm text-foreground">
                    COD due at collection: <strong>৳{result.parcel.codAmount}</strong>
                  </p>
                )}
                <Link to="/stock" className="mt-3 inline-block text-sm font-medium text-primary hover:underline">
                  View parcels in stock
                </Link>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-foreground">Recent intake</h2>
            <Link to="/scans" className="text-sm font-medium text-primary hover:underline">All scans</Link>
          </CardHeader>
          <CardContent padding={false}>
            {recent.isLoading ? (
              <div className="flex justify-center py-8"><Spinner /></div>
            ) : !recent.data?.data?.length ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No parcels received yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {recent.data.data.map((scan: any) => (
                  <li key={scan.id || scan._id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs font-medium text-foreground">{scan.trackingNumber}</p>
                      <p className="text-xs text-muted-foreground">{fmt(scan.scannedAt)}</p>
                    </div>
                    <Badge variant="blue">Received</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent>
          <div className="flex items-start gap-3 text-sm text-muted-foreground">
            <PackageCheck className="mt-0.5 h-5 w-5 text-primary" />
            <p>
              Only parcels assigned to <strong className="text-foreground">your shop</strong> can be received here.
              If a parcel is routed elsewhere, ask the recipient to redirect it from their tracking page or contact
              support.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
