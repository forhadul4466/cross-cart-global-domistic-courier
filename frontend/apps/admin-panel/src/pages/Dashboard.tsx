import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useDashboardKpi, useRevenueReport } from '@crosscart/hooks';
import { reportingApi, parcelsApi } from '@crosscart/api-client';
import { StatCard, Card, CardHeader, CardContent, PageHeader, EmptyState, Spinner, Button, DataTable } from '@crosscart/ui';
import { AreaChart, PieChart } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';

const recentActivityHelper = createColumnHelper<any>();
const recentActivityColumns = [
  recentActivityHelper.accessor('action', { header: 'Action', cell: ({ getValue }) => <span className="text-foreground">{getValue()}</span> }),
  recentActivityHelper.accessor('entity', { header: 'Entity' }),
  recentActivityHelper.accessor('user', { header: 'User' }),
  recentActivityHelper.accessor('time', { header: 'Time', cell: ({ getValue }) => <span className="text-muted-foreground">{getValue()}</span> }),
  recentActivityHelper.accessor('status', {
    header: 'Status',
    cell: ({ getValue }) => (
      <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-foreground">{getValue()}</span>
    ),
  }),
];
import { Package, Users, Building2, Truck, TrendingUp, DollarSign, Activity } from 'lucide-react';
import { format } from 'date-fns';

const CHART_COLORS = ['#22c55e', '#3b82f6', '#f59e0b', '#8b5cf6', '#ef4444', '#6b7280'];

function ClickableStatCard({ label, value, icon, trend, trendValue, onClick }: {
  label: string; value: React.ReactNode; icon?: React.ReactNode; trend?: 'up' | 'down'; trendValue?: string; onClick?: () => void;
}) {
  const content = <StatCard label={label} value={value as any} icon={icon} trend={trend} trendValue={trendValue} className={onClick ? 'hover:shadow-md transition-shadow cursor-pointer' : undefined} />;
  if (!onClick) return content;
  return <button type="button" onClick={onClick} className="text-left w-full block">{content}</button>;
}

/** date-fns `format` throws on invalid dates — never let a bad row crash a render. */
function safeFormat(value: any, fmt: string): string {
  const d = new Date(value);
  if (!value || isNaN(d.getTime())) return '—';
  return format(d, fmt);
}

function count(value: any): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { data: kpi, isLoading: kpiLoading, isError: kpiError, refetch: refetchKpi } = useDashboardKpi();
  const { data: revenueData } = useRevenueReport({ period: 'daily' });
  const { data: deliveryStats } = useQuery({
    queryKey: ['delivery-stats', 'dashboard'],
    queryFn: () => parcelsApi.deliveryStats({ period: 'weekly' }),
  });
  const { data: parcelReport } = useQuery({
    queryKey: ['parcel-report', 'dashboard'],
    queryFn: () => reportingApi.parcelReport({ period: 'weekly' }),
  });
  const { data: activities } = useQuery({
    queryKey: ['activities', 'recent'],
    queryFn: () => reportingApi.list({ limit: 6, sort: '-createdAt' }),
  });

  if (kpiLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    );
  }

  if (kpiError && !kpi) {
    return (
      <div className="space-y-6">
        <PageHeader title="Dashboard" subtitle={`Overview for ${format(new Date(), 'MMMM d, yyyy')}`} />
        <EmptyState
          title="Failed to load dashboard"
          description="KPI data could not be loaded. Please try again."
          action={<Button variant="outline" onClick={() => refetchKpi()}>Retry</Button>}
        />
      </div>
    );
  }

  const overview = kpi?.overview ?? {};
  const weekly = (kpi?.weekly ?? []) as Array<{ date: string; parcels: number }>;
  const parcelTrend = (kpi?.trends?.parcels ?? null) as number | null;
  const revenueToday = count((revenueData as any)?.totalRevenue);

  const statusData = (deliveryStats?.distribution || deliveryStats?.statusBreakdown || []).map((item: any, i: number) => ({
    name: item.name || item.status || 'Unknown',
    value: count(item.value ?? item.count),
    color: CHART_COLORS[i % CHART_COLORS.length],
  }));

  const trendData = (weekly.length > 0
    ? weekly.filter((w) => w && !isNaN(new Date(w.date).getTime())).map((w) => ({
      name: safeFormat(w.date, 'EEE'),
      value: count(w.parcels),
    }))
    : (parcelReport?.trend || parcelReport?.weekly || parcelReport?.data || []).map((item: any) => ({
      name: item?.name || item?.day || item?.date || '',
      value: count(item?.value ?? item?.count ?? item?.parcels),
    })));

  const recentActivity = ((activities as any)?.data || activities || []).slice(0, 6).map((a: any) => ({
    id: a.id,
    action: a.action || a.event || 'Action',
    entity: a.target || a.entity || '—',
    user: (typeof a.actor === 'string' ? a.actor : a.actor?.fullName) || a.user || 'System',
    time: a.createdAt ? formatDistanceToNow(new Date(a.createdAt)) : '—',
    status: a.status || a.type || 'INFO',
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        subtitle={`Overview for ${format(new Date(), 'MMMM d, yyyy')}`}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <ClickableStatCard label="Total Parcels" value={(overview.totalParcels ?? 0).toLocaleString()} icon={<Package className="h-5 w-5" />} onClick={() => navigate('/parcels')} />
        <ClickableStatCard
          label="In Transit"
          value={(overview.inTransit ?? 0).toLocaleString()}
          icon={<TrendingUp className="h-5 w-5" />}
          trend={parcelTrend != null ? (parcelTrend >= 0 ? 'up' : 'down') : undefined}
          trendValue={parcelTrend != null ? `${parcelTrend >= 0 ? '+' : ''}${parcelTrend}% WoW` : undefined}
          onClick={() => navigate('/parcels')}
        />
        <ClickableStatCard label="Total Merchants" value={(overview.totalMerchants ?? 0).toLocaleString()} icon={<Building2 className="h-5 w-5" />} onClick={() => navigate('/merchants')} />
        <ClickableStatCard label="Active Riders" value={(overview.activeRiders ?? 0).toLocaleString()} icon={<Truck className="h-5 w-5" />} onClick={() => navigate('/riders')} />
        <ClickableStatCard label="Total Hubs" value={(overview.totalHubs ?? 0).toLocaleString()} icon={<Building2 className="h-5 w-5" />} onClick={() => navigate('/hubs')} />
        <ClickableStatCard label="Delivered Today" value={(overview.deliveredToday ?? 0).toLocaleString()} icon={<Package className="h-5 w-5 text-success" />} onClick={() => navigate('/deliveries')} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <h3 className="text-lg font-semibold text-foreground">Weekly Parcel Volume</h3>
          </CardHeader>
          <CardContent>
            {trendData.length > 0 ? (
              <AreaChart data={trendData} areas={[{ dataKey: 'value', color: '#3b82f6', name: 'Parcels' }]} />
            ) : (
              <EmptyState title="No trend data" />
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <h3 className="text-lg font-semibold text-foreground">Revenue Today</h3>
            </CardHeader>
            <CardContent>
              <div className="text-center py-6">
                <div className="text-4xl font-bold text-foreground">৳{revenueToday.toLocaleString()}</div>
                <p className="mt-2 text-sm text-muted-foreground">Daily platform revenue</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <h3 className="text-lg font-semibold text-foreground">Parcel Status</h3>
            </CardHeader>
            <CardContent>
              {statusData.length > 0 ? (
                <PieChart data={statusData} />
              ) : (
                <EmptyState title="No status data" />
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <section className="space-y-3">
        <h3 className="text-lg font-semibold text-foreground">Recent Activity</h3>
        <DataTable
          columns={recentActivityColumns}
          data={recentActivity}
          pageSize={10}
          pageSizeOptions={[5, 10, 20]}
          itemLabel="events"
          emptyMessage="No recent activity"
        />
      </section>
    </div>
  );
}

function formatDistanceToNow(date: Date, options?: { addSuffix?: boolean }): string {
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  if (isNaN(diffMs)) return '—';
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins} minute${diffMins > 1 ? 's' : ''} ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;
}
