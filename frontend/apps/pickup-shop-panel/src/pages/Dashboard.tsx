import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { pickupShopsApi } from '@crosscart/api-client';
import { useAuth } from '@crosscart/auth';
import {
  Badge, Button, Card, CardContent, CardHeader, PageHeader, Spinner, StatCard, toast,
} from '@crosscart/ui';
import { format } from 'date-fns';
import {
  Boxes, Clock, MapPin, PackageCheck, Phone, RefreshCw, ScanLine, TrendingUp, Truck,
} from 'lucide-react';

const scanBadge: Record<string, { label: string; variant: 'blue' | 'green' | 'amber' }> = {
  INTAKE: { label: 'Received', variant: 'blue' },
  COLLECTION: { label: 'Collected', variant: 'green' },
  RETURN: { label: 'Returned', variant: 'amber' },
  STOCK_COUNT: { label: 'Stock count', variant: 'amber' },
};

function fmt(value?: string | null, pattern = 'dd MMM yyyy, hh:mm a') {
  if (!value) return '—';
  try {
    return format(new Date(value), pattern);
  } catch {
    return '—';
  }
}

export default function Dashboard() {
  const user = useAuth((s) => s.user);
  const shopLinked = !!user?.pickupShopId;

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['pickup-shop', 'me'],
    queryFn: () => pickupShopsApi.me(),
    enabled: shopLinked,
    refetchInterval: 60_000,
  });

  if (!shopLinked) {
    return (
      <div className="space-y-6">
        <PageHeader title="Pickup Shop Dashboard" subtitle="Your account is not linked to a pickup shop yet." />
        <Card>
          <CardContent>
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <MapPin className="h-10 w-10 text-muted-foreground" />
              <p className="text-sm font-medium text-foreground">No pickup shop assigned</p>
              <p className="text-xs text-muted-foreground max-w-md">
                Ask an administrator to link your account to a pickup shop. Once linked, your stock and scans
                will appear here.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    );
  }

  if (isError || !data?.shop) {
    return (
      <div className="space-y-6">
        <PageHeader title="Pickup Shop Dashboard" subtitle="Live counter overview" />
        <Card>
          <CardContent>
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <p className="text-sm font-medium text-foreground">Shop details could not be loaded</p>
              <p className="text-xs text-muted-foreground">The pickup shop service did not respond. Please retry.</p>
              <Button variant="outline" size="sm" icon={<RefreshCw className="h-4 w-4" />} onClick={() => refetch()}>
                Retry
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const shop = data.shop;
  const stockCount = Number(shop.stockCount || 0);
  const capacity = Number(shop.capacity || 0);
  const available = Math.max(0, capacity - stockCount);
  const recentScans = data.recentScans || [];

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success('Copied to clipboard');
    } catch {
      toast.error('Could not copy');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={shop.name}
        subtitle={`${shop.code} · ${shop.address}, ${shop.district}`}
        actions={(
          <Button
            variant="outline"
            size="sm"
            icon={<RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />}
            onClick={() => refetch()}
          >
            Refresh
          </Button>
        )}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Parcels in stock" value={stockCount} icon={<Boxes className="h-5 w-5" />} />
        <StatCard label="Received today" value={Number(shop.intakeToday || 0)} icon={<ScanLine className="h-5 w-5" />} />
        <StatCard label="Collected today" value={Number(shop.collectionToday || 0)} icon={<PackageCheck className="h-5 w-5" />} />
        <StatCard label="Free slots" value={`${available} / ${capacity}`} icon={<TrendingUp className="h-5 w-5" />} />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <div>
              <h2 className="text-lg font-semibold text-foreground">Quick actions</h2>
              <p className="text-sm text-muted-foreground">Scan parcels at the counter.</p>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Link
                to="/intake"
                className="flex items-center gap-4 rounded-xl border border-border p-4 transition-colors hover:border-primary hover:bg-primary/5"
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <ScanLine className="h-6 w-6" />
                </div>
                <div>
                  <p className="font-semibold text-foreground">Receive parcel</p>
                  <p className="text-xs text-muted-foreground">Scan a parcel into shop stock and issue a pickup code.</p>
                </div>
              </Link>
              <Link
                to="/collect"
                className="flex items-center gap-4 rounded-xl border border-border p-4 transition-colors hover:border-primary hover:bg-primary/5"
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <PackageCheck className="h-6 w-6" />
                </div>
                <div>
                  <p className="font-semibold text-foreground">Hand over parcel</p>
                  <p className="text-xs text-muted-foreground">Verify the pickup code or ID and collect any COD cash.</p>
                </div>
              </Link>
              <Link
                to="/stock"
                className="flex items-center gap-4 rounded-xl border border-border p-4 transition-colors hover:border-primary hover:bg-primary/5"
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <Boxes className="h-6 w-6" />
                </div>
                <div>
                  <p className="font-semibold text-foreground">Parcels in stock</p>
                  <p className="text-xs text-muted-foreground">Search stock, check ageing and open a hand-over.</p>
                </div>
              </Link>
              <Link
                to="/collections"
                className="flex items-center gap-4 rounded-xl border border-border p-4 transition-colors hover:border-primary hover:bg-primary/5"
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <Truck className="h-6 w-6" />
                </div>
                <div>
                  <p className="font-semibold text-foreground">Collections</p>
                  <p className="text-xs text-muted-foreground">Review parcels already handed to recipients.</p>
                </div>
              </Link>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-foreground">Shop details</h2>
            <Badge variant={shop.status === 'ACTIVE' ? 'green' : shop.status === 'PAUSED' ? 'amber' : 'gray'}>
              {shop.status}
            </Badge>
          </CardHeader>
          <CardContent>
            <div className="space-y-3 text-sm">
              <div className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 text-muted-foreground" />
                <span className="text-foreground">{shop.address}, {shop.city}, {shop.district}</span>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="h-4 w-4 text-muted-foreground" />
                <span className="text-foreground">{shop.contactName} · {shop.contactPhone}</span>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-muted-foreground" />
                <span className="text-foreground">{shop.openingHours || 'Opening hours not set'}</span>
              </div>
              <div className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                Hold parcels up to <strong className="text-foreground">{shop.maxHoldDays} days</strong>. COD cash
                is recorded against each hand-over.
              </div>
              {shop.status !== 'ACTIVE' && (
                <p className="text-xs text-warning">
                  This shop is {shop.status.toLowerCase()} and cannot receive new parcels until an administrator
                  reactivates it.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div>
            <h2 className="text-lg font-semibold text-foreground">Recent scans</h2>
            <p className="text-sm text-muted-foreground">Latest intake and hand-over activity.</p>
          </div>
          <Link to="/scans" className="text-sm font-medium text-primary hover:underline">View all</Link>
        </CardHeader>
        <CardContent padding={false}>
          {recentScans.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No scans yet. Receive a parcel to get started.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="px-2 py-3 font-semibold">Action</th>
                    <th className="px-2 py-3 font-semibold">Tracking</th>
                    <th className="px-2 py-3 font-semibold">COD</th>
                    <th className="px-2 py-3 font-semibold">Scanned</th>
                  </tr>
                </thead>
                <tbody>
                  {recentScans.slice(0, 8).map((scan: any) => {
                    const meta = scanBadge[scan.action] || { label: scan.action, variant: 'amber' as const };
                    return (
                      <tr key={scan.id || scan._id} className="border-b border-border/60 last:border-0">
                        <td className="px-2 py-3"><Badge variant={meta.variant}>{meta.label}</Badge></td>
                        <td className="px-2 py-3 font-mono text-xs text-foreground">{scan.trackingNumber}</td>
                        <td className="px-2 py-3 text-foreground">{Number(scan.codAmount || 0) > 0 ? `৳${scan.codAmount}` : '—'}</td>
                        <td className="px-2 py-3 text-xs text-muted-foreground">{fmt(scan.scannedAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
