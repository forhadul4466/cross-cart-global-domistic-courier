import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { opsApi } from '@crosscart/api-client';
import {
  PageHeader, Card, CardHeader, CardContent, Badge, Button, StatCard, Spinner,
} from '@crosscart/ui';
import { format } from 'date-fns';
import {
  AlertTriangle, Banknote, Clock, Package, RotateCcw, Truck, Wallet,
} from 'lucide-react';

const money = (value: unknown) => `৳${Number(value ?? 0).toLocaleString('en-BD')}`;
const when = (value: unknown) => (value ? format(new Date(String(value)), 'MMM d, HH:mm') : '—');

const severityVariant = (value?: string) => {
  if (value === 'CRITICAL' || value === 'HIGH') return 'red';
  if (value === 'MEDIUM') return 'amber';
  return 'blue';
};

export default function OpsToday() {
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['ops', 'today'],
    queryFn: () => opsApi.today(),
    refetchInterval: 60_000,
  });

  if (isLoading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="space-y-6">
        <PageHeader title="Ops Snapshot" subtitle="Live operational state for today" />
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <AlertTriangle className="h-8 w-8 text-amber-500" />
            <p className="text-sm font-medium text-foreground">Could not load the operations snapshot</p>
            <Button variant="outline" size="sm" isLoading={isFetching} onClick={() => refetch()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const metrics = data.metrics ?? {};
  const lists = data.lists ?? {};
  const overdue: any[] = lists.overdueParcels ?? [];
  const exceptions: any[] = lists.recentExceptions ?? [];
  const failed: any[] = lists.failedDeliveries ?? [];
  const settlements: any[] = lists.pendingSettlements ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ops Snapshot"
        subtitle={`Live operational state for ${data.date || format(new Date(), 'MMMM d, yyyy')} · auto-refreshes every minute`}
        actions={
          <Button variant="outline" size="sm" isLoading={isFetching} onClick={() => refetch()}>
            Refresh
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Bookings today" value={Number(metrics.bookingsToday ?? 0).toLocaleString()} icon={<Package className="h-5 w-5" />} />
        <StatCard label="Picked up" value={Number(metrics.pickedUpToday ?? 0).toLocaleString()} icon={<Truck className="h-5 w-5" />} />
        <StatCard label="Delivered" value={Number(metrics.deliveredToday ?? 0).toLocaleString()} icon={<Package className="h-5 w-5" />} />
        <StatCard label="Failed" value={Number(metrics.failedToday ?? 0).toLocaleString()} icon={<AlertTriangle className="h-5 w-5" />} />
        <StatCard label="Out for delivery" value={Number(metrics.outForDelivery ?? 0).toLocaleString()} icon={<Truck className="h-5 w-5" />} />
        <StatCard label="Pending pickups" value={Number(metrics.pendingPickups ?? 0).toLocaleString()} icon={<Clock className="h-5 w-5" />} />
        <StatCard label="SLA breached" value={Number(metrics.slaBreached ?? 0).toLocaleString()} icon={<AlertTriangle className="h-5 w-5 text-destructive" />} />
        <StatCard label="Open exceptions" value={Number(metrics.exceptionsOpen ?? 0).toLocaleString()} icon={<AlertTriangle className="h-5 w-5 text-amber-500" />} />
        <StatCard label="RTO open" value={Number(metrics.rtoOpen ?? 0).toLocaleString()} icon={<RotateCcw className="h-5 w-5" />} />
        <StatCard label="COD collected today" value={money(metrics.codCollectedToday)} icon={<Banknote className="h-5 w-5" />} />
        <StatCard label="COD pending deposit" value={money(metrics.codPendingDeposit)} icon={<Wallet className="h-5 w-5" />} />
        <StatCard
          label="Pending settlements"
          value={`${Number(metrics.pendingSettlements ?? 0).toLocaleString()} · ${money(metrics.pendingSettlementAmount)}`}
          icon={<Banknote className="h-5 w-5" />}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <h3 className="text-sm font-semibold text-foreground">Overdue parcels (SLA)</h3>
          </CardHeader>
          <CardContent>
            {overdue.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No overdue parcels.</p>
            ) : (
              <div className="divide-y divide-border">
                {overdue.map((row) => (
                  <div key={row.id} className="flex items-start justify-between gap-3 py-3">
                    <div>
                      <p className="font-mono text-xs font-semibold text-primary">{row.trackingNumber || '—'}</p>
                      <p className="text-xs text-muted-foreground">{row.recipientName || 'Recipient'} · {row.status}</p>
                    </div>
                    <div className="text-right text-xs text-muted-foreground">
                      <p>Pickup: {when(row.pickupDueAt)}</p>
                      <p>Delivery: {when(row.deliveryDueAt)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h3 className="text-sm font-semibold text-foreground">Recent exceptions</h3>
          </CardHeader>
          <CardContent>
            {exceptions.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No open exceptions.</p>
            ) : (
              <div className="divide-y divide-border">
                {exceptions.map((row) => (
                  <div key={row.id} className="flex items-start justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm text-foreground">{String(row.type || 'OTHER').replace(/_/g, ' ')}</p>
                      <p className="truncate text-xs text-muted-foreground">{row.description || row.trackingNumber || '—'}</p>
                    </div>
                    <Badge variant={severityVariant(row.severity) as any}>{row.severity || 'MEDIUM'}</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h3 className="text-sm font-semibold text-foreground">Failed deliveries</h3>
          </CardHeader>
          <CardContent>
            {failed.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No failed deliveries.</p>
            ) : (
              <div className="divide-y divide-border">
                {failed.map((row) => (
                  <div key={row.id} className="flex items-start justify-between gap-3 py-3">
                    <div>
                      <p className="font-mono text-xs font-semibold text-foreground">{row.trackingNumber || '—'}</p>
                      <p className="text-xs text-muted-foreground">{row.recipientName || 'Recipient'} · {row.riderName || 'No rider'}</p>
                    </div>
                    <div className="text-right text-xs text-muted-foreground">
                      <p>{String(row.reason || 'UNSPECIFIED').replace(/_/g, ' ')}</p>
                      <p>{row.attempts ?? 0} attempt(s) · {when(row.at)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h3 className="text-sm font-semibold text-foreground">Pending settlements</h3>
          </CardHeader>
          <CardContent>
            {settlements.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No pending settlements.</p>
            ) : (
              <div className="divide-y divide-border">
                {settlements.map((row) => (
                  <div key={row.id} className="flex items-start justify-between gap-3 py-3">
                    <div>
                      <p className="font-mono text-xs font-semibold text-foreground">{row.settlementNumber || '—'}</p>
                      <p className="text-xs text-muted-foreground">{row.merchantName || 'Merchant'}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-medium text-foreground">{money(row.netAmount)}</p>
                      <p className="text-xs text-muted-foreground">{row.status}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
