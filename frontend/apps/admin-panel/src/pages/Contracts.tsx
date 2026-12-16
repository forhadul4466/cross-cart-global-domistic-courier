import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { contractsApi, merchantsApi } from '@crosscart/api-client';
import { useAuth } from '@crosscart/auth';
import { useDebounce, usePagination } from '@crosscart/hooks';
import {
  Badge, Button, Card, CardContent, DataTable, Input, Modal, PageHeader, Select, StatCard, Tabs, TabList, Tab, TabPanel,
  Textarea, toast,
} from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { format } from 'date-fns';
import {
  AlertTriangle, Archive, CalendarClock, Copy, CreditCard, Pencil, Plus, Receipt, RefreshCw, Search, ShieldCheck, Trash2,
} from 'lucide-react';

const columnHelper = createColumnHelper<any>();

const serverError = (err: any, fallback: string): string =>
  err?.response?.data?.message || err?.message || fallback;

const CONTRACT_STATUSES = ['DRAFT', 'PENDING_SIGNATURE', 'ACTIVE', 'EXPIRED', 'TERMINATED'];
const PAYMENT_TERMS = ['PREPAID', 'NET_7', 'NET_15', 'NET_30', 'NET_45', 'NET_60'];
const ZONE_TYPES = ['LOCAL', 'IN_CITY', 'IN_DIVISION', 'OUT_OF_DIVISION'];

const statusVariant = (status: string) => {
  if (status === 'ACTIVE') return 'green' as const;
  if (status === 'PENDING_SIGNATURE') return 'amber' as const;
  if (status === 'DRAFT') return 'blue' as const;
  if (status === 'TERMINATED') return 'red' as const;
  return 'gray' as const;
};

function dateInput(value?: string | null) {
  if (!value) return '';
  try {
    return new Date(value).toISOString().slice(0, 10);
  } catch {
    return '';
  }
}

function fmtDate(value?: string | null) {
  if (!value) return '—';
  try {
    return format(new Date(value), 'dd MMM yyyy');
  } catch {
    return '—';
  }
}

const emptyContract = {
  merchantId: '',
  contractNumber: '',
  title: '',
  status: 'DRAFT',
  startDate: new Date().toISOString().slice(0, 10),
  endDate: '',
  autoRenew: 'no',
  paymentTerms: 'PREPAID',
  creditLimit: '',
  billingCycle: 'MONTHLY',
  volumeCommitment: '',
  discountPct: '',
  rateCardId: '',
  documentUrl: '',
  notes: '',
};

const emptyRule = {
  zoneType: 'IN_CITY',
  weightMin: '0',
  weightMax: '1',
  basePrice: '',
  additionalWeightPrice: '',
  codFeePct: '',
  priority: '0',
};

const emptyRateCard = {
  name: '',
  description: '',
  status: 'DRAFT',
  effectiveFrom: '',
  effectiveTo: '',
  discountPct: '',
  minCharge: '',
  rules: [{ ...emptyRule }],
};

export default function Contracts() {
  const queryClient = useQueryClient();
  const currentUser = useAuth((s) => s.user);
  const canWrite = ['SUPER_ADMIN', 'ADMIN', 'FINANCE_MANAGER'].includes(String(currentUser?.role));
  const [tab, setTab] = useState('contracts');
  const { page, setPage, queryParams } = usePagination();
  const [searchText, setSearchText] = useState('');
  const search = useDebounce(searchText);
  const [status, setStatus] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<any>({ ...emptyContract });
  const [detail, setDetail] = useState<any | null>(null);
  const [renewFor, setRenewFor] = useState<any | null>(null);
  const [renewEndDate, setRenewEndDate] = useState('');
  const [holdFor, setHoldFor] = useState<any | null>(null);
  const [holdReason, setHoldReason] = useState('');

  const [rateCardStatus, setRateCardStatus] = useState('');
  const [showRateForm, setShowRateForm] = useState(false);
  const [editingRateId, setEditingRateId] = useState<string | null>(null);
  const [rateForm, setRateForm] = useState<any>({ ...emptyRateCard });
  const [archiveFor, setArchiveFor] = useState<any | null>(null);

  const contractsQuery = useQuery({
    queryKey: ['contracts', page, status, search],
    queryFn: () => contractsApi.list({
      ...queryParams,
      status: status || undefined,
      search: search || undefined,
    }),
  });
  const statsQuery = useQuery({ queryKey: ['contracts', 'stats'], queryFn: () => contractsApi.stats() });
  const rateCardsQuery = useQuery({
    queryKey: ['rate-cards', page, rateCardStatus, search],
    queryFn: () => contractsApi.listRateCards({ ...queryParams, status: rateCardStatus || undefined, search: search || undefined }),
  });
  const merchantsQuery = useQuery({
    queryKey: ['merchants-options'],
    queryFn: () => merchantsApi.list({ page: 1, limit: 200 }),
    staleTime: 120_000,
  });
  const creditQuery = useQuery({
    queryKey: ['credit', detail?.merchantId],
    queryFn: () => contractsApi.credit(detail.merchantId),
    enabled: Boolean(detail?.merchantId),
  });

  const contracts = contractsQuery.data?.data ?? [];
  const contractMeta: any = contractsQuery.data?.meta ?? {};
  const rateCards = rateCardsQuery.data?.data ?? [];
  const rateMeta: any = rateCardsQuery.data?.meta ?? {};
  const merchants = merchantsQuery.data?.data ?? [];
  const stats = statsQuery.data ?? {};

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['contracts'] });
    queryClient.invalidateQueries({ queryKey: ['rate-cards'] });
  };

  const createMutation = useMutation({
    mutationFn: (payload: any) => contractsApi.create(payload),
    onSuccess: () => { toast({ title: 'Contract created', type: 'success' }); closeForm(); refresh(); },
    onError: (err: any) => toast({ title: serverError(err, 'Could not create contract'), type: 'error' }),
  });
  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: any }) => contractsApi.update(id, payload),
    onSuccess: () => { toast({ title: 'Contract updated', type: 'success' }); closeForm(); refresh(); },
    onError: (err: any) => toast({ title: serverError(err, 'Could not update contract'), type: 'error' }),
  });
  const renewMutation = useMutation({
    mutationFn: ({ id, endDate }: { id: string; endDate: string }) => contractsApi.renew(id, { endDate }),
    onSuccess: () => { toast({ title: 'Contract renewed', type: 'success' }); setRenewFor(null); setRenewEndDate(''); refresh(); },
    onError: (err: any) => toast({ title: serverError(err, 'Could not renew contract'), type: 'error' }),
  });
  const holdMutation = useMutation({
    mutationFn: ({ merchantId, hold, reason }: { merchantId: string; hold: boolean; reason?: string }) =>
      contractsApi.setCreditHold(merchantId, { hold, reason }),
    onSuccess: () => {
      toast({ title: 'Credit hold updated', type: 'success' });
      setHoldFor(null);
      setHoldReason('');
      queryClient.invalidateQueries({ queryKey: ['credit'] });
      refresh();
    },
    onError: (err: any) => toast({ title: serverError(err, 'Could not update credit hold'), type: 'error' }),
  });

  const createRateMutation = useMutation({
    mutationFn: (payload: any) => contractsApi.createRateCard(payload),
    onSuccess: () => { toast({ title: 'Rate card created', type: 'success' }); closeRateForm(); refresh(); },
    onError: (err: any) => toast({ title: serverError(err, 'Could not create rate card'), type: 'error' }),
  });
  const updateRateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: any }) => contractsApi.updateRateCard(id, payload),
    onSuccess: () => { toast({ title: 'Rate card updated', type: 'success' }); closeRateForm(); refresh(); },
    onError: (err: any) => toast({ title: serverError(err, 'Could not update rate card'), type: 'error' }),
  });
  const duplicateRateMutation = useMutation({
    mutationFn: (id: string) => contractsApi.duplicateRateCard(id),
    onSuccess: () => { toast({ title: 'Rate card duplicated', type: 'success' }); refresh(); },
    onError: (err: any) => toast({ title: serverError(err, 'Could not duplicate rate card'), type: 'error' }),
  });
  const archiveRateMutation = useMutation({
    mutationFn: (id: string) => contractsApi.archiveRateCard(id),
    onSuccess: () => { toast({ title: 'Rate card archived', type: 'success' }); setArchiveFor(null); refresh(); },
    onError: (err: any) => toast({ title: serverError(err, 'Could not archive rate card'), type: 'error' }),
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
      merchantId: row.merchantId ?? '',
      contractNumber: row.contractNumber ?? '',
      title: row.title ?? '',
      status: row.status ?? 'DRAFT',
      startDate: dateInput(row.startDate),
      endDate: dateInput(row.endDate),
      autoRenew: row.autoRenew ? 'yes' : 'no',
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

  const submitContract = (e: React.FormEvent) => {
    e.preventDefault();
    const payload: Record<string, any> = {
      merchantId: form.merchantId,
      contractNumber: form.contractNumber || undefined,
      title: form.title,
      status: form.status,
      startDate: form.startDate || undefined,
      endDate: form.endDate || undefined,
      autoRenew: form.autoRenew === 'yes',
      paymentTerms: form.paymentTerms,
      creditLimit: form.creditLimit ? Number(form.creditLimit) : 0,
      billingCycle: form.billingCycle,
      volumeCommitment: form.volumeCommitment ? Number(form.volumeCommitment) : undefined,
      discountPct: form.discountPct ? Number(form.discountPct) : undefined,
      rateCardId: form.rateCardId || undefined,
      documentUrl: form.documentUrl || undefined,
      notes: form.notes || undefined,
    };
    if (!payload.merchantId) { toast({ title: 'Select a merchant', type: 'error' }); return; }
    if (!payload.title) { toast({ title: 'Contract title is required', type: 'error' }); return; }
    if (editingId) updateMutation.mutate({ id: editingId, payload });
    else createMutation.mutate(payload);
  };

  const closeRateForm = () => {
    setShowRateForm(false);
    setEditingRateId(null);
    setRateForm({ ...emptyRateCard });
  };

  const openRateCreate = () => {
    setEditingRateId(null);
    setRateForm({ ...emptyRateCard, rules: [{ ...emptyRule }] });
    setShowRateForm(true);
  };

  const openRateEdit = (row: any) => {
    setEditingRateId(row.id);
    setRateForm({
      name: row.name ?? '',
      description: row.description ?? '',
      status: row.status ?? 'DRAFT',
      effectiveFrom: dateInput(row.effectiveFrom),
      effectiveTo: dateInput(row.effectiveTo),
      discountPct: row.discountPct != null ? String(row.discountPct) : '',
      minCharge: row.minCharge != null ? String(row.minCharge) : '',
      rules: (Array.isArray(row.rules) && row.rules.length ? row.rules : [{ ...emptyRule }]).map((rule: any) => ({
        zoneType: rule.zoneType ?? 'IN_CITY',
        weightMin: String(rule.weightMin ?? 0),
        weightMax: String(rule.weightMax ?? 0),
        basePrice: String(rule.basePrice ?? ''),
        additionalWeightPrice: rule.additionalWeightPrice != null ? String(rule.additionalWeightPrice) : '',
        codFeePct: rule.codFeePct != null ? String(rule.codFeePct) : '',
        priority: String(rule.priority ?? 0),
      })),
    });
    setShowRateForm(true);
  };

  const submitRateCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rateForm.name.trim()) { toast({ title: 'Name is required', type: 'error' }); return; }
    if (!rateForm.rules.length) { toast({ title: 'Add at least one price rule', type: 'error' }); return; }
    const payload = {
      name: rateForm.name.trim(),
      description: rateForm.description || undefined,
      status: rateForm.status,
      effectiveFrom: rateForm.effectiveFrom || undefined,
      effectiveTo: rateForm.effectiveTo || undefined,
      discountPct: rateForm.discountPct ? Number(rateForm.discountPct) : undefined,
      minCharge: rateForm.minCharge ? Number(rateForm.minCharge) : undefined,
      rules: rateForm.rules.map((rule: any) => ({
        zoneType: rule.zoneType,
        weightMin: Number(rule.weightMin) || 0,
        weightMax: Number(rule.weightMax) || 0,
        basePrice: Number(rule.basePrice) || 0,
        additionalWeightPrice: rule.additionalWeightPrice ? Number(rule.additionalWeightPrice) : undefined,
        codFeePct: rule.codFeePct ? Number(rule.codFeePct) : undefined,
        priority: Number(rule.priority) || 0,
      })),
    };
    if (editingRateId) updateRateMutation.mutate({ id: editingRateId, payload });
    else createRateMutation.mutate(payload);
  };

  const updateRule = (index: number, patch: Record<string, any>) => {
    setRateForm((current: any) => ({
      ...current,
      rules: current.rules.map((rule: any, i: number) => (i === index ? { ...rule, ...patch } : rule)),
    }));
  };

  const addRule = () => {
    setRateForm((current: any) => ({ ...current, rules: [...current.rules, { ...emptyRule }] }));
  };

  const removeRule = (index: number) => {
    setRateForm((current: any) => ({
      ...current,
      rules: current.rules.length > 1 ? current.rules.filter((_: any, i: number) => i !== index) : current.rules,
    }));
  };

  const contractColumns = useMemo(() => [
    columnHelper.accessor('contractNumber', {
      header: 'Contract',
      cell: (info) => (
        <div>
          <p className="font-mono text-sm font-semibold">{info.getValue()}</p>
          <p className="text-xs text-muted-foreground">{info.row.original.title}</p>
        </div>
      ),
    }),
    columnHelper.accessor('merchant.companyName', {
      header: 'Merchant',
      cell: (info) => (
        <div>
          <p className="text-sm font-medium">{info.getValue() || '—'}</p>
          <p className="text-xs text-muted-foreground">{info.row.original.merchant?.phone || ''}</p>
        </div>
      ),
    }),
    columnHelper.accessor('status', {
      header: 'Status',
      cell: (info) => <Badge variant={statusVariant(String(info.getValue()))}>{String(info.getValue()).replace(/_/g, ' ')}</Badge>,
    }),
    columnHelper.accessor('paymentTerms', {
      header: 'Terms',
      cell: (info) => <Badge variant="blue">{String(info.getValue()).replace(/_/g, ' ')}</Badge>,
    }),
    columnHelper.accessor('creditLimit', {
      header: 'Credit limit',
      cell: (info) => <span className="text-sm">৳{Number(info.getValue() || 0).toLocaleString()}</span>,
    }),
    columnHelper.accessor('endDate', {
      header: 'Ends',
      cell: (info) => <span className="text-sm">{fmtDate(info.getValue())}</span>,
    }),
    columnHelper.display({
      id: 'actions',
      header: '',
      cell: (info) => (
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="xs" icon={<CreditCard className="h-4 w-4" />} title="View credit" onClick={() => setDetail(info.row.original)} />
          {canWrite && (
            <>
              <Button variant="ghost" size="xs" icon={<Pencil className="h-4 w-4" />} title="Edit" onClick={() => openEdit(info.row.original)} />
              <Button variant="ghost" size="xs" icon={<RefreshCw className="h-4 w-4" />} title="Renew" onClick={() => {
                setRenewFor(info.row.original);
                setRenewEndDate('');
              }} />
            </>
          )}
        </div>
      ),
    }),
  ], [canWrite]);

  const rateColumns = useMemo(() => [
    columnHelper.accessor('name', {
      header: 'Rate card',
      cell: (info) => (
        <div>
          <p className="font-medium text-sm">{info.getValue()}</p>
          <p className="text-xs text-muted-foreground">{info.row.original.description || `${info.row.original.totalRules || 0} rules`}</p>
        </div>
      ),
    }),
    columnHelper.accessor('status', {
      header: 'Status',
      cell: (info) => <Badge variant={statusVariant(String(info.getValue()))}>{String(info.getValue())}</Badge>,
    }),
    columnHelper.accessor('discountPct', {
      header: 'Discount',
      cell: (info) => <span className="text-sm">{info.getValue() != null ? `${info.getValue()}%` : '—'}</span>,
    }),
    columnHelper.accessor('minCharge', {
      header: 'Min charge',
      cell: (info) => <span className="text-sm">{info.getValue() != null ? `৳${Number(info.getValue()).toLocaleString()}` : '—'}</span>,
    }),
    columnHelper.accessor('effectiveFrom', {
      header: 'Effective',
      cell: (info) => <span className="text-sm">{fmtDate(info.getValue())} → {fmtDate(info.row.original.effectiveTo)}</span>,
    }),
    columnHelper.display({
      id: 'actions',
      header: '',
      cell: (info) => (
        <div className="flex items-center gap-1">
          {canWrite && (
            <>
              <Button variant="ghost" size="xs" icon={<Pencil className="h-4 w-4" />} title="Edit" onClick={() => openRateEdit(info.row.original)} />
              <Button variant="ghost" size="xs" icon={<Copy className="h-4 w-4" />} title="Duplicate" onClick={() => duplicateRateMutation.mutate(info.row.original.id)} />
              <Button
                variant="ghost"
                size="xs"
                icon={<Archive className="h-4 w-4" />}
                title="Archive"
                disabled={info.row.original.status === 'ARCHIVED'}
                onClick={() => setArchiveFor(info.row.original)}
              />
            </>
          )}
        </div>
      ),
    }),
  ], [canWrite]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Contracts & credit"
        subtitle="Commercial agreements, payment terms, credit limits and customer rate cards."
        actions={canWrite ? (
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={tab === 'contracts' ? openCreate : openRateCreate}>
            {tab === 'contracts' ? 'New contract' : 'New rate card'}
          </Button>
        ) : undefined}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <StatCard label="Contracts" value={String(stats.totalContracts ?? 0)} icon={<Receipt className="h-5 w-5" />} />
        <StatCard label="Active" value={String(stats.activeContracts ?? 0)} icon={<ShieldCheck className="h-5 w-5" />} />
        <StatCard label="Expiring in 30d" value={String(stats.expiringSoon ?? 0)} icon={<CalendarClock className="h-5 w-5" />} />
        <StatCard label="Approved credit" value={`৳${Number(stats.totalCreditLimit ?? 0).toLocaleString()}`} icon={<CreditCard className="h-5 w-5" />} />
        <StatCard label="Credit hold" value={String(stats.onCreditHold ?? 0)} icon={<AlertTriangle className="h-5 w-5" />} />
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search contract, merchant or rate card" value={searchText} onChange={(e) => setSearchText(e.target.value)} />
        </div>
        <Select
          value={tab === 'contracts' ? status : rateCardStatus}
          onChange={(e) => (tab === 'contracts' ? setStatus(e.target.value) : setRateCardStatus(e.target.value))}
          className="w-full sm:w-52"
        >
          <option value="">All statuses</option>
          {(tab === 'contracts' ? CONTRACT_STATUSES : ['DRAFT', 'ACTIVE', 'ARCHIVED']).map((value) => (
            <option key={value} value={value}>{value.replace(/_/g, ' ')}</option>
          ))}
        </Select>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabList>
          <Tab value="contracts">Contracts</Tab>
          <Tab value="rate-cards">Rate cards</Tab>
        </TabList>

        <TabPanel value="contracts">
          <Card>
            <CardContent className="p-0">
              <DataTable
                columns={contractColumns}
                data={contracts}
                isLoading={contractsQuery.isLoading}
                isError={contractsQuery.isError}
                onRetry={() => contractsQuery.refetch()}
                emptyMessage="No contracts yet. Create one to assign credit terms and a rate card."
                total={contractMeta.total ?? 0}
                page={page}
                onPageChange={setPage}
              />
            </CardContent>
          </Card>
        </TabPanel>

        <TabPanel value="rate-cards">
          <Card>
            <CardContent className="p-0">
              <DataTable
                columns={rateColumns}
                data={rateCards}
                isLoading={rateCardsQuery.isLoading}
                isError={rateCardsQuery.isError}
                onRetry={() => rateCardsQuery.refetch()}
                emptyMessage="No rate cards yet. Build a reusable tariff and attach it to a contract."
                total={rateMeta.total ?? 0}
                page={page}
                onPageChange={setPage}
              />
            </CardContent>
          </Card>
        </TabPanel>
      </Tabs>

      <Modal open={showForm} onClose={closeForm} title={editingId ? 'Edit contract' : 'New merchant contract'} size="lg">
        <form onSubmit={submitContract} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-medium">Merchant *</label>
              <Select value={form.merchantId} onChange={(e) => setForm({ ...form, merchantId: e.target.value })} disabled={Boolean(editingId)}>
                <option value="">Select merchant</option>
                {merchants.map((merchant: any) => (
                  <option key={merchant.id} value={merchant.id}>{merchant.companyName} · {merchant.phone}</option>
                ))}
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium">Title *</label>
              <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Annual fulfilment agreement" />
            </div>
            <div>
              <label className="text-sm font-medium">Contract number</label>
              <Input value={form.contractNumber} onChange={(e) => setForm({ ...form, contractNumber: e.target.value })} placeholder="Generated when blank" disabled={Boolean(editingId)} />
            </div>
            <div>
              <label className="text-sm font-medium">Status</label>
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {CONTRACT_STATUSES.map((value) => <option key={value} value={value}>{value.replace(/_/g, ' ')}</option>)}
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
              <label className="text-sm font-medium">Payment terms</label>
              <Select value={form.paymentTerms} onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })}>
                {PAYMENT_TERMS.map((value) => <option key={value} value={value}>{value.replace(/_/g, ' ')}</option>)}
              </Select>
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
              <label className="text-sm font-medium">Auto renew</label>
              <Select value={form.autoRenew} onChange={(e) => setForm({ ...form, autoRenew: e.target.value })}>
                <option value="no">No</option>
                <option value="yes">Yes</option>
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
                {(rateCardsQuery.data?.data ?? []).filter((card: any) => card.status !== 'ARCHIVED').map((card: any) => (
                  <option key={card.id} value={card.id}>{card.name} · {card.status}</option>
                ))}
              </Select>
              <p className="text-xs text-muted-foreground mt-1">Activating the contract syncs the rate card into merchant pricing.</p>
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
            <Button type="submit" variant="primary" disabled={createMutation.isPending || updateMutation.isPending}>
              {editingId ? 'Save contract' : 'Create contract'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail?.contractNumber || 'Contract'} size="lg">
        {detail && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div><p className="text-muted-foreground">Merchant</p><p className="font-medium">{detail.merchant?.companyName || detail.merchantId}</p></div>
              <div><p className="text-muted-foreground">Status</p><Badge variant={statusVariant(detail.status)}>{detail.status}</Badge></div>
              <div><p className="text-muted-foreground">Terms</p><p>{detail.paymentTerms} · {detail.billingCycle}</p></div>
              <div><p className="text-muted-foreground">Period</p><p>{fmtDate(detail.startDate)} → {fmtDate(detail.endDate)}</p></div>
              <div><p className="text-muted-foreground">Rate card</p><p>{detail.rateCard?.name || '—'}</p></div>
              <div><p className="text-muted-foreground">Signed</p><p>{fmtDate(detail.signedAt)}</p></div>
            </div>

            <Card>
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-semibold">Credit position</h4>
                  {canWrite && (
                    <Button
                      size="xs"
                      variant={creditQuery.data?.onHold ? 'success' : 'danger'}
                      onClick={() => {
                        setHoldFor(detail);
                        setHoldReason(creditQuery.data?.creditHoldReason || '');
                      }}
                    >
                      {creditQuery.data?.onHold ? 'Clear credit hold' : 'Place credit hold'}
                    </Button>
                  )}
                </div>
                {creditQuery.isLoading ? (
                  <p className="text-sm text-muted-foreground">Loading credit summary…</p>
                ) : creditQuery.isError ? (
                  <p className="text-sm text-destructive">Could not load the credit summary.</p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                      <div><p className="text-muted-foreground">Limit</p><p className="font-semibold">৳{Number(creditQuery.data.creditLimit).toLocaleString()}</p></div>
                      <div><p className="text-muted-foreground">Exposure</p><p className="font-semibold">৳{Number(creditQuery.data.exposure).toLocaleString()}</p></div>
                      <div><p className="text-muted-foreground">Available</p><p className="font-semibold">৳{Number(creditQuery.data.available).toLocaleString()}</p></div>
                      <div><p className="text-muted-foreground">Utilisation</p><p className="font-semibold">{creditQuery.data.utilizationPct}%</p></div>
                    </div>
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${Math.min(100, Number(creditQuery.data.utilizationPct) || 0)}%` }}
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Unpaid invoices ৳{Number(creditQuery.data.outstandingInvoices).toLocaleString()} ({(creditQuery.data.invoiceCount)})
                      · unbilled credit parcels ৳{Number(creditQuery.data.unbilledCredit).toLocaleString()}
                      {creditQuery.data.creditHoldReason ? ` · hold: ${creditQuery.data.creditHoldReason}` : ''}
                    </p>
                  </>
                )}
              </CardContent>
            </Card>

            {detail.notes && <div><p className="text-sm text-muted-foreground">Notes</p><p className="text-sm whitespace-pre-wrap">{detail.notes}</p></div>}
            <div className="flex justify-end gap-2">
              {canWrite && (
                <>
                  <Button variant="outline" onClick={() => { setDetail(null); openEdit(detail); }}>Edit</Button>
                  <Button variant="primary" onClick={() => setRenewFor(detail)}>Renew</Button>
                </>
              )}
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!renewFor} onClose={() => setRenewFor(null)} title="Renew contract" size="sm">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Extend {renewFor?.contractNumber}. The contract becomes active again and its rate card is reapplied.
          </p>
          <div>
            <label className="text-sm font-medium">New end date</label>
            <Input type="date" value={renewEndDate} onChange={(e) => setRenewEndDate(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRenewFor(null)}>Cancel</Button>
            <Button
              variant="primary"
              disabled={!renewEndDate || renewMutation.isPending}
              onClick={() => renewMutation.mutate({ id: renewFor.id, endDate: renewEndDate })}
            >
              Renew
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!holdFor} onClose={() => setHoldFor(null)} title={creditQuery.data?.onHold ? 'Clear credit hold' : 'Place credit hold'} size="sm">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            A credit hold blocks new CREDIT bookings immediately. Existing parcels and invoices are not changed.
          </p>
          {!creditQuery.data?.onHold && (
            <div>
              <label className="text-sm font-medium">Reason</label>
              <Input value={holdReason} onChange={(e) => setHoldReason(e.target.value)} placeholder="Overdue invoices / finance review" />
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setHoldFor(null)}>Cancel</Button>
            <Button
              variant={creditQuery.data?.onHold ? 'success' : 'danger'}
              disabled={holdMutation.isPending}
              onClick={() => holdMutation.mutate({
                merchantId: holdFor.merchantId,
                hold: !creditQuery.data?.onHold,
                reason: holdReason || undefined,
              })}
            >
              {creditQuery.data?.onHold ? 'Clear hold' : 'Apply hold'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={showRateForm} onClose={closeRateForm} title={editingRateId ? 'Edit rate card' : 'New rate card'} size="xl">
        <form onSubmit={submitRateCard} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-medium">Name *</label>
              <Input value={rateForm.name} onChange={(e) => setRateForm({ ...rateForm, name: e.target.value })} />
            </div>
            <div>
              <label className="text-sm font-medium">Status</label>
              <Select value={rateForm.status} onChange={(e) => setRateForm({ ...rateForm, status: e.target.value })}>
                <option value="DRAFT">Draft</option>
                <option value="ACTIVE">Active</option>
                <option value="ARCHIVED">Archived</option>
              </Select>
            </div>
            <div className="sm:col-span-2">
              <label className="text-sm font-medium">Description</label>
              <Input value={rateForm.description} onChange={(e) => setRateForm({ ...rateForm, description: e.target.value })} />
            </div>
            <div>
              <label className="text-sm font-medium">Discount %</label>
              <Input type="number" min="0" max="100" value={rateForm.discountPct} onChange={(e) => setRateForm({ ...rateForm, discountPct: e.target.value })} />
            </div>
            <div>
              <label className="text-sm font-medium">Minimum charge (৳)</label>
              <Input type="number" min="0" value={rateForm.minCharge} onChange={(e) => setRateForm({ ...rateForm, minCharge: e.target.value })} />
            </div>
            <div>
              <label className="text-sm font-medium">Effective from</label>
              <Input type="date" value={rateForm.effectiveFrom} onChange={(e) => setRateForm({ ...rateForm, effectiveFrom: e.target.value })} />
            </div>
            <div>
              <label className="text-sm font-medium">Effective to</label>
              <Input type="date" value={rateForm.effectiveTo} onChange={(e) => setRateForm({ ...rateForm, effectiveTo: e.target.value })} />
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-semibold text-sm">Price rules</h4>
              <Button type="button" size="xs" variant="outline" icon={<Plus className="h-3.5 w-3.5" />} onClick={addRule}>Add rule</Button>
            </div>
            {rateForm.rules.map((rule: any, index: number) => (
              <div key={index} className="grid grid-cols-2 sm:grid-cols-7 gap-2 items-end border rounded-lg p-3">
                <div className="sm:col-span-1">
                  <label className="text-xs text-muted-foreground">Zone</label>
                  <Select value={rule.zoneType} onChange={(e) => updateRule(index, { zoneType: e.target.value })}>
                    {ZONE_TYPES.map((zone) => <option key={zone} value={zone}>{zone.replace(/_/g, ' ')}</option>)}
                  </Select>
                </div>
                <div><label className="text-xs text-muted-foreground">Min kg</label><Input type="number" min="0" step="0.1" value={rule.weightMin} onChange={(e) => updateRule(index, { weightMin: e.target.value })} /></div>
                <div><label className="text-xs text-muted-foreground">Max kg</label><Input type="number" min="0" step="0.1" value={rule.weightMax} onChange={(e) => updateRule(index, { weightMax: e.target.value })} /></div>
                <div><label className="text-xs text-muted-foreground">Base ৳</label><Input type="number" min="0" value={rule.basePrice} onChange={(e) => updateRule(index, { basePrice: e.target.value })} /></div>
                <div><label className="text-xs text-muted-foreground">Extra ৳/kg</label><Input type="number" min="0" value={rule.additionalWeightPrice} onChange={(e) => updateRule(index, { additionalWeightPrice: e.target.value })} /></div>
                <div><label className="text-xs text-muted-foreground">COD %</label><Input type="number" min="0" value={rule.codFeePct} onChange={(e) => updateRule(index, { codFeePct: e.target.value })} /></div>
                <div className="flex items-center gap-1">
                  <div className="flex-1"><label className="text-xs text-muted-foreground">Priority</label><Input type="number" value={rule.priority} onChange={(e) => updateRule(index, { priority: e.target.value })} /></div>
                  <Button type="button" variant="ghost" size="xs" icon={<Trash2 className="h-4 w-4 text-destructive" />} onClick={() => removeRule(index)} />
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={closeRateForm}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={createRateMutation.isPending || updateRateMutation.isPending}>
              {editingRateId ? 'Save rate card' : 'Create rate card'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!archiveFor} onClose={() => setArchiveFor(null)} title="Archive rate card?" size="sm">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {archiveFor?.name} will stop being assignable. Contracts already using it keep their synced prices.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setArchiveFor(null)}>Cancel</Button>
            <Button variant="danger" disabled={archiveRateMutation.isPending} onClick={() => archiveRateMutation.mutate(archiveFor.id)}>
              Archive
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
