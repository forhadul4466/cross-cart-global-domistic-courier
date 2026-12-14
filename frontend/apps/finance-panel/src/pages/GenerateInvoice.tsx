import React, { useState } from 'react';
import { PageHeader, Card, CardHeader, CardContent, Button, Select, FormField, toast, ConfirmDialog } from '@crosscart/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { financeApi } from '@crosscart/api-client';
import { useMerchantLookup } from '@crosscart/hooks';
import { FileText, FileCheck, Info } from 'lucide-react';

export default function GenerateInvoice() {
  const queryClient = useQueryClient();
  const [merchantId, setMerchantId] = useState('');
  const [invoiceType, setInvoiceType] = useState('MONTHLY');
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  const { data: merchantsData } = useMerchantLookup({ limit: 100 });

  const generateInvoice = useMutation({
    mutationFn: (data: { merchantId: string; periodStart: string; periodEnd: string; type?: string }) =>
      financeApi.generateInvoice(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['finance', 'invoices'] });
      toast.success('Invoice generated successfully');
      setMerchantId('');
      setPeriodStart('');
      setPeriodEnd('');
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Failed to generate invoice'),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!merchantId || !periodStart || !periodEnd) {
      toast.error('Please select a merchant and period');
      return;
    }
    if (new Date(periodEnd) < new Date(periodStart)) {
      toast.error('Period end must be after period start');
      return;
    }
    generateInvoice.mutate({
      merchantId,
      type: invoiceType,
      periodStart: new Date(periodStart).toISOString(),
      periodEnd: new Date(`${periodEnd}T23:59:59.999Z`).toISOString(),
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Generate Invoice" subtitle="Create an invoice for a merchant based on delivered parcels in a period" />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <h3 className="text-lg font-semibold text-foreground">Invoice Details</h3>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField label="Merchant" required>
                  <Select value={merchantId} onChange={(e) => setMerchantId(e.target.value)}>
                    <option value="">Select merchant...</option>
                    {(merchantsData?.data ?? []).map((m: any) => (
                      <option key={m.id} value={m.id}>{m.companyName}</option>
                    ))}
                  </Select>
                </FormField>
                <FormField label="Invoice Type">
                  <Select value={invoiceType} onChange={(e) => setInvoiceType(e.target.value)}>
                    <option value="MONTHLY">Monthly</option>
                    <option value="CUSTOM">Custom</option>
                  </Select>
                </FormField>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField label="Period Start" required>
                  <input
                    type="date"
                    value={periodStart}
                    onChange={(e) => setPeriodStart(e.target.value)}
                    className="block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
                  />
                </FormField>
                <FormField label="Period End" required>
                  <input
                    type="date"
                    value={periodEnd}
                    onChange={(e) => setPeriodEnd(e.target.value)}
                    className="block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
                  />
                </FormField>
              </div>

              <ConfirmDialog
                open={showDiscardConfirm}
                onClose={() => setShowDiscardConfirm(false)}
                onConfirm={() => { setMerchantId(''); setPeriodStart(''); setPeriodEnd(''); setInvoiceType('MONTHLY'); }}
                title="Discard Invoice Generation"
                message="Are you sure you want to discard this invoice generation?"
                variant="warning"
                confirmLabel="Yes, Discard"
              />
              <div className="flex justify-end gap-3">
                <Button type="button" variant="outline" onClick={() => setShowDiscardConfirm(true)}>
                  Discard
                </Button>
                <Button type="submit" icon={<FileText className="h-4 w-4" />} loading={generateInvoice.isPending}>
                  Generate Invoice
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h3 className="text-lg font-semibold text-foreground">How it works</h3>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-muted-foreground">
            <div className="flex items-start gap-3 p-3 bg-muted rounded-lg">
              <FileCheck className="h-5 w-5 text-primary flex-shrink-0 mt-0.5" />
              <p>The invoice totals all delivered parcels for the selected merchant within the period.</p>
            </div>
            <div className="flex items-start gap-3 p-3 bg-green-50 rounded-lg">
              <Info className="h-5 w-5 text-green-500 flex-shrink-0 mt-0.5" />
              <p>Amount includes COD fees and delivery charges for the period. View the generated invoice from merchant portal.</p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
