import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { pricingApi } from '@crosscart/api-client';
import { Card, CardHeader, CardContent, Button, Input, Select, Modal, toast, Spinner, Badge } from '@crosscart/ui';
import { Plus, Edit, Trash2, Search } from 'lucide-react';

const TYPE_OPTIONS = [
  { value: 'WEIGHT', label: 'Weight Based' },
  { value: 'DISTANCE', label: 'Distance Based' },
];

const TYPE_LABELS: Record<string, string> = {
  WEIGHT: 'Weight Based',
  DISTANCE: 'Distance Based',
};

const emptyForm = {
  name: '',
  type: 'WEIGHT',
  baseRate: 0,
  perUnitRate: 0,
  minCharge: 0,
  maxCharge: '',
  zones: '',
  priority: 0,
  description: '',
  isActive: true,
};

export default function DeliveryPricing() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [editing, setEditing] = useState<any>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<any>(emptyForm);

  const { data, isLoading } = useQuery({
    queryKey: ['delivery-pricing', page, search, typeFilter],
    queryFn: () => pricingApi.list({ page, limit: 20, search, type: typeFilter || undefined }),
  });
  const rules = data?.data ?? [];
  const total = data?.meta?.total ?? 0;
  const totalPages = data?.meta?.totalPages ?? 1;

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['delivery-pricing'] });

  const createMutation = useMutation({
    mutationFn: (payload: any) => pricingApi.create(payload),
    onSuccess: () => { toast({ title: 'Delivery pricing rule created', type: 'success' }); setShowForm(false); invalidate(); },
    onError: () => toast({ title: 'Failed to create delivery pricing rule', type: 'error' }),
  });

  const updateMutation = useMutation({
    mutationFn: (payload: { id: string; data: any }) => pricingApi.update(payload.id, payload.data),
    onSuccess: () => { toast({ title: 'Delivery pricing rule updated', type: 'success' }); setShowForm(false); invalidate(); },
    onError: () => toast({ title: 'Failed to update delivery pricing rule', type: 'error' }),
  });

  const toggleMutation = useMutation({
    mutationFn: (payload: { id: string; isActive: boolean }) => pricingApi.toggle(payload.id, payload.isActive),
    onSuccess: () => { toast({ title: 'Delivery pricing rule updated', type: 'success' }); invalidate(); },
    onError: () => toast({ title: 'Failed to update delivery pricing rule', type: 'error' }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => pricingApi.remove(id),
    onSuccess: () => { toast({ title: 'Delivery pricing rule deleted', type: 'success' }); invalidate(); },
    onError: () => toast({ title: 'Failed to delete delivery pricing rule', type: 'error' }),
  });

  const openCreate = (type?: string) => {
    setEditing(null);
    setForm({ ...emptyForm, type: type || 'WEIGHT' });
    setShowForm(true);
  };

  const openEdit = (rule: any) => {
    setEditing(rule);
    setForm({
      name: rule.name || '',
      type: rule.type || 'WEIGHT',
      baseRate: rule.baseRate || 0,
      perUnitRate: rule.perUnitRate || 0,
      minCharge: rule.minCharge || 0,
      maxCharge: rule.maxCharge != null ? String(rule.maxCharge) : '',
      zones: Array.isArray(rule.zones) ? rule.zones.join(', ') : '',
      priority: rule.priority || 0,
      description: rule.description || '',
      isActive: rule.isActive !== false,
    });
    setShowForm(true);
  };

  const setField = (key: string) => (e: React.ChangeEvent<any>) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm({ ...form, [key]: value });
  };

  const handleSave = () => {
    if (!form.name.trim() || form.baseRate === '' || form.baseRate === null) {
      toast({ title: 'Name and base rate are required', type: 'error' });
      return;
    }
    const payload = {
      name: form.name.trim(),
      type: form.type,
      baseRate: Number(form.baseRate),
      perUnitRate: Number(form.perUnitRate) || 0,
      minCharge: Number(form.minCharge) || 0,
      maxCharge: form.maxCharge !== '' ? Number(form.maxCharge) : undefined,
      zones: form.zones ? form.zones.split(',').map((s: string) => s.trim()).filter(Boolean) : [],
      priority: Number(form.priority) || 0,
      description: form.description?.trim() || undefined,
      isActive: form.isActive,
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
    if (!confirm('Delete this delivery pricing rule?')) return;
    deleteMutation.mutate(id);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Delivery Pricing</h1>
          <p className="text-muted-foreground">Manage delivery pricing rules (weight-based, distance-based)</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => openCreate('WEIGHT')}>
            <Plus className="h-4 w-4 mr-2" />Add Weight Rule
          </Button>
          <Button onClick={() => openCreate('DISTANCE')}>
            <Plus className="h-4 w-4 mr-2" />Add Distance Rule
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Delivery Pricing Rules</h2>
            <div className="flex flex-wrap gap-2">
              <Input
                placeholder="Search by name..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full sm:w-64"
              />
              <Select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                options={[{ value: '', label: 'All Types' }, ...TYPE_OPTIONS]}
                placeholder="Filter by type"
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
                      <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground uppercase">Type</th>
                      <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground uppercase">Base Rate (BDT)</th>
                      <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground uppercase">Per Unit Rate (BDT)</th>
                      <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground uppercase">Min / Max Charge</th>
                      <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground uppercase">Zones</th>
                      <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground uppercase">Priority</th>
                      <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground uppercase">Status</th>
                      <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground uppercase">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {rules.map((r) => (
                      <tr key={r._id || r.id}>
                        <td className="px-4 py-2 text-sm font-medium">{r.name}</td>
                        <td className="px-4 py-2 text-sm">
                          <Badge variant="outline" className="capitalize">{TYPE_LABELS[r.type] || r.type}</Badge>
                        </td>
                        <td className="px-4 py-2 text-sm">৳{Number(r.baseRate).toFixed(2)}</td>
                        <td className="px-4 py-2 text-sm">৳{Number(r.perUnitRate).toFixed(2)}</td>
                        <td className="px-4 py-2 text-sm">
                          ৳{Number(r.minCharge).toFixed(2)} / {r.maxCharge != null ? '৳' + Number(r.maxCharge).toFixed(2) : '∞'}
                        </td>
                        <td className="px-4 py-2 text-sm text-muted-foreground max-w-xs truncate">
                          {Array.isArray(r.zones) && r.zones.length > 0 ? r.zones.join(', ') : 'All'}
                        </td>
                        <td className="px-4 py-2 text-sm">{r.priority}</td>
                        <td className="px-4 py-2 text-sm">
                          <Badge variant={r.isActive ? 'success' : 'secondary'}>
                            {r.isActive ? 'Active' : 'Inactive'}
                          </Badge>
                        </td>
                        <td className="px-4 py-2 text-sm">
                          <div className="flex gap-2">
                            <Button size="sm" variant="outline" onClick={() => openEdit(r)}><Edit className="h-4 w-4" /></Button>
                            <Button size="sm" variant="ghost" onClick={() => handleToggle(r)}>
                              {r.isActive ? 'Deactivate' : 'Activate'}
                            </Button>
                            <Button size="sm" variant="danger" onClick={() => handleDelete(r._id || r.id)}><Trash2 className="h-4 w-4" /></Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {rules.length === 0 && !isLoading && (
                  <div className="py-6 text-center text-muted-foreground">No delivery pricing rules found</div>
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

      <Modal open={showForm} onClose={() => { setShowForm(false); setEditing(null); }} title={editing ? 'Edit Delivery Pricing Rule' : 'Add Delivery Pricing Rule'}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Name *</label>
            <Input value={form.name} onChange={setField('name')} placeholder="e.g. Standard Weight Delivery" />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Type *</label>
            <Select
              value={form.type}
              onChange={setField('type')}
              options={TYPE_OPTIONS}
              placeholder="Select type"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Base Rate (BDT) *</label>
            <Input type="number" step="0.01" min="0" value={form.baseRate} onChange={setField('baseRate')} placeholder="0.00" />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Per Unit Rate (BDT)</label>
            <Input type="number" step="0.01" min="0" value={form.perUnitRate} onChange={setField('perUnitRate')} placeholder="0.00" />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Min Charge (BDT)</label>
            <Input type="number" step="0.01" min="0" value={form.minCharge} onChange={setField('minCharge')} placeholder="0.00" />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Max Charge (BDT)</label>
            <Input type="number" step="0.01" min="0" value={form.maxCharge} onChange={setField('maxCharge')} placeholder="Optional" />
          </div>
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-foreground mb-1">Applicable Zones (comma separated)</label>
            <Input value={form.zones} onChange={setField('zones')} placeholder="e.g. Dhaka, Chattogram (leave empty for all zones)" />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Priority</label>
            <Input type="number" min="0" value={form.priority} onChange={setField('priority')} placeholder="0" />
          </div>
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-foreground mb-1">Description</label>
            <Input value={form.description} onChange={setField('description')} placeholder="Optional description" />
          </div>
          <div className="md:col-span-2 flex items-center gap-2">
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