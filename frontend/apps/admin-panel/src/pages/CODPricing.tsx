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
      cell: ({ getValue }) => <span className="font-medium text-foreground">{getValue()}</span>,
    }),
    columnHelper.accessor('baseRate', {
      header: 'Base Fee (BDT)',
      cell: ({ getValue }) => `৳${Number(getValue()).toFixed(2)}`,
    }),
    columnHelper.accessor('perUnitRate', {
      header: 'Fee % / Per Unit',
      cell: ({ getValue }) => `৳${Number(getValue()).toFixed(2)}`,
    }),
    columnHelper.display({
      id: 'charge',
      header: 'Min / Max Charge',
      cell: ({ row }) => {
        const r = row.original;
        return `৳${Number(r.minCharge).toFixed(2)} / ${r.maxCharge != null ? '৳' + Number(r.maxCharge).toFixed(2) : '∞'}`;
      },
    }),
    columnHelper.display({
      id: 'zones',
      header: 'Applicable Zones',
      cell: ({ row }) => (
        <span className="block max-w-xs truncate text-muted-foreground">
          {Array.isArray(row.original.zones) && row.original.zones.length > 0 ? row.original.zones.join(', ') : 'All zones'}
        </span>
      ),
    }),
    columnHelper.accessor('priority', { header: 'Priority' }),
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

const emptyForm = {
  name: '',
  type: 'COD',
  baseRate: 0,
  perUnitRate: 0,
  minCharge: 0,
  maxCharge: '',
  zones: '',
  priority: 0,
  description: '',
  isActive: true,
};

export default function CODPricing() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<any>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<any>(emptyForm);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['cod-pricing', page, search],
    queryFn: () => pricingApi.list({ page, limit: 20, search, type: 'COD' }),
  });
  const rules = data?.data ?? [];
  const total = data?.meta?.total ?? 0;
  const totalPages = data?.meta?.totalPages ?? 1;

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['cod-pricing'] });

  const createMutation = useMutation({
    mutationFn: (payload: any) => pricingApi.create({ ...payload, type: 'COD' }),
    onSuccess: () => { toast({ title: 'COD pricing rule created', type: 'success' }); setShowForm(false); invalidate(); },
    onError: () => toast({ title: 'Failed to create COD pricing rule', type: 'error' }),
  });

  const updateMutation = useMutation({
    mutationFn: (payload: { id: string; data: any }) => pricingApi.update(payload.id, payload.data),
    onSuccess: () => { toast({ title: 'COD pricing rule updated', type: 'success' }); setShowForm(false); invalidate(); },
    onError: () => toast({ title: 'Failed to update COD pricing rule', type: 'error' }),
  });

  const toggleMutation = useMutation({
    mutationFn: (payload: { id: string; isActive: boolean }) => pricingApi.toggle(payload.id, payload.isActive),
    onSuccess: () => { toast({ title: 'COD pricing rule updated', type: 'success' }); invalidate(); },
    onError: () => toast({ title: 'Failed to update COD pricing rule', type: 'error' }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => pricingApi.remove(id),
    onSuccess: () => { toast({ title: 'COD pricing rule deleted', type: 'success' }); invalidate(); },
    onError: () => toast({ title: 'Failed to delete COD pricing rule', type: 'error' }),
  });

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setShowForm(true);
  };

  const openEdit = (rule: any) => {
    setEditing(rule);
    setForm({
      name: rule.name || '',
      type: 'COD',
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
      type: 'COD',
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

  const handleDelete = (id: string) => setDeleteId(id);
  const confirmDelete = () => {
    if (!deleteId) return;
    deleteMutation.mutate(deleteId, { onSettled: () => setDeleteId(null) });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="COD Pricing"
        subtitle="Manage Cash on Delivery fee rules"
        actions={<Button onClick={openCreate} icon={<Plus className="h-4 w-4" />}>Add Rule</Button>}
      />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">COD Pricing Rules</h2>
            <Input
              placeholder="Search by name..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              className="w-full sm:w-64"
            />
          </div>
        </CardHeader>
        <CardContent>
          <DataTable
            columns={buildRuleColumns({ onEdit: openEdit, onToggle: handleToggle, onDelete: handleDelete })}
            data={rules}
            isLoading={isLoading}
            isError={isError}
            onRetry={() => refetch()}
            errorTitle="Failed to load COD pricing rules"
            errorMessage="The COD pricing rules could not be loaded. Please try again."
            emptyMessage="No COD pricing rules found"
            total={total}
            page={page}
            onPageChange={setPage}
            pageSize={20}
            itemLabel="rules"
          />
        </CardContent>
      </Card>

      <Modal open={showForm} onClose={() => { setShowForm(false); setEditing(null); }} title={editing ? 'Edit COD Pricing Rule' : 'Add COD Pricing Rule'}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <Input label="Name *" value={form.name} onChange={setField('name')} placeholder="e.g. Standard COD Fee" />
          </div>
          <div>
            <Input label="Base Fee (BDT) *" type="number" step="0.01" min="0" value={form.baseRate} onChange={setField('baseRate')} placeholder="0.00" />
          </div>
          <div>
            <Input label="Fee Percentage / Per Unit (BDT)" type="number" step="0.01" min="0" value={form.perUnitRate} onChange={setField('perUnitRate')} placeholder="0.00" />
          </div>
          <div>
            <Input label="Min Charge (BDT)" type="number" step="0.01" min="0" value={form.minCharge} onChange={setField('minCharge')} placeholder="0.00" />
          </div>
          <div>
            <Input label="Max Charge (BDT)" type="number" step="0.01" min="0" value={form.maxCharge} onChange={setField('maxCharge')} placeholder="Optional" />
          </div>
          <div className="md:col-span-2">
            <Input label="Applicable Zones (comma separated)" value={form.zones} onChange={setField('zones')} placeholder="e.g. Dhaka, Chattogram (leave empty for all zones)" />
          </div>
          <div>
            <Input label="Priority" type="number" min="0" value={form.priority} onChange={setField('priority')} placeholder="0" />
          </div>
          <div className="md:col-span-2">
            <Input label="Description" value={form.description} onChange={setField('description')} placeholder="Optional description" />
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

      <ConfirmDialog
        open={!!deleteId}
        onClose={() => setDeleteId(null)}
        onConfirm={confirmDelete}
        title="Delete pricing rule"
        message="Are you sure you want to delete this pricing rule? This action cannot be undone."
        variant="danger"
        confirmLabel="Delete"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}