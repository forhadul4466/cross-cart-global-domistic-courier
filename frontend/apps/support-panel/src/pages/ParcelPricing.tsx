import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { pricingApi } from '@crosscart/api-client';
import { useCurrentUser } from '@crosscart/hooks';
import { Card, CardHeader, CardContent, Button, Input, Select, Modal, toast, Spinner, Badge } from '@crosscart/ui';
import { Plus, Edit, Trash2, Search } from 'lucide-react';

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
  const user = useCurrentUser();
  const canWrite = ['SUPER_ADMIN', 'ADMIN', 'SUPPORT_MANAGER', 'FINANCE_MANAGER'].includes(String(user?.role || ''));
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [audienceFilter, setAudienceFilter] = useState('');
  const [editing, setEditing] = useState<any>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<any>(emptyForm);

  const { data, isLoading } = useQuery({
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

  const handleDelete = (id: string) => {
    if (!confirm('Delete this parcel pricing rule?')) return;
    deleteMutation.mutate(id);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Parcel Pricing</h1>
          <p className="text-muted-foreground">Manage audience-specific parcel pricing rules (merchant, customer, hub booking)</p>
        </div>
        {canWrite && <Button onClick={openCreate}><Plus className="h-4 w-4 mr-2" />Add Rule</Button>}
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Parcel Pricing Rules</h2>
            <div className="flex flex-wrap gap-2">
              <Input
                placeholder="Search by name..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full sm:w-64"
              />
              <Select
                value={audienceFilter}
                onChange={(e) => setAudienceFilter(e.target.value)}
                options={[{ value: '', label: 'All Audiences' }, ...AUDIENCE_OPTIONS]}
                placeholder="Filter by audience"
                className="w-full sm:w-40"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            {isLoading ? (
              <div className="py-6 text-center"><Spinner size="lg" /></div>
            ) : (
              <>
                <table className="min-w-full divide-y divide-border">
                  <thead>
                    <tr>
                      <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground uppercase">Name</th>
                      <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground uppercase">Audience</th>
                      <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground uppercase">Scope</th>
                      <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground uppercase">Service Type</th>
                      <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground uppercase">Base Price</th>
                      <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground uppercase">Per KG / KM</th>
                      <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground uppercase">COD Fee %</th>
                      <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground uppercase">Status</th>
                      <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground uppercase">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {rules.map((r) => (
                      <tr key={r._id || r.id}>
                        <td className="px-4 py-2 text-sm font-medium max-w-xs truncate">{r.name}</td>
                        <td className="px-4 py-2 text-sm">
                          <Badge variant="outline">{r.audience}</Badge>
                        </td>
                        <td className="px-4 py-2 text-sm">{r.scope}{r.scopeId ? ` (${r.scopeId})` : ''}</td>
                        <td className="px-4 py-2 text-sm">{r.serviceType}</td>
                        <td className="px-4 py-2 text-sm">৳{Number(r.basePrice).toFixed(2)}</td>
                        <td className="px-4 py-2 text-sm">৳{Number(r.perKgRate).toFixed(2)} / ৳{Number(r.perKmRate).toFixed(2)}</td>
                        <td className="px-4 py-2 text-sm">{Number(r.codFeePct).toFixed(1)}% (min ৳{Number(r.codFeeMin).toFixed(2)})</td>
                        <td className="px-4 py-2 text-sm">
                          <Badge variant={r.isActive ? 'success' : 'secondary'}>
                            {r.isActive ? 'Active' : 'Inactive'}
                          </Badge>
                        </td>
                        <td className="px-4 py-2 text-sm">
                          <div className="flex gap-2">
                            {canWrite && (
                              <>
                                <Button size="sm" variant="outline" onClick={() => openEdit(r)}><Edit className="h-4 w-4" /></Button>
                                <Button size="sm" variant="ghost" onClick={() => handleToggle(r)}>
                                  {r.isActive ? 'Deactivate' : 'Activate'}
                                </Button>
                                <Button size="sm" variant="danger" onClick={() => handleDelete(r._id || r.id)}><Trash2 className="h-4 w-4" /></Button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {rules.length === 0 && !isLoading && (
                  <div className="py-6 text-center text-muted-foreground">No parcel pricing rules found</div>
                )}
              </>
            )}
          </div>

          {totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between">
              <span className="text-sm text-muted-foreground">
                Page {page} of {totalPages} ({total} total)
              </span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1}>
                  Previous
                </Button>
                <Button variant="outline" size="sm" onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages}>
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Modal open={showForm} onClose={() => { setShowForm(false); setEditing(null); }} title={editing ? 'Edit Parcel Pricing Rule' : 'Add Parcel Pricing Rule'} className="max-w-4xl">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-h-96 overflow-y-auto pr-2">
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Audience *</label>
            <Select
              value={form.audience}
              onChange={setField('audience')}
              options={AUDIENCE_OPTIONS}
              placeholder="Select audience"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Name *</label>
            <Input value={form.name} onChange={setField('name')} placeholder="e.g. Premium Merchant Standard" />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Scope</label>
            <Select
              value={form.scope}
              onChange={setField('scope')}
              options={SCOPE_OPTIONS}
              placeholder="Select scope"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Scope ID (if not GLOBAL)</label>
            <Input value={form.scopeId} onChange={setField('scopeId')} placeholder="Division/District/Zone ID" />
          </div>
          <div className="md:col-span-2 lg:col-span-3">
            <label className="block text-sm font-medium text-foreground mb-1">Description</label>
            <Input value={form.description} onChange={setField('description')} placeholder="Optional description" />
          </div>
          <div className="md:col-span-2 lg:col-span-3">
            <label className="block text-sm font-medium text-foreground mb-1">Zones (comma separated)</label>
            <Input value={form.zones} onChange={setField('zones')} placeholder="e.g. Dhaka, Chattogram (leave empty for all)" />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Service Type</label>
            <Select
              value={form.serviceType}
              onChange={setField('serviceType')}
              options={SERVICE_TYPE_OPTIONS}
              placeholder="Select service type"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Weight Min (kg)</label>
            <Input type="number" min="0" value={form.weightMin} onChange={setField('weightMin')} placeholder="0" />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Weight Max (kg)</label>
            <Input type="number" min="0" value={form.weightMax} onChange={setField('weightMax')} placeholder="9999" />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Base Price (BDT) *</label>
            <Input type="number" step="0.01" min="0" value={form.basePrice} onChange={setField('basePrice')} placeholder="0.00" />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Per KG Rate (BDT)</label>
            <Input type="number" step="0.01" min="0" value={form.perKgRate} onChange={setField('perKgRate')} placeholder="0.00" />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Per KM Rate (BDT)</label>
            <Input type="number" step="0.01" min="0" value={form.perKmRate} onChange={setField('perKmRate')} placeholder="0.00" />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">COD Fee %</label>
            <Input type="number" step="0.1" min="0" max="100" value={form.codFeePct} onChange={setField('codFeePct')} placeholder="0" />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">COD Fee Min (BDT)</label>
            <Input type="number" step="0.01" min="0" value={form.codFeeMin} onChange={setField('codFeeMin')} placeholder="0.00" />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">COD Fee Max (BDT)</label>
            <Input type="number" step="0.01" min="0" value={form.codFeeMax} onChange={setField('codFeeMax')} placeholder="Optional" />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Pickup Fee (BDT)</label>
            <Input type="number" step="0.01" min="0" value={form.pickupFee} onChange={setField('pickupFee')} placeholder="0.00" />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Delivery Fee (BDT)</label>
            <Input type="number" step="0.01" min="0" value={form.deliveryFee} onChange={setField('deliveryFee')} placeholder="0.00" />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Remote Surcharge (BDT)</label>
            <Input type="number" step="0.01" min="0" value={form.remoteSurcharge} onChange={setField('remoteSurcharge')} placeholder="0.00" />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Fuel Surcharge (BDT)</label>
            <Input type="number" step="0.01" min="0" value={form.fuelSurcharge} onChange={setField('fuelSurcharge')} placeholder="0.00" />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Min Charge (BDT)</label>
            <Input type="number" step="0.01" min="0" value={form.minCharge} onChange={setField('minCharge')} placeholder="0.00" />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Max Charge (BDT)</label>
            <Input type="number" step="0.01" min="0" value={form.maxCharge} onChange={setField('maxCharge')} placeholder="Optional" />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">VAT %</label>
            <Input type="number" step="0.1" min="0" max="100" value={form.vatPct} onChange={setField('vatPct')} placeholder="5" />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Discount %</label>
            <Input type="number" step="0.1" min="0" max="100" value={form.discountPct} onChange={setField('discountPct')} placeholder="0" />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Priority</label>
            <Input type="number" min="0" value={form.priority} onChange={setField('priority')} placeholder="0" />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Effective From</label>
            <Input type="date" value={form.effectiveFrom} onChange={setField('effectiveFrom')} />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Effective To</label>
            <Input type="date" value={form.effectiveTo} onChange={setField('effectiveTo')} />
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
    </div>
  );
}