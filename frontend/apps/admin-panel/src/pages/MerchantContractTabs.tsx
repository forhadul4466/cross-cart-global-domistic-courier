import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { contractsApi } from '@crosscart/api-client';
import { Badge, Button, Card, CardContent, Input, Modal, Select, Textarea, toast } from '@crosscart/ui';
import { format } from 'date-fns';
import { CreditCard, Plus, ShieldCheck, Trash2 } from 'lucide-react';

const serverError = (err: any, fallback: string): string =>
  err?.response?.data?.message || err?.message || fallback;

const CONTRACT_STATUSES = ['DRAFT', 'PENDING_SIGNATURE', 'ACTIVE', 'EXPIRED', 'TERMINATED'];
const PAYMENT_TERMS = ['PREPAID', 'NET_7', 'NET_15', 'NET_30', 'NET_45', 'NET_60'];
const CRM_TYPES = ['CALL', 'EMAIL', 'MEETING', 'NOTE', 'COMPLAINT', 'FOLLOW_UP'];

const statusVariant = (status: string) => {
  if (status === 'ACTIVE') return 'green' as const;
  if (status === 'PENDING_SIGNATURE') return 'amber' as const;
  if (status === 'DRAFT') return 'blue' as const;
  if (status === 'TERMINATED') return 'red' as const;
  return 'gray' as const;
};

function fmtDate(value?: string | null) {
  if (!value) return '—';
  try {
    return format(new Date(value), 'dd MMM yyyy');
  } catch {
    return '—';
  }
}

function dateInput(value?: string | null) {
  if (!value) return '';
  try {
    return new Date(value).toISOString().slice(0, 10);
  } catch {
    return '';
  }
}

const emptyContract = {
  title: '',
  status: 'DRAFT',
  startDate: new Date().toISOString().slice(0, 10),
  endDate: '',
  autoRenew: false,
  paymentTerms: 'PREPAID',
  creditLimit: '',
  billingCycle: 'MONTHLY',
  volumeCommitment: '',
  discountPct: '',
  rateCardId: '',
  documentUrl: '',
  notes: '',
};

/**
 * Contract terms, credit position and hold control for a single merchant.
 * Mirrors the defaults of the admin Contracts page but is scoped to the
 * merchant whose detail page is open.
 */
export function ContractCreditTab({ merchantId }: { merchantId: string }) {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<any>({ ...emptyContract });
  const [holdOpen, setHoldOpen] = useState(false);
  const [holdReason, setHoldReason] = useState('');
  const [terminateFor, setTerminateFor] = useState<any | null>(null);
  const [terminateReason, setTerminateReason] = useState('');

  const creditQuery = useQuery({
    queryKey: ['contracts', 'merchant', merchantId, 'credit'],
    queryFn: () => contractsApi.credit(merchantId),
  });
  const contractsQuery = useQuery({
    queryKey: ['contracts', 'merchant', merchantId],
    queryFn: () => contractsApi.list({ merchantId, page: 1, limit: 50 }),
  });
  const rateCardsQuery = useQuery({
    queryKey: ['rate-cards', 'options'],
    queryFn: () => contractsApi.listRateCards({ page: 1, limit: 200 }),
  });

  const credit = creditQuery.data;
  const contracts = contractsQuery.data?.data ?? [];
  const rateCards = rateCardsQuery.data?.data ?? [];

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['contracts'] });
  };

  const createMutation = useMutation({
    mutationFn: (payload: any) => contractsApi.create(payload),
    onSuccess: () => {
      toast({ title: 'Contract created', type: 'success' });
      closeForm();
      refresh();
    },
    onError: (err: any) => toast({ title: serverError(err, 'Could not create contract'), type: 'error' }),
  });
  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: any }) => contractsApi.update(id, payload),
    onSuccess: () => {
      toast({ title: 'Contract updated', type: 'success' });
      closeForm();
      refresh();
    },
    onError: (err: any) => toast({ title: serverError(err, 'Could not update contract'), type: 'error' }),
  });
  const statusMutation = useMutation({
    mutationFn: ({ id, status, reason }: { id: string; status: string; reason?: string }) =>
      contractsApi.changeStatus(id, { status, reason }),
    onSuccess: () => {
      toast({ title: 'Contract status updated', type: 'success' });
      setTerminateFor(null);
      setTerminateReason('');
      refresh();
    },
    onError: (err: any) => toast({ title: serverError(err, 'Could not change status'), type: 'error' }),
  });
  const holdMutation = useMutation({
    mutationFn: ({ hold, reason }: { hold: boolean; reason?: string }) =>
      contractsApi.setCreditHold(merchantId, { hold, reason }),
    onSuccess: () => {
      toast({ title: 'Credit hold updated', type: 'success' });
      setHoldOpen(false);
      setHoldReason('');
      refresh();
    },
    onError: (err: any) => toast({ title: serverError(err, 'Could not update credit hold'), type: 'error' }),
  });

  const closeForm = () => {
    setShowForm(false);
    setEditingId(null);
    setForm({ ...emptyContract });
  };

  const openCreate = () => {
    setEditingId(null);
    setForm({ ...emptyContract });
    setShowForm(true);
  };

  const openEdit = (row: any) => {
    setEditingId(row.id);
    setForm({
      title: row.title ?? '',
      status: row.status ?? 'DRAFT',
      startDate: dateInput(row.startDate),
      endDate: dateInput(row.endDate),
      autoRenew: Boolean(row.autoRenew),
      paymentTerms: row.paymentTerms ?? 'PREPAID',
      creditLimit: row.creditLimit != null ? String(row.creditLimit) : '',
      billingCycle: row.billingCycle ?? 'MONTHLY',
      volumeCommitment: row.volumeCommitment != null ? String(row.volumeCommitment) : '',
      discountPct: row.discountPct != null ? String(row.discountPct) : '',
      rateCardId: row.rateCardId ?? '',
      documentUrl: row.documentUrl ?? '',
      notes: row.notes ?? '',
    });
    setShowForm(true);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      toast({ title: 'Contract title is required', type: 'error' });
      return;
    }
    const payload: Record<string, any> = {
      merchantId,
      title: form.title.trim(),
      status: form.status,
      startDate: form.startDate || undefined,
      endDate: form.endDate || undefined,
      autoRenew: form.autoRenew,
      paymentTerms: form.paymentTerms,
      creditLimit: form.creditLimit ? Number(form.creditLimit) : 0,
      billingCycle: form.billingCycle,
      volumeCommitment: form.volumeCommitment ? Number(form.volumeCommitment) : undefined,
      discountPct: form.discountPct ? Number(form.discountPct) : undefined,
      rateCardId: form.rateCardId || undefined,
      documentUrl: form.documentUrl || undefined,
      notes: form.notes || undefined,
    };
    if (editingId) updateMutation.mutate({ id: editingId, payload: { ...payload, merchantId: undefined } });
    else createMutation.mutate(payload);
  };

  if (creditQuery.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading credit position…</p>;
  }

  if (creditQuery.isError) {
    return <p className="text-sm text-destructive">Could not load the credit position for this merchant.</p>;
  }

  const utilization = Math.min(100, Number(credit?.utilizationPct) || 0);
  const onHold = Boolean(credit?.onHold);

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-lg font-semibold">
                <CreditCard className="h-5 w-5" /> Credit position
              </h3>
              <p className="text-sm text-muted-foreground">
                {credit?.paymentTerms?.replace(/_/g, ' ') || 'PREPAID'} · {credit?.billingCycle || 'no billing cycle'}
              </p>
            </div>
            <Button
              size="sm"
              variant={onHold ? 'success' : 'danger'}
              onClick={() => {
                setHoldReason(credit?.creditHoldReason || '');
                setHoldOpen(true);
              }}
            >
              {onHold ? 'Clear credit hold' : 'Place credit hold'}
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-5">
            <div>
              <p className="text-muted-foreground">Limit</p>
              <p className="font-semibold">৳{Number(credit?.creditLimit || 0).toLocaleString()}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Exposure</p>
              <p className="font-semibold">৳{Number(credit?.exposure || 0).toLocaleString()}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Available</p>
              <p className="font-semibold">৳{Number(credit?.available || 0).toLocaleString()}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Unpaid invoices</p>
              <p className="font-semibold">৳{Number(credit?.outstandingInvoices || 0).toLocaleString()}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Unbilled credit</p>
              <p className="font-semibold">৳{Number(credit?.unbilledCredit || 0).toLocaleString()}</p>
            </div>
          </div>

          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div
              className={`h-full rounded-full ${utilization >= 100 ? 'bg-destructive' : utilization >= 80 ? 'bg-amber-500' : 'bg-primary'}`}
              style={{ width: `${Math.max(utilization, 1)}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <Badge variant={onHold ? 'red' : utilization >= 80 ? 'amber' : 'green'}>
              {onHold ? 'ON HOLD' : `${utilization.toFixed(1)}% utilised`}
            </Badge>
            {credit?.creditHoldReason && <span>Hold reason: {credit.creditHoldReason}</span>}
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-lg font-semibold">
          <ShieldCheck className="h-5 w-5" /> Contracts
        </h3>
        <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={openCreate}>
          New contract
        </Button>
      </div>

      {contracts.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            No contract on file. This merchant books on prepaid terms.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {contracts.map((contract: any) => (
            <Card key={contract.id}>
              <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold">{contract.contractNumber}</span>
                    <Badge variant={statusVariant(contract.status)}>{contract.status.replace(/_/g, ' ')}</Badge>
                  </div>
                  <p className="mt-1 text-sm font-medium">{contract.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {contract.paymentTerms?.replace(/_/g, ' ')} · {contract.billingCycle} · {fmtDate(contract.startDate)} → {fmtDate(contract.endDate)}
                    {contract.rateCard?.name ? ` · ${contract.rateCard.name}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="xs" variant="ghost" onClick={() => openEdit(contract)}>
                    Edit
                  </Button>
                  {contract.status !== 'ACTIVE' && contract.status !== 'TERMINATED' && (
                    <Button
                      size="xs"
                      variant="success"
                      isLoading={
                        statusMutation.isPending &&
                        (statusMutation.variables as any)?.id === contract.id
                      }
                      onClick={() => statusMutation.mutate({ id: contract.id, status: 'ACTIVE' })}
                    >
                      Activate
                    </Button>
                  )}
                  {contract.status !== 'TERMINATED' && (
                    <Button
                      size="xs"
                      variant="danger"
                      icon={<Trash2 className="h-3.5 w-3.5" />}
                      onClick={() => {
                        setTerminateFor(contract);
                        setTerminateReason('');
                      }}
                    >
                      Terminate
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Modal open={showForm} onClose={closeForm} title={editingId ? 'Edit contract' : 'New contract'} size="lg">
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="text-sm font-medium">Title *</label>
              <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Annual fulfilment agreement" />
            </div>
            <div>
              <label className="text-sm font-medium">Status</label>
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {CONTRACT_STATUSES.map((value) => (
                  <option key={value} value={value}>{value.replace(/_/g, ' ')}</option>
                ))}
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium">Payment terms</label>
              <Select value={form.paymentTerms} onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })}>
                {PAYMENT_TERMS.map((value) => (
                  <option key={value} value={value}>{value.replace(/_/g, ' ')}</option>
                ))}
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium">Start date</label>
              <Input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            </div>
            <div>
              <label className="text-sm font-medium">End date</label>
              <Input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
            </div>
            <div>
              <label className="text-sm font-medium">Credit limit (৳)</label>
              <Input type="number" min="0" value={form.creditLimit} onChange={(e) => setForm({ ...form, creditLimit: e.target.value })} />
            </div>
            <div>
              <label className="text-sm font-medium">Billing cycle</label>
              <Select value={form.billingCycle} onChange={(e) => setForm({ ...form, billingCycle: e.target.value })}>
                <option value="MONTHLY">Monthly</option>
                <option value="WEEKLY">Weekly</option>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium">Monthly volume commitment</label>
              <Input type="number" min="0" value={form.volumeCommitment} onChange={(e) => setForm({ ...form, volumeCommitment: e.target.value })} />
            </div>
            <div>
              <label className="text-sm font-medium">Discount %</label>
              <Input type="number" min="0" max="100" value={form.discountPct} onChange={(e) => setForm({ ...form, discountPct: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <label className="text-sm font-medium">Rate card</label>
              <Select value={form.rateCardId} onChange={(e) => setForm({ ...form, rateCardId: e.target.value })}>
                <option value="">Use existing merchant pricing</option>
                {rateCards.filter((card: any) => card.status !== 'ARCHIVED').map((card: any) => (
                  <option key={card.id} value={card.id}>{card.name} · {card.status}</option>
                ))}
              </Select>
              <p className="mt-1 text-xs text-muted-foreground">Activating the contract syncs the card into merchant pricing.</p>
            </div>
            <div className="sm:col-span-2">
              <label className="text-sm font-medium">Document URL</label>
              <Input value={form.documentUrl} onChange={(e) => setForm({ ...form, documentUrl: e.target.value })} placeholder="https://… signed contract" />
            </div>
            <div className="sm:col-span-2">
              <label className="text-sm font-medium">Notes</label>
              <Textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={closeForm}>Cancel</Button>
            <Button type="submit" variant="primary" isLoading={createMutation.isPending || updateMutation.isPending}>
              {editingId ? 'Save contract' : 'Create contract'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={holdOpen} onClose={() => setHoldOpen(false)} title={onHold ? 'Clear credit hold' : 'Place credit hold'} size="sm">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            A hold blocks new CREDIT bookings immediately. Existing parcels and invoices are unchanged.
          </p>
          {!onHold && (
            <div>
              <label className="text-sm font-medium">Reason</label>
              <Input value={holdReason} onChange={(e) => setHoldReason(e.target.value)} placeholder="Overdue invoices / finance review" />
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setHoldOpen(false)}>Cancel</Button>
            <Button
              variant={onHold ? 'success' : 'danger'}
              isLoading={holdMutation.isPending}
              onClick={() => holdMutation.mutate({ hold: !onHold, reason: holdReason || undefined })}
            >
              {onHold ? 'Clear hold' : 'Apply hold'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!terminateFor} onClose={() => setTerminateFor(null)} title="Terminate contract?" size="sm">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {terminateFor?.contractNumber} will be terminated and its credit terms stop applying to new bookings.
          </p>
          <div>
            <label className="text-sm font-medium">Reason</label>
            <Input value={terminateReason} onChange={(e) => setTerminateReason(e.target.value)} placeholder="Contract ended early" />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setTerminateFor(null)}>Cancel</Button>
            <Button
              variant="danger"
              isLoading={statusMutation.isPending}
              onClick={() => statusMutation.mutate({ id: terminateFor.id, status: 'TERMINATED', reason: terminateReason || undefined })}
            >
              Terminate
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

const emptyCrm = {
  type: 'CALL',
  subject: '',
  body: '',
  outcome: '',
  contactName: '',
  contactPhone: '',
  followUpAt: '',
};

export function CrmTab({ merchantId }: { merchantId: string }) {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<any>({ ...emptyCrm });
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState('');

  const crmQuery = useQuery({
    queryKey: ['contracts', 'merchant', merchantId, 'crm', typeFilter],
    queryFn: () => contractsApi.listCrm(merchantId, { page: 1, limit: 100, type: typeFilter || undefined }),
  });
  const activities = crmQuery.data?.data ?? [];

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['contracts', 'merchant', merchantId, 'crm'] });

  const createMutation = useMutation({
    mutationFn: (payload: any) => contractsApi.createCrm(merchantId, payload),
    onSuccess: () => {
      toast({ title: 'Activity recorded', type: 'success' });
      setShowForm(false);
      setForm({ ...emptyCrm });
      refresh();
    },
    onError: (err: any) => toast({ title: serverError(err, 'Could not record activity'), type: 'error' }),
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => contractsApi.deleteCrm(id),
    onSuccess: () => {
      toast({ title: 'Activity deleted', type: 'success' });
      setDeleteId(null);
      refresh();
    },
    onError: (err: any) => toast({ title: serverError(err, 'Could not delete activity'), type: 'error' }),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.subject.trim()) {
      toast({ title: 'Subject is required', type: 'error' });
      return;
    }
    createMutation.mutate({
      type: form.type,
      subject: form.subject.trim(),
      body: form.body || undefined,
      outcome: form.outcome || undefined,
      contactName: form.contactName || undefined,
      contactPhone: form.contactPhone || undefined,
      followUpAt: form.followUpAt || undefined,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold">CRM timeline</h3>
          <p className="text-sm text-muted-foreground">Calls, meetings, complaints and follow-ups with this merchant.</p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="w-40">
            <option value="">All types</option>
            {CRM_TYPES.map((type) => (
              <option key={type} value={type}>{type.replace(/_/g, ' ')}</option>
            ))}
          </Select>
          <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setShowForm(true)}>
            Log activity
          </Button>
        </div>
      </div>

      {crmQuery.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading activities…</p>
      ) : crmQuery.isError ? (
        <p className="text-sm text-destructive">Could not load the CRM timeline.</p>
      ) : activities.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            No activity yet. Log a call or meeting to start the account history.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {activities.map((activity: any) => (
            <Card key={activity.id}>
              <CardContent className="space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="blue">{activity.type.replace(/_/g, ' ')}</Badge>
                    <p className="text-sm font-semibold">{activity.subject}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">{fmtDate(activity.createdAt)}</span>
                    <Button
                      size="xs"
                      variant="ghost"
                      icon={<Trash2 className="h-3.5 w-3.5 text-destructive" />}
                      onClick={() => setDeleteId(activity.id)}
                    />
                  </div>
                </div>
                {activity.body && <p className="text-sm whitespace-pre-wrap text-muted-foreground">{activity.body}</p>}
                <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
                  {activity.outcome && <span>Outcome: {activity.outcome}</span>}
                  {activity.contactName && <span>Contact: {activity.contactName}{activity.contactPhone ? ` · ${activity.contactPhone}` : ''}</span>}
                  {activity.followUpAt && <span>Follow-up: {fmtDate(activity.followUpAt)}</span>}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Modal open={showForm} onClose={() => setShowForm(false)} title="Log CRM activity" size="md">
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="text-sm font-medium">Type</label>
              <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                {CRM_TYPES.map((type) => (
                  <option key={type} value={type}>{type.replace(/_/g, ' ')}</option>
                ))}
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium">Follow-up date</label>
              <Input type="datetime-local" value={form.followUpAt} onChange={(e) => setForm({ ...form, followUpAt: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <label className="text-sm font-medium">Subject *</label>
              <Input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Quarterly review call" />
            </div>
            <div className="sm:col-span-2">
              <label className="text-sm font-medium">Notes</label>
              <Textarea rows={3} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
            </div>
            <div>
              <label className="text-sm font-medium">Outcome</label>
              <Input value={form.outcome} onChange={(e) => setForm({ ...form, outcome: e.target.value })} placeholder="Renewed for 12 months" />
            </div>
            <div>
              <label className="text-sm font-medium">Contact name</label>
              <Input value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} />
            </div>
            <div>
              <label className="text-sm font-medium">Contact phone</label>
              <Input value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setShowForm(false)}>Cancel</Button>
            <Button type="submit" variant="primary" isLoading={createMutation.isPending}>Save activity</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!deleteId} onClose={() => setDeleteId(null)} title="Delete activity?" size="sm">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">This removes the activity from the merchant's CRM timeline.</p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleteId(null)}>Cancel</Button>
            <Button variant="danger" isLoading={deleteMutation.isPending} onClick={() => deleteMutation.mutate(deleteId!)}>
              Delete
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
