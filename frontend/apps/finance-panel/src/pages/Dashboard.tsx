import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useDashboardKpi, useRevenueReport, useCodSummary } from '@crosscart/hooks';
import { StatCard, Card, CardHeader, CardContent, PageHeader, Spinner, Button, Badge } from '@crosscart/ui';
import { BarChart } from '@crosscart/ui';
import { DollarSign, Wallet, TrendingUp, Building2, Truck, Percent, Clock, ArrowRight } from 'lucide-react';
import { format } from 'date-fns';
import { Link } from 'react-router-dom';
import { financeApi } from '@crosscart/api-client';
import { formatCurrency } from '@crosscart/utils';

export default function Dashboard() {
  const { data: kpi, isLoading: kpiLoading, isError: kpiError, refetch: refetchKpi } = useDashboardKpi();
  const { data: revenue, isLoading: revenueLoading, isError: revenueError, refetch: refetchRevenue } = useRevenueReport();
  const { data: cod, isLoading: codLoading } = useCodSummary();
  const { data: handovers } = useQuery({
    queryKey: ['finance', 'cash-handovers', 'pending'],
    queryFn: () => financeApi.listRiderDeposits({ status: 'SUBMITTED', limit: 5 }),
  });

  if (kpiLoading || revenueLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    );
  }

  if (kpiError && revenueError) {
    return (
      <div className="flex flex-col items-center justify-center h-96 text-center">
        <p className="text-muted-foreground">Could not load the finance dashboard.</p>
        <div className="mt-4 flex gap-2">
          <Button variant="outline" onClick={() => { refetchKpi(); refetchRevenue(); }}>Retry</Button>
        </div>
      </div>
    );
  }

  const overview = kpi?.overview ?? {};
  const codCollected = Number(
    cod?.totalCollected
      ?? (Number(cod?.totalCod || 0) - Number(cod?.outstanding || 0)),
  );
  const codPending = Number(cod?.totalPending ?? cod?.outstanding ?? 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Finance Dashboard"
        subtitle={`Overview for ${format(new Date(), 'MMMM d, yyyy')}`}
      />

      {(kpiError || revenueError) ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <span>Some dashboard metrics could not be loaded from the API. Showing available data.</span>
          <Button variant="outline" size="sm" onClick={() => { refetchKpi(); refetchRevenue(); }}>Retry</Button>
        </div>
      ) : null}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard label="Total Revenue" value={`৳${(revenue?.totalRevenue ?? 0).toLocaleString()}`} icon={<DollarSign className="h-5 w-5" />} />
        <StatCard label="Settlements Completed" value={revenue?.settlementCount ?? 0} icon={<Wallet className="h-5 w-5" />} />
        <StatCard label="Parcels Settled" value={revenue?.totalParcels ?? 0} icon={<Building2 className="h-5 w-5" />} />
        <StatCard label="Delivered Today" value={overview.deliveredToday ?? 0} icon={<Truck className="h-5 w-5" />} />
        <StatCard label="Active Riders" value={overview.activeRiders ?? 0} icon={<TrendingUp className="h-5 w-5" />} />
        <StatCard label="Success Rate" value={`${overview.successRate ?? 0}%`} icon={<Percent className="h-5 w-5" />} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <h3 className="text-lg font-semibold text-foreground">COD Collected vs Pending</h3>
          </CardHeader>
          <CardContent>
            {codLoading ? (
              <Spinner />
            ) : (
              <BarChart
                data={[
                  { name: 'Collected', amount: codCollected },
                  { name: 'Pending', amount: codPending },
                ]}
                bars={[{ dataKey: 'amount', color: '#3b82f6', name: 'COD' }]}
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h3 className="text-lg font-semibold text-foreground">Quick Stats</h3>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="flex justify-between items-center py-3 border-b border-border">
                <span className="text-sm text-muted-foreground">Pickups Today</span>
                <span className="text-lg font-semibold text-foreground">{overview.pickupsToday ?? 0}</span>
              </div>
              <div className="flex justify-between items-center py-3 border-b border-border">
                <span className="text-sm text-muted-foreground">Parcels Today</span>
                <span className="text-lg font-semibold text-foreground">{overview.todayParcels ?? 0}</span>
              </div>
              <div className="flex justify-between items-center py-3 border-b border-border">
                <span className="text-sm text-muted-foreground">In Transit</span>
                <span className="text-lg font-semibold text-foreground">{overview.inTransit ?? 0}</span>
              </div>
              <div className="flex justify-between items-center py-3 border-b border-border">
                <span className="text-sm text-muted-foreground">At Hubs</span>
                <span className="text-lg font-semibold text-foreground">{overview.atHubs ?? 0}</span>
              </div>
              <div className="flex justify-between items-center py-3 border-b border-border">
                <span className="text-sm text-muted-foreground">Delivery Charges</span>
                <span className="text-lg font-semibold text-foreground">৳{(revenue?.totalDeliveryCharges ?? 0).toLocaleString()}</span>
              </div>
              <div className="flex justify-between items-center py-3">
                <span className="text-sm text-muted-foreground">Return Rate</span>
                <span className="text-lg font-semibold text-red-600">{overview.returnRate ?? 0}%</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <h3 className="text-lg font-semibold text-foreground">COD aging</h3>
            <p className="text-xs text-muted-foreground">Cash still held by riders, by age</p>
          </CardHeader>
          <CardContent className="space-y-3">
            {(cod?.aging ?? []).length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">COD aging data needs the latest API build.</p>
            ) : (cod?.aging ?? []).map((bucket: any) => {
              const max = Math.max(1, ...(cod?.aging ?? []).map((b: any) => Number(b.amount || 0)));
              return (
                <div key={bucket.label} className="flex items-center gap-3">
                  <span className="w-16 text-xs text-muted-foreground">{bucket.label} days</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-blue-500" style={{ width: `${Math.round((Number(bucket.amount || 0) / max) * 100)}%` }} />
                  </div>
                  <span className="w-28 text-right text-xs font-medium text-foreground">{formatCurrency(bucket.amount || 0)}</span>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <h3 className="text-lg font-semibold text-foreground">Cash handover queue</h3>
              <p className="text-xs text-muted-foreground">Submitted by riders, waiting for finance</p>
            </div>
            <Link to="/rider-payments/deposits" className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">Open <ArrowRight className="h-3.5 w-3.5" /></Link>
          </CardHeader>
          <CardContent className="divide-y divide-border p-0">
            {(handovers?.data ?? []).length === 0 ? (
              <p className="p-5 text-sm text-muted-foreground">No cash handovers waiting.</p>
            ) : (handovers?.data ?? []).map((deposit: any) => (
              <div key={deposit.id} className="flex items-center gap-3 p-4">
                <Clock className="h-4 w-4 text-amber-600" />
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-sm font-medium">{deposit.depositNumber}</p>
                  <p className="text-xs text-muted-foreground">{deposit.rider?.name || deposit.riderId} · {deposit.createdAt ? format(new Date(deposit.createdAt), 'MMM d, HH:mm') : ''}</p>
                </div>
                <Badge variant="yellow">{deposit.status}</Badge>
                <span className="w-24 text-right text-sm font-semibold">{formatCurrency(deposit.amount || 0)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
