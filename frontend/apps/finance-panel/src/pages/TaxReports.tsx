import React, { useState } from 'react';
import { PageHeader, Card, CardContent, DataTable, Badge, Spinner, Button, toast, Input } from '@crosscart/ui';
import { useTaxReport } from '@crosscart/hooks';
import { reportingApi } from '@crosscart/api-client';
import { ColumnDef } from '@tanstack/react-table';
import { FileSpreadsheet, FileDown } from 'lucide-react';
import { format } from 'date-fns';

interface TaxRecord {
  id: string;
  settlementId?: string;
  entityName: string;
  entityType: string;
  grossRevenue: number;
  taxableAmount: number;
  taxRate: number;
  taxAmount: number;
  status: string;
  filedDate: string;
}

const statusColors: Record<string, string> = {
  FILED: 'bg-green-100 text-green-800',
  PENDING: 'bg-yellow-100 text-yellow-800',
};

export default function TaxReports() {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const { data, isLoading, isError, refetch } = useTaxReport({
    ...(fromDate ? { fromDate } : {}),
    ...(toDate ? { toDate } : {}),
  });
  const [exporting, setExporting] = useState<'xlsx' | 'pdf' | null>(null);
  const [search, setSearch] = useState('');

  const handleExportXlsx = () => {
    const records = data?.records ?? [];
    if (records.length === 0) {
      toast.info('No data to export');
      return;
    }
    const headers = ['Entity Name', 'Type', 'Gross Revenue', 'Taxable Amount', 'Tax Rate', 'Tax Amount', 'Status', 'Filed Date'];
    const rowsCsv = records.map((r: any) => [
      r.entityName || '',
      r.entityType || '',
      (r.grossRevenue ?? 0).toLocaleString(),
      (r.taxableAmount ?? 0).toLocaleString(),
      (r.taxRate ?? 0),
      (r.taxAmount ?? 0).toLocaleString(),
      r.status || '',
      r.filedDate ? format(new Date(r.filedDate), 'MMM d, yyyy') : '',
    ]);
    const csvContent = [
      headers.join(','),
      ...rowsCsv.map((row: any[]) => row.map((cell: any) => `"${cell}"`).join(',')),
    ].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', 'data:text/csv;charset=utf-8,' + encodeURIComponent(csvContent));
    link.setAttribute('download', 'tax-records.csv');
    link.click();
    toast.success('Tax records exported to CSV');
  }

  const handleDownloadSummaryPdf = async () => {
    setExporting('pdf');
    try {
      await reportingApi.downloadSummaryPdf({ fromDate, toDate });
      toast.success('Summary PDF downloaded');
    } catch {
      toast.error('Failed to export PDF');
    } finally {
      setExporting(null);
    }
  };

  const summary = data?.summary ?? {};
  const records: TaxRecord[] = (data?.records ?? []).map((r: any, i: number) => ({ id: r.settlementId || String(i), ...r }));
  const filteredRecords = records.filter((record) => {
    const term = search.trim().toLowerCase();
    if (!term) return true;
    return [record.entityName, record.entityType, record.status]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(term);
  });

  const columns: ColumnDef<TaxRecord>[] = [
    { header: 'Entity', accessorKey: 'entityName', enableSorting: true },
    {
      header: 'Type',
      accessorKey: 'entityType',
      cell: ({ row }) => <Badge className={row.original.entityType === 'Company' ? 'bg-purple-100 text-purple-800' : row.original.entityType === 'Merchant' ? 'bg-muted text-foreground' : 'bg-teal-100 text-teal-800'}>{row.original.entityType}</Badge>,
    },
    {
      header: 'Gross Revenue',
      accessorKey: 'grossRevenue',
      enableSorting: true,
      cell: ({ row }) => `৳${(row.original.grossRevenue ?? 0).toLocaleString()}`,
    },
    {
      header: 'Taxable Amount',
      accessorKey: 'taxableAmount',
      cell: ({ row }) => `৳${(row.original.taxableAmount ?? 0).toLocaleString()}`,
    },
    {
      header: 'Rate',
      accessorKey: 'taxRate',
      cell: ({ row }) => <span className="font-medium">{row.original.taxRate}%</span>,
    },
    {
      header: 'Tax Amount',
      accessorKey: 'taxAmount',
      enableSorting: true,
      cell: ({ row }) => <span className="font-semibold text-red-600">৳{(row.original.taxAmount ?? 0).toLocaleString()}</span>,
    },
    {
      header: 'Status',
      accessorKey: 'status',
      cell: ({ row }) => <Badge className={statusColors[row.original.status] ?? ''}>{row.original.status}</Badge>,
    },
    {
      header: 'Filed Date',
      accessorKey: 'filedDate',
      cell: ({ row }) => row.original.filedDate ? format(new Date(row.original.filedDate), 'MMM d, yyyy') : '-',
    },
  ];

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
        <p className="text-muted-foreground">Could not load tax records.</p>
        <Button variant="outline" className="mt-4" onClick={() => refetch()}>Retry</Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tax Reports"
        subtitle="Tax reporting and compliance data from settled merchant payouts"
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
          Export CSV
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

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="text-center">
            <p className="text-sm text-muted-foreground">Total Tax Filed</p>
            <p className="text-2xl font-bold text-foreground">৳{(summary.totalTaxFiled ?? 0).toLocaleString()}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="text-center">
            <p className="text-sm text-muted-foreground">Pending Filing</p>
            <p className="text-2xl font-bold text-amber-600">{summary.pendingFiling ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="text-center">
            <p className="text-sm text-muted-foreground">Active Period</p>
            <p className="text-2xl font-bold">{summary.activePeriod ?? 'All time'}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="text-center">
            <p className="text-sm text-muted-foreground">Records</p>
            <p className="text-2xl font-bold text-primary">{records.filter(r => r.settlementId).length}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={filteredRecords}
            isError={isError}
            onRetry={refetch}
            pageSize={20}
            emptyMessage="No tax records for this period"
            toolbar={
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  placeholder="Search entities..."
                  value={search}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearch(e.target.value)}
                  className="w-full sm:w-48 rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
                />
              </div>
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}
