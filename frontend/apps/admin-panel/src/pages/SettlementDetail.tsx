import React from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { financeApi, settlementApi } from '@crosscart/api-client';
import { Card, CardContent, PageHeader, StatusBadge, Spinner, EmptyState, Button, ConfirmDialog, Modal, Input, Select, toast } from '@crosscart/ui';
import { format } from 'date-fns';
import { DollarSign, ArrowLeft, Building2, Package, CheckCircle, Banknote, SlidersHorizontal } from 'lucide-react';

export default function SettlementDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [confirmAction, setConfirmAction] = React.useState<'approve' | 'process' | null>(null);
  const [adjustAmount, setAdjustAmount] = React.useState('');
  const [adjustReason, setAdjustReason] = React.useState('');
  const { data: settlement, isLoading, isError, refetch } = useQuery({
    queryKey: ['settlements', id],
    queryFn: () => financeApi.getSettlementById(id!),
    enabled: !!id,
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['settlements'] });

  const approveMutation = useMutation({
    mutationFn: () => financeApi.approveSettlement(id!),
    onSuccess: () => { toast({ title: 'Settlement approved', type: 'success' }); invalidate(); },
    onError: (err: any) => toast({ title: err?.response?.data?.message || err?.message || 'Failed to approve settlement', type: 'error' }),
  });

  // POST /finance/settlements/:id/process accepts optional paymentMethod /
  // paymentReference. A modal collects them at payout time so every paid
  // settlement carries a real payment record.
  const [payOpen, setPayOpen] = React.useState(false);
  const [payMethod, setPayMethod] = React.useState('BANK_TRANSFER');
  const [payReference, setPayReference] = React.useState('');

  const processMutation = useMutation({
    mutationFn: () => financeApi.processSettlement(id!, {
      paymentMethod: payMethod,
      ...(payReference.trim() ? { paymentReference: payReference.trim() } : {}),
    }),
    onSuccess: () => {
      toast({ title: 'Settlement processed', type: 'success' });
      setPayOpen(false);
      setPayReference('');
      invalidate();
    },
    onError: (err: any) => toast({ title: err?.response?.data?.message || err?.message || 'Failed to process settlement', type: 'error' }),
  });

  // Manual credit/debit on a pending settlement. Amount > 0 credits the
  // merchant, < 0 debits. netAmount updates immediately.
  const adjustMutation = useMutation({
    mutationFn: () => settlementApi.addAdjustment(id!, {
      amount: Number(adjustAmount),
      reason: adjustReason.trim(),
    }),
    onSuccess: () => {
      toast({ title: 'Settlement adjusted', type: 'success' });
      setAdjustAmount('');
      setAdjustReason('');
      invalidate();
    },
    onError: (err: any) => toast({ title: err?.response?.data?.message || err?.message || 'Failed to add adjustment', type: 'error' }),
  });

  if (isLoading) return <div className="flex items-center justify-center h-96"><Spinner size="lg" /></div>;
  if (isError) return <EmptyState title="Failed to load settlement" description="The settlement could not be loaded. Please try again." action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>} />;
  if (!settlement) return <EmptyState title="Settlement not found" description="This settlement does not exist." action={<Button variant="primary" onClick={() => navigate('/finance')}>Back to Finance</Button>} />;

  const parcels = settlement.settlementParcels || [];
  const adjustments: any[] = settlement.adjustments || [];
  const netAmount = Number(settlement.netAmount ?? settlement.amount ?? 0);

  const submitAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(adjustAmount);
    if (!Number.isFinite(amount) || amount === 0) {
      toast({ title: 'Enter a non-zero amount', type: 'error' });
      return;
    }
    if (!adjustReason.trim()) {
      toast({ title: 'Reason is required', type: 'error' });
      return;
    }
    adjustMutation.mutate();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Settlement ${id?.slice(0, 8)}`}
        subtitle={settlement.merchant?.companyName || 'Merchant settlement'}
        onBack={() => navigate('/finance')}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <div className="text-center">
            <div className="w-16 h-16 rounded-full bg-soft-green flex items-center justify-center mx-auto">
              <DollarSign className="h-8 w-8 text-primary" />
            </div>
            <h2 className="mt-4 text-xl font-semibold text-foreground">৳{netAmount.toLocaleString()}</h2>
            <div className="mt-3 flex justify-center">
              <StatusBadge status={settlement.status} />
            </div>
          </div>
          <div className="mt-6 space-y-3 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Total Parcels</span><span className="font-medium text-foreground">{settlement.totalParcels ?? parcels.length ?? 0}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Gross COD</span><span className="text-foreground">৳{(settlement.totalCodAmount || 0).toLocaleString()}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Delivery Charges</span><span className="text-foreground">৳{(settlement.totalDeliveryCharge || 0).toLocaleString()}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">COD Fees</span><span className="text-foreground">৳{(settlement.totalCodFee ?? settlement.totalCodCharge ?? 0).toLocaleString()}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">VAT</span><span className="text-foreground">৳{(settlement.totalVat || 0).toLocaleString()}</span></div>
            {(settlement.returnCharges ?? 0) > 0 && (
              <div className="flex justify-between"><span className="text-muted-foreground">Return Charges</span><span className="text-foreground">−৳{(settlement.returnCharges || 0).toLocaleString()}</span></div>
            )}
            <div className="flex justify-between"><span className="text-muted-foreground">Created</span><span className="text-foreground">{settlement.createdAt ? format(new Date(settlement.createdAt), 'MMM d, yyyy') : '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Approved</span><span className="text-foreground">{settlement.approvedAt ? format(new Date(settlement.approvedAt), 'MMM d, yyyy') : '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Processed</span><span className="text-foreground">{settlement.processedAt ? format(new Date(settlement.processedAt), 'MMM d, yyyy') : '—'}</span></div>
          </div>

          {settlement.status === 'PENDING' && (
            <div className="mt-6 flex justify-center">
              <Button variant="primary" icon={<CheckCircle className="h-4 w-4" />} onClick={() => setConfirmAction('approve')}>
                Approve Settlement
              </Button>
            </div>
          )}
          {settlement.status === 'APPROVED' && (
            <div className="mt-6 flex justify-center">
              <Button variant="primary" icon={<Banknote className="h-4 w-4" />} onClick={() => setPayOpen(true)}>
                Mark as Paid
              </Button>
            </div>
          )}
        </Card>

        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardContent>
              <div className="flex items-center gap-2 mb-3">
                <Building2 className="h-4 w-4 text-primary" />
                <h3 className="font-semibold text-foreground">Merchant</h3>
              </div>
              <p className="font-medium text-foreground">{settlement.merchant?.companyName || '—'}</p>
              <p className="text-xs text-muted-foreground">Merchant ID: {settlement.merchant?.id?.slice(0, 10) || settlement.merchantId || '—'}</p>
              {settlement.periodStart && settlement.periodEnd && (
                <p className="text-xs text-muted-foreground mt-2">Period: {format(new Date(settlement.periodStart), 'MMM d')} – {format(new Date(settlement.periodEnd), 'MMM d, yyyy')}</p>
              )}
            </CardContent>
          </Card>

          {(settlement.status === 'PENDING' || adjustments.length > 0) && (
            <Card>
              <CardContent>
                <div className="flex items-center gap-2 mb-3">
                  <SlidersHorizontal className="h-4 w-4 text-primary" />
                  <h3 className="font-semibold text-foreground">Adjustments</h3>
                </div>

                {adjustments.length > 0 && (
                  <dl className="divide-y divide-border text-sm mb-4">
                    {adjustments.map((a: any, i: number) => (
                      <div key={i} className="flex justify-between gap-4 py-2">
                        <div>
                          <dt className="text-foreground font-medium">{a.amount > 0 ? '+' : ''}৳{Number(a.amount).toLocaleString()}</dt>
                          <dd className="text-xs text-muted-foreground">{a.reason}{a.at ? ` · ${format(new Date(a.at), 'MMM d, yyyy')}` : ''}</dd>
                        </div>
                      </div>
                    ))}
                  </dl>
                )}

                {settlement.status === 'PENDING' ? (
                  <form onSubmit={submitAdjustment} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                    <Input
                      label="Amount (৳)"
                      type="number"
                      value={adjustAmount}
                      onChange={(e) => setAdjustAmount(e.target.value)}
                      placeholder="+100 credit / -50 debit"
                    />
                    <Input
                      label="Reason"
                      value={adjustReason}
                      onChange={(e) => setAdjustReason(e.target.value)}
                      placeholder="e.g. Goodwill compensation"
                    />
                    <Button type="submit" variant="outline" isLoading={adjustMutation.isPending}>
                      Add Adjustment
                    </Button>
                  </form>
                ) : (
                  <p className="text-sm text-muted-foreground">Adjustments are locked once the settlement is approved.</p>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardContent>
              <div className="flex items-center gap-2 mb-3">
                <Package className="h-4 w-4 text-primary" />
                <h3 className="font-semibold text-foreground">Settlement Parcels ({parcels.length})</h3>
              </div>
              {parcels.length === 0 ? (
                <p className="text-sm text-muted-foreground">No parcels in this settlement.</p>
              ) : (
                <div className="divide-y divide-border">
                  {parcels.map((sp: any) => (
                    <div key={sp.id} className="flex items-center justify-between py-2.5 text-sm">
                      <span className="font-mono text-primary">{sp.parcel?.trackingNumber || sp.parcel?.id?.slice(0, 8)}</span>
                      <span className="text-foreground">{sp.parcel?.recipientName || '—'}</span>
                      <span className="text-muted-foreground">{sp.parcel?.codAmount ? `৳${sp.parcel.codAmount}` : '—'}</span>
                      <StatusBadge status={sp.parcel?.status} />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={confirmAction === 'approve'}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => approveMutation.mutate()}
        title="Approve settlement"
        message={`Approve this settlement of ৳${netAmount.toLocaleString()}?`}
        variant="info"
        confirmLabel="Approve"
        isLoading={approveMutation.isPending}
      />

      <Modal open={payOpen} onClose={() => setPayOpen(false)} title="Mark Settlement as Paid" size="sm">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Release ৳{netAmount.toLocaleString()} to {settlement.merchant?.companyName || 'the merchant'}?
            The wallet is credited exactly once and cannot be reversed.
          </p>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Payment Method *</label>
            <Select value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="ONLINE">Online</option>
              <option value="WALLET">Wallet</option>
              <option value="COD">COD</option>
            </Select>
          </div>
          <Input
            label="Transaction reference (optional)"
            value={payReference}
            onChange={(e) => setPayReference(e.target.value)}
            placeholder="e.g. bank slip / transaction id"
          />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setPayOpen(false)}>Cancel</Button>
            <Button variant="primary" icon={<Banknote className="h-4 w-4" />} isLoading={processMutation.isPending} onClick={() => processMutation.mutate()}>
              Mark as Paid
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
