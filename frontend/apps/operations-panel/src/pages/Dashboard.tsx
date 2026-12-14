import React from 'react';
import { useDashboardKpi } from '@crosscart/hooks';
import { StatCard, Card, CardHeader, CardContent, PageHeader, Spinner, Button } from '@crosscart/ui';
import { Package, Truck, MapPin, RotateCcw, TrendingUp, RefreshCw } from 'lucide-react';
import { format } from 'date-fns';

export default function Dashboard() {
  const { data: kpi, isLoading, isError, refetch, isFetching } = useDashboardKpi();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    );
  }

  if (isError || !kpi) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Operations Dashboard"
          subtitle={`Today's overview for ${format(new Date(), 'MMMM d, yyyy')}`}
        />
        <Card>
          <CardContent>
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <p className="text-sm font-medium text-foreground">Dashboard data could not be loaded</p>
              <p className="text-xs text-muted-foreground">
                The reporting service did not respond. Your saved work is unaffected.
              </p>
              <Button variant="outline" size="sm" icon={<RefreshCw className="h-4 w-4" />} loading={isFetching} onClick={() => refetch()}>
                Retry
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const overview = kpi?.overview ?? {};
  const parcelTrend = kpi?.trends?.parcels;

  const snapshot = [
    { label: 'Pickups Today', value: overview.pickupsToday ?? 0 },
    { label: 'At Hubs', value: overview.atHubs ?? 0 },
    { label: 'In Transit', value: overview.inTransit ?? 0 },
    { label: 'Returns', value: overview.returnedCount ?? 0 },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operations Dashboard"
        subtitle={`Today's overview for ${format(new Date(), 'MMMM d, yyyy')}`}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Parcels Processed Today" value={overview.todayParcels ?? 0} icon={<Package className="h-5 w-5" />} trend={parcelTrend != null ? (parcelTrend >= 0 ? 'up' : 'down') : undefined} trendValue={parcelTrend != null ? `${parcelTrend >= 0 ? '+' : ''}${parcelTrend}% WoW` : undefined} />
        <StatCard label="Pickups Scheduled" value={overview.pickupsToday ?? 0} icon={<Truck className="h-5 w-5" />} />
        <StatCard label="Deliveries Completed" value={overview.deliveredToday ?? 0} icon={<MapPin className="h-5 w-5" />} />
        <StatCard label="Return Rate" value={`${overview.returnRate ?? 0}%`} icon={<RotateCcw className="h-5 w-5" />} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <h3 className="text-lg font-semibold text-foreground">Operational Snapshot</h3>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {snapshot.map((item) => (
                <div key={item.label} className="flex items-center justify-between p-4 rounded-lg border border-border">
                  <div>
                    <p className="text-sm text-muted-foreground">{item.label}</p>
                    <p className="text-2xl font-bold text-foreground mt-1">{item.value}</p>
                  </div>
                  <div className="w-10 h-10 rounded-full flex items-center justify-center bg-muted text-muted-foreground">
                    <TrendingUp className="h-5 w-5" />
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h3 className="text-lg font-semibold text-foreground">Quick Stats</h3>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="flex justify-between items-center py-3 border-b border-border">
                <span className="text-sm text-muted-foreground">Active Riders</span>
                <span className="text-lg font-semibold text-foreground">{overview.activeRiders ?? 0}</span>
              </div>
              <div className="flex justify-between items-center py-3 border-b border-border">
                <span className="text-sm text-muted-foreground">In Transit</span>
                <span className="text-lg font-semibold text-foreground">{overview.inTransit ?? 0}</span>
              </div>
              <div className="flex justify-between items-center py-3 border-b border-border">
                <span className="text-sm text-muted-foreground">At Hubs</span>
                <span className="text-lg font-semibold text-foreground">{overview.atHubs ?? 0}</span>
              </div>
              <div className="flex justify-between items-center py-3">
                <span className="text-sm text-muted-foreground">Success Rate</span>
                <span className="text-lg font-semibold text-green-600">{overview.successRate ?? 0}%</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
