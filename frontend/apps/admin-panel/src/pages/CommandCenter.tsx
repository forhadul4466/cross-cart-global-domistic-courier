import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity, AlertTriangle, ArrowRight, Banknote, CheckCircle2, Clock,
  Package, RefreshCw, ShieldAlert, Truck, Wallet,
} from 'lucide-react';
import { useAutomationHealth, useOpsToday } from '@crosscart/hooks';
import { exceptionsApi, financeApi, parcelsApi, pickupsApi, reportingApi } from '@crosscart/api-client';
import { Badge, Button, Card, CardContent, CardHeader, EmptyState, PageHeader, Spinner, StatCard } from '@crosscart/ui';
import { formatCurrency, formatDateTime } from '@crosscart/utils';

function money(value: any) {
  if (value === undefined || value === null) return '—';
  return formatCurrency(Number(value || 0));
}

function metric(value: any) {
  if (value === undefined || value === null) return '—';
  return Number(value).toLocaleString();
}

function settledValue<T>(result: PromiseSettledResult<T>): T | undefined {
  return result.status === 'fulfilled' ? result.value : undefined;
}

/**
 * Compatibility snapshot for deployments that still run an API build without
 * `/ops/today` (404). It composes the older reporting/exception/finance
 * endpoints into the same shape, marking unknown metrics as undefined so the
 * UI shows "—" instead of a misleading zero.
 */
async function loadCompatSnapshot() {
  const now = new Date();
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const fromDate = new Date(`${date}T00:00:00+06:00`).toISOString();

  const results = await Promise.allSettled([
    reportingApi.kpi({ period: 'today' }),
    parcelsApi.deliveryStats({}),
    exceptionsApi.list({ status: 'OPEN', limit: 5 }),
    exceptionsApi.list({ status: 'ASSIGNED', limit: 5 }),
    parcelsApi.list({ status: 'FAILED_DELIVERY', limit: 5, sort: '-updatedAt' }),
    financeApi.listSettlements({ status: 'PENDING,APPROVED,PROCESSING', limit: 5 }),
    pickupsApi.list({ status: 'PENDING', limit: 1 }),
    financeApi.codSummary({ fromDate, toDate: now.toISOString() }),
  ]);

  // Do not present an all-dash dashboard when the API is unreachable; surface
  // the real failure instead.
  if (results.every((result) => result.status === 'rejected')) {
    throw (results[0] as PromiseRejectedResult).reason;
  }

  const [kpiResult, statsResult, openResult, assignedResult, failedResult, settlementResult, pickupResult, codResult] = results;

  const kpi: any = settledValue(kpiResult) ?? {};
  const overview = kpi.overview ?? kpi;
  const stats: any = settledValue(statsResult) ?? {};
  const openExceptions: any = settledValue(openResult);
  const assignedExceptions: any = settledValue(assignedResult);
  const failedParcels: any = settledValue(failedResult);
  const settlements: any = settledValue(settlementResult);
  const pickups: any = settledValue(pickupResult);
  const cod: any = settledValue(codResult) ?? {};

  const exceptionRows = [
    ...(openExceptions?.data ?? []),
    ...(assignedExceptions?.data ?? []),
  ]
    .sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 5);

  return {
    date,
    generatedAt: now.toISOString(),
    compatibility: true,
    metrics: {
      bookingsToday: overview.todayParcels,
      // Older builds do not expose a picked-up timestamp count.
      pickedUpToday: undefined,
      deliveredToday: overview.deliveredToday,
      failedToday: stats.FAILED_DELIVERY ?? failedParcels?.meta?.total,
      outForDelivery: stats.OUT_FOR_DELIVERY,
      pendingPickups: pickups?.meta?.total,
      rtoOpen: (Number(stats.RETURN_REQUESTED) || 0) + (Number(stats.RETURN_IN_TRANSIT) || 0),
      // SLA breach counters are only available from /ops/today.
      slaBreached: undefined,
      exceptionsOpen:
        openExceptions || assignedExceptions
          ? (Number(openExceptions?.meta?.total) || 0) + (Number(assignedExceptions?.meta?.total) || 0)
          : undefined,
      codCollectedToday: cod.totalCollected
        ?? (Number.isFinite(Number(cod.totalCod)) && Number.isFinite(Number(cod.outstanding))
          ? Number(cod.totalCod) - Number(cod.outstanding)
          : undefined),
      codPendingDeposit: cod.totalPending ?? cod.outstanding,
      pendingSettlements: settlements?.meta?.total,
      pendingSettlementAmount: undefined,
    },
    lists: {
      recentExceptions: exceptionRows.map((e: any) => ({
        id: String(e.id ?? e._id),
        type: e.type,
        severity: e.severity,
        description: e.description,
        status: e.status,
        trackingNumber: e.parcelId?.trackingNumber ?? null,
        createdAt: e.createdAt,
      })),
      failedDeliveries: (failedParcels?.data ?? []).map((p: any) => ({
        id: String(p.id ?? p._id),
        trackingNumber: p.trackingNumber,
        recipientName: p.recipientName,
        riderName: null,
        reason: 'FAILED_DELIVERY',
        attempts: 0,
      })),
      // SLA deadlines are only exposed by /ops/today.
      overdueParcels: undefined,
      pendingSettlements: (settlements?.data ?? []).map((s: any) => ({
        id: String(s.id ?? s._id),
        settlementNumber: s.settlementNumber,
        merchantName: s.merchant?.companyName ?? s.merchantName ?? null,
        netAmount: Number(s.netAmount || 0),
        status: s.status,
      })),
    },
  };
}

export default function CommandCenter() {
  const { data, isLoading, isError, error, refetch } = useOpsToday();
  const { data: automationHealth } = useAutomationHealth();
  const compat = useQuery({
    queryKey: ['ops', 'today', 'compatibility'],
    queryFn: loadCompatSnapshot,
    enabled: isError,
    retry: 1,
    refetchInterval: 60_000,
  });

  const snapshot = data ?? compat.data;

  if (isLoading || (isError && (compat.isPending || compat.isLoading))) {
    return (
      <div className="flex h-96 items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  if (!snapshot) {
    const status = (error as any)?.response?.status;
    const detail = status === 404
      ? 'The deployed API does not include /api/v1/ops/today yet. Deploy the latest backend, or check the compatibility endpoint access.'
      : (error as any)?.response?.data?.message || (error as any)?.message || 'The command center could not reach the operations API.';
    return (
      <div className="space-y-6">
        <PageHeader title="Command Center" subtitle="Live operations snapshot" />
        <EmptyState
          title="Could not load today's operations"
          description={detail}
          action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>}
        />
      </div>
    );
  }

  const metrics = snapshot.metrics ?? {};
  const lists = snapshot.lists ?? {};
  const failingAutomations = (automationHealth?.automations ?? []).filter((a: any) => a.failing);
  const isCompatibility = !data && Boolean(compat.data);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Command Center"
        subtitle={
          isCompatibility
            ? `Compatibility snapshot for ${snapshot.date} — deploy the latest API for full live metrics`
            : `Live operations for ${snapshot.date} — auto-refreshes every 30 seconds`
        }
        actions={<Button variant="outline" icon={<RefreshCw className="h-4 w-4" />} onClick={() => { refetch(); if (isCompatibility) compat.refetch(); }}>Refresh</Button>}
      />

      {isCompatibility ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          The API is running an older build without <code className="font-mono text-xs">/ops/today</code>.
          Showing a compatibility snapshot; metrics marked “—” and the automation panel need the latest backend deployment.
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Bookings Today" value={metric(metrics.bookingsToday)} icon={<Package className="h-5 w-5" />} />
        <StatCard label="Picked Up" value={metric(metrics.pickedUpToday)} icon={<Truck className="h-5 w-5" />} />
        <StatCard label="Delivered Today" value={metric(metrics.deliveredToday)} icon={<CheckCircle2 className="h-5 w-5" />} trend="up" />
        <StatCard label="Failed Today" value={metric(metrics.failedToday)} icon={<AlertTriangle className="h-5 w-5" />} trend={Number(metrics.failedToday || 0) > 0 ? 'down' : undefined} />
        <StatCard label="Out for Delivery" value={metric(metrics.outForDelivery)} icon={<Truck className="h-5 w-5" />} />
        <StatCard label="Pickups Pending" value={metric(metrics.pendingPickups)} icon={<Clock className="h-5 w-5" />} />
        <StatCard label="RTO Open" value={metric(metrics.rtoOpen)} icon={<ShieldAlert className="h-5 w-5" />} />
        <StatCard label="SLA Breached" value={metric(metrics.slaBreached)} icon={<Activity className="h-5 w-5" />} />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="flex items-center gap-3 p-5">
            <span className="rounded-xl bg-emerald-50 p-2 text-emerald-700"><Banknote className="h-5 w-5" /></span>
            <div>
              <p className="text-xs font-medium text-muted-foreground">COD collected today</p>
              <p className="text-lg font-semibold">{money(metrics.codCollectedToday)}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-5">
            <span className="rounded-xl bg-amber-50 p-2 text-amber-700"><Wallet className="h-5 w-5" /></span>
            <div>
              <p className="text-xs font-medium text-muted-foreground">COD pending deposit</p>
              <p className="text-lg font-semibold">{money(metrics.codPendingDeposit)}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-5">
            <span className="rounded-xl bg-primary/10 p-2 text-primary"><Clock className="h-5 w-5" /></span>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Settlements pending</p>
              <p className="text-lg font-semibold">{money(metrics.pendingSettlementAmount)}</p>
              <p className="text-xs text-muted-foreground">{metric(metrics.pendingSettlements)} merchant(s)</p>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between border-b border-border p-5">
            <div>
              <h3 className="font-semibold">Open exceptions</h3>
              <p className="text-xs text-muted-foreground">{metrics.exceptionsOpen ?? 0} open or assigned</p>
            </div>
            <Link to="/exceptions" className="text-xs font-semibold text-primary hover:underline">View all</Link>
          </CardHeader>
          <CardContent className="divide-y divide-border p-0">
            {(lists.recentExceptions ?? []).length === 0 ? (
              <p className="p-6 text-sm text-muted-foreground">No open exceptions.</p>
            ) : (
              lists.recentExceptions.map((item: any) => (
                <div key={item.id} className="flex items-start gap-3 p-4">
                  <span className="mt-0.5"><AlertTriangle className="h-4 w-4 text-amber-600" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium">{item.type}</p>
                      <Badge variant={item.severity === 'HIGH' ? 'red' : 'yellow'}>{item.severity}</Badge>
                      {item.trackingNumber ? <span className="font-mono text-xs text-muted-foreground">{item.trackingNumber}</span> : null}
                    </div>
                    <p className="line-clamp-2 text-xs text-muted-foreground">{item.description}</p>
                  </div>
                  <span className="shrink-0 text-[11px] text-muted-foreground">{formatDateTime(item.createdAt)}</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between border-b border-border p-5">
            <div>
              <h3 className="font-semibold">Failed deliveries</h3>
              <p className="text-xs text-muted-foreground">Today&apos;s reattempt queue</p>
            </div>
            <Link to="/deliveries" className="text-xs font-semibold text-primary hover:underline">View all</Link>
          </CardHeader>
          <CardContent className="divide-y divide-border p-0">
            {(lists.failedDeliveries ?? []).length === 0 ? (
              <p className="p-6 text-sm text-muted-foreground">No failed deliveries today.</p>
            ) : (
              lists.failedDeliveries.map((item: any) => (
                <div key={item.id} className="flex items-start gap-3 p-4">
                  <span className="mt-0.5"><AlertTriangle className="h-4 w-4 text-red-600" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-sm font-medium">{item.trackingNumber || item.id}</p>
                    <p className="text-xs text-muted-foreground">{item.recipientName || 'Recipient'} · {item.reason} · attempt {item.attempts}</p>
                  </div>
                  <span className="shrink-0 text-[11px] text-muted-foreground">{item.riderName || '—'}</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between border-b border-border p-5">
            <div>
              <h3 className="font-semibold">Overdue parcels</h3>
              <p className="text-xs text-muted-foreground">Pickup or delivery deadline passed</p>
            </div>
            <Link to="/parcels" className="text-xs font-semibold text-primary hover:underline">View all</Link>
          </CardHeader>
          <CardContent className="divide-y divide-border p-0">
            {lists.overdueParcels === undefined ? (
              <p className="p-6 text-sm text-muted-foreground">Overdue SLA data needs the latest API build.</p>
            ) : (lists.overdueParcels ?? []).length === 0 ? (
              <p className="p-6 text-sm text-muted-foreground">No overdue parcels.</p>
            ) : (
              lists.overdueParcels.map((item: any) => (
                <Link key={item.id} to={`/parcels/${item.id}`} className="flex items-center gap-3 p-4 hover:bg-accent/50">
                  <Package className="h-4 w-4 text-amber-600" />
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-sm font-medium">{item.trackingNumber}</p>
                    <p className="text-xs text-muted-foreground">{item.status} · {item.recipientName || '—'}</p>
                  </div>
                  <ArrowRight className="h-4 w-4 text-muted-foreground" />
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between border-b border-border p-5">
            <div>
              <h3 className="font-semibold">Settlements waiting</h3>
              <p className="text-xs text-muted-foreground">Oldest pending first</p>
            </div>
            <Link to="/finance" className="text-xs font-semibold text-primary hover:underline">Finance</Link>
          </CardHeader>
          <CardContent className="divide-y divide-border p-0">
            {(lists.pendingSettlements ?? []).length === 0 ? (
              <p className="p-6 text-sm text-muted-foreground">No pending settlements.</p>
            ) : (
              lists.pendingSettlements.map((item: any) => (
                <Link key={item.id} to={`/finance/${item.id}`} className="flex items-center gap-3 p-4 hover:bg-accent/50">
                  <Banknote className="h-4 w-4 text-emerald-600" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{item.merchantName || item.settlementNumber}</p>
                    <p className="text-xs text-muted-foreground">{item.settlementNumber} · {item.status}</p>
                  </div>
                  <span className="text-sm font-semibold">{money(item.netAmount)}</span>
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {automationHealth ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between border-b border-border p-5">
            <div>
              <h3 className="font-semibold">Automation health</h3>
              <p className="text-xs text-muted-foreground">
                {automationHealth?.summary?.enabled ?? 0} of {automationHealth?.summary?.total ?? 0} enabled
                {automationHealth?.summary?.failing ? ` · ${automationHealth.summary.failing} failing` : ' · all healthy'}
              </p>
            </div>
            <Link to="/automations" className="text-xs font-semibold text-primary hover:underline">Manage</Link>
          </CardHeader>
          <CardContent className="p-4">
            {failingAutomations.length === 0 ? (
              <p className="text-sm text-muted-foreground">No recent automation failures.</p>
            ) : (
              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {failingAutomations.slice(0, 6).map((a: any) => (
                  <div key={a.key} className="flex items-center justify-between gap-3 rounded-xl border border-red-100 bg-red-50/50 p-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{a.label}</p>
                      <p className="truncate text-xs text-red-700">{a.lastFailure?.error || 'Last run failed'}</p>
                    </div>
                    <Badge variant="red">{a.failures7d} fail</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
