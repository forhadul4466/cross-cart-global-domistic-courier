import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { financeApi } from '@crosscart/api-client';
import { Card, CardContent, PageHeader, Badge, Spinner, EmptyState, Button } from '@crosscart/ui';
import { format } from 'date-fns';
import { FileText, ArrowLeft, Building2, Printer, Download } from 'lucide-react';
import { toast } from '@crosscart/ui';

const statusConfig: Record<string, { label: string; variant: 'blue' | 'green' | 'amber' | 'red' | 'gray' }> = {
  DRAFT: { label: 'Draft', variant: 'gray' },
  ISSUED: { label: 'Issued', variant: 'blue' },
  PAID: { label: 'Paid', variant: 'green' },
  OVERDUE: { label: 'Overdue', variant: 'red' },
  CANCELLED: { label: 'Cancelled', variant: 'gray' },
};

export default function InvoiceDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [pdfDownloading, setPdfDownloading] = useState(false);
  const { data: invoice, isLoading, isError, refetch } = useQuery({
    queryKey: ['invoices', id],
    queryFn: () => financeApi.getInvoice(id!),
    enabled: !!id,
  });

  const handleDownloadPdf = async () => {
    if (pdfDownloading) return;
    setPdfDownloading(true);
    try {
      await financeApi.downloadInvoicePdf(id!, invoice?.invoiceNumber);
      toast({ title: 'Invoice PDF downloaded', type: 'success' });
    } catch {
      toast({ title: 'Failed to download invoice PDF', type: 'error' });
    } finally {
      setPdfDownloading(false);
    }
  };

  if (isLoading) return <div className="flex items-center justify-center h-96"><Spinner size="lg" /></div>;
  if (isError) return <EmptyState title="Failed to load invoice" description="The invoice could not be loaded. Please try again." action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>} />;
  if (!invoice) return <EmptyState title="Invoice not found" description="This invoice does not exist." action={<Button variant="primary" onClick={() => navigate('/invoices')}>Back to Invoices</Button>} />;

  const conf = statusConfig[invoice.status] || { label: invoice.status, variant: 'gray' as const };
  const items = invoice.items || invoice.lines || [];

  const handlePrint = async () => {
    try {
      const html = await financeApi.getInvoiceHtml(id!);
      const blob = new Blob([html], { type: 'text/html' });
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      toast({ title: 'Failed to load invoice', type: 'error' });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={invoice.invoiceNumber || `Invoice ${id?.slice(0, 8)}`}
        subtitle={invoice.merchant?.companyName || 'Merchant invoice'}
        onBack={() => navigate('/invoices')}
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" icon={<Printer className="h-4 w-4" />} onClick={handlePrint}>Print</Button>
            <Button variant="primary" icon={<Download className="h-4 w-4" />} onClick={handleDownloadPdf} isLoading={pdfDownloading} disabled={pdfDownloading}>Download PDF</Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <div className="text-center">
            <div className="w-16 h-16 rounded-full bg-soft-green flex items-center justify-center mx-auto">
              <FileText className="h-8 w-8 text-primary" />
            </div>
            <h2 className="mt-4 text-xl font-semibold text-foreground">৳{(invoice.total || 0).toLocaleString()}</h2>
            <div className="mt-3 flex justify-center gap-2">
              <Badge variant={conf.variant}>{conf.label}</Badge>
              <Badge variant="purple">{invoice.type || '—'}</Badge>
            </div>
          </div>
          <div className="mt-6 space-y-3 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span className="text-foreground">৳{(invoice.subtotal || 0).toLocaleString()}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">VAT</span><span className="text-foreground">৳{(invoice.vat || 0).toLocaleString()}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Period</span><span className="text-foreground">{invoice.periodStart ? `${format(new Date(invoice.periodStart), 'MMM d')} – ${invoice.periodEnd ? format(new Date(invoice.periodEnd), 'MMM d, yyyy') : ''}` : '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Due Date</span><span className="text-foreground">{invoice.dueDate ? format(new Date(invoice.dueDate), 'MMM d, yyyy') : '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Created</span><span className="text-foreground">{invoice.createdAt ? format(new Date(invoice.createdAt), 'MMM d, yyyy') : '—'}</span></div>
          </div>
        </Card>

        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardContent>
              <div className="flex items-center gap-2 mb-3">
                <Building2 className="h-4 w-4 text-primary" />
                <h3 className="font-semibold text-foreground">Bill To</h3>
              </div>
              <p className="font-medium text-foreground">{invoice.merchant?.companyName || invoice.merchant?.tradeName || '—'}</p>
              <p className="text-xs text-muted-foreground">{invoice.merchant?.address || ''}{invoice.merchant?.district ? `, ${invoice.merchant.district}` : ''}</p>
              <p className="text-xs text-muted-foreground">{invoice.merchant?.phone || ''}{invoice.merchant?.email ? ` · ${invoice.merchant.email}` : ''}</p>
            </CardContent>
          </Card>

          <Card>
            <CardContent>
              <h3 className="font-semibold text-foreground mb-3">Line Items</h3>
              {items.length === 0 ? (
                <p className="text-sm text-muted-foreground">No line items.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-xs text-muted-foreground">
                        <th className="py-2 pr-4">Description</th>
                        <th className="py-2 pr-4 text-right">Qty</th>
                        <th className="py-2 pr-4 text-right">Unit Price</th>
                        <th className="py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item: any, i: number) => (
                        <tr key={i} className="border-b border-border">
                          <td className="py-2.5 pr-4 text-foreground">{item.description || item.label || '—'}</td>
                          <td className="py-2.5 pr-4 text-right text-foreground">{item.quantity ?? item.qty ?? '—'}</td>
                          <td className="py-2.5 pr-4 text-right text-foreground">৳{(item.unitPrice ?? item.rate ?? item.price ?? 0).toLocaleString()}</td>
                          <td className="py-2.5 text-right font-medium text-foreground">৳{(item.amount ?? item.total ?? 0).toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-border text-sm">
                        <td colSpan={3} className="py-2.5 pr-4 text-right text-muted-foreground">Total</td>
                        <td className="py-2.5 text-right font-semibold text-foreground">৳{(invoice.total || 0).toLocaleString()}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
