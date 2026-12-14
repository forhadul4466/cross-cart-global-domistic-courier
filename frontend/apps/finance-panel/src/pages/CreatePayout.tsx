import React, { useState } from 'react';
import { PageHeader, Card, CardHeader, CardContent, Button, Select, FormField, toast, ConfirmDialog } from '@crosscart/ui';
import { useCreateSettlement, useMerchantLookup } from '@crosscart/hooks';
import { useNavigate } from 'react-router-dom';
import { Wallet, Building2, AlertCircle, CalendarRange } from 'lucide-react';

const PAYMENT_METHODS = ['COD', 'ONLINE', 'WALLET', 'BANK_TRANSFER'];

export default function CreatePayout() {
  const navigate = useNavigate();
  const [merchantId, setMerchantId] = useState('');
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('BANK_TRANSFER');
  const [paymentReference, setPaymentReference] = useState('');
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const createSettlement = useCreateSettlement();

  const { data: merchantsData } = useMerchantLookup({ limit: 100 });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!merchantId || !periodStart || !periodEnd) {
      toast.error('Please fill in all required fields');
      return;
    }
    if (new Date(periodEnd) < new Date(periodStart)) {
      toast.error('Period end must be after period start');
      return;
    }
    try {
      await createSettlement.mutateAsync({
        merchantId,
        periodStart: new Date(periodStart).toISOString(),
        // Include the whole selected end day (backend filters deliveredAt <= periodEnd).
        periodEnd: new Date(`${periodEnd}T23:59:59.999Z`).toISOString(),
        paymentMethod,
        paymentReference: paymentReference || undefined,
      });
      toast.success('Settlement created successfully');
      setMerchantId('');
      setPeriodStart('');
      setPeriodEnd('');
      setPaymentReference('');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to create settlement');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Create Settlement"
        subtitle="Create a settlement batch for delivered parcels of a merchant"
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <h3 className="text-lg font-semibold text-foreground">Settlement Details</h3>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-6">
              <FormField label="Merchant" required>
                <Select value={merchantId} onChange={(e) => setMerchantId(e.target.value)}>
                  <option value="">Select merchant...</option>
                  {(merchantsData?.data ?? []).map((m: any) => (
                    <option key={m.id} value={m.id}>{m.companyName}</option>
                  ))}
                </Select>
              </FormField>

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

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <FormField label="Payment Method" required>
                  <Select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>{m.replace('_', ' ')}</option>
                    ))}
                  </Select>
                </FormField>

                <FormField label="Payment Reference">
                  <input
                    className="block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
                    placeholder="Transaction reference (optional)"
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                  />
                </FormField>
              </div>

              <div className="flex items-center gap-2 text-sm text-amber-600 bg-amber-50 rounded-lg p-3">
                <AlertCircle className="h-4 w-4 flex-shrink-0" />
                <span>The settlement will be created as PENDING and requires approval before processing.</span>
              </div>

              <ConfirmDialog
                open={showCancelConfirm}
                onClose={() => setShowCancelConfirm(false)}
                onConfirm={() => { setMerchantId(''); setPeriodStart(''); setPeriodEnd(''); setPaymentReference(''); navigate('/settlements'); }}
                title="Cancel Settlement Creation"
                message="Are you sure you want to cancel creating this settlement?"
                variant="warning"
                confirmLabel="Yes, Cancel"
              />
              <div className="flex justify-end gap-3">
                <Button type="button" variant="outline" onClick={() => setShowCancelConfirm(true)}>
                  Cancel
                </Button>
                <Button type="submit" loading={createSettlement.isPending} icon={<Wallet className="h-4 w-4" />}>
                  Create Settlement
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
              <Building2 className="h-5 w-5 text-primary flex-shrink-0 mt-0.5" />
              <p>A settlement batches all parcels delivered to a merchant within the selected period.</p>
            </div>
            <div className="flex items-start gap-3 p-3 bg-green-50 rounded-lg">
              <CalendarRange className="h-5 w-5 text-green-500 flex-shrink-0 mt-0.5" />
              <p>Net amount = COD collected + delivery charges − COD fees − VAT.</p>
            </div>
            <div className="border-t pt-4">
              <h4 className="text-sm font-semibold text-muted-foreground mb-2">Workflow</h4>
              <ol className="list-decimal pl-4 space-y-1">
                <li>Create settlement (PENDING)</li>
                <li>Approve from Pending Settlements</li>
                <li>Process payment from Process Settlements</li>
              </ol>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
