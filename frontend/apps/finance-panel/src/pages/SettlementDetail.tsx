import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { financeApi, settlementApi } from '@crosscart/api-client';
import { useCurrentUser, usePaySettlementPartial, useSettlementDisputes, useCreateSettlementDispute, useResolveSettlementDispute } from '@crosscart/hooks';
import { Card, CardContent, PageHeader, Badge, Button, Input, Select, Modal, toast } from '@crosscart/ui';
import { UserRole } from '@crosscart/types';
import { DollarSign, Building2, Package, CheckCircle, Banknote, SlidersHorizontal } from 'lucide-react';
import { merchantLabel, money, safeDate, settlementAmount, settlementCod, settlementParcels } from '../lib/format';

interface SettlementRecord {
  id: string;
  settlementNumber: string;
  merchantId: string;
  merchant: { id?: string; companyName?: string } | null;
  totalParcels: number;
  totalCodAmount: number;
  totalDeliveryCharge: number;
  totalCodFee?: number;
  totalVat: number;
  returnCharges?: number;
  netAmount: number;
  status: string;
  periodStart: string;
  periodEnd: string;
  paymentMethod?: string;
  paymentReference?: string;
  approvedAt?: string;
  processedAt?: string;
  createdAt: string;
  adjustments?: Array<{ amount: number; reason: string; at?: string }>;
  paidAmount?: number;
  remainingAmount?: number;
  disputeHold?: boolean;
  payments?: Array<{ id: string; amount: number; method: string; reference?: string; note?: string; paidAt: string }>;
  settlementParcels?: Array<{
    id: string;
    codAmount?: number;
    deliveryCharge?: number;
    netAmount?: number;
    parcel?: { id: string; trackingNumber: string; recipientName?: string; status?: string; codAmount?: number } | null;
  }>;
}

const statusColors: Record<string, string> = {
  PENDING: 'yellow',
  APPROVED: 'green',
  PROCESSING: 'blue',
  PARTIALLY_PAID: 'yellow',
  COMPLETED: 'green',
  FAILED: 'red',
};

export default function SettlementDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useCurrentUser();
  // Approve / pay / adjust are manager+admin actions on the backend.
  const canAct =
    user?.role === UserRole.SUPER_ADMIN || user?.role === UserRole.ADMIN || user?.role === UserRole.FINANCE_MANAGER;

  const { data: settlement, isLoading, isError, refetch } = useQuery({
    queryKey: ['settlements', 'detail', id],
    queryFn: () => financeApi.getSettlementById(id!),
    enabled: !!id,
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['settlements'] });

  const approveMutation = useMutation({
    mutationFn: () => financeApi.approveSettlement(id!),
    onSuccess: () => { toast.success('Settlement approved'); invalidate(); },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Failed to approve settlement'),
  });

  // APPROVED → PROCESSING → COMPLETED with the wallet credited once. The
  // payment method/reference become the settlement's permanent record.
  const [payOpen, setPayOpen] = useState(false);
  const [payMethod, setPayMethod] = useState('BANK_TRANSFER');
  const [payReference, setPayReference] = useState('');

  const payMutation = useMutation({
    mutationFn: () => {
      const method = payMethod;
      return financeApi.processSettlement(id!, {
        paymentMethod: method,
        ...(payReference.trim() ? { paymentReference: payReference.trim() } : {}),
      });
    },
    onSuccess: () => {
      toast.success('Settlement paid — merchant wallet credited');
      setPayOpen(false);
      invalidate();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Failed to process settlement'),
  });

  // Rescues settlements stranded in PROCESSING (claim made, payout never
  // completed). Completes the wallet credit exactly once.
  const rescueMutation = useMutation({
    mutationFn: () => settlementApi.markPaid(id!, {
      ...(settlement?.paymentMethod ? { paymentMethod: settlement.paymentMethod } : {}),
      ...(settlement?.paymentReference ? { paymentReference: settlement.paymentReference } : {}),
    }),
    onSuccess: () => { toast.success('Settlement marked as paid'); invalidate(); },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Failed to mark settlement as paid'),
  });

  // Manual credit/debit adjustments on a pending settlement.
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustReason, setAdjustReason] = useState('');

  const adjustMutation = useMutation({
    mutationFn: () => settlementApi.addAdjustment(id!, { amount: Number(adjustAmount), reason: adjustReason.trim() }),
    onSuccess: () => {
      toast.success('Settlement adjusted');
      setAdjustAmount('');
      setAdjustReason('');
      invalidate();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Failed to add adjustment'),
  });

  // Partial payouts
  const [partialOpen, setPartialOpen] = useState(false);
  const [partialAmount, setPartialAmount] = useState('');
  const [partialMethod, setPartialMethod] = useState('BANK_TRANSFER');
  const [partialReference, setPartialReference] = useState('');
  const [partialNote, setPartialNote] = useState('');
  const payPartialMutation = usePaySettlementPartial();

  // Disputes
  const { data: disputeData, refetch: refetchDisputes } = useSettlementDisputes({ settlementId: id, limit: 20 });
  const disputes = disputeData?.data ?? [];
  const createDisputeMutation = useCreateSettlementDispute();
  const resolveDisputeMutation = useResolveSettlementDispute();
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeAmount, setDisputeAmount] = useState('');
  const [disputeDescription, setDisputeDescription] = useState('');
  const [resolveTarget, setResolveTarget] = useState<any | null>(null);
  const [resolveStatus, setResolveStatus] = useState<'UNDER_REVIEW' | 'RESOLVED' | 'REJECTED'>('RESOLVED');
  const [resolveNote, setResolveNote] = useState('');

  const handlePartialPay = async () => {
    const amount = Number(partialAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Enter a valid payment amount');
      return;
    }
    try {
      const result = await payPartialMutation.mutateAsync({
        id: id!,
        data: {
          amount,
          paymentMethod: partialMethod,
          ...(partialReference.trim() ? { paymentReference: partialReference.trim() } : {}),
          ...(partialNote.trim() ? { note: partialNote.trim() } : {}),
        },
      });
      toast.success(result?.completed ? 'Settlement fully paid' : 'Partial payment recorded');
      setPartialOpen(false);
      setPartialAmount('');
      setPartialReference('');
      setPartialNote('');
      invalidate();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to record payment');
    }
  };

  const handleCreateDispute = async () => {
    if (!disputeReason.trim()) {
      toast.error('Dispute reason is required');
      return;
    }
    try {
      await createDisputeMutation.mutateAsync({
        id: id!,
        data: {
          reason: disputeReason.trim(),
          ...(disputeAmount ? { amount: Number(disputeAmount) } : {}),
          ...(disputeDescription.trim() ? { description: disputeDescription.trim() } : {}),
        },
      });
      toast.success('Dispute opened — payouts are now on hold');
      setDisputeOpen(false);
      setDisputeReason('');
      setDisputeAmount('');
      setDisputeDescription('');
      refetchDisputes();
      invalidate();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to create dispute');
    }
  };

  const handleResolveDispute = async () => {
    if (!resolveTarget) return;
    try {
      await resolveDisputeMutation.mutateAsync({
        id: resolveTarget.id,
        data: { status: resolveStatus, resolutionNote: resolveNote.trim() },
      });
      toast.success('Dispute updated');
      setResolveTarget(null);
      setResolveNote('');
      refetchDisputes();
      invalidate();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to update dispute');
    }
  };

  if (isLoading) return <div className="flex items-center justify-center h-96"><DollarSign className="h-8 w-8 animate-pulse text-muted-foreground/60" /></div>;
  if (isError) {
    return (
      <div className="text-center py-20">
        <p className="text-muted-foreground">Failed to load settlement.</p>
        <Button variant="outline" className="mt-3" onClick={() => refetch()}>Retry</Button>
      </div>
    );
  }
  if (!settlement) {
    return (
      <div className="text-center py-20">
        <p className="text-muted-foreground">Settlement not found.</p>
        <Button variant="outline" className="mt-3" onClick={() => navigate('/settlements')}>Back to Settlements</Button>
      </div>
    );
  }

  const s = settlement as any as SettlementRecord;
  const parcels = s.settlementParcels ?? [];
  const adjustments = s.adjustments ?? [];
  const netAmount = settlementAmount(s);
  const payments = s.payments ?? [];
  const paidAmount = Number(s.paidAmount ?? payments.reduce((sum: number, payment: any) => sum + Number(payment.amount || 0), 0));
  const remainingAmount = Number(s.remainingAmount ?? Math.max(0, netAmount - paidAmount));
  const parcelNet = parcels.reduce((sum: number, sp: any) => sum + Number(sp.netAmount ?? 0), 0);
  const adjustmentTotal = adjustments.reduce((sum: number, a: any) => sum + Number(a.amount ?? 0), 0);
  const expectedNet = Math.round((parcelNet + adjustmentTotal - Number(s.returnCharges ?? 0)) * 100) / 100;
  const difference = Math.round((netAmount - expectedNet) * 100) / 100;
  const reconciled = Math.abs(difference) < 0.01;
  const hasReconciliationData = parcels.length > 0 || adjustments.length > 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={s.settlementNumber || `Settlement ${id?.slice(0, 8)}`}
        subtitle={`${merchantLabel(s)} · ${safeDate(s.periodStart, 'MMM d')} – ${safeDate(s.periodEnd, 'MMM d, yyyy')}`}
        onBack={() => navigate('/settlements')}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <div className="text-center">
            <div className="w-16 h-16 rounded-full bg-green-50 flex items-center justify-center mx-auto">
              <DollarSign className="h-8 w-8 text-green-600" />
            </div>
            <h2 className="mt-4 text-xl font-semibold text-foreground">{money(netAmount)}</h2>
            <div className="mt-3 flex justify-center">
              <Badge variant={(statusColors[s.status] || 'gray') as any}>{s.status}</Badge>
            </div>
          </div>
          <div className="mt-6 space-y-3 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Parcels</span><span className="font-medium text-foreground">{settlementParcels(s)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Gross COD</span><span className="text-foreground">{money(settlementCod(s))}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Delivery Charges</span><span className="text-foreground">{money(s.totalDeliveryCharge)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">COD Fees</span><span className="text-foreground">{money(s.totalCodFee)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">VAT</span><span className="text-foreground">{money(s.totalVat)}</span></div>
            {(s.returnCharges ?? 0) > 0 && (
              <div className="flex justify-between"><span className="text-muted-foreground">Return Charges</span><span className="text-foreground">−{money(s.returnCharges)}</span></div>
            )}
            <div className="flex justify-between"><span className="text-muted-foreground">Created</span><span className="text-foreground">{safeDate(s.createdAt)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Approved</span><span className="text-foreground">{safeDate(s.approvedAt)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Paid</span><span className="text-foreground">{safeDate(s.processedAt)}</span></div>
          </div>

          {hasReconciliationData ? (
            <div className={`mt-4 rounded-xl border p-3 ${reconciled ? 'border-green-200 bg-green-50' : 'border-amber-200 bg-amber-50'}`}>
              <div className="flex items-center justify-between">
                <span className={`text-xs font-semibold ${reconciled ? 'text-green-800' : 'text-amber-800'}`}>
                  {reconciled ? 'Reconciled' : 'Check difference'}
                </span>
                <Badge variant={reconciled ? 'green' : 'yellow'}>{reconciled ? '✓' : money(difference)}</Badge>
              </div>
              <p className={`mt-1 text-[11px] ${reconciled ? 'text-green-700' : 'text-amber-700'}`}>
                Parcel net {money(parcelNet)} + adjustments {money(adjustmentTotal)} − returns {money(Number(s.returnCharges ?? 0))}
              </p>
            </div>
          ) : (
            <p className="mt-4 rounded-xl border border-border bg-muted/50 p-3 text-[11px] text-muted-foreground">
              Parcel-level reconciliation is unavailable on this API build.
            </p>
          )}

          {canAct && s.status === 'PENDING' && (
            <div className="mt-6 flex justify-center">
              <Button variant="success" icon={<CheckCircle className="h-4 w-4" />} onClick={() => approveMutation.mutate()} loading={approveMutation.isPending}>
                Approve Settlement
              </Button>
            </div>
          )}
          {canAct && s.status === 'APPROVED' && (
            <div className="mt-6 flex justify-center">
              <Button variant="primary" icon={<Banknote className="h-4 w-4" />} onClick={() => setPayOpen(true)}>
                Pay Merchant
              </Button>
            </div>
          )}
          {canAct && s.status === 'PROCESSING' && (
            <div className="mt-6 flex flex-col items-center gap-2">
              <p className="text-xs text-muted-foreground">Payout claim was made but never completed.</p>
              <Button variant="primary" icon={<Banknote className="h-4 w-4" />} onClick={() => rescueMutation.mutate()} loading={rescueMutation.isPending}>
                Complete Payout
              </Button>
            </div>
          )}
          {s.status === 'COMPLETED' && (
            <p className="mt-6 text-center text-xs text-muted-foreground">
              Paid via {s.paymentMethod?.replace('_', ' ') || 'bank transfer'}{s.paymentReference ? ` · ref ${s.paymentReference}` : ''}
            </p>
          )}

          <div className="mt-6 border-t border-border pt-4 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Paid</span>
              <span className="font-semibold text-green-700">{money(paidAmount)}</span>
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span className="text-muted-foreground">Remaining</span>
              <span className="font-semibold text-amber-700">{money(remainingAmount)}</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-green-500" style={{ width: `${netAmount > 0 ? Math.min(100, Math.round((paidAmount / netAmount) * 100)) : 0}%` }} />
            </div>
            {s.disputeHold ? (
              <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">Payouts are on hold while a dispute is open.</p>
            ) : null}
            {canAct && ['APPROVED', 'PARTIALLY_PAID'].includes(String(s.status)) && !s.disputeHold ? (
              <Button className="mt-3 w-full" variant="primary" icon={<Banknote className="h-4 w-4" />} onClick={() => setPartialOpen(true)}>
                Record payment
              </Button>
            ) : null}
          </div>
        </Card>

        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardContent>
              <div className="flex items-center gap-2 mb-3">
                <Building2 className="h-4 w-4 text-muted-foreground" />
                <h3 className="font-semibold text-foreground">Merchant</h3>
              </div>
              <p className="font-medium text-foreground">{merchantLabel(s)}</p>
              <p className="text-xs text-muted-foreground">Merchant ID: {s.merchant?.id?.slice(0, 10) || s.merchantId || '—'}</p>
            </CardContent>
          </Card>

          {(canAct && s.status === 'PENDING' && adjustments.length === 0) || adjustments.length > 0 ? (
            <Card>
              <CardContent>
                <div className="flex items-center gap-2 mb-3">
                  <SlidersHorizontal className="h-4 w-4 text-muted-foreground" />
                  <h3 className="font-semibold text-foreground">Adjustments</h3>
                </div>

                {adjustments.length > 0 && (
                  <dl className="divide-y divide-border text-sm mb-4">
                    {adjustments.map((a, i) => (
                      <div key={i} className="flex justify-between gap-4 py-2">
                        <div>
                          <dt className="text-foreground font-medium">{a.amount > 0 ? '+' : ''}{money(a.amount)}</dt>
                          <dd className="text-xs text-muted-foreground">{a.reason}{a.at ? ` · ${safeDate(a.at)}` : ''}</dd>
                        </div>
                      </div>
                    ))}
                  </dl>
                )}

                {canAct && s.status === 'PENDING' ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const amount = Number(adjustAmount);
                      if (!Number.isFinite(amount) || amount === 0) {
                        toast.error('Enter a non-zero amount');
                        return;
                      }
                      if (!adjustReason.trim()) {
                        toast.error('Reason is required');
                        return;
                      }
                      adjustMutation.mutate();
                    }}
                    className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
                  >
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
                    <Button type="submit" variant="outline" loading={adjustMutation.isPending}>
                      Add Adjustment
                    </Button>
                  </form>
                ) : (
                  <p className="text-sm text-muted-foreground">Adjustments are locked once the settlement is approved.</p>
                )}
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardContent>
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <DollarSign className="h-4 w-4 text-muted-foreground" />
                  <h3 className="font-semibold text-foreground">Payments ({payments.length})</h3>
                </div>
                {canAct ? (
                  <Button size="sm" variant="outline" onClick={() => setDisputeOpen(true)}>Open dispute</Button>
                ) : null}
              </div>
              {payments.length === 0 ? (
                <p className="text-sm text-muted-foreground">No payments recorded yet.</p>
              ) : (
                <div className="divide-y divide-border">
                  {payments.map((payment: any) => (
                    <div key={payment.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <div>
                        <p className="font-medium">{money(payment.amount)}</p>
                        <p className="text-xs text-muted-foreground">{String(payment.method || '').replace(/_/g, ' ')}{payment.reference ? ` · ${payment.reference}` : ''}</p>
                      </div>
                      <span className="text-xs text-muted-foreground">{safeDate(payment.paidAt, 'MMM d, yyyy HH:mm')}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent>
              <div className="flex items-center gap-2 mb-3">
                <SlidersHorizontal className="h-4 w-4 text-muted-foreground" />
                <h3 className="font-semibold text-foreground">Disputes ({disputes.length})</h3>
              </div>
              {disputes.length === 0 ? (
                <p className="text-sm text-muted-foreground">No disputes for this settlement.</p>
              ) : (
                <div className="divide-y divide-border">
                  {disputes.map((dispute: any) => (
                    <div key={dispute.id} className="py-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-medium">{dispute.disputeNumber} · {money(dispute.amount)}</p>
                          <p className="text-xs text-muted-foreground">{dispute.reason}</p>
                        </div>
                        <Badge variant={dispute.status === 'RESOLVED' ? 'green' : dispute.status === 'REJECTED' ? 'red' : 'yellow'}>{dispute.status}</Badge>
                      </div>
                      {dispute.resolutionNote ? <p className="mt-1 text-xs text-muted-foreground">Resolution: {dispute.resolutionNote}</p> : null}
                      {canAct && ['OPEN', 'UNDER_REVIEW'].includes(dispute.status) ? (
                        <Button className="mt-2" size="sm" variant="outline" onClick={() => { setResolveTarget(dispute); setResolveStatus('RESOLVED'); setResolveNote(''); }}>
                          Resolve
                        </Button>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent>
              <div className="flex items-center gap-2 mb-3">
                <Package className="h-4 w-4 text-muted-foreground" />
                <h3 className="font-semibold text-foreground">Settlement Parcels ({parcels.length})</h3>
              </div>
              {parcels.length === 0 ? (
                <p className="text-sm text-muted-foreground">No parcels in this settlement.</p>
              ) : (
                <div className="divide-y divide-border">
                  {parcels.map((sp) => (
                    <div key={sp.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <span className="font-mono text-foreground">{sp.parcel?.trackingNumber || sp.parcel?.id?.slice(0, 8) || '—'}</span>
                      <span className="text-muted-foreground hidden sm:block">{sp.parcel?.recipientName || '—'}</span>
                      <span className="text-muted-foreground">{sp.parcel?.codAmount ? `৳${sp.parcel.codAmount}` : '—'}</span>
                      <Badge variant="gray">{sp.parcel?.status || '—'}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="Pay Merchant"
        description={s.merchant?.companyName || undefined}
        footer={
          <>
            <Button variant="outline" onClick={() => setPayOpen(false)}>Cancel</Button>
            <Button variant="primary" icon={<Banknote className="h-4 w-4" />} loading={payMutation.isPending} onClick={() => payMutation.mutate()}>
              Release {money(netAmount)}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            The merchant wallet is credited exactly once and cannot be reversed.
          </p>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Payment Method</label>
            <Select value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="ONLINE">Online</option>
              <option value="WALLET">Wallet</option>
              <option value="COD">COD</option>
            </Select>
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Transaction reference (optional)</label>
            <Input
              value={payReference}
              onChange={(e) => setPayReference(e.target.value)}
              placeholder="e.g. bank slip / transaction id"
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={partialOpen}
        onClose={() => setPartialOpen(false)}
        title="Record Settlement Payment"
        description={`Remaining ${money(remainingAmount)}`}
        footer={
          <>
            <Button variant="outline" onClick={() => setPartialOpen(false)}>Cancel</Button>
            <Button variant="primary" icon={<Banknote className="h-4 w-4" />} isLoading={payPartialMutation.isPending} onClick={handlePartialPay}>
              Record Payment
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">The merchant wallet is credited by this amount exactly once.</p>
          <Input label="Amount (৳) *" type="number" min={0} step="0.01" value={partialAmount} onChange={(event) => setPartialAmount(event.target.value)} />
          <div>
            <label className="mb-1 block text-sm font-medium">Payment Method</label>
            <Select value={partialMethod} onChange={(event) => setPartialMethod(event.target.value)}>
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="ONLINE">Online</option>
              <option value="WALLET">Wallet</option>
              <option value="COD">COD</option>
            </Select>
          </div>
          <Input label="Transaction reference" value={partialReference} onChange={(event) => setPartialReference(event.target.value)} placeholder="Bank slip / bKash transaction id" />
          <Input label="Note" value={partialNote} onChange={(event) => setPartialNote(event.target.value)} />
        </div>
      </Modal>

      <Modal
        open={disputeOpen}
        onClose={() => setDisputeOpen(false)}
        title="Open Settlement Dispute"
        footer={
          <>
            <Button variant="outline" onClick={() => setDisputeOpen(false)}>Cancel</Button>
            <Button variant="danger" isLoading={createDisputeMutation.isPending} onClick={handleCreateDispute}>Open Dispute</Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">Opening a dispute immediately blocks new payouts until it is resolved.</p>
          <Input label="Disputed amount (৳)" type="number" value={disputeAmount} onChange={(event) => setDisputeAmount(event.target.value)} placeholder={`Defaults to ${money(netAmount)}`} />
          <Input label="Reason *" value={disputeReason} onChange={(event) => setDisputeReason(event.target.value)} placeholder="e.g. Missing parcel or wrong COD amount" />
          <div>
            <label className="mb-1 block text-sm font-medium">Description</label>
            <textarea
              value={disputeDescription}
              onChange={(event) => setDisputeDescription(event.target.value)}
              rows={3}
              className="w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none"
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={!!resolveTarget}
        onClose={() => setResolveTarget(null)}
        title="Resolve Dispute"
        description={resolveTarget ? `${resolveTarget.disputeNumber} · ${money(resolveTarget.amount)}` : ''}
        footer={
          <>
            <Button variant="outline" onClick={() => setResolveTarget(null)}>Cancel</Button>
            <Button variant="primary" isLoading={resolveDisputeMutation.isPending} onClick={handleResolveDispute}>Save Resolution</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium">Outcome</label>
            <Select value={resolveStatus} onChange={(event) => setResolveStatus(event.target.value as any)}>
              <option value="UNDER_REVIEW">Under review</option>
              <option value="RESOLVED">Resolved</option>
              <option value="REJECTED">Rejected</option>
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Resolution note *</label>
            <textarea
              value={resolveNote}
              onChange={(event) => setResolveNote(event.target.value)}
              rows={3}
              className="w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
