import React, { useState } from 'react';
import { PageHeader, Card, CardContent, Button, Input, Select, Badge, Modal, FormField, toast, Spinner } from '@crosscart/ui';
import { useCommissionRules, useCreateCommissionRule, useUpdateCommissionRule, useToggleCommissionRule } from '@crosscart/hooks';
import { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '@crosscart/ui';
import { Plus, Pencil, Percent, Clock, Power } from 'lucide-react';

interface CommissionRule {
  id: string;
  name: string;
  type: string;
  rate: number;
  scope: string;
  minAmount: number;
  maxAmount: number | null;
  isActive: boolean;
  createdAt: string;
}

const typeColors: Record<string, string> = {
  DELIVERY_FEE: 'bg-muted text-foreground',
  COD_FEE: 'bg-green-100 text-green-800',
  RIDER_COMMISSION: 'bg-purple-100 text-purple-800',
  VALUE_ADDED: 'bg-orange-100 text-orange-800',
};

const RULE_TYPES = ['DELIVERY_FEE', 'COD_FEE', 'RIDER_COMMISSION', 'VALUE_ADDED'];
const SCOPES = ['ALL', 'PREMIUM', 'BULK', 'STANDARD'];

const emptyForm = { name: '', type: 'DELIVERY_FEE', rate: '', scope: 'ALL', minAmount: '', maxAmount: '' };

export default function CommissionRules() {
  const { data, isLoading, isError, refetch } = useCommissionRules({});
  const createRule = useCreateCommissionRule();
  const updateRule = useUpdateCommissionRule();
  const toggleRule = useToggleCommissionRule();

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<CommissionRule | null>(null);
  const [form, setForm] = useState(emptyForm);

  const rules: CommissionRule[] = data?.data ?? [];
  const activeRules = rules.filter((r) => r.isActive).length;
  const defaultRate = rules.find((r) => r.type === 'DELIVERY_FEE' && r.scope === 'ALL' && r.isActive)?.rate;

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setShowModal(true);
  };

  const openEdit = (rule: CommissionRule) => {
    setEditing(rule);
    setForm({
      name: rule.name,
      type: rule.type,
      rate: String(rule.rate),
      scope: rule.scope,
      minAmount: String(rule.minAmount ?? ''),
      maxAmount: rule.maxAmount != null ? String(rule.maxAmount) : '',
    });
    setShowModal(true);
  };

  const handleSubmit = async () => {
    if (!form.name || !form.rate) {
      toast.error('Name and rate are required');
      return;
    }
    const payload = {
      name: form.name,
      type: form.type,
      rate: Number(form.rate),
      scope: form.scope,
      minAmount: form.minAmount ? Number(form.minAmount) : 0,
      // Send an explicit null so the backend clears the cap (undefined would be
      // dropped by JSON and leave the old value in place).
      maxAmount: form.maxAmount ? Number(form.maxAmount) : null,
    };
    try {
      if (editing) {
        await updateRule.mutateAsync({ id: editing.id, data: payload });
        toast.success('Rule updated');
      } else {
        await createRule.mutateAsync(payload);
        toast.success('Rule created');
      }
      setShowModal(false);
      refetch();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to save rule');
    }
  };

  const handleToggle = async (rule: CommissionRule) => {
    try {
      await toggleRule.mutateAsync(rule.id);
      toast.success(rule.isActive ? 'Rule deactivated' : 'Rule activated');
      refetch();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to update rule');
    }
  };

  const columns: ColumnDef<CommissionRule>[] = [
    { header: 'Rule Name', accessorKey: 'name', enableSorting: true },
    {
      header: 'Type',
      accessorKey: 'type',
      cell: ({ row }) => <Badge className={typeColors[row.original.type] ?? ''}>{row.original.type.replace('_', ' ')}</Badge>,
    },
    {
      header: 'Rate',
      accessorKey: 'rate',
      cell: ({ row }) => <span className="font-medium">{row.original.rate}%</span>,
    },
    { header: 'Scope', accessorKey: 'scope' },
    { header: 'Min Amount', accessorKey: 'minAmount', cell: ({ row }) => `৳${row.original.minAmount ?? 0}` },
    { header: 'Max Amount', accessorKey: 'maxAmount', cell: ({ row }) => row.original.maxAmount ? `৳${row.original.maxAmount}` : 'Unlimited' },
    {
      header: 'Status',
      accessorKey: 'isActive',
      cell: ({ row }) => <Badge className={row.original.isActive ? 'bg-green-100 text-green-800' : 'bg-muted text-foreground'}>{row.original.isActive ? 'Active' : 'Inactive'}</Badge>,
    },
    {
      header: 'Actions',
      id: 'actions',
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" icon={<Pencil className="h-4 w-4" />} onClick={() => openEdit(row.original)}>Edit</Button>
          <Button
            variant={row.original.isActive ? 'danger' : 'success'}
            size="sm"
            icon={<Power className="h-4 w-4" />}
            loading={toggleRule.isPending}
            onClick={() => handleToggle(row.original)}
          >
            {row.original.isActive ? 'Deactivate' : 'Activate'}
          </Button>
        </div>
      ),
    },
  ];

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Commission Rules"
        subtitle="Manage commission rate rules for merchants and riders"
        actions={
          <Button onClick={openCreate} icon={<Plus className="h-4 w-4" />}>
            Add Rule
          </Button>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="flex items-center gap-3">
            <Percent className="h-10 w-10 text-primary" />
            <div>
              <p className="text-sm text-muted-foreground">Active Rules</p>
              <p className="text-2xl font-bold">{activeRules}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3">
            <Clock className="h-10 w-10 text-amber-500" />
            <div>
              <p className="text-sm text-muted-foreground">Default Delivery Rate</p>
              <p className="text-2xl font-bold">{defaultRate != null ? `${defaultRate}%` : '—'}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3">
            <Badge className="bg-green-100 text-green-800 text-sm px-3 py-1">Total Rules</Badge>
            <div>
              <p className="text-sm text-muted-foreground">Commission Rules</p>
              <p className="text-2xl font-bold">{rules.length}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={rules}
            isLoading={isLoading}
            isError={isError}
            onRetry={refetch}
            pageSize={20}
            emptyMessage="No commission rules yet"
          />
        </CardContent>
      </Card>

      <Modal open={showModal} onClose={() => setShowModal(false)} title={editing ? 'Edit Commission Rule' : 'Add Commission Rule'}>
        <div className="space-y-4">
          <FormField label="Rule Name" required>
            <Input placeholder="Enter rule name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </FormField>
          <FormField label="Type" required>
            <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              {RULE_TYPES.map((t) => (
                <option key={t} value={t}>{t.replace('_', ' ')}</option>
              ))}
            </Select>
          </FormField>
          <FormField label="Rate (%)" required>
            <Input type="number" placeholder="Enter rate percentage" min={0} step={0.1} value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} />
          </FormField>
          <FormField label="Scope">
            <Select value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value })}>
              {SCOPES.map((s) => (
                <option key={s} value={s}>{s.replace('_', ' ')}</option>
              ))}
            </Select>
          </FormField>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Min Amount">
              <Input type="number" placeholder="0" min={0} value={form.minAmount} onChange={(e) => setForm({ ...form, minAmount: e.target.value })} />
            </FormField>
            <FormField label="Max Amount">
              <Input type="number" placeholder="Unlimited" min={0} value={form.maxAmount} onChange={(e) => setForm({ ...form, maxAmount: e.target.value })} />
            </FormField>
          </div>
          <div className="flex justify-end gap-3 pt-4">
            <Button variant="outline" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button onClick={handleSubmit} loading={createRule.isPending || updateRule.isPending}>
              {editing ? 'Update Rule' : 'Save Rule'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
