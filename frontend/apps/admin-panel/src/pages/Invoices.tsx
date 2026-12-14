import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { financeApi, merchantsApi } from '@crosscart/api-client';
import { DataTable, Button, PageHeader, Card, Select, Modal, Badge, Input, toast } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { Plus, FileText, ExternalLink, Download } from 'lucide-react';
import { format } from 'date-fns';

const columnHelper = createColumnHelper<any>();

const statusConfig: Record<string, { label: string; variant: 'blue' | 'green' | 'amber' | 'red' | 'gray' }> = {
  DRAFT: { label: 'Draft', variant: 'gray' },
  ISSUED: { label: 'Issued', variant: 'blue' },
  PAID: { label: 'Paid', variant: 'green' },
  OVERDUE: { label: 'Overdue', variant: 'red' },
  CANCELLED: { label: 'Cancelled', variant: 'gray' },
};

const typeOptions = [
  { value: 'MONTHLY', label: 'Monthly' },
  { value: 'CUSTOM', label: 'Custom' },
];

export default function Invoices() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [showGenerate, setShowGenerate] = useState(false);
  const [merchantId, setMerchantId] = useState('');
  const [type, setType] = useState('MONTHLY');
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['invoices'] });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['invoices', page, search],
    queryFn: () => financeApi.listInvoices({ page, limit: 20, ...(search ? { search } : {}) }),
  });
  const invoices = data?.data ?? [];

  const { data: merchantsData } = useQuery({
    queryKey: ['merchants-options'],
    queryFn: () => merchantsApi.list({ page: 1, limit: 100 }),
  });
  const merchants = merchantsData?.data ?? [];

  const generateMutation = useMutation({
    mutationFn: (payload: any) => financeApi.generateInvoice(payload),
    onSuccess: () => { toast({ title: 'Invoice generated', type: 'success' }); setShowGenerate(false); setMerchantId(''); setPeriodStart(''); setPeriodEnd(''); invalidate(); },
    onError: () => toast({ title: 'Failed to generate invoice', type: 'error' }),
  });

  const [pdfDownloadingId, setPdfDownloadingId] = useState<string | null>(null);

  const handleDownloadPdf = async (id: string, invoiceNumber?: string) => {
    if (pdfDownloadingId) return;
    setPdfDownloadingId(id);
    try {
      await financeApi.downloadInvoicePdf(id, invoiceNumber);
      toast({ title: 'Invoice PDF downloaded', type: 'success' });
    } catch {
      toast({ title: 'Failed to download invoice PDF', type: 'error' });
    } finally {
      setPdfDownloadingId(null);
    }
  };

  const handleGenerate = () => {
    if (!merchantId || !periodStart || !periodEnd) {
      toast({ title: 'Merchant, period start and period end are required', type: 'error' });
      return;
    }
    generateMutation.mutate({ merchantId, type, periodStart, periodEnd });
  };

  const columns = useMemo(() => [
    columnHelper.accessor('invoiceNumber', { header: 'Invoice #', cell: (info) => <span className="font-mono text-sm font-medium text-primary">{info.getValue()}</span> }),
    columnHelper.accessor('merchant.companyName', { header: 'Merchant', cell: (info) => {
      const row = info.row.original;
      return (
        <div>
          <p className="font-medium text-foreground">{row.merchant?.companyName || '—'}</p>
          <p className="text-xs text-muted-foreground">{row.merchant?.phone}</p>
        </div>
      );
    }}),
    columnHelper.accessor('type', { header: 'Type', cell: (info) => <Badge variant="purple">{info.getValue()}</Badge> }),
    columnHelper.accessor('periodStart', { header: 'Period', cell: (info) => {
      const row = info.row.original;
      return `${row.periodStart ? format(new Date(row.periodStart), 'MMM d') : '—'} – ${row.periodEnd ? format(new Date(row.periodEnd), 'MMM d, yyyy') : '—'}`;
    }}),
    columnHelper.accessor('subtotal', { header: 'Subtotal', cell: (info) => `৳${info.getValue()?.toLocaleString() || '0'}` }),
    columnHelper.accessor('vat', { header: 'VAT', cell: (info) => `৳${info.getValue()?.toLocaleString() || '0'}` }),
    columnHelper.accessor('total', { header: 'Total', cell: (info) => <span className="font-semibold">৳{info.getValue()?.toLocaleString()}</span> }),
    columnHelper.accessor('status', { header: 'Status', cell: (info) => {
      const conf = statusConfig[info.getValue()] || { label: info.getValue(), variant: 'gray' as const };
      return <Badge variant={conf.variant}>{conf.label}</Badge>;
    }}),
    columnHelper.accessor('createdAt', { header: 'Created', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy') : '—' }),
    columnHelper.display({ id: 'actions', header: 'Actions', cell: (info) => {
      const id = info.row.original.id;
      const openInvoice = async () => {
        try {
          const html = await financeApi.getInvoiceHtml(id);
          const blob = new Blob([html], { type: 'text/html' });
          const url = URL.createObjectURL(blob);
          window.open(url, '_blank');
          setTimeout(() => URL.revokeObjectURL(url), 60000);
        } catch {
          toast({ title: 'Failed to load invoice', type: 'error' });
        }
      };
      return (
        <div onClick={(e) => e.stopPropagation()} className="flex items-center gap-1">
          <Button variant="ghost" size="xs" icon={<ExternalLink className="h-4 w-4 text-primary" />} title="View invoice" onClick={openInvoice} />
          <Button variant="ghost" size="xs" icon={<Download className="h-4 w-4 text-success" />} title="Download PDF" onClick={() => handleDownloadPdf(id, info.row.original.invoiceNumber)} isLoading={pdfDownloadingId === id} disabled={!!pdfDownloadingId} />
        </div>
      );
    }}),
  ], [handleDownloadPdf, pdfDownloadingId]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Invoices"
        subtitle="Generate and manage merchant invoices"
        actions={
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setShowGenerate(true)}>
            Generate Invoice
          </Button>
        }
      />

      <DataTable
        columns={columns}
        data={invoices}
        isLoading={isLoading}
          isError={isError}
          onRetry={() => refetch()}
        total={data?.meta?.total}
        page={page}
        onPageChange={setPage}
        emptyMessage="No invoices found"
        onRowClick={(row) => navigate(`/invoices/${row.id}`)}
        searchable
        searchPlaceholder="Search by invoice number or merchant name..."
        onSearch={(q) => { setSearch(q); setPage(1); }}
      />

      <Modal open={showGenerate} onClose={() => setShowGenerate(false)} title="Generate Invoice" size="md">
        <div className="space-y-4">
          <Select
            label="Merchant *"
            placeholder="Select a merchant"
            options={merchants.map((m: any) => ({ value: m.id, label: m.companyName }))}
            value={merchantId}
            onChange={(e) => setMerchantId(e.target.value)}
          />
          <Select label="Type *" options={typeOptions} value={type} onChange={(e) => setType(e.target.value)} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Period Start *" type="date" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} />
            <Input label="Period End *" type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={() => setShowGenerate(false)}>Cancel</Button>
            <Button variant="primary" icon={<FileText className="h-4 w-4" />} onClick={handleGenerate} isLoading={generateMutation.isPending}>
              Generate
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
