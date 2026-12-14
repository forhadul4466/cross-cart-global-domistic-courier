import React, { useState, useMemo } from 'react';
import { useRevenueReport, useCodSummary, useParcelDeliveryStats } from '@crosscart/hooks';
import { useQuery } from '@tanstack/react-query';
import { reportingApi } from '@crosscart/api-client';
import { PageHeader, Card, CardHeader, CardContent, StatCard, Tabs, TabList, Tab, TabPanel, Button, Select, Spinner, EmptyState, BarChart, LineChart, toast, DataTable } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';

const failedAssignmentHelper = createColumnHelper<any>();
const failedAssignmentColumns = [
  failedAssignmentHelper.accessor('trackingNumber', {
    header: 'Tracking',
    cell: ({ row }) => <span className="font-mono">{row.original.trackingNumber || row.original.parcelId}</span>,
  }),
  failedAssignmentHelper.accessor('failReason', {
    header: 'Reason',
    cell: ({ getValue }) => String(getValue()).replace(/_/g, ' '),
  }),
  failedAssignmentHelper.accessor('attempts', { header: 'Attempts' }),
  failedAssignmentHelper.accessor('createdAt', {
    header: 'Date',
    cell: ({ getValue }) => (getValue() ? new Date(getValue()).toLocaleDateString() : '—'),
  }),
];
import { Download, BarChart3, TrendingUp, DollarSign, Package, Banknote, Truck, Building2, Users, FileSpreadsheet, FileText, XCircle, Undo2, Landmark } from 'lucide-react';

const exportTypes = [
  { value: 'parcels', label: 'Parcels CSV' },
  { value: 'riders', label: 'Riders CSV' },
  { value: 'merchants', label: 'Merchants CSV' },
  { value: 'settlements', label: 'Settlements CSV' },
  { value: 'deposits', label: 'COD Deposits CSV' },
];

const xlsxEntities: Array<{ value: 'parcels' | 'riders' | 'merchants' | 'settlements' | 'deposits'; label: string }> = [
  { value: 'parcels', label: 'Parcels' },
  { value: 'riders', label: 'Riders' },
  { value: 'merchants', label: 'Merchants' },
  { value: 'settlements', label: 'Settlements' },
  { value: 'deposits', label: 'Deposits' },
];

const exportMap: Record<string, (params?: Record<string, any>) => Promise<string>> = {
  parcels: reportingApi.exportParcelsCsv,
  riders: reportingApi.exportRidersCsv,
  merchants: reportingApi.exportMerchantsCsv,
  settlements: reportingApi.exportSettlementsCsv,
  deposits: reportingApi.exportDepositsCsv,
};

function RiderReportTab({ period }: { period: string }) {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['rider-report', period],
    queryFn: () => reportingApi.riderReport({ period }),
  });
  const d = data as any;

  if (isLoading) return <div className="flex justify-center py-8"><Spinner size="lg" /></div>;
  if (isError) {
    return <EmptyState title="Failed to load rider report" description="The report could not be loaded. Please try again." action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>} />;
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Riders" value={d?.totalRiders?.toLocaleString() ?? '0'} icon={<Users className="h-5 w-5" />} />
        <StatCard label="Verified" value={d?.verifiedRiders?.toLocaleString() ?? '0'} icon={<Users className="h-5 w-5 text-success" />} />
        <StatCard label="Active" value={d?.activeRiders?.toLocaleString() ?? '0'} icon={<Truck className="h-5 w-5 text-primary" />} />
        <StatCard label="Avg Rating" value={d?.avgRating != null ? d.avgRating.toFixed(1) : '—'} icon={<TrendingUp className="h-5 w-5 text-warning" />} />
      </div>
      <Card>
        <CardHeader><h3 className="text-lg font-semibold">Rider Summary</h3></CardHeader>
        <CardContent>
          <dl className="divide-y divide-border text-sm">
            <div className="flex justify-between py-2"><dt className="text-muted-foreground">Total Deliveries</dt><dd className="text-foreground">{(d?.totalDeliveries ?? 0).toLocaleString()}</dd></div>
            <div className="flex justify-between py-2"><dt className="text-muted-foreground">Verification Rate</dt><dd className="text-foreground">{d?.totalRiders ? `${Math.round((d.verifiedRiders / d.totalRiders) * 100)}%` : '—'}</dd></div>
            <div className="flex justify-between py-2"><dt className="text-muted-foreground">Active Rate</dt><dd className="text-foreground">{d?.totalRiders ? `${Math.round((d.activeRiders / d.totalRiders) * 100)}%` : '—'}</dd></div>
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}

function MerchantReportTab({ period }: { period: string }) {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['merchant-report', period],
    queryFn: () => reportingApi.merchantReport({ period }),
  });
  const d = data as any;

  if (isLoading) return <div className="flex justify-center py-8"><Spinner size="lg" /></div>;
  if (isError) {
    return <EmptyState title="Failed to load merchant report" description="The report could not be loaded. Please try again." action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>} />;
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Merchants" value={d?.totalMerchants?.toLocaleString() ?? '0'} icon={<Building2 className="h-5 w-5" />} />
        <StatCard label="Verified" value={d?.verified?.toLocaleString() ?? '0'} icon={<Building2 className="h-5 w-5 text-success" />} />
        <StatCard label="Pending" value={d?.pending?.toLocaleString() ?? '0'} icon={<Building2 className="h-5 w-5 text-warning" />} />
        <StatCard label="Active" value={d?.active?.toLocaleString() ?? '0'} icon={<Building2 className="h-5 w-5 text-primary" />} />
      </div>
      <Card>
        <CardHeader><h3 className="text-lg font-semibold">Merchant Summary</h3></CardHeader>
        <CardContent>
          <dl className="divide-y divide-border text-sm">
            <div className="flex justify-between py-2"><dt className="text-muted-foreground">Verification Rate</dt><dd className="text-foreground">{d?.totalMerchants ? `${Math.round((d.verified / d.totalMerchants) * 100)}%` : '—'}</dd></div>
            <div className="flex justify-between py-2"><dt className="text-muted-foreground">Active Rate</dt><dd className="text-foreground">{d?.totalMerchants ? `${Math.round((d.active / d.totalMerchants) * 100)}%` : '—'}</dd></div>
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}

function HubReportTab({ period }: { period: string }) {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['hub-report', period],
    queryFn: () => reportingApi.hubReport({ period }),
  });
  const d = data as any;
  const byType = d?.byType ?? {};
  const typeEntries = Object.entries(byType);

  if (isLoading) return <div className="flex justify-center py-8"><Spinner size="lg" /></div>;
  if (isError) {
    return <EmptyState title="Failed to load hub report" description="The report could not be loaded. Please try again." action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>} />;
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard label="Total Hubs" value={d?.totalHubs?.toLocaleString() ?? '0'} icon={<Building2 className="h-5 w-5" />} />
        <StatCard label="Assigned Riders" value={d?.totalRiders?.toLocaleString() ?? '0'} icon={<Users className="h-5 w-5" />} />
        <StatCard label="Hub Types" value={typeEntries.length} icon={<BarChart3 className="h-5 w-5" />} />
      </div>
      <Card>
        <CardHeader><h3 className="text-lg font-semibold">Hubs by Type</h3></CardHeader>
        <CardContent>
          {typeEntries.length === 0 ? (
            <EmptyState title="No hub data" description="No hub data available for the selected period." />
          ) : (
            <div className="space-y-4">
              {typeEntries.map(([type, count]) => (
                <div key={type}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-foreground">{type.replace(/_/g, ' ')}</span>
                    <span className="font-medium">{(count as number).toLocaleString()}</span>
                  </div>
                  <div className="w-full bg-muted rounded-full h-2">
                    <div className="h-2 rounded-full bg-primary" style={{ width: `${typeEntries.length ? ((count as number) / Math.max(...typeEntries.map(([, c]) => c as number))) * 100 : 0}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function FailedDeliveryTab() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['failed-delivery-report'],
    queryFn: () => reportingApi.failedDeliveryReport(),
  });
  const d = data as any;
  const rows = d?.rows ?? [];
  const byReason = d?.byReason ?? [];

  if (isLoading) return <div className="flex justify-center py-8"><Spinner size="lg" /></div>;
  if (isError) {
    return <EmptyState title="Failed to load failed delivery report" description="The report could not be loaded. Please try again." action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>} />;
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard label="Failed Deliveries" value={d?.total?.toLocaleString() ?? '0'} icon={<XCircle className="h-5 w-5" />} />
        <StatCard label="Total Attempts" value={d?.totalAttempts?.toLocaleString() ?? '0'} icon={<Truck className="h-5 w-5" />} />
        <StatCard label="Distinct Reasons" value={byReason.length} icon={<BarChart3 className="h-5 w-5" />} />
      </div>
      <Card>
        <CardHeader><h3 className="text-lg font-semibold">Failures by Reason</h3></CardHeader>
        <CardContent>
          {byReason.length === 0 ? (
            <EmptyState title="No failed deliveries" description="No failed delivery attempts recorded." />
          ) : (
            <div className="space-y-4">
              {byReason.map((r: any) => (
                <div key={r.reason}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-foreground">{String(r.reason).replace(/_/g, ' ')}</span>
                    <span className="font-medium">{r.count.toLocaleString()} ({r.attempts} attempts)</span>
                  </div>
                  <div className="w-full bg-muted rounded-full h-2">
                    <div className="h-2 rounded-full bg-destructive" style={{ width: `${(r.count / Math.max(...byReason.map((x: any) => x.count))) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><h3 className="text-lg font-semibold">Recent Failed Assignments</h3></CardHeader>
        <CardContent>
          {rows.length === 0 ? (
            <EmptyState title="Nothing to show" description="No failed assignments in the selected window." />
          ) : (
            <DataTable
              columns={failedAssignmentColumns}
              data={rows.slice(0, 20)}
              pageSize={10}
              itemLabel="assignments"
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function ReturnReportTab() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['return-report'],
    queryFn: () => reportingApi.returnReport(),
  });
  const d = data as any;
  const byStatus = d?.byStatus ?? [];
  const byReason = d?.byReason ?? [];

  if (isLoading) return <div className="flex justify-center py-8"><Spinner size="lg" /></div>;
  if (isError) {
    return <EmptyState title="Failed to load return report" description="The report could not be loaded. Please try again." action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>} />;
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard label="Total Returns" value={d?.total?.toLocaleString() ?? '0'} icon={<Undo2 className="h-5 w-5" />} />
        <StatCard label="Return Charges" value={`৳${Number(d?.totalReturnCharges ?? 0).toLocaleString()}`} icon={<DollarSign className="h-5 w-5" />} />
        <StatCard label="Distinct Reasons" value={byReason.length} icon={<BarChart3 className="h-5 w-5" />} />
      </div>
      <Card>
        <CardHeader><h3 className="text-lg font-semibold">Returns by Status</h3></CardHeader>
        <CardContent>
          {byStatus.length === 0 ? (
            <EmptyState title="No returns" description="No return requests recorded." />
          ) : (
            <div className="space-y-4">
              {byStatus.map((r: any) => (
                <div key={r.status}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-foreground">{String(r.status).replace(/_/g, ' ')}</span>
                    <span className="font-medium">{r.count.toLocaleString()} · ৳{Number(r.returnCharges || 0).toLocaleString()}</span>
                  </div>
                  <div className="w-full bg-muted rounded-full h-2">
                    <div className="h-2 rounded-full bg-primary" style={{ width: `${(r.count / Math.max(...byStatus.map((x: any) => x.count))) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><h3 className="text-lg font-semibold">Top Reasons</h3></CardHeader>
        <CardContent>
          {byReason.length === 0 ? (
            <EmptyState title="No data" description="No return reasons recorded." />
          ) : (
            <dl className="divide-y divide-border text-sm">
              {byReason.slice(0, 10).map((r: any) => (
                <div key={r.reason} className="flex justify-between py-2">
                  <dt className="text-muted-foreground">{String(r.reason).replace(/_/g, ' ')}</dt>
                  <dd className="text-foreground">{r.count.toLocaleString()}</dd>
                </div>
              ))}
            </dl>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function CodDailyTab() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['cod-daily-report'],
    queryFn: () => reportingApi.codDailyReport(),
  });
  const d = data as any;
  const rows = d?.rows ?? [];
  const maxVal = Math.max(1, ...rows.map((r: any) => Math.max(r.collected || 0, r.deposited || 0)));

  if (isLoading) return <div className="flex justify-center py-8"><Spinner size="lg" /></div>;
  if (isError) {
    return <EmptyState title="Failed to load COD report" description="The report could not be loaded. Please try again." action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>} />;
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard label="Collected (30d)" value={`৳${Number(d?.totalCollected ?? 0).toLocaleString()}`} icon={<Banknote className="h-5 w-5" />} />
        <StatCard label="Deposited" value={`৳${Number(d?.totalDeposited ?? 0).toLocaleString()}`} icon={<Landmark className="h-5 w-5 text-success" />} />
        <StatCard label="Outstanding" value={`৳${Number(d?.totalOutstanding ?? 0).toLocaleString()}`} icon={<DollarSign className="h-5 w-5 text-warning" />} />
      </div>
      <Card>
        <CardHeader><h3 className="text-lg font-semibold">Daily COD Collected vs Deposited</h3></CardHeader>
        <CardContent>
          {rows.length === 0 ? (
            <EmptyState title="No COD activity" description="No COD collected in the last 30 days." />
          ) : (
            <div className="space-y-4">
              {rows.slice(-14).reverse().map((r: any) => (
                <div key={r.date}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-foreground font-mono">{r.date}</span>
                    <span className="text-muted-foreground">৳{r.collected.toLocaleString()} → ৳{r.deposited.toLocaleString()}</span>
                  </div>
                  <div className="space-y-1">
                    <div className="w-full bg-muted rounded-full h-2">
                      <div className="h-2 rounded-full bg-primary" style={{ width: `${((r.collected || 0) / maxVal) * 100}%` }} />
                    </div>
                    <div className="w-full bg-muted rounded-full h-2">
                      <div className="h-2 rounded-full bg-success" style={{ width: `${((r.deposited || 0) / maxVal) * 100}%` }} />
                    </div>
                  </div>
                </div>
              ))}
              <p className="text-xs text-muted-foreground pt-2">
                <span className="inline-block w-3 h-2 rounded-full bg-primary mr-1" /> Collected
                <span className="inline-block w-3 h-2 rounded-full bg-success ml-4 mr-1" /> Deposited (verified + approved handovers)
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function Reports() {
  const [period, setPeriod] = useState('monthly');
  const [exportType, setExportType] = useState('parcels');
  const [exporting, setExporting] = useState(false);
  const [xlsxExporting, setXlsxExporting] = useState<string | null>(null);
  const revenue = useRevenueReport({ period });
  const cod = useCodSummary({ period });
  const stats = useParcelDeliveryStats({ period });
  const { data: parcelReport } = useQuery({
    queryKey: ['parcel-report', period],
    queryFn: () => reportingApi.parcelReport({ period }),
  });
  const isLoading = revenue.isLoading || cod.isLoading || stats.isLoading;
  const hasError = revenue.isError || cod.isError || stats.isError;
  const retryAll = () => { revenue.refetch(); cod.refetch(); stats.refetch(); };

  const rData = revenue.data as any;
  const cData = cod.data as any;
  const sData = stats.data as any;
  const pData = parcelReport as any;

  const totalRevenue = rData?.totalRevenue ?? 0;
  const totalDeliveryCharges = rData?.totalDeliveryCharges ?? 0;
  const totalCod = cData?.totalCod ?? 0;
  const totalCollected = cData?.totalCollected ?? 0;

  const statusCounts = pData?.statusCounts ?? sData?._statusCounts ?? [];
  const statusLabels: Record<string, string> = {
    CREATED: 'Created', PICKUP_REQUESTED: 'Pickup Requested', PICKUP_ASSIGNED: 'Pickup Assigned',
    PICKED_UP: 'Picked Up', ARRIVED_HUB: 'Arrived Hub', SORTED: 'Sorted',
    DISPATCHED: 'Dispatched', IN_TRANSIT: 'In Transit', ARRIVED_DESTINATION_HUB: 'Arrived Destination',
    OUT_FOR_DELIVERY: 'Out for Delivery', DELIVERED: 'Delivered', FAILED_DELIVERY: 'Failed',
    RETURN_REQUESTED: 'Return Requested', RETURNED: 'Returned', CANCELLED: 'Cancelled',
  };
  const statusColors: Record<string, string> = {
    DELIVERED: '#22c55e', FAILED_DELIVERY: '#ef4444', RETURNED: '#f59e0b',
    CANCELLED: '#6b7280', RETURN_REQUESTED: '#f97316',
  };

  const chartData = useMemo(() => {
    if (!statusCounts.length) return [];
    return statusCounts.map((sc: any) => ({
      name: statusLabels[sc.status] || sc.status,
      value: sc.count,
      color: statusColors[sc.status] || '#3b82f6',
    }));
  }, [statusCounts]);

  const revenueBars = useMemo(() => {
    if (!totalRevenue && !totalDeliveryCharges) return [];
    return [
      { name: 'Revenue', revenue: totalRevenue, charges: totalDeliveryCharges, cod: totalCod },
    ];
  }, [totalRevenue, totalDeliveryCharges, totalCod]);

  const handleExport = async () => {
    const exporter = exportMap[exportType];
    if (!exporter) return;
    setExporting(true);
    try {
      const csv = await exporter({ period });
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${exportType}-report-${period}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast({ title: 'Report exported', description: `${exportType} report downloaded as CSV`, type: 'success' });
    } catch {
      toast({ title: 'Failed to export report', type: 'error' });
    } finally {
      setExporting(false);
    }
  };

  const handleXlsxExport = async (entity: 'parcels' | 'riders' | 'merchants' | 'settlements' | 'deposits') => {
    if (xlsxExporting) return;
    setXlsxExporting(entity);
    try {
      await reportingApi.downloadXlsx(entity, { period });
      toast({ title: 'Export ready', description: `${entity} report downloaded as XLSX`, type: 'success' });
    } catch {
      toast({ title: `Failed to export ${entity} report`, type: 'error' });
    } finally {
      setXlsxExporting(null);
    }
  };

  const handleSummaryPdf = async () => {
    if (xlsxExporting) return;
    setXlsxExporting('summary-pdf');
    try {
      await reportingApi.downloadSummaryPdf({ period });
      toast({ title: 'Summary PDF downloaded', type: 'success' });
    } catch {
      toast({ title: 'Failed to download summary PDF', type: 'error' });
    } finally {
      setXlsxExporting(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Analytics"
        subtitle="View platform performance metrics and reports"
        actions={
          <div className="flex items-center gap-3">
            <Select
              aria-label="Report period"
              options={[
                { value: 'daily', label: 'Daily' },
                { value: 'weekly', label: 'Weekly' },
                { value: 'monthly', label: 'Monthly' },
                { value: 'yearly', label: 'Yearly' },
              ]}
              value={period}
              onChange={(e) => e.target.value && setPeriod(e.target.value)}
            />
            <div className="w-full sm:w-40">
              <Select
                aria-label="Export type"
                options={exportTypes}
                value={exportType}
                onChange={(e) => e.target.value && setExportType(e.target.value)}
              />
            </div>
            <Button variant="outline" icon={<Download className="h-4 w-4" />} onClick={handleExport} isLoading={exporting}>
              Export Report
            </Button>
          </div>
        }
      />

      {isLoading ? (
        <div className="flex items-center justify-center h-64"><Spinner size="lg" /></div>
      ) : hasError ? (
        <EmptyState
          title="Failed to load report data"
          description="One or more report datasets could not be loaded. Please try again."
          action={<Button variant="outline" onClick={retryAll}>Retry</Button>}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Total Revenue" value={`৳${(totalRevenue + totalDeliveryCharges).toLocaleString()}`} trend={totalRevenue > 0 ? 'up' : undefined} trendValue={totalRevenue > 0 ? 'Active' : undefined} icon={<DollarSign className="h-5 w-5" />} />
            <StatCard label="COD Collected" value={`৳${totalCollected.toLocaleString()}`} trend={totalCollected > 0 ? 'up' : undefined} trendValue={totalCod > 0 ? `${Math.round((totalCollected / totalCod) * 100)}%` : undefined} icon={<Banknote className="h-5 w-5" />} />
            <StatCard label="COD Pending" value={`৳${(totalCod - totalCollected).toLocaleString()}`} trend={(totalCod - totalCollected) > 0 ? 'down' : undefined} trendValue="Collection" icon={<Package className="h-5 w-5" />} />
            <StatCard label="Delivery Rate" value={sData?.successRate != null ? `${sData.successRate}%` : '—'} trend={(sData?.successRate ?? 0) > 80 ? 'up' : 'down'} trendValue={sData?.successRate != null ? `${Math.round(sData.successRate)}%` : ''} icon={<TrendingUp className="h-5 w-5" />} />
          </div>

          <Card>
            <CardHeader><h3 className="text-lg font-semibold">Exports</h3></CardHeader>
            <CardContent>
              <div className="flex flex-wrap items-center gap-3">
                {xlsxEntities.map((entity) => (
                  <Button
                    key={entity.value}
                    variant="outline"
                    icon={<FileSpreadsheet className="h-4 w-4 text-success" />}
                    onClick={() => handleXlsxExport(entity.value)}
                    isLoading={xlsxExporting === entity.value}
                    disabled={!!xlsxExporting}
                  >
                    {entity.label} XLSX
                  </Button>
                ))}
                <Button
                  variant="primary"
                  icon={<FileText className="h-4 w-4" />}
                  onClick={handleSummaryPdf}
                  isLoading={xlsxExporting === 'summary-pdf'}
                  disabled={!!xlsxExporting}
                >
                  Summary PDF
                </Button>
              </div>
            </CardContent>
          </Card>

          <Tabs defaultSelectedKey="revenue">
            <TabList>
              <Tab value="revenue">Revenue</Tab>
              <Tab value="parcels">Parcel Status</Tab>
              <Tab value="delivery">Delivery Success</Tab>
              <Tab value="riders">Riders</Tab>
              <Tab value="merchants">Merchants</Tab>
              <Tab value="hubs">Hubs</Tab>
              <Tab value="failed-deliveries">Failed Deliveries</Tab>
              <Tab value="returns">Returns (RTO)</Tab>
              <Tab value="cod-daily">Daily COD</Tab>
            </TabList>

            <TabPanel value="revenue">
              <Card>
                <CardHeader><h3 className="text-lg font-semibold">Revenue Overview</h3></CardHeader>
                <CardContent>
                  {revenueBars.length ? (
                    <BarChart data={revenueBars} bars={[
                      { dataKey: 'revenue', color: '#3b82f6', name: 'Revenue' },
                      { dataKey: 'charges', color: '#10b981', name: 'Delivery Charges' },
                      { dataKey: 'cod', color: '#f59e0b', name: 'COD' },
                    ]} />
                  ) : (
                    <EmptyState title="No revenue data" description="No revenue data available for the selected period." />
                  )}
                </CardContent>
              </Card>
            </TabPanel>

            <TabPanel value="parcels">
              <Card>
                <CardHeader><h3 className="text-lg font-semibold">Parcel Status Distribution</h3></CardHeader>
                <CardContent>
                  {chartData.length ? (
                    <div className="space-y-4">
                      {chartData.map((item: any) => (
                        <div key={item.name}>
                          <div className="flex justify-between text-sm mb-1">
                            <span className="text-foreground">{item.name}</span>
                            <span className="font-medium">{item.value.toLocaleString()}</span>
                          </div>
                          <div className="w-full bg-muted rounded-full h-2">
                            <div className="h-2 rounded-full transition-all" style={{ width: `${Math.min(100, Math.max(0.5, (item.value / Math.max(...chartData.map((d: any) => d.value))) * 100))}%`, backgroundColor: item.color }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <EmptyState title="No parcel data" description="No parcel data available for the selected period." />
                  )}
                </CardContent>
              </Card>
            </TabPanel>

            <TabPanel value="delivery">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card>
                  <CardHeader><h3 className="text-lg font-semibold">Delivery Success Rate</h3></CardHeader>
                  <CardContent>
                    <div className="text-center py-8">
                      <div className="text-6xl font-bold text-success">{sData?.successRate != null ? `${sData.successRate}%` : '—'}</div>
                      <p className="mt-2 text-sm text-muted-foreground">Overall delivery success rate</p>
                    </div>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader><h3 className="text-lg font-semibold">Status Breakdown</h3></CardHeader>
                  <CardContent>
                    {chartData.length ? (
                      <div className="space-y-4">
                        {chartData.map((item: any) => (
                          <div key={item.name}>
                            <div className="flex justify-between text-sm mb-1">
                              <span className="text-foreground">{item.name}</span>
                              <span className="font-medium">{item.value.toLocaleString()}</span>
                            </div>
                            <div className="w-full bg-muted rounded-full h-2">
                              <div className="h-2 rounded-full" style={{ width: `${Math.min(100, Math.max(0.5, (item.value / Math.max(...chartData.map((d: any) => d.value))) * 100))}%`, backgroundColor: item.color }} />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <EmptyState title="No delivery data" />
                    )}
                  </CardContent>
                </Card>
              </div>
            </TabPanel>

            <TabPanel value="riders">
              <RiderReportTab period={period} />
            </TabPanel>

            <TabPanel value="merchants">
              <MerchantReportTab period={period} />
            </TabPanel>

            <TabPanel value="hubs">
              <HubReportTab period={period} />
            </TabPanel>
            <TabPanel value="failed-deliveries">
              <FailedDeliveryTab />
            </TabPanel>
            <TabPanel value="returns">
              <ReturnReportTab />
            </TabPanel>
            <TabPanel value="cod-daily">
              <CodDailyTab />
            </TabPanel>
          </Tabs>
        </>
      )}
    </div>
  );
}