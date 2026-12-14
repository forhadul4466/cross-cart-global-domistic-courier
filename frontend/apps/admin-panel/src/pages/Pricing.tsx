import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { pricingApi } from '@crosscart/api-client';
import {
  PageHeader, Card, Button, Badge, Modal, ConfirmDialog, EmptyState, Spinner, Input, Select, Tabs, TabList, Tab, TabPanel, DataTable, toast,
} from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { Plus, Edit, Trash2, Copy, Calculator, Save } from 'lucide-react';

const AUDIENCES = [
  { value: 'CUSTOMER', label: 'Customer Pricing' },
  { value: 'MERCHANT', label: 'Merchant Pricing' },
  { value: 'HUB_BOOKING', label: 'Hub Booking Pricing' },
] as const;

const scopeOptions = [
  { value: 'GLOBAL', label: 'Global (everyone)' },
  { value: 'ZONE', label: 'Zone specific' },
  { value: 'MERCHANT', label: 'Specific merchant' },
  { value: 'HUB', label: 'Specific hub' },
  { value: 'CUSTOMER_SPECIFIC', label: 'Specific customer' },
];

const serviceOptions = [
  { value: 'STANDARD', label: 'Standard' },
  { value: 'EXPRESS', label: 'Express (×1.5)' },
  { value: 'SAME_DAY', label: 'Same Day (×2)' },
  { value: 'NEXT_DAY', label: 'Next Day (×1.25)' },
  { value: 'ECONOMY', label: 'Economy (×0.8)' },
];

const emptyForm: Record<string, any> = {
  name: '', description: '', scope: 'GLOBAL', scopeId: '', zones: '', serviceType: 'STANDARD',
  weightMin: '0', weightMax: '9999', basePrice: '', perKgRate: '', perKmRate: '',
  codFeePct: '', codFeeMin: '', codFeeMax: '', pickupFee: '', deliveryFee: '',
  remoteSurcharge: '', fuelSurcharge: '', minCharge: '', maxCharge: '', vatPct: '5',
  discountPct: '0', priority: '0', isActive: true,
};

const numOrUndef = (v: any) => (v === '' || v == null ? undefined : Number(v));

export default function Pricing() {
  const queryClient = useQueryClient();
  const [audience, setAudience] = useState<string>('CUSTOMER');
  const [page, setPage] = useState(1);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [editing, setEditing] = useState<any>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<any>(emptyForm);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Live price preview state
  const [preview, setPreview] = useState({ weight: '1', zone: '', codAmount: '0', serviceType: 'STANDARD', merchantId: '', hubId: '' });
  const [previewResult, setPreviewResult] = useState<any>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['audience-pricing-rules', audience, page],
    queryFn: () => pricingApi.listRules({ audience, page, limit: 20, sortBy: 'priority', sortOrder: 'asc' }),
  });
  const rules = data?.data ?? [];
  const total = data?.meta?.total ?? 0;

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['audience-pricing-rules'] });

  const createMutation = useMutation({
    mutationFn: (payload: any) => pricingApi.createRule(payload),
    onSuccess: () => { toast({ title: 'Pricing rule created', type: 'success' }); setShowForm(false); invalidate(); },
    onError: (e: any) => toast({ title: e?.message || 'Failed to create rule', type: 'error' }),
  });
  const updateMutation = useMutation({
    mutationFn: (p: { id: string; data: any }) => pricingApi.updateRule(p.id, p.data),
    onSuccess: () => { toast({ title: 'Pricing rule updated', type: 'success' }); setShowForm(false); invalidate(); },
    onError: (e: any) => toast({ title: e?.message || 'Failed to update rule', type: 'error' }),
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => pricingApi.deleteRule(id),
    onSuccess: () => { toast({ title: 'Pricing rule deleted', type: 'success' }); setDeleteId(null); invalidate(); },
    onError: () => toast({ title: 'Failed to delete rule', type: 'error' }),
  });
  const toggleMutation = useMutation({
    mutationFn: (rule: any) => pricingApi.toggleRule(rule.id, !rule.isActive),
    onSuccess: () => { toast({ title: 'Pricing rule updated', type: 'success' }); invalidate(); },
    onError: () => toast({ title: 'Failed to update rule', type: 'error' }),
  });
  const duplicateMutation = useMutation({
    mutationFn: (id: string) => pricingApi.duplicateRule(id),
    onSuccess: () => { toast({ title: 'Rule duplicated (inactive draft)', type: 'success' }); invalidate(); },
    onError: () => toast({ title: 'Failed to duplicate rule', type: 'error' }),
  });
  const bulkMutation = useMutation({
    mutationFn: (patch: { isActive: boolean }) => pricingApi.bulkUpdateRules({ ids: selectedIds, ...patch }),
    onSuccess: () => { toast({ title: `${selectedIds.length} rule(s) updated`, type: 'success' }); setSelectedIds([]); invalidate(); },
    onError: () => toast({ title: 'Bulk update failed', type: 'error' }),
  });
  const previewMutation = useMutation({
    mutationFn: () => pricingApi.previewPrice({
      audience,
      weight: Number(preview.weight) || 0,
      zone: preview.zone || undefined,
      codAmount: Number(preview.codAmount) || 0,
      serviceType: preview.serviceType,
      merchantId: preview.merchantId || undefined,
      hubId: preview.hubId || undefined,
    }),
    onSuccess: (res) => setPreviewResult(res),
    onError: (e: any) => toast({ title: e?.message || 'Preview failed', type: 'error' }),
  });

  const openCreate = () => { setEditing(null); setForm(emptyForm); setShowForm(true); };
  const openEdit = (rule: any) => {
    setEditing(rule);
    setForm({
      ...emptyForm,
      ...Object.fromEntries(Object.keys(emptyForm).map((k) => [k, rule[k] != null ? String(rule[k]) : emptyForm[k]])),
      name: rule.name || '', description: rule.description || '',
      scope: rule.scope || 'GLOBAL', scopeId: rule.scopeId || '',
      zones: (rule.zones || []).join(', '), serviceType: rule.serviceType || 'STANDARD',
      isActive: rule.isActive ?? true, audience: rule.audience,
    });
    setShowForm(true);
  };

  const set = (key: string) => (e: React.ChangeEvent<any>) => setForm({ ...form, [key]: e.target.value });

  const handleSave = () => {
    if (!form.name.trim()) { toast({ title: 'Rule name is required', type: 'error' }); return; }
    const payload = {
      audience,
      name: form.name.trim(),
      description: form.description?.trim() || undefined,
      scope: form.scope,
      scopeId: form.scopeId?.trim() || undefined,
      zones: String(form.zones || '').split(',').map((z: string) => z.trim()).filter(Boolean),
      serviceType: form.serviceType,
      weightMin: Number(form.weightMin) || 0,
      weightMax: form.weightMax === '' ? 9999 : Number(form.weightMax),
      basePrice: Number(form.basePrice) || 0,
      perKgRate: Number(form.perKgRate) || 0,
      perKmRate: Number(form.perKmRate) || 0,
      codFeePct: Number(form.codFeePct) || 0,
      codFeeMin: Number(form.codFeeMin) || 0,
      codFeeMax: numOrUndef(form.codFeeMax),
      pickupFee: Number(form.pickupFee) || 0,
      deliveryFee: Number(form.deliveryFee) || 0,
      remoteSurcharge: Number(form.remoteSurcharge) || 0,
      fuelSurcharge: Number(form.fuelSurcharge) || 0,
      minCharge: Number(form.minCharge) || 0,
      maxCharge: numOrUndef(form.maxCharge),
      vatPct: form.vatPct === '' ? 5 : Number(form.vatPct),
      discountPct: Number(form.discountPct) || 0,
      priority: Number(form.priority) || 0,
      isActive: form.isActive,
    };
    if (editing?.id) updateMutation.mutate({ id: editing.id, data: payload });
    else createMutation.mutate(payload);
  };

  const columnHelper = createColumnHelper<any>();
  const columns = [
    columnHelper.display({
      id: 'select',
      header: () => (
        <input
          type="checkbox"
          aria-label="Select all pricing rules"
          checked={rules.length > 0 && selectedIds.length === rules.length}
          onChange={(e) => setSelectedIds(e.target.checked ? rules.map((r: any) => r.id) : [])}
        />
      ),
      cell: ({ row }: any) => (
        <input
          type="checkbox"
          aria-label="Select pricing rule"
          checked={selectedIds.includes(row.original.id)}
          onChange={(e) => setSelectedIds(e.target.checked ? [...selectedIds, row.original.id] : selectedIds.filter((i) => i !== row.original.id))}
        />
      ),
    }),
    columnHelper.accessor('name', {
      header: 'Rule Name',
      cell: (info) => (
        <div>
          <p className="font-medium text-foreground">{info.getValue()}</p>
          {info.row.original.description && <p className="text-xs text-muted-foreground/70 mt-0.5">{info.row.original.description}</p>}
        </div>
      ),
    }),
    columnHelper.accessor('scope', {
      header: 'Scope',
      cell: (info) => (
        <div className="flex flex-col gap-1">
          <Badge variant="gray">{info.getValue()}</Badge>
          {info.row.original.scopeId && <span className="text-[11px] text-muted-foreground/70">{info.row.original.scopeId}</span>}
        </div>
      ),
    }),
    columnHelper.accessor('serviceType', { header: 'Service', cell: (info) => <Badge variant="blue">{info.getValue()}</Badge> }),
    columnHelper.accessor('weightMin', {
      header: 'Weight (kg)',
      cell: (info) => `${info.getValue()}–${info.row.original.weightMax}`,
    }),
    columnHelper.accessor('basePrice', { header: 'Base (৳)', cell: (info) => `৳${info.getValue() ?? 0}` }),
    columnHelper.accessor('perKgRate', { header: 'Per kg (৳)', cell: (info) => `৳${info.getValue() ?? 0}` }),
    columnHelper.accessor('codFeePct', { header: 'COD %', cell: (info) => `${info.getValue() ?? 0}%` }),
    columnHelper.accessor('priority', { header: 'Priority', cell: (info) => info.getValue() }),
    columnHelper.accessor('isActive', {
      header: 'Status',
      cell: (info) => <Badge variant={info.getValue() ? 'green' : 'gray'}>{info.getValue() ? 'Active' : 'Inactive'}</Badge>,
    }),
    columnHelper.display({
      id: 'actions',
      header: 'Actions',
      cell: ({ row }: any) => (
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="xs" icon={<Edit className="h-3.5 w-3.5" />} onClick={() => openEdit(row.original)} />
          <Button variant="ghost" size="xs" icon={<Copy className="h-3.5 w-3.5" />} onClick={() => duplicateMutation.mutate(row.original.id)} />
          <Button variant="ghost" size="xs" icon={<Trash2 className="h-3.5 w-3.5 text-destructive" />} onClick={() => setDeleteId(row.original.id)} />
        </div>
      ),
    }),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pricing Center"
        subtitle="Set customer, merchant and hub-booking pricing in one place"
        actions={
          <div className="flex gap-2">
            {selectedIds.length > 0 && (
              <>
                <Button variant="outline" size="sm" onClick={() => bulkMutation.mutate({ isActive: true })} isLoading={bulkMutation.isPending}>
                  Activate {selectedIds.length}
                </Button>
                <Button variant="outline" size="sm" onClick={() => bulkMutation.mutate({ isActive: false })} isLoading={bulkMutation.isPending}>
                  Deactivate {selectedIds.length}
                </Button>
              </>
            )}
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={openCreate}>
              Add Rule
            </Button>
          </div>
        }
      />

      <Tabs selectedKey={audience} onSelectionChange={(k: any) => { setAudience(String(k)); setPage(1); setSelectedIds([]); }}>
        <TabList>
          {AUDIENCES.map((a) => (
            <Tab key={a.value} value={a.value}>{a.label}</Tab>
          ))}
        </TabList>

        {AUDIENCES.map((a) => (
          <TabPanel key={a.value} value={a.value}>
            <div className="mt-4 space-y-6">
              <div className="space-y-4">
                {isLoading ? (
                  <div className="flex items-center justify-center h-64"><Spinner size="lg" /></div>
                ) : isError ? (
                  <EmptyState title="Failed to load pricing data" description="The pricing data could not be loaded. Please try again." action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>} />
                ) : rules.length === 0 ? (
                  <EmptyState
                    title={`No ${a.label.toLowerCase()} rules`}
                    description="Create your first rule to start pricing this audience."
                    action={<Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={openCreate}>Add Rule</Button>}
                  />
                ) : (
                  <DataTable
                    columns={columns}
                    data={rules}
                    isLoading={isLoading}
                    total={total}
                    page={page}
                    onPageChange={setPage}
                    emptyMessage="No pricing rules"
                  />
                )}
              </div>

              {/* Live price preview */}
              <Card padding={false}>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                  <div>
                    <h3 className="font-semibold text-foreground flex items-center gap-2">
                      <Calculator className="h-4 w-4 text-primary" /> Price Preview
                    </h3>
                    <p className="text-xs text-muted-foreground mt-0.5">Test a price before saving rules.</p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 p-4">
                  <Input label="Weight (kg)" type="number" min={0} step="0.1" value={preview.weight} onChange={(e) => setPreview({ ...preview, weight: e.target.value })} />
                  <Input label="Zone / District" value={preview.zone} onChange={(e) => setPreview({ ...preview, zone: e.target.value })} placeholder="e.g. Dhaka" />
                  <Input label="COD Amount (৳)" type="number" min={0} value={preview.codAmount} onChange={(e) => setPreview({ ...preview, codAmount: e.target.value })} />
                  <Select label="Service Type" options={serviceOptions} value={preview.serviceType} onChange={(e) => setPreview({ ...preview, serviceType: e.target.value })} />
                  {audience === 'MERCHANT' && (
                    <Input label="Merchant ID (optional)" value={preview.merchantId} onChange={(e) => setPreview({ ...preview, merchantId: e.target.value })} />
                  )}
                  {audience === 'HUB_BOOKING' && (
                    <Input label="Hub ID (optional)" value={preview.hubId} onChange={(e) => setPreview({ ...preview, hubId: e.target.value })} />
                  )}
                  <div className="flex items-end">
                    <Button variant="primary" className="w-full" onClick={() => previewMutation.mutate()} isLoading={previewMutation.isPending}>
                      Calculate
                    </Button>
                  </div>

                  {previewResult && (
                    <div className="sm:col-span-2 lg:col-span-3 rounded-xl bg-muted border border-border p-4 space-y-1.5 text-sm">
                      <div className="flex justify-between"><span className="text-muted-foreground">Delivery</span><span className="font-medium text-foreground">৳{previewResult.deliveryCharge}</span></div>
                      <div className="flex justify-between"><span className="text-muted-foreground">COD fee</span><span className="font-medium text-foreground">৳{previewResult.codFee}</span></div>
                      <div className="flex justify-between"><span className="text-muted-foreground">VAT</span><span className="font-medium text-foreground">৳{previewResult.vatAmount}</span></div>
                      <div className="flex justify-between border-t border-border pt-1.5">
                        <span className="font-semibold text-foreground">Total</span>
                        <span className="font-bold text-foreground">৳{previewResult.totalCharge}</span>
                      </div>
                      {previewResult.appliedRule && (
                        <p className="text-[11px] text-primary pt-1">Rule: {previewResult.appliedRule.name}</p>
                      )}
                      {previewResult.fallback && <p className="text-[11px] text-warning pt-1">No rule matched — built-in default used.</p>}
                    </div>
                  )}
                </div>
              </Card>
            </div>
          </TabPanel>
        ))}
      </Tabs>

      {/* Rule form modal */}
      <Modal open={showForm} onClose={() => setShowForm(false)} title={editing ? 'Edit Pricing Rule' : `New ${AUDIENCES.find((a) => a.value === audience)?.label} Rule`} size="lg">
        <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
          <Input label="Rule Name *" value={form.name} onChange={set('name')} placeholder="e.g. Dhaka standard rate" />
          <Input label="Description" value={form.description} onChange={set('description')} placeholder="Optional" />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select label="Scope" options={scopeOptions} value={form.scope} onChange={set('scope')} />
            {form.scope !== 'GLOBAL' && (
              <Input label="Scope ID" value={form.scopeId} onChange={set('scopeId')} placeholder="merchant / hub / user ID" />
            )}
            <Select label="Service Type" options={serviceOptions} value={form.serviceType} onChange={set('serviceType')} />
            <Input label="Zones (comma separated)" value={form.zones} onChange={set('zones')} placeholder="e.g. Dhaka, Chattogram" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Min Weight (kg)" type="number" min={0} value={form.weightMin} onChange={set('weightMin')} />
            <Input label="Max Weight (kg)" type="number" min={0} value={form.weightMax} onChange={set('weightMax')} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input label="Base Price (৳) *" type="number" min={0} step="0.01" value={form.basePrice} onChange={set('basePrice')} />
            <Input label="Per KG Rate (৳)" type="number" min={0} step="0.01" value={form.perKgRate} onChange={set('perKgRate')} />
            <Input label="Per KM Rate (৳)" type="number" min={0} step="0.01" value={form.perKmRate} onChange={set('perKmRate')} />
            <Input label="COD Fee %" type="number" min={0} step="0.01" value={form.codFeePct} onChange={set('codFeePct')} />
            <Input label="Min COD Fee (৳)" type="number" min={0} value={form.codFeeMin} onChange={set('codFeeMin')} />
            <Input label="Max COD Fee (৳)" type="number" min={0} value={form.codFeeMax} onChange={set('codFeeMax')} placeholder="Optional" />
            <Input label="Pickup Fee (৳)" type="number" min={0} value={form.pickupFee} onChange={set('pickupFee')} />
            <Input label="Delivery Fee (৳)" type="number" min={0} value={form.deliveryFee} onChange={set('deliveryFee')} />
            <Input label="Remote Surcharge (৳)" type="number" min={0} value={form.remoteSurcharge} onChange={set('remoteSurcharge')} />
            <Input label="Fuel Surcharge (৳)" type="number" min={0} value={form.fuelSurcharge} onChange={set('fuelSurcharge')} />
            <Input label="Min Charge (৳)" type="number" min={0} value={form.minCharge} onChange={set('minCharge')} />
            <Input label="Max Charge (৳)" type="number" min={0} value={form.maxCharge} onChange={set('maxCharge')} placeholder="Optional" />
            <Input label="VAT %" type="number" min={0} max={100} value={form.vatPct} onChange={set('vatPct')} />
            <Input label="Discount %" type="number" min={0} max={100} value={form.discountPct} onChange={set('discountPct')} />
            <Input label="Priority (lower = first)" type="number" min={0} value={form.priority} onChange={set('priority')} />
          </div>

          <Select
            label="Status"
            options={[{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }]}
            value={String(form.isActive)}
            onChange={(e) => setForm({ ...form, isActive: e.target.value === 'true' })}
          />

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button>
            <Button variant="primary" icon={<Save className="h-4 w-4" />} onClick={handleSave} isLoading={createMutation.isPending || updateMutation.isPending}>
              {editing ? 'Save Changes' : 'Create Rule'}
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteId}
        onClose={() => setDeleteId(null)}
        onConfirm={() => deleteId && deleteMutation.mutate(deleteId)}
        title="Delete Pricing Rule"
        message="Are you sure you want to delete this pricing rule? This action cannot be undone."
        variant="danger"
        confirmLabel="Delete"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
