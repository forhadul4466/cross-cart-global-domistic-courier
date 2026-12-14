import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { financeApi } from '@crosscart/api-client';
import { useCurrentUser } from '@crosscart/hooks';
import { PageHeader, Card, Button, Badge, Modal, Input, Select, EmptyState, Spinner, Pagination, toast } from '@crosscart/ui';
import { Plus, Edit, Percent } from 'lucide-react';

const typeLabels: Record<string, string> = {
  DELIVERY_FEE: 'Delivery Fee',
  COD_FEE: 'COD Fee',
  RIDER_COMMISSION: 'Rider Commission',
  VALUE_ADDED: 'Value Added',
};
const typeVariants: Record<string, 'blue' | 'green' | 'purple' | 'amber'> = {
  DELIVERY_FEE: 'blue', COD_FEE: 'green', RIDER_COMMISSION: 'purple', VALUE_ADDED: 'amber',
};

const typeOptions = [
  { value: 'DELIVERY_FEE', label: 'Delivery Fee' },
  { value: 'COD_FEE', label: 'COD Fee' },
  { value: 'RIDER_COMMISSION', label: 'Rider Commission' },
  { value: 'VALUE_ADDED', label: 'Value Added' },
];

const scopeOptions = [
  { value: 'ALL', label: 'All Merchants' },
  { value: 'STANDARD', label: 'Standard' },
  { value: 'PREMIUM', label: 'Premium' },
  { value: 'BULK', label: 'Bulk' },
];

const emptyForm = { name: '', type: 'DELIVERY_FEE', rate: '', scope: 'ALL', minAmount: '', maxAmount: '' };

export default function CommissionRules() {
  const queryClient = useQueryClient();
  const user = useCurrentUser();
  const canWrite = ['SUPER_ADMIN', 'ADMIN', 'FINANCE_MANAGER'].includes(String(user?.role || ''));
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<any>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<any>(emptyForm);

  const { data, isLoading } = useQuery({
    queryKey: ['commission-rules', page],
    queryFn: () => financeApi.listCommissionRules({ page, limit: 20 }),
  });
  const rules = data?.data ?? [];
  const total = data?.meta?.total ?? 0;

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['commission-rules'] });

  const createMutation = useMutation({
    mutationFn: (payload: any) => financeApi.createCommissionRule(payload),
    onSuccess: () => { toast({ title: 'Commission rule created', type: 'success' }); setShowForm(false); invalidate(); },
    onError: () => toast({ title: 'Failed to create commission rule', type: 'error' }),
  });

  const updateMutation = useMutation({
    mutationFn: (payload: { id: string; data: any }) => financeApi.updateCommissionRule(payload.id, payload.data),
    onSuccess: () => { toast({ title: 'Commission rule updated', type: 'success' }); setShowForm(false); invalidate(); },
    onError: () => toast({ title: 'Failed to update commission rule', type: 'error' }),
  });

  const toggleMutation = useMutation({
    mutationFn: (id: string) => financeApi.toggleCommissionRule(id),
    onSuccess: () => { toast({ title: 'Commission rule updated', type: 'success' }); invalidate(); },
    onError: () => toast({ title: 'Failed to update commission rule', type: 'error' }),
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
      type: rule.type || 'DELIVERY_FEE',
      rate: rule.rate != null ? String(rule.rate) : '',
      scope: rule.scope || 'ALL',
      minAmount: rule.minAmount != null ? String(rule.minAmount) : '',
      maxAmount: rule.maxAmount != null ? String(rule.maxAmount) : '',
    });
    setShowForm(true);
  };

  const set = (key: string) => (e: React.ChangeEvent<any>) => setForm({ ...form, [key]: e.target.value });

  const handleSave = () => {
    if (!form.name.trim() || form.rate === '') {
      toast({ title: 'Name and rate are required', type: 'error' });
      return;
    }
    const payload = {
      name: form.name.trim(),
      type: form.type,
      rate: Number(form.rate),
      scope: form.scope,
      minAmount: form.minAmount !== '' ? Number(form.minAmount) : undefined,
      maxAmount: form.maxAmount !== '' ? Number(form.maxAmount) : undefined,
    };
    if (editing?.id) updateMutation.mutate({ id: editing.id, data: payload });
    else createMutation.mutate(payload);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Commission Rules"
        subtitle="Configure commission rates for delivery and COD fees"
        actions={
          canWrite ? (
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={openCreate}>
              Add Rule
            </Button>
          ) : undefined
        }
      />

      {isLoading ? (
        <div className="flex justify-center py-16"><Spinner size="lg" /></div>
      ) : rules.length === 0 ? (
        <Card>
          <EmptyState title="No commission rules" description="Create your first commission rule to get started."
            action={canWrite ? <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={openCreate}>Add Rule</Button> : undefined} />
        </Card>
      ) : (
        <div className="grid gap-4">
          {rules.map((rule: any) => (
            <Card key={rule.id}>
              <div className="flex items-start justify-between">
                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 rounded-lg bg-purple-100 flex items-center justify-center text-purple-600">
                    <Percent className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-semibold text-foreground">{rule.name}</h3>
                      <Badge variant={typeVariants[rule.type] || 'blue'}>{typeLabels[rule.type] || rule.type}</Badge>
                      <Badge variant="amber">{rule.scope || 'ALL'}</Badge>
                      <Badge variant={rule.isActive ? 'green' : 'gray'}>{rule.isActive ? 'Active' : 'Inactive'}</Badge>
                    </div>
                    <div className="mt-2 flex items-center gap-4 text-sm text-muted-foreground">
                      <span>Rate: <span className="font-semibold">{rule.rate}%</span></span>
                      {rule.minAmount != null && <span>Min: ৳{rule.minAmount}</span>}
                      {rule.maxAmount != null && <span>Max: ৳{rule.maxAmount}</span>}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {canWrite && (
                    <>
                      <Button variant="ghost" size="sm" icon={<Edit className="h-4 w-4" />} onClick={() => openEdit(rule)} />
                      <Button
                        variant={rule.isActive ? 'outline' : 'primary'}
                        size="sm"
                        isLoading={toggleMutation.isPending}
                        onClick={() => toggleMutation.mutate(rule.id)}
                      >
                        {rule.isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {total > 20 && (
        <div className="flex justify-center">
          <Pagination page={page} totalPages={Math.ceil(total / 20)} onPageChange={setPage} />
        </div>
      )}

      <Modal open={showForm} onClose={() => setShowForm(false)} title={editing ? 'Edit Commission Rule' : 'Add Commission Rule'} size="md">
        <div className="space-y-4">
          <Input label="Rule Name *" value={form.name} onChange={set('name')} placeholder="e.g. Standard delivery commission" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select label="Type *" options={typeOptions} value={form.type} onChange={set('type')} />
            <Select label="Scope *" options={scopeOptions} value={form.scope} onChange={set('scope')} />
          </div>
          <Input label="Rate (%) *" type="number" min={0} step="0.01" value={form.rate} onChange={set('rate')} placeholder="e.g. 2.5" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Min Amount (৳)" type="number" min={0} step="0.01" value={form.minAmount} onChange={set('minAmount')} placeholder="Optional" />
            <Input label="Max Amount (৳)" type="number" min={0} step="0.01" value={form.maxAmount} onChange={set('maxAmount')} placeholder="Optional" />
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleSave} isLoading={createMutation.isPending || updateMutation.isPending}>
              {editing ? 'Save Changes' : 'Create Rule'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
