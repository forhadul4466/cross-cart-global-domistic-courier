import React, { useState } from 'react';
import { PageHeader, Card, CardHeader, CardContent, StatCard, Badge, Spinner, Button, toast } from '@crosscart/ui';
import { AreaChart, BarChart, LineChart } from '@crosscart/ui';
import { useFinancialReport } from '@crosscart/hooks';
import { reportingApi } from '@crosscart/api-client';
import { DollarSign, TrendingUp, TrendingDown, Percent, Wallet, FileSpreadsheet, FileDown } from 'lucide-react';

export default function FinancialReports() {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const { data, isLoading, isError, refetch } = useFinancialReport({
    ...(fromDate ? { fromDate } : {}),
    ...(toDate ? { toDate } : {}),
  });
  const [exporting, setExporting] = useState<'xlsx' | 'pdf' | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');

  const handleExportXlsx = async () => {
    setExporting('xlsx');
    try {
      await reportingApi.downloadXlsx('settlements', { fromDate, toDate, globalSearch });
      toast.success('XLSX export downloaded');
    } catch {
      toast.error('Failed to export XLSX');
    } finally {
      setExporting(null);
    }
  };

  const handleDownloadSummaryPdf = async () => {
    setExporting('pdf');
    try {
      await reportingApi.downloadSummaryPdf({ fromDate, toDate, globalSearch });
      toast.success('Summary PDF downloaded');
    } catch {
      toast.error('Failed to export PDF');
    } finally {
      setExporting(null);
    }
  };

  const summary = data?.summary ?? {};
  const monthly = data?.monthly ?? [];

  // Margin is only meaningful once expense data exists.
  const profitMargin: Array<{ margin: number }> = Number(summary.totalExpenses || 0) > 0
    ? monthly.map((row: any) => ({
        margin: Number(row.revenue || 0) > 0
          ? Math.round((Number(row.profit || 0) / Number(row.revenue || 0)) * 10000) / 100
          : 0,
      }))
    : [];

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex flex-col items-center justify-center h-96 text-center">
        <p className="text-muted-foreground">Could not load the financial report.</p>
        <Button variant="outline" className="mt-4" onClick={() => refetch()}>Retry</Button>
      </div>
    );
  }

  const periodLabel = fromDate || toDate
    ? `${fromDate || '…'} → ${toDate || '…'}`
    : 'All time';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financial Reports"
        subtitle="Revenue, expense, and profit analysis from settled merchant payouts"
      />

      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-end">
        <label className="block text-xs font-medium text-muted-foreground">
          From
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring" />
        </label>
        <label className="block text-xs font-medium text-muted-foreground">
          To
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring" />
        </label>
        <label className="block text-xs font-medium text-muted-foreground">
          Export filter
          <input
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
            placeholder="Merchant or tracking #"
            className="mt-1 block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </label>
        {(fromDate || toDate) && (
          <button type="button" onClick={() => { setFromDate(''); setToDate(''); }}
            className="text-sm text-muted-foreground hover:text-foreground">Clear</button>
        )}
      </div>

      <div className="flex items-center justify-end gap-2">
        <Button
          variant="outline"
          size="sm"
          icon={<FileSpreadsheet className="h-4 w-4" />}
          onClick={handleExportXlsx}
          loading={exporting === 'xlsx'}
        >
          Export XLSX
        </Button>
        <Button
          variant="primary"
          size="sm"
          icon={<FileDown className="h-4 w-4" />}
          onClick={handleDownloadSummaryPdf}
          loading={exporting === 'pdf'}
        >
          Summary PDF
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Revenue" value={`৳${(summary.totalRevenue ?? 0).toLocaleString()}`} icon={<DollarSign className="h-5 w-5" />} />
        <StatCard label="Total Expenses" value={summary.totalExpenses > 0 ? `৳${summary.totalExpenses.toLocaleString()}` : '—'} icon={<TrendingDown className="h-5 w-5" />} />
        <StatCard label="Net Profit" value={`৳${(summary.netProfit ?? 0).toLocaleString()}`} icon={<TrendingUp className="h-5 w-5" />} />
        <StatCard label="Avg Profit Margin" value={`${summary.margin ?? 0}%`} icon={<Percent className="h-5 w-5" />} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-foreground">Revenue vs Expenses</h3>
              <Badge className="bg-muted text-foreground">{periodLabel}</Badge>
            </div>
          </CardHeader>
          <CardContent>
            {monthly.length > 0 ? (
              <AreaChart data={monthly} areas={[
                { dataKey: 'revenue', color: '#3b82f6', name: 'Revenue' },
                { dataKey: 'expenses', color: '#ef4444', name: 'Expenses' },
              ]} />
            ) : (
              <p className="text-sm text-muted-foreground py-10 text-center">No settled revenue in this period yet</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h3 className="text-lg font-semibold text-foreground">Net Profit</h3>
          </CardHeader>
          <CardContent>
            {monthly.length > 0 ? (
              <BarChart data={monthly} bars={[{ dataKey: 'profit', color: '#10b981', name: 'Profit' }]} />
            ) : (
              <p className="text-sm text-muted-foreground py-10 text-center">No settled revenue in this period yet</p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <CardHeader>
            <h3 className="text-lg font-semibold text-foreground">Profit Margin Trend</h3>
          </CardHeader>
          <CardContent>
            {profitMargin.length > 0 ? (
              <LineChart data={profitMargin} lines={[{ dataKey: 'margin', color: '#8b5cf6', name: 'Margin %' }]} />
            ) : (
              <p className="text-sm text-muted-foreground py-10 text-center">No data available</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h3 className="text-lg font-semibold text-foreground">Key Metrics</h3>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="p-3 bg-muted/50 rounded-lg space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Settlements Completed</span>
                <span className="font-medium">{data?.settlementCount ?? 0}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Total VAT Collected</span>
                <span className="font-medium">৳{(summary.totalVat ?? 0).toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Profit Margin</span>
                <span className="font-medium">{summary.margin ?? 0}%</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Net Profit</span>
                <span className="font-medium text-green-600">৳{(summary.netProfit ?? 0).toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Total Revenue</span>
                <span className="font-medium">৳{(summary.totalRevenue ?? 0).toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Monthly Records</span>
                <span className="font-medium">{monthly.length}</span>
              </div>
            </div>
            <div className="p-3 bg-muted rounded-lg flex items-start gap-2">
              <Wallet className="h-4 w-4 text-primary flex-shrink-0 mt-0.5" />
              <p className="text-xs text-primary">
                Expenses are tracked once operational cost data is recorded. Currently only settled merchant revenue is included.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
