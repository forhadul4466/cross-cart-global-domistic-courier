import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useHubStats } from '@crosscart/hooks';
import { hubReportsApi } from '@crosscart/api-client';
import { Card, CardHeader, CardContent, PageHeader, StatCard, Spinner, Button, toast } from '@crosscart/ui';
import { BarChart, PieChart } from '@crosscart/ui';
import { Package, ScanLine, ArrowUpFromLine, ArrowDownToLine, Warehouse, Bike, Truck, Wallet, Download, Timer } from 'lucide-react';
import { format } from 'date-fns';
import { useActiveHubId } from '../hooks/useActiveHub';
import HubScopeRequired from '../components/HubScopeRequired';

const CHART_COLORS = ['#22c55e', '#3b82f6', '#f59e0b', '#8b5cf6', '#ef4444', '#6b7280'];

const STATUS_LABELS: Record<string, string> = {
  CREATED: 'Created',
  PICKUP_REQUESTED: 'Pickup Requested',
  PICKUP_ASSIGNED: 'Pickup Assigned',
  PICKED_UP: 'Picked Up',
  ARRIVED_HUB: 'At Hub',
  SORTED: 'Sorted',
  DISPATCHED: 'Dispatched',
  IN_TRANSIT: 'In Transit',
  ARRIVED_DESTINATION_HUB: 'At Destination',
  OUT_FOR_DELIVERY: 'Out for Delivery',
  DELIVERED: 'Delivered',
  FAILED_DELIVERY: 'Failed Delivery',
  RETURN_REQUESTED: 'Return Requested',
  RETURNED: 'Returned',
  CANCELLED: 'Cancelled',
};

const PERIODS = [
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'Last 7 days' },
  { value: 'month', label: 'Last 30 days' },
] as const;

export default function HubReports() {
  const hubId = useActiveHubId();
  const [period, setPeriod] = useState<'today' | 'week' | 'month'>('week');

  // Hub-scoped operational summary. Hub roles are scoped server-side;
  // admins without a hub attached will see a notice below.
  const { data: summary, isLoading, refetch } = useQuery({
    queryKey: ['hub-summary', hubId, period],
    queryFn: () => hubReportsApi.summary({ hubId: hubId || undefined, period }),
    enabled: !!hubId,
  });

  // Capacity utilization comes from the hub revolver stats endpoint.
  const { data: stats } = useHubStats(hubId || '');

  const handleDownload = async () => {
    try {
      await hubReportsApi.downloadManifestsXlsx(sourceScope());
      toast.success('Manifests report downloaded');
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Download failed');
    }
  };

  const sourceScope = () => ({ sourceHubId: hubId || undefined, destinationHubId: hubId || undefined });

  if (!hubId) return <HubScopeRequired />;

  const trendData = (summary?.trend ?? []).map((t: any) => ({
    name: t.date ? format(new Date(t.date), 'd MMM') : '',
    inbound: t.inbound,
    outbound: t.outbound,
    delivered: t.delivered,
  }));

  const statusData = Object.entries(summary?.parcels?.counts ?? {})
    .filter(([, count]) => Number(count) > 0)
    .map(([status, count], i) => ({
      name: STATUS_LABELS[status] || status,
      value: Number(count),
      color: CHART_COLORS[i % CHART_COLORS.length],
    }));

  const capacity = Number((stats as any)?.hub?.capacity) || 0;
  const utilization = capacity > 0 ? Math.min(100, Math.round(((summary?.parcels?.total ?? 0) / capacity) * 100)) : 0;
  const utilizationColor = utilization > 90 ? 'bg-red-500' : utilization > 70 ? 'bg-amber-500' : 'bg-green-500';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hub Reports"
        subtitle={
          summary?.hubName
            ? `${summary.hubName} — as of ${format(new Date(), 'MMMM d, yyyy')}`
            : `Performance report for ${format(new Date(), 'MMMM d, yyyy')}`
        }
        actions={
          <div className="flex items-center gap-2">
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value as any)}
              className="rounded-lg border border-border bg-card px-3 py-2 text-sm focus:border-primary focus:outline-none"
            >
              {PERIODS.map((p) => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
            </select>
            <Button
              variant="outline"
              icon={<Download className="h-4 w-4" />}
              onClick={handleDownload}
            >
              Download Manifests Excel
            </Button>
          </div>
        }
      />

      {isLoading ? (
        <div className="flex items-center justify-center py-24">
          <Spinner size="lg" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Parcels On Hand" value={summary?.parcels?.total ?? 0} icon={<Package className="h-5 w-5" />} />
            <StatCard label="Today Arrivals" value={summary?.parcels?.arrivalsToday ?? 0} icon={<ArrowDownToLine className="h-5 w-5" />} />
            <StatCard label="Today Outbound" value={summary?.parcels?.outboundToday ?? 0} icon={<ArrowUpFromLine className="h-5 w-5" />} />
            <StatCard label="Deliveries Completed" value={summary?.deliveries?.delivered ?? 0} icon={<Bike className="h-5 w-5" />} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Deliveries Pending" value={summary?.deliveries?.pending ?? 0} icon={<Timer className="h-5 w-5" />} />
            <StatCard label="Deliveries Failed" value={summary?.deliveries?.failed ?? 0} icon={<ScanLine className="h-5 w-5" />} />
            <StatCard label="Pickup Requests" value={summary?.pickups?.total ?? 0} icon={<Package className="h-5 w-5" />} />
            <StatCard
              label="Manifests Pending"
              value={summary?.manifests?.pending ?? 0}
              icon={<Truck className="h-5 w-5" />}
            />
          </div>

          {/* COD money card */}
          <Card>
            <CardHeader>
              <h3 className="text-lg font-semibold text-foreground">COD (Cash on Delivery)</h3>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="rounded-lg border border-amber-100 bg-amber-50 p-4">
                  <div className="flex items-center gap-2 mb-1">
                    <Wallet className="h-4 w-4 text-amber-600" />
                    <span className="text-sm font-medium text-amber-700">COD Due (on hand)</span>
                  </div>
                  <p className="text-2xl font-bold text-amber-700">৳{(summary?.cod?.due ?? 0).toLocaleString()}</p>
                  <p className="text-xs text-amber-600 mt-1">Unsettled COD held at this hub</p>
                </div>
                <div className="rounded-lg border border-green-100 bg-green-50 p-4">
                  <div className="flex items-center gap-2 mb-1">
                    <Wallet className="h-4 w-4 text-green-600" />
                    <span className="text-sm font-medium text-green-700">COD Collected</span>
                  </div>
                  <p className="text-2xl font-bold text-green-700">৳{(summary?.cod?.collected ?? 0).toLocaleString()}</p>
                  <p className="text-xs text-green-600 mt-1">Collected by riders in period</p>
                </div>
                <div className="rounded-lg border border-border bg-muted p-4">
                  <div className="flex items-center gap-2 mb-1">
                    <Wallet className="h-4 w-4 text-primary" />
                    <span className="text-sm font-medium text-primary">Deposited at Hub</span>
                  </div>
                  <p className="text-2xl font-bold text-primary">৳{(summary?.cod?.deposited ?? 0).toLocaleString()}</p>
                  <p className="text-xs text-primary mt-1">Rider deposits in period</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <h3 className="text-lg font-semibold text-foreground">Capacity Utilization</h3>
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-3 mb-2">
                <Warehouse className="h-4 w-4 text-muted-foreground" />
                <p className="text-sm text-foreground">
                  {summary?.parcels?.total ?? 0} of {capacity || '∞'} parcels{capacity > 0 ? ` (${utilization}%)` : ''}
                </p>
              </div>
              {capacity > 0 && (
                <div className="w-full h-3 bg-muted rounded-full overflow-hidden">
                  <div className={`h-full rounded-full transition-all ${utilizationColor}`} style={{ width: `${utilization}%` }} />
                </div>
              )}
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <h3 className="text-lg font-semibold text-foreground">14-Day Flow (Scans & Deliveries)</h3>
              </CardHeader>
              <CardContent>
                <BarChart
                  data={trendData}
                  bars={[
                    { dataKey: 'inbound', color: '#8b5cf6', name: 'Inbound' },
                    { dataKey: 'outbound', color: '#3b82f6', name: 'Outbound' },
                    { dataKey: 'delivered', color: '#22c55e', name: 'Delivered' },
                  ]}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <h3 className="text-lg font-semibold text-foreground">Parcel Status Distribution (On Hand)</h3>
              </CardHeader>
              <CardContent>
                {statusData.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-8 text-center">No parcels at this hub</p>
                ) : (
                  <PieChart data={statusData} />
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between w-full">
                <h3 className="text-lg font-semibold text-foreground">Transfer Manifests</h3>
                <Button variant="ghost" size="sm" onClick={() => refetch()}>Reload</Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                {[
                  { label: 'Total', value: summary?.manifests?.total, color: 'text-foreground' },
                  { label: 'Waiting Dispatch', value: summary?.manifests?.pending, color: 'text-amber-600' },
                  { label: 'Dispatched', value: summary?.manifests?.dispatched, color: 'text-primary' },
                  { label: 'Received', value: summary?.manifests?.received, color: 'text-purple-600' },
                  { label: 'Verified', value: summary?.manifests?.verified, color: 'text-green-600' },
                ].map((m) => (
                  <div key={m.label} className="rounded-lg border border-border bg-muted/50 p-4 text-center">
                    <p className="text-sm text-muted-foreground">{m.label}</p>
                    <p className={`text-2xl font-bold ${m.color}`}>{m.value ?? 0}</p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
