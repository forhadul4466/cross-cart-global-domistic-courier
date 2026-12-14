import React, { useState } from 'react';
import { PageHeader, DataTable, Badge, Card, CardContent, Button, Modal, Spinner, Select, Input, toast } from '@crosscart/ui';
import { useFinanceInvoices, usePagination, useMerchantLookup, useCurrentUser } from '@crosscart/hooks';
import { financeApi } from '@crosscart/api-client';
import { UserRole } from '@crosscart/types';
import { ColumnDef } from '@tanstack/react-table';
import { Eye, Download, ExternalLink, Bell, Send, Ban, CheckCircle, FilePlus } from 'lucide-react';
import { format } from 'date-fns';
import { invoiceAmount, merchantLabel, money, safeDate } from '../lib/format';

interface Invoice {
  id: string;
  invoiceNumber: string;
  merchantId: string;
  merchant: { id: string; companyName?: string; phone?: string } | null;
  totalAmount: number;
  status: string;
  type: string;
  dueDate: string;
  createdAt: string;
}

const statusColors: Record<string, string> = {
  PAID: 'bg-green-100 text-green-800',
  SENT: 'bg-muted text-foreground',
  PENDING: 'bg-yellow-100 text-yellow-800',
  OVERDUE: 'bg-red-100 text-red-800',
  CANCELLED: 'bg-muted text-foreground',
};

export default function Invoices() {
  const { page, setPage, limit } = usePagination(1, 20);
  const [status, setStatus] = useState('');
  const [merchantId, setMerchantId] = useState('');
  const [search, setSearch] = useState('');
  const { data, isLoading, isError, refetch } = useFinanceInvoices({
    page,
    limit,
    ...(status ? { status } : {}),
    ...(merchantId ? { merchantId } : {}),
    ...(search ? { search } : {}),
  });
  const { data: merchantsData } = useMerchantLookup({ limit: 100 });
  const user = useCurrentUser();
  const canManage =
    user?.role === UserRole.SUPER_ADMIN ||
    user?.role === UserRole.ADMIN ||
    user?.role === UserRole.FINANCE_MANAGER;
  const [selected, setSelected] = useState<Invoice | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkMerchantIds, setBulkMerchantIds] = useState<string[]>([]);
  const [bulkStart, setBulkStart] = useState('');
  const [bulkEnd, setBulkEnd] = useState('');

  const invoices: Invoice[] = data?.data ?? [];

  const runInvoiceAction = async (invoice: Invoice, action: 'send' | 'remind' | 'paid' | 'cancel' | 'overdue', message: string) => {
    setBusyId(invoice.id);
    try {
      if (action === 'send') await financeApi.sendInvoice(invoice.id);
      else if (action === 'remind') await financeApi.remindInvoice(invoice.id);
      else {
        await financeApi.updateInvoiceStatus(invoice.id, {
          status: action === 'paid' ? 'PAID' : action === 'cancel' ? 'CANCELLED' : 'OVERDUE',
        });
      }
      toast.success(message);
      await refetch();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Invoice action failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkGenerate = async () => {
    if (bulkMerchantIds.length === 0 || !bulkStart || !bulkEnd) {
      toast.error('Select merchants and a period');
      return;
    }
    setBusyId('bulk');
    try {
      const result = await financeApi.bulkGenerateInvoices({
        merchantIds: bulkMerchantIds,
        periodStart: new Date(bulkStart).toISOString(),
        periodEnd: new Date(`${bulkEnd}T23:59:59.999Z`).toISOString(),
      });
      toast.success(`${result.created} invoice(s) created${result.failed ? `, ${result.failed} failed` : ''}`);
      setBulkOpen(false);
      setBulkMerchantIds([]);
      await refetch();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Bulk invoice generation failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkOverdue = async () => {
    setBusyId('overdue');
    try {
      const result = await financeApi.markOverdueInvoices();
      toast.success(`${result.updated} invoice(s) marked overdue`);
      await refetch();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to update overdue invoices');
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadPdf = async (invoice: Invoice) => {
    setDownloadingId(invoice.id);
    try {
      await financeApi.downloadInvoicePdf(invoice.id, invoice.invoiceNumber);
      toast.success('Invoice PDF downloaded');
    } catch {
      toast.error('Failed to download invoice PDF');
    } finally {
      setDownloadingId(null);
    }
  };

  const openInvoiceHtml = async (invoice: Invoice) => {
    try {
      const html = await financeApi.getInvoiceHtml(invoice.id);
      const win = window.open('', '_blank');
      if (!win) {
        toast.error('Popup blocked — allow popups to view the invoice');
        return;
      }
      win.document.write(html);
      win.document.close();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to render invoice');
    }
  };

  const columns: ColumnDef<Invoice>[] = [
    { header: 'Invoice #', accessorKey: 'invoiceNumber', enableSorting: true },
    {
      header: 'Merchant',
      accessorKey: 'merchant.companyName',
      enableSorting: true,
      cell: ({ row }) => merchantLabel(row.original),
    },
    {
      header: 'Amount',
      accessorKey: 'totalAmount',
      enableSorting: true,
      cell: ({ row }) => <span className="font-semibold">{money(invoiceAmount(row.original))}</span>,
    },
    {
      header: 'Status',
      accessorKey: 'status',
      cell: ({ row }) => <Badge className={statusColors[row.original.status] ?? ''}>{row.original.status}</Badge>,
    },
    { header: 'Type', accessorKey: 'type' },
    {
      header: 'Due Date',
      accessorKey: 'dueDate',
      cell: ({ row }) => safeDate(row.original.dueDate),
    },
    {
      header: 'Created',
      accessorKey: 'createdAt',
      cell: ({ row }) => safeDate(row.original.createdAt),
    },
    {
      header: 'Actions',
      id: 'actions',
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            icon={<Eye className="h-4 w-4" />}
            onClick={() => setSelected(row.original)}
          >
            View
          </Button>
          <Button
            variant="outline"
            size="sm"
            icon={<Download className="h-4 w-4" />}
            onClick={() => handleDownloadPdf(row.original)}
            loading={downloadingId === row.original.id}
          >
            PDF
          </Button>
          {canManage && ['PENDING', 'SENT', 'OVERDUE'].includes(row.original.status) ? (
            <>
              {row.original.status !== 'SENT' ? (
                <Button size="sm" variant="ghost" icon={<Send className="h-4 w-4" />} isLoading={busyId === row.original.id} onClick={() => runInvoiceAction(row.original, 'send', 'Invoice email sent')}>
                  Send
                </Button>
              ) : null}
              <Button size="sm" variant="ghost" icon={<Bell className="h-4 w-4" />} onClick={() => runInvoiceAction(row.original, 'remind', 'Reminder sent')}>
                Remind
              </Button>
              <Button size="sm" variant="success" icon={<CheckCircle className="h-4 w-4" />} onClick={() => runInvoiceAction(row.original, 'paid', 'Invoice marked paid')}>
                Paid
              </Button>
              <Button size="sm" variant="ghost" icon={<Ban className="h-4 w-4" />} onClick={() => runInvoiceAction(row.original, 'cancel', 'Invoice cancelled')}>
                Cancel
              </Button>
            </>
          ) : null}
        </div>
      ),
    },
  ];

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="All Invoices"
        subtitle="View, send, remind, cancel and reconcile merchant invoices"
        actions={canManage ? (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" isLoading={busyId === 'overdue'} onClick={handleMarkOverdue}>Mark overdue</Button>
            <Button size="sm" icon={<FilePlus className="h-4 w-4" />} onClick={() => setBulkOpen(true)}>Bulk invoices</Button>
          </div>
        ) : undefined}
      />

      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={invoices}
            isLoading={isLoading}
            isError={isError}
            onRetry={refetch}
            total={data?.meta?.total}
            page={page}
            onPageChange={setPage}
            pageSize={limit}
            onExport={() => {
    const rows = invoices;
    if (rows.length === 0) {
      toast.info('No data to export');
      return;
    }
    // Build CSV
    const headers = ['Invoice #', 'Merchant', 'Amount', 'Status', 'Type', 'Due Date', 'Created'];
    const rowsCsv = rows.map((r: any) => [
      r.invoiceNumber,
      r.merchant?.companyName || r.merchantId || '',
      r.totalAmount?.toLocaleString() || '0',
      r.status,
      r.type || '',
      r.dueDate || '',
      r.createdAt ? format(new Date(r.createdAt), 'MMM d, yyyy') : '',
    ]);
    const csvContent = [
      headers.join(','),
      ...rowsCsv.map((row) => row.map((cell) => `"${cell}"`).join(',')),
    ].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', 'data:text/csv;charset=utf-8,' + encodeURIComponent(csvContent));
    link.setAttribute('download', 'invoices.csv');
    link.click();
    toast.success('Invoices exported to CSV');
  }}
            emptyMessage="No invoices generated yet"
            toolbar={
              <div className="flex flex-col gap-2 sm:flex-row">
                <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="w-full sm:w-40">
                  <option value="">All statuses</option>
                  <option value="PENDING">Pending</option>
                  <option value="PAID">Paid</option>
                  <option value="SENT">Sent</option>
                  <option value="OVERDUE">Overdue</option>
                  <option value="CANCELLED">Cancelled</option>
                </Select>
                <Select value={merchantId} onChange={(e) => { setMerchantId(e.target.value); setPage(1); }} className="w-full sm:w-56">
                  <option value="">All merchants</option>
                  {(merchantsData?.data ?? []).map((m: any) => (
                    <option key={m.id} value={m.id}>{m.companyName || m.tradeName || m.phone}</option>
                  ))}
                </Select>
                <Input
                  placeholder="Search invoices..."
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  className="w-full sm:w-48 rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
                />
              </div>
            }
          />
        </CardContent>
      </Card>

      <Modal open={!!selected} onClose={() => setSelected(null)} title={`Invoice ${selected?.invoiceNumber ?? ''}`}>
        {selected && (
          <div className="space-y-3 text-sm">
            <div className="bg-muted/50 rounded-lg p-4 space-y-2">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Merchant</span>
                <span className="font-medium">{merchantLabel(selected)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Type</span>
                <span>{selected.type}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Status</span>
                <Badge className={statusColors[selected.status] ?? ''}>{selected.status}</Badge>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Amount</span>
                <span className="font-semibold">{money(invoiceAmount(selected))}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Due Date</span>
                <span>{safeDate(selected.dueDate)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Created</span>
                <span>{safeDate(selected.createdAt)}</span>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" icon={<ExternalLink className="h-4 w-4" />} onClick={() => openInvoiceHtml(selected)}>
                Open printable invoice
              </Button>
              <Button variant="outline" onClick={() => setSelected(null)}>Close</Button>
            </div>
          </div>
        )}
      </Modal>
      <Modal open={bulkOpen} onClose={() => setBulkOpen(false)} title="Bulk Generate Invoices">
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium">Period start</label>
              <input type="date" value={bulkStart} onChange={(event) => setBulkStart(event.target.value)} className="w-full rounded-lg border border-border px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Period end</label>
              <input type="date" value={bulkEnd} onChange={(event) => setBulkEnd(event.target.value)} className="w-full rounded-lg border border-border px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <p className="mb-2 text-sm font-medium">Merchants ({bulkMerchantIds.length} selected)</p>
            <div className="max-h-56 overflow-y-auto rounded-lg border border-border divide-y divide-border">
              {(merchantsData?.data ?? []).map((merchant: any) => (
                <label key={merchant.id} className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm hover:bg-accent/50">
                  <input
                    type="checkbox"
                    checked={bulkMerchantIds.includes(merchant.id)}
                    onChange={(event) => setBulkMerchantIds((current) => event.target.checked ? [...current, merchant.id] : current.filter((id) => id !== merchant.id))}
                  />
                  <span>{merchant.companyName || merchant.phone}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setBulkOpen(false)}>Cancel</Button>
            <Button variant="primary" isLoading={busyId === 'bulk'} onClick={handleBulkGenerate}>Generate {bulkMerchantIds.length || ''}</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
