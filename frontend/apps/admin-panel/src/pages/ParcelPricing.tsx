import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { pricingApi } from '@crosscart/api-client';
import { EmptyState, Card, CardHeader, CardContent, PageHeader, ConfirmDialog, Button, Input, Select, Modal, toast, Spinner, Badge, DataTable } from '@crosscart/ui';
import { Plus, Edit, Trash2, Search } from 'lucide-react';
import { createColumnHelper } from '@tanstack/react-table';

const columnHelper = createColumnHelper<any>();

function buildRuleColumns(actions: { onEdit: (r: any) => void; onToggle: (r: any) => void; onDelete: (id: string) => void }) {
  return [
    columnHelper.accessor('name', {
      header: 'Name',
      cell: ({ getValue }) => <span className="block max-w-xs truncate font-medium text-foreground">{getValue()}</span>,
    }),
    columnHelper.accessor('audience', {
      header: 'Audience',
      cell: ({ getValue }) => <Badge variant="outline">{getValue()}</Badge>,
    }),
    columnHelper.display({
      id: 'scope',
      header: 'Scope',
      cell: ({ row }) => `${row.original.scope}${row.original.scopeId ? ` (${row.original.scopeId})` : ''}`,
    }),
    columnHelper.accessor('serviceType', { header: 'Service Type' }),
    columnHelper.accessor('basePrice', {
      header: 'Base Price',
      cell: ({ getValue }) => `৳${Number(getValue()).toFixed(2)}`,
    }),
    columnHelper.display({
      id: 'perKg',
      header: 'Per KG / KM',
      cell: ({ row }) => `৳${Number(row.original.perKgRate).toFixed(2)} / ৳${Number(row.original.perKmRate).toFixed(2)}`,
    }),
    columnHelper.display({
      id: 'codFee',
      header: 'COD Fee %',
      cell: ({ row }) => `${Number(row.original.codFeePct).toFixed(1)}% (min ৳${Number(row.original.codFeeMin).toFixed(2)})`,
    }),
    columnHelper.display({
      id: 'status',
      header: 'Status',
      cell: ({ row }) => (
        <Badge variant={row.original.isActive ? 'success' : 'secondary'}>
          {row.original.isActive ? 'Active' : 'Inactive'}
        </Badge>
      ),
    }),
    columnHelper.display({
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => (
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => actions.onEdit(row.original)}><Edit className="h-4 w-4" /></Button>
          <Button size="sm" variant="ghost" onClick={() => actions.onToggle(row.original)}>
            {row.original.isActive ? 'Deactivate' : 'Activate'}
          </Button>
          <Button size="sm" variant="danger" onClick={() => actions.onDelete(row.original._id || row.original.id)}><Trash2 className="h-4 w-4" /></Button>
        </div>
      ),
    }),
  ];
}

const AUDIENCE_OPTIONS = [
  { value: 'MERCHANT', label: 'Merchant' },
  { value: 'CUSTOMER', label: 'Customer' },
  { value: 'HUB_BOOKING', label: 'Hub Booking' },
];

const SCOPE_OPTIONS = [
  { value: 'GLOBAL', label: 'Global' },
  { value: 'DIVISION', label: 'Division' },
  { value: 'DISTRICT', label: 'District' },
  { value: 'ZONE', label: 'Zone' },
];

const SERVICE_TYPE_OPTIONS = [
  { value: 'STANDARD', label: 'Standard' },
  { value: 'EXPRESS', label: 'Express' },
  { value: 'SAME_DAY', label: 'Same Day' },
  { value: 'SCHEDULED', label: 'Scheduled' },
];

const emptyForm = {
  audience: 'MERCHANT',
  name: '',
  description: '',
  scope: 'GLOBAL',
  scopeId: '',
  zones: '',
  serviceType: 'STANDARD',
  weightMin: 0,
  weightMax: 9999,
  basePrice: 0,
  perKgRate: 0,
  perKmRate: 0,
  codFeePct: 0,
  codFeeMin: 0,
  codFeeMax: '',
  pickupFee: 0,
  deliveryFee: 0,
  remoteSurcharge: 0,
  fuelSurcharge: 0,
  minCharge: 0,
  maxCharge: '',
  vatPct: 5,
  discountPct: 0,
  priority: 0,
  isActive: true,
  effectiveFrom: '',
  effectiveTo: '',
};

export default function ParcelPricing() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [audienceFilter, setAudienceFilter] = useState('');
  const [editing, setEditing] = useState<any>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<any>(emptyForm);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['parcel-pricing', page, search, audienceFilter],
    queryFn: () => pricingApi.listRules({ page, limit: 20, search, audience: audienceFilter || undefined }),
  });
  const rules = data?.data ?? [];
  const total = data?.meta?.total ?? 0;
  const totalPages = data?.meta?.totalPages ?? 1;

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['parcel-pricing'] });

  const createMutation = useMutation({
    mutationFn: (payload: any) => pricingApi.createRule(payload),
    onSuccess: () => { toast({ title: 'Parcel pricing rule created', type: 'success' }); setShowForm(false); invalidate(); },
    onError: () => toast({ title: 'Failed to create parcel pricing rule', type: 'error' }),
  });

  const updateMutation = useMutation({
    mutationFn: (payload: { id: string; data: any }) => pricingApi.updateRule(payload.id, payload.data),
    onSuccess: () => { toast({ title: 'Parcel pricing rule updated', type: 'success' }); setShowForm(false); invalidate(); },
    onError: () => toast({ title: 'Failed to update parcel pricing rule', type: 'error' }),
  });

  const toggleMutation = useMutation({
    mutationFn: (payload: { id: string; isActive: boolean }) => pricingApi.toggleRule(payload.id, payload.isActive),
    onSuccess: () => { toast({ title: 'Parcel pricing rule updated', type: 'success' }); invalidate(); },
    onError: () => toast({ title: 'Failed to update parcel pricing rule', type: 'error' }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => pricingApi.deleteRule(id),
    onSuccess: () => { toast({ title: 'Parcel pricing rule deleted', type: 'success' }); invalidate(); },
    onError: () => toast({ title: 'Failed to delete parcel pricing rule', type: 'error' }),
  });

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setShowForm(true);
  };

  const openEdit = (rule: any) => {
    setEditing(rule);
    setForm({
      audience: rule.audience || 'MERCHANT',
      name: rule.name || '',
      description: rule.description || '',
      scope: rule.scope || 'GLOBAL',
      scopeId: rule.scopeId || '',
      zones: Array.isArray(rule.zones) ? rule.zones.join(', ') : '',
      serviceType: rule.serviceType || 'STANDARD',
      weightMin: rule.weightMin || 0,
      weightMax: rule.weightMax || 9999,
      basePrice: rule.basePrice || 0,
      perKgRate: rule.perKgRate || 0,
      perKmRate: rule.perKmRate || 0,
      codFeePct: rule.codFeePct || 0,
      codFeeMin: rule.codFeeMin || 0,
      codFeeMax: rule.codFeeMax != null ? String(rule.codFeeMax) : '',
      pickupFee: rule.pickupFee || 0,
      deliveryFee: rule.deliveryFee || 0,
      remoteSurcharge: rule.remoteSurcharge || 0,
      fuelSurcharge: rule.fuelSurcharge || 0,
      minCharge: rule.minCharge || 0,
      maxCharge: rule.maxCharge != null ? String(rule.maxCharge) : '',
      vatPct: rule.vatPct || 5,
      discountPct: rule.discountPct || 0,
      priority: rule.priority || 0,
      isActive: rule.isActive !== false,
      effectiveFrom: rule.effectiveFrom ? rule.effectiveFrom.split('T')[0] : '',
      effectiveTo: rule.effectiveTo ? rule.effectiveTo.split('T')[0] : '',
    });
    setShowForm(true);
  };

  const setField = (key: string) => (e: React.ChangeEvent<any>) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm({ ...form, [key]: value });
  };

  const handleSave = () => {
    if (!form.name.trim() || form.basePrice === '' || form.basePrice === null) {
      toast({ title: 'Name and base price are required', type: 'error' });
      return;
    }
    const payload = {
      audience: form.audience,
      name: form.name.trim(),
      description: form.description?.trim() || undefined,
      scope: form.scope,
      scopeId: form.scopeId || undefined,
      zones: form.zones ? form.zones.split(',').map((s: string) => s.trim()).filter(Boolean) : [],
      serviceType: form.serviceType,
      weightMin: Number(form.weightMin) || 0,
      weightMax: Number(form.weightMax) || 9999,
      basePrice: Number(form.basePrice) || 0,
      perKgRate: Number(form.perKgRate) || 0,
      perKmRate: Number(form.perKmRate) || 0,
      codFeePct: Number(form.codFeePct) || 0,
      codFeeMin: Number(form.codFeeMin) || 0,
      codFeeMax: form.codFeeMax !== '' ? Number(form.codFeeMax) : undefined,
      pickupFee: Number(form.pickupFee) || 0,
      deliveryFee: Number(form.deliveryFee) || 0,
      remoteSurcharge: Number(form.remoteSurcharge) || 0,
      fuelSurcharge: Number(form.fuelSurcharge) || 0,
      minCharge: Number(form.minCharge) || 0,
      maxCharge: form.maxCharge !== '' ? Number(form.maxCharge) : undefined,
      vatPct: Number(form.vatPct) || 5,
      discountPct: Number(form.discountPct) || 0,
      priority: Number(form.priority) || 0,
      isActive: form.isActive,
      effectiveFrom: form.effectiveFrom ? new Date(form.effectiveFrom) : undefined,
      effectiveTo: form.effectiveTo ? new Date(form.effectiveTo) : undefined,
    };
    if (editing) {
      updateMutation.mutate({ id: editing._id || editing.id, data: payload });
    } else {
      createMutation.mutate(payload);
    }
  };

  const handleToggle = (rule: any) => {
    toggleMutation.mutate({ id: rule._id || rule.id, isActive: !rule.isActive });
  };

  const handleDelete = (id: string) => setDeleteId(id);
  const confirmDelete = () => {
    if (!deleteId) return;
    deleteMutation.mutate(deleteId, { onSettled: () => setDeleteId(null) });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Parcel Pricing"
        subtitle="Manage audience-specific parcel pricing rules (merchant, customer, hub booking)"
        actions={<Button onClick={openCreate} icon={<Plus className="h-4 w-4" />}>Add Rule</Button>}
      />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Parcel Pricing Rules</h2>
            <div className="flex flex-wrap gap-2">
              <Input
                placeholder="Search by name..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                className="w-full sm:w-64"
              />
              <Select
                aria-label="Filter by audience"
                value={audienceFilter}
                onChange={(e) => { setAudienceFilter(e.target.value); setPage(1); }}
                options={AUDIENCE_OPTIONS}
                placeholder="All audiences"
                className="w-full sm:w-40"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <DataTable
            columns={buildRuleColumns({ onEdit: openEdit, onToggle: handleToggle, onDelete: handleDelete })}
            data={rules}
            isLoading={isLoading}
            isError={isError}
            onRetry={() => refetch()}
            errorTitle="Failed to load parcel pricing rules"
            errorMessage="The parcel pricing rules could not be loaded. Please try again."
            emptyMessage="No parcel pricing rules found"
            total={total}
            page={page}
            onPageChange={setPage}
            pageSize={20}
            itemLabel="rules"
          />
        </CardContent>
      </Card>

      <Modal open={showForm} onClose={() => { setShowForm(false); setEditing(null); }} title={editing ? 'Edit Parcel Pricing Rule' : 'Add Parcel Pricing Rule'} className="max-w-4xl">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-h-96 overflow-y-auto pr-2">
          <div>
            <Select label="Audience *"
              value={form.audience}
              onChange={setField('audience')}
              options={AUDIENCE_OPTIONS}
              placeholder="Select audience"
            />
          </div>
          <div>
            <Input label="Name *" value={form.name} onChange={setField('name')} placeholder="e.g. Premium Merchant Standard" />
          </div>
          <div>
            <Select label="Scope"
              value={form.scope}
              onChange={setField('scope')}
              options={SCOPE_OPTIONS}
              placeholder="Select scope"
            />
          </div>
          <div>
            <Input label="Scope ID (if not GLOBAL)" value={form.scopeId} onChange={setField('scopeId')} placeholder="Division/District/Zone ID" />
          </div>
          <div className="md:col-span-2 lg:col-span-3">
            <Input label="Description" value={form.description} onChange={setField('description')} placeholder="Optional description" />
          </div>
          <div className="md:col-span-2 lg:col-span-3">
            <Input label="Zones (comma separated)" value={form.zones} onChange={setField('zones')} placeholder="e.g. Dhaka, Chattogram (leave empty for all)" />
          </div>
          <div>
            <Select label="Service Type"
              value={form.serviceType}
              onChange={setField('serviceType')}
              options={SERVICE_TYPE_OPTIONS}
              placeholder="Select service type"
            />
          </div>
          <div>
            <Input label="Weight Min (kg)" type="number" min="0" value={form.weightMin} onChange={setField('weightMin')} placeholder="0" />
          </div>
          <div>
            <Input label="Weight Max (kg)" type="number" min="0" value={form.weightMax} onChange={setField('weightMax')} placeholder="9999" />
          </div>
          <div>
            <Input label="Base Price (BDT) *" type="number" step="0.01" min="0" value={form.basePrice} onChange={setField('basePrice')} placeholder="0.00" />
          </div>
          <div>
            <Input label="Per KG Rate (BDT)" type="number" step="0.01" min="0" value={form.perKgRate} onChange={setField('perKgRate')} placeholder="0.00" />
          </div>
          <div>
            <Input label="Per KM Rate (BDT)" type="number" step="0.01" min="0" value={form.perKmRate} onChange={setField('perKmRate')} placeholder="0.00" />
          </div>
          <div>
            <Input label="COD Fee %" type="number" step="0.1" min="0" max="100" value={form.codFeePct} onChange={setField('codFeePct')} placeholder="0" />
          </div>
          <div>
            <Input label="COD Fee Min (BDT)" type="number" step="0.01" min="0" value={form.codFeeMin} onChange={setField('codFeeMin')} placeholder="0.00" />
          </div>
          <div>
            <Input label="COD Fee Max (BDT)" type="number" step="0.01" min="0" value={form.codFeeMax} onChange={setField('codFeeMax')} placeholder="Optional" />
          </div>
          <div>
            <Input label="Pickup Fee (BDT)" type="number" step="0.01" min="0" value={form.pickupFee} onChange={setField('pickupFee')} placeholder="0.00" />
          </div>
          <div>
            <Input label="Delivery Fee (BDT)" type="number" step="0.01" min="0" value={form.deliveryFee} onChange={setField('deliveryFee')} placeholder="0.00" />
          </div>
          <div>
            <Input label="Remote Surcharge (BDT)" type="number" step="0.01" min="0" value={form.remoteSurcharge} onChange={setField('remoteSurcharge')} placeholder="0.00" />
          </div>
          <div>
            <Input label="Fuel Surcharge (BDT)" type="number" step="0.01" min="0" value={form.fuelSurcharge} onChange={setField('fuelSurcharge')} placeholder="0.00" />
          </div>
          <div>
            <Input label="Min Charge (BDT)" type="number" step="0.01" min="0" value={form.minCharge} onChange={setField('minCharge')} placeholder="0.00" />
          </div>
          <div>
            <Input label="Max Charge (BDT)" type="number" step="0.01" min="0" value={form.maxCharge} onChange={setField('maxCharge')} placeholder="Optional" />
          </div>
          <div>
            <Input label="VAT %" type="number" step="0.1" min="0" max="100" value={form.vatPct} onChange={setField('vatPct')} placeholder="5" />
          </div>
          <div>
            <Input label="Discount %" type="number" step="0.1" min="0" max="100" value={form.discountPct} onChange={setField('discountPct')} placeholder="0" />
          </div>
          <div>
            <Input label="Priority" type="number" min="0" value={form.priority} onChange={setField('priority')} placeholder="0" />
          </div>
          <div>
            <Input label="Effective From" type="date" value={form.effectiveFrom} onChange={setField('effectiveFrom')} />
          </div>
          <div>
            <Input label="Effective To" type="date" value={form.effectiveTo} onChange={setField('effectiveTo')} />
          </div>
          <div className="md:col-span-2 lg:col-span-3 flex items-center gap-2">
            <input type="checkbox" id="isActive" checked={form.isActive} onChange={setField('isActive')} className="rounded border-border" />
            <label htmlFor="isActive" className="text-sm text-foreground">Active</label>
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => { setShowForm(false); setEditing(null); }}>Cancel</Button>
          <Button onClick={handleSave} disabled={createMutation.isPending || updateMutation.isPending}>
            {editing ? 'Update' : 'Create'}
          </Button>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteId}
        onClose={() => setDeleteId(null)}
        onConfirm={confirmDelete}
        title="Delete pricing rule"
        message="Are you sure you want to delete this parcel pricing rule? This action cannot be undone."
        variant="danger"
        confirmLabel="Delete"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}