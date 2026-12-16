import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { merchantsApi, pricingGovernanceApi } from '@crosscart/api-client';
import { useAuth } from '@crosscart/auth';
import { useDebounce, usePagination } from '@crosscart/hooks';
import {
  Badge, Button, Card, CardContent, DataTable, Input, Modal, PageHeader, Select, Tabs, TabList, Tab, TabPanel,
  Textarea, toast,
} from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { format } from 'date-fns';
import {
  CheckCircle2, History, Pencil, Plus, RotateCcw, Search, ShieldCheck, XCircle,
} from 'lucide-react';

const columnHelper = createColumnHelper<any>();

const serverError = (err: any, fallback: string): string =>
  err?.response?.data?.message || err?.message || fallback;

const fmtDate = (value?: string | null) => {
  if (!value) return 'â€”';
  try {
    return format(new Date(value), 'dd MMM yyyy');
  } catch {
    return 'â€”';
  }
};

const statusVariant = (status: string) => {
  if (status === 'ACTIVE' || status === 'APPROVED') return 'green' as const;
  if (status === 'PENDING' || status === 'PAUSED') return 'amber' as const;
  if (status === 'REJECTED' || status === 'EXPIRED') return 'red' as const;
  if (status === 'WITHDRAWN') return 'gray' as const;
  return 'blue' as const;
};

const emptyPromotion = {
  code: '',
  name: '',
  description: '',
  type: 'PERCENTAGE',
  value: '10',
  appliesTo: 'DELIVERY_CHARGE',
  audience: 'ALL',
  merchantId: '',
  maxDiscount: '',
  minOrderValue: '',
  startsAt: '',
  endsAt: '',
  totalUsageLimit: '',
  perMerchantLimit: '',
  status: 'DRAFT',
};

const sampleRules = `[
  { "zoneType": "IN_CITY", "weightMin": 0, "weightMax": 2, "basePrice": 90, "codFeePct": 1 }
]`;

export default function PricingGovernance() {
  const queryClient = useQueryClient();
  const currentUser = useAuth((s) => s.user);
  const role = String(currentUser?.role || '');
  const canManage = ['SUPER_ADMIN', 'ADMIN', 'FINANCE_MANAGER'].includes(role);
  const canRequest = [...['FINANCE_AGENT', 'OPERATIONS_MANAGER'], ...['SUPER_ADMIN', 'ADMIN', 'FINANCE_MANAGER']].includes(role);

  const [tab, setTab] = useState('promotions');
  const { page, setPage, queryParams } = usePagination();
  const [searchText, setSearchText] = useState('');
  const search = useDebounce(searchText);

  const [promotionStatus, setPromotionStatus] = useState('');
  const [showPromotionForm, setShowPromotionForm] = useState(false);
  const [editingPromotionId, setEditingPromotionId] = useState<string | null>(null);
  const [promotionForm, setPromotionForm] = useState<any>({ ...emptyPromotion });

  const [changeStatus, setChangeStatus] = useState('');
  const [detail, setDetail] = useState<any | null>(null);
  const [rejectFor, setRejectFor] = useState<any | null>(null);
  const [rejectNote, setRejectNote] = useState('');

  const [showChangeForm, setShowChangeForm] = useState(false);
  const [changeForm, setChangeForm] = useState<any>({ merchantId: '', reason: '', rules: sampleRules });

  const [versionMerchantId, setVersionMerchantId] = useState('');
  const [versionDetail, setVersionDetail] = useState<any | null>(null);
  const [restoreFor, setRestoreFor] = useState<any | null>(null);

  const merchantsQuery = useQuery({
    queryKey: ['merchants-options'],
    queryFn: () => merchantsApi.list({ page: 1, limit: 200 }),
    staleTime: 120_000,
  });
  const merchants = merchantsQuery.data?.data ?? [];

  const promotionsQuery = useQuery({
    queryKey: ['promotions', page, promotionStatus, search],
    queryFn: () => pricingGovernanceApi.listPromotions({
      ...queryParams,
      status: promotionStatus || undefined,
      search: search || undefined,
    }),
  });
  const promotions = promotionsQuery.data?.data ?? [];
  const promotionMeta = promotionsQuery.data?.meta;

  const changesQuery = useQuery({
    queryKey: ['pricing-changes', page, changeStatus],
    queryFn: () => pricingGovernanceApi.listChanges({
      ...queryParams,
      status: changeStatus || undefined,
    }),
  });
  const changes = changesQuery.data?.data ?? [];
  const changeMeta = changesQuery.data?.meta;

  const versionsQuery = useQuery({
    queryKey: ['pricing-versions', versionMerchantId, page],
    queryFn: () => pricingGovernanceApi.listVersions(versionMerchantId, queryParams),
    enabled: Boolean(versionMerchantId),
  });
  const versions = versionsQuery.data?.data ?? [];
  const versionMeta = versionsQuery.data?.meta;

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['promotions'] });
    queryClient.invalidateQueries({ queryKey: ['pricing-changes'] });
    queryClient.invalidateQueries({ queryKey: ['pricing-versions'] });
  };

  const createPromotion = useMutation({
    mutationFn: (payload: any) => pricingGovernanceApi.createPromotion(payload),
    onSuccess: () => { toast({ title: 'Promotion created', type: 'success' }); closePromotionForm(); invalidate(); },
    onError: (e: any) => toast({ title: serverError(e, 'Failed to create promotion'), type: 'error' }),
  });
  const updatePromotion = useMutation({
    mutationFn: (p: { id: string; payload: any }) => pricingGovernanceApi.updatePromotion(p.id, p.payload),
    onSuccess: () => { toast({ title: 'Promotion updated', type: 'success' }); closePromotionForm(); invalidate(); },
    onError: (e: any) => toast({ title: serverError(e, 'Failed to update promotion'), type: 'error' }),
  });
  const promotionStatusMutation = useMutation({
    mutationFn: (p: { id: string; status: string }) => pricingGovernanceApi.changePromotionStatus(p.id, p.status),
    onSuccess: () => { toast({ title: 'Promotion status updated', type: 'success' }); invalidate(); },
    onError: (e: any) => toast({ title: serverError(e, 'Failed to update promotion'), type: 'error' }),
  });

  const createChange = useMutation({
    mutationFn: (payload: any) => pricingGovernanceApi.createChange(payload),
    onSuccess: () => { toast({ title: 'Pricing change submitted', type: 'success' }); setShowChangeForm(false); invalidate(); },
    onError: (e: any) => toast({ title: serverError(e, 'Failed to submit pricing change'), type: 'error' }),
  });
  const approveChange = useMutation({
    mutationFn: (id: string) => pricingGovernanceApi.approveChange(id),
    onSuccess: () => { toast({ title: 'Pricing change approved', type: 'success' }); setDetail(null); invalidate(); },
    onError: (e: any) => toast({ title: serverError(e, 'Failed to approve pricing change'), type: 'error' }),
  });
  const rejectChange = useMutation({
    mutationFn: (p: { id: string; note: string }) => pricingGovernanceApi.rejectChange(p.id, p.note),
    onSuccess: () => { toast({ title: 'Pricing change rejected', type: 'success' }); setRejectFor(null); setDetail(null); invalidate(); },
    onError: (e: any) => toast({ title: serverError(e, 'Failed to reject pricing change'), type: 'error' }),
  });
  const restoreVersion = useMutation({
    mutationFn: (id: string) => pricingGovernanceApi.restoreVersion(id),
    onSuccess: () => { toast({ title: 'Price list restored', type: 'success' }); setRestoreFor(null); invalidate(); },
    onError: (e: any) => toast({ title: serverError(e, 'Failed to restore version'), type: 'error' }),
  });

  const closePromotionForm = () => {
    setShowPromotionForm(false);
    setEditingPromotionId(null);
    setPromotionForm({ ...emptyPromotion });
  };

  const openPromotionCreate = () => {
    setEditingPromotionId(null);
    setPromotionForm({ ...emptyPromotion });
    setShowPromotionForm(true);
  };

  const openPromotionEdit = (row: any) => {
    setEditingPromotionId(row.id);
    setPromotionForm({
      code: row.code ?? '',
      name: row.name ?? '',
      description: row.description ?? '',
      type: row.type ?? 'PERCENTAGE',
      value: String(row.value ?? ''),
      appliesTo: row.appliesTo ?? 'DELIVERY_CHARGE',
      audience: row.audience ?? 'ALL',
      merchantId: row.merchantId ?? '',
      maxDiscount: row.maxDiscount != null ? String(row.maxDiscount) : '',
      minOrderValue: row.minOrderValue != null ? String(row.minOrderValue) : '',
      startsAt: row.startsAt ? String(row.startsAt).slice(0, 10) : '',
      endsAt: row.endsAt ? String(row.endsAt).slice(0, 10) : '',
      totalUsageLimit: row.totalUsageLimit != null ? String(row.totalUsageLimit) : '',
      perMerchantLimit: row.perMerchantLimit != null ? String(row.perMerchantLimit) : '',
      status: row.status ?? 'DRAFT',
    });
    setShowPromotionForm(true);
  };

  const submitPromotion = (event: React.FormEvent) => {
    event.preventDefault();
    const payload: Record<string, any> = {
      code: promotionForm.code,
      name: promotionForm.name,
      description: promotionForm.description || undefined,
      type: promotionForm.type,
      value: Number(promotionForm.value) || 0,
      appliesTo: promotionForm.appliesTo,
      audience: promotionForm.audience,
      merchantId: promotionForm.audience === 'MERCHANT' ? promotionForm.merchantId || undefined : undefined,
      maxDiscount: promotionForm.maxDiscount ? Number(promotionForm.maxDiscount) : undefined,
      minOrderValue: promotionForm.minOrderValue ? Number(promotionForm.minOrderValue) : undefined,
      startsAt: promotionForm.startsAt || undefined,
      endsAt: promotionForm.endsAt || undefined,
      totalUsageLimit: promotionForm.totalUsageLimit ? Number(promotionForm.totalUsageLimit) : undefined,
      perMerchantLimit: promotionForm.perMerchantLimit ? Number(promotionForm.perMerchantLimit) : undefined,
      status: promotionForm.status,
    };
    if (!payload.code || !payload.name) {
      toast({ title: 'Code and name are required', type: 'error' });
      return;
    }
    if (editingPromotionId) updatePromotion.mutate({ id: editingPromotionId, payload });
    else createPromotion.mutate(payload);
  };

  const submitChange = (event: React.FormEvent) => {
    event.preventDefault();
    let rules: any;
    try {
      rules = JSON.parse(changeForm.rules);
    } catch {
      toast({ title: 'Rules must be valid JSON', type: 'error' });
      return;
    }
    if (!changeForm.merchantId) {
      toast({ title: 'Select a merchant', type: 'error' });
      return;
    }
    createChange.mutate({ merchantId: changeForm.merchantId, reason: changeForm.reason || undefined, rules });
  };

  const promotionColumns = useMemo(() => [
    columnHelper.accessor('code', {
      header: 'Code',
      cell: (info) => <span className="font-mono text-sm font-medium">{info.getValue()}</span>,
    }),
    columnHelper.accessor('name', { header: 'Name' }),
    columnHelper.accessor('type', {
      header: 'Type',
      cell: (info) => <Badge variant="blue">{String(info.getValue()).replace(/_/g, ' ')}</Badge>,
    }),
    columnHelper.accessor('value', {
      header: 'Value',
      cell: (info) => {
        const row: any = info.row.original;
        if (row.type === 'FREE_DELIVERY') return <span className="text-sm">Free delivery</span>;
        return <span className="text-sm">{row.type === 'PERCENTAGE' ? `${row.value}%` : `à§³${row.value}`}</span>;
      },
    }),
    columnHelper.accessor('usageCount', {
      header: 'Used',
      cell: (info) => {
        const row: any = info.row.original;
        return (
          <span className="text-sm">
            {row.usageCount || 0}
            {row.totalUsageLimit ? ` / ${row.totalUsageLimit}` : ''}
          </span>
        );
      },
    }),
    columnHelper.accessor('status', {
      header: 'Status',
      cell: (info) => <Badge variant={statusVariant(String(info.getValue()))}>{info.getValue()}</Badge>,
    }),
    columnHelper.accessor('endsAt', {
      header: 'Ends',
      cell: (info) => <span className="text-sm">{fmtDate(info.getValue())}</span>,
    }),
    columnHelper.display({
      id: 'actions',
      header: '',
      cell: (info) => {
        if (!canManage) return null;
        const row: any = info.row.original;
        return (
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="xs" icon={<Pencil className="h-4 w-4" />} title="Edit" onClick={() => openPromotionEdit(row)} />
            {row.status === 'ACTIVE' ? (
              <Button
                variant="ghost"
                size="xs"
                icon={<XCircle className="h-4 w-4" />}
                title="Pause"
                onClick={() => promotionStatusMutation.mutate({ id: row.id, status: 'PAUSED' })}
              />
            ) : (
              <Button
                variant="ghost"
                size="xs"
                icon={<CheckCircle2 className="h-4 w-4" />}
                title="Activate"
                onClick={() => promotionStatusMutation.mutate({ id: row.id, status: 'ACTIVE' })}
              />
            )}
          </div>
        );
      },
    }),
  ], [canManage, promotionStatusMutation]);

  const changeColumns = useMemo(() => [
    columnHelper.accessor('merchant', {
      header: 'Merchant',
      cell: (info) => <span className="text-sm font-medium">{info.getValue()?.companyName || 'â€”'}</span>,
    }),
    columnHelper.accessor('status', {
      header: 'Status',
      cell: (info) => <Badge variant={statusVariant(String(info.getValue()))}>{info.getValue()}</Badge>,
    }),
    columnHelper.accessor('requestedByName', {
      header: 'Requested by',
      cell: (info) => <span className="text-sm">{info.getValue() || 'â€”'}</span>,
    }),
    columnHelper.accessor('rules', {
      header: 'Bands',
      cell: (info) => <span className="text-sm">{(info.getValue() as any[])?.length || 0}</span>,
    }),
    columnHelper.accessor('createdAt', {
      header: 'Submitted',
      cell: (info) => <span className="text-sm">{fmtDate(info.getValue())}</span>,
    }),
    columnHelper.display({
      id: 'actions',
      header: '',
      cell: (info) => (
        <Button variant="ghost" size="xs" icon={<Search className="h-4 w-4" />} title="View" onClick={() => setDetail(info.row.original)} />
      ),
    }),
  ], []);

  const versionColumns = useMemo(() => [
    columnHelper.accessor('version', {
      header: 'Version',
      cell: (info) => <span className="font-mono text-sm">v{info.getValue()}</span>,
    }),
    columnHelper.accessor('source', {
      header: 'Source',
      cell: (info) => <Badge variant={info.getValue() === 'RESTORE' ? 'amber' : 'blue'}>{info.getValue()}</Badge>,
    }),
    columnHelper.accessor('rules', {
      header: 'Bands',
      cell: (info) => <span className="text-sm">{(info.getValue() as any[])?.length || 0}</span>,
    }),
    columnHelper.accessor('note', {
      header: 'Note',
      cell: (info) => <span className="text-sm">{info.getValue() || 'â€”'}</span>,
    }),
    columnHelper.accessor('createdAt', {
      header: 'Created',
      cell: (info) => <span className="text-sm">{fmtDate(info.getValue())}</span>,
    }),
    columnHelper.display({
      id: 'actions',
      header: '',
      cell: (info) => (
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="xs" icon={<Search className="h-4 w-4" />} title="View" onClick={() => setVersionDetail(info.row.original)} />
          {canManage && (
            <Button variant="ghost" size="xs" icon={<RotateCcw className="h-4 w-4" />} title="Restore" onClick={() => setRestoreFor(info.row.original)} />
          )}
        </div>
      ),
    }),
  ], [canManage]);

  return (
    <div>
      <PageHeader
        title="Pricing Governance"
        subtitle="Promotions, manual price-list approval and version history"
        actions={
          <>
            {tab === 'promotions' && canManage && (
              <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={openPromotionCreate}>New promotion</Button>
            )}
            {tab === 'approvals' && canRequest && (
              <Button variant="primary" icon={<ShieldCheck className="h-4 w-4" />} onClick={() => setShowChangeForm(true)}>
                Request price change
              </Button>
            )}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchText}
            onChange={(e) => { setSearchText(e.target.value); setPage(1); }}
            placeholder="Search promotions"
            className="w-full pl-9 sm:w-64"
            disabled={tab !== 'promotions'}
          />
        </div>
        {tab === 'promotions' && (
          <Select value={promotionStatus} onChange={(e) => { setPromotionStatus(e.target.value); setPage(1); }} className="w-full sm:w-44">
            <option value="">All statuses</option>
            {['DRAFT', 'ACTIVE', 'PAUSED', 'EXPIRED'].map((value) => (
              <option key={value} value={value}>{value}</option>
            ))}
          </Select>
        )}
        {tab === 'approvals' && (
          <Select value={changeStatus} onChange={(e) => { setChangeStatus(e.target.value); setPage(1); }} className="w-full sm:w-44">
            <option value="">All statuses</option>
            {['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'].map((value) => (
              <option key={value} value={value}>{value}</option>
            ))}
          </Select>
        )}
        {tab === 'versions' && (
          <Select
            value={versionMerchantId}
            onChange={(e) => { setVersionMerchantId(e.target.value); setPage(1); }}
            className="w-full sm:w-72"
          >
            <option value="">Select merchant</option>
            {merchants.map((merchant: any) => (
              <option key={merchant.id} value={merchant.id}>{merchant.companyName} Â· {merchant.phone}</option>
            ))}
          </Select>
        )}
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabList>
          <Tab value="promotions">Promotions</Tab>
          <Tab value="approvals">Approvals</Tab>
          <Tab value="versions">Price versions</Tab>
        </TabList>

        <TabPanel value="promotions">
          <Card>
            <CardContent className="p-0">
              <DataTable
                columns={promotionColumns}
                data={promotions}
                isLoading={promotionsQuery.isLoading}
                isError={promotionsQuery.isError}
                onRetry={() => promotionsQuery.refetch()}
                emptyMessage="No promotions yet. Create a code to discount delivery charges."
                total={promotionMeta?.total ?? 0}
                page={page}
                onPageChange={setPage}
              />
            </CardContent>
          </Card>
        </TabPanel>

        <TabPanel value="approvals">
          <Card>
            <CardContent className="p-0">
              <DataTable
                columns={changeColumns}
                data={changes}
                isLoading={changesQuery.isLoading}
                isError={changesQuery.isError}
                onRetry={() => changesQuery.refetch()}
                emptyMessage="No manual price changes. Finance agents and operations can request one."
                total={changeMeta?.total ?? 0}
                page={page}
                onPageChange={setPage}
              />
            </CardContent>
          </Card>
        </TabPanel>

        <TabPanel value="versions">
          <Card>
            <CardContent className="p-0">
              <DataTable
                columns={versionColumns}
                data={versions}
                isLoading={versionsQuery.isLoading}
                isError={versionsQuery.isError}
                onRetry={() => versionsQuery.refetch()}
                emptyMessage={versionMerchantId ? 'No price versions recorded yet.' : 'Select a merchant to see its price history.'}
                total={versionMeta?.total ?? 0}
                page={page}
                onPageChange={setPage}
              />
            </CardContent>
          </Card>
        </TabPanel>
      </Tabs>

      <Modal open={showPromotionForm} onClose={closePromotionForm} title={editingPromotionId ? 'Edit promotion' : 'New promotion'} size="lg">
        <form onSubmit={submitPromotion} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="text-sm font-medium">Code *</label>
              <Input
                value={promotionForm.code}
                onChange={(e) => setPromotionForm({ ...promotionForm, code: e.target.value.toUpperCase() })}
                placeholder="SAVE20"
                disabled={Boolean(editingPromotionId)}
              />
            </div>
            <div>
              <label className="text-sm font-medium">Name *</label>
              <Input value={promotionForm.name} onChange={(e) => setPromotionForm({ ...promotionForm, name: e.target.value })} placeholder="Delivery discount" />
            </div>
            <div>
              <label className="text-sm font-medium">Type</label>
              <Select value={promotionForm.type} onChange={(e) => setPromotionForm({ ...promotionForm, type: e.target.value })}>
                <option value="PERCENTAGE">Percentage</option>
                <option value="FIXED">Fixed amount</option>
                <option value="FREE_DELIVERY">Free delivery</option>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium">Value</label>
              <Input type="number" value={promotionForm.value} onChange={(e) => setPromotionForm({ ...promotionForm, value: e.target.value })} />
            </div>
            <div>
              <label className="text-sm font-medium">Applies to</label>
              <Select value={promotionForm.appliesTo} onChange={(e) => setPromotionForm({ ...promotionForm, appliesTo: e.target.value })}>
                <option value="DELIVERY_CHARGE">Delivery charge</option>
                <option value="COD_FEE">COD fee</option>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium">Audience</label>
              <Select value={promotionForm.audience} onChange={(e) => setPromotionForm({ ...promotionForm, audience: e.target.value })}>
                <option value="ALL">Everyone</option>
                <option value="MERCHANT">Merchants</option>
                <option value="CUSTOMER">Customers</option>
              </Select>
            </div>
            {promotionForm.audience === 'MERCHANT' && (
              <div className="sm:col-span-2">
                <label className="text-sm font-medium">Merchant (leave blank for all)</label>
                <Select value={promotionForm.merchantId} onChange={(e) => setPromotionForm({ ...promotionForm, merchantId: e.target.value })}>
                  <option value="">All merchants</option>
                  {merchants.map((merchant: any) => (
                    <option key={merchant.id} value={merchant.id}>{merchant.companyName}</option>
                  ))}
                </Select>
              </div>
            )}
            <div>
              <label className="text-sm font-medium">Maximum discount</label>
              <Input type="number" value={promotionForm.maxDiscount} onChange={(e) => setPromotionForm({ ...promotionForm, maxDiscount: e.target.value })} />
            </div>
            <div>
              <label className="text-sm font-medium">Minimum order value</label>
              <Input type="number" value={promotionForm.minOrderValue} onChange={(e) => setPromotionForm({ ...promotionForm, minOrderValue: e.target.value })} />
            </div>
            <div>
              <label className="text-sm font-medium">Starts</label>
              <Input type="date" value={promotionForm.startsAt} onChange={(e) => setPromotionForm({ ...promotionForm, startsAt: e.target.value })} />
            </div>
            <div>
              <label className="text-sm font-medium">Ends</label>
              <Input type="date" value={promotionForm.endsAt} onChange={(e) => setPromotionForm({ ...promotionForm, endsAt: e.target.value })} />
            </div>
            <div>
              <label className="text-sm font-medium">Total usage limit</label>
              <Input type="number" value={promotionForm.totalUsageLimit} onChange={(e) => setPromotionForm({ ...promotionForm, totalUsageLimit: e.target.value })} />
            </div>
            <div>
              <label className="text-sm font-medium">Limit per account</label>
              <Input type="number" value={promotionForm.perMerchantLimit} onChange={(e) => setPromotionForm({ ...promotionForm, perMerchantLimit: e.target.value })} />
            </div>
            <div>
              <label className="text-sm font-medium">Status</label>
              <Select value={promotionForm.status} onChange={(e) => setPromotionForm({ ...promotionForm, status: e.target.value })}>
                {['DRAFT', 'ACTIVE', 'PAUSED', 'EXPIRED'].map((value) => (
                  <option key={value} value={value}>{value}</option>
                ))}
              </Select>
            </div>
            <div className="sm:col-span-2">
              <label className="text-sm font-medium">Description</label>
              <Textarea value={promotionForm.description} onChange={(e) => setPromotionForm({ ...promotionForm, description: e.target.value })} rows={2} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" type="button" onClick={closePromotionForm}>Cancel</Button>
            <Button variant="primary" type="submit">{editingPromotionId ? 'Save changes' : 'Create promotion'}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={showChangeForm} onClose={() => setShowChangeForm(false)} title="Request a price change" size="lg">
        <form onSubmit={submitChange} className="space-y-4">
          <div>
            <label className="text-sm font-medium">Merchant *</label>
            <Select value={changeForm.merchantId} onChange={(e) => setChangeForm({ ...changeForm, merchantId: e.target.value })}>
              <option value="">Select merchant</option>
              {merchants.map((merchant: any) => (
                <option key={merchant.id} value={merchant.id}>{merchant.companyName} Â· {merchant.phone}</option>
              ))}
            </Select>
          </div>
          <div>
            <label className="text-sm font-medium">Reason</label>
            <Textarea value={changeForm.reason} onChange={(e) => setChangeForm({ ...changeForm, reason: e.target.value })} rows={2} placeholder="Why this tariff should change" />
          </div>
          <div>
            <label className="text-sm font-medium">Price bands (JSON) *</label>
            <Textarea
              value={changeForm.rules}
              onChange={(e) => setChangeForm({ ...changeForm, rules: e.target.value })}
              rows={10}
              className="font-mono text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" type="button" onClick={() => setShowChangeForm(false)}>Cancel</Button>
            <Button variant="primary" type="submit">Submit for approval</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!detail} onClose={() => setDetail(null)} title="Pricing change request" size="lg">
        {detail && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div><p className="text-muted-foreground">Merchant</p><p className="font-medium">{detail.merchant?.companyName || detail.merchantId}</p></div>
              <div><p className="text-muted-foreground">Status</p><Badge variant={statusVariant(detail.status)}>{detail.status}</Badge></div>
              <div><p className="text-muted-foreground">Requested by</p><p>{detail.requestedByName || detail.requestedBy}</p></div>
              <div><p className="text-muted-foreground">Reviewed by</p><p>{detail.reviewedBy || 'â€”'}</p></div>
              <div className="col-span-2"><p className="text-muted-foreground">Reason</p><p>{detail.reason || 'â€”'}</p></div>
              {detail.reviewNote && <div className="col-span-2"><p className="text-muted-foreground">Review note</p><p>{detail.reviewNote}</p></div>}
            </div>
            <div>
              <p className="mb-2 text-sm font-medium">Proposed price bands</p>
              <pre className="max-h-72 overflow-auto rounded-lg bg-muted p-3 text-xs">{JSON.stringify(detail.rules, null, 2)}</pre>
            </div>
            {detail.status === 'PENDING' && canManage && (
              <div className="flex justify-end gap-2">
                <Button variant="danger" onClick={() => { setRejectFor(detail); setRejectNote(''); }}>Reject</Button>
                <Button variant="primary" onClick={() => approveChange.mutate(detail.id)}>Approve & apply</Button>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal open={!!rejectFor} onClose={() => setRejectFor(null)} title="Reject pricing change" size="sm">
        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium">Reason *</label>
            <Textarea value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} rows={3} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRejectFor(null)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={() => {
                if (rejectNote.trim().length < 3) {
                  toast({ title: 'A rejection reason is required', type: 'error' });
                  return;
                }
                if (rejectFor) rejectChange.mutate({ id: rejectFor.id, note: rejectNote.trim() });
              }}
            >
              Reject
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!versionDetail} onClose={() => setVersionDetail(null)} title={`Price version v${versionDetail?.version ?? ''}`} size="lg">
        {versionDetail && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm">
              <Badge variant={versionDetail.source === 'RESTORE' ? 'amber' : 'blue'}>{versionDetail.source}</Badge>
              <span className="text-muted-foreground">{fmtDate(versionDetail.createdAt)}</span>
            </div>
            <p className="text-sm text-muted-foreground">{versionDetail.note || 'No note'}</p>
            <pre className="max-h-80 overflow-auto rounded-lg bg-muted p-3 text-xs">{JSON.stringify(versionDetail.rules, null, 2)}</pre>
          </div>
        )}
      </Modal>

      <Modal open={!!restoreFor} onClose={() => setRestoreFor(null)} title="Restore price version" size="sm">
        <p className="text-sm text-muted-foreground">
          Restore the manual price list from v{restoreFor?.version}. Contract rate-card rows are not affected.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setRestoreFor(null)}>Cancel</Button>
          <Button variant="primary" onClick={() => restoreFor && restoreVersion.mutate(restoreFor.id)}>Restore</Button>
        </div>
      </Modal>
    </div>
  );
}

