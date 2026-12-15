'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { branchesApi, hubExtApi, hubsApi, inventoryApi } from '@crosscart/api-client';
import { PageHeader } from '../components/page-header';
import { Tabs, TabList, Tab, TabPanel } from '../primitives/tabs';
import { Card } from '../primitives/card';
import { Button } from '../primitives/button';
import { Input } from '../primitives/input';
import { Select } from '../primitives/select';
import { Textarea } from '../primitives/textarea';
import { Modal } from '../primitives/modal';
import { toast } from '../feedback/toast';
import { errMsg, fmtDate, FormRow, IdSelect, Kpi, money, SimpleTable, StatusPill } from './helpers';

const CATEGORIES = ['PACKAGING', 'STATIONERY', 'EQUIPMENT', 'UNIFORM', 'SAFETY', 'OTHER'];
const ADJ_TYPES = ['IN', 'OUT', 'ADJUSTMENT', 'DAMAGE', 'RETURN'];

function ItemsTab({ onAdjust }: { onAdjust: (item: any) => void }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<any>({ sku: '', name: '', category: 'PACKAGING', unit: 'PIECE', quantity: '0', reorderLevel: '10', unitCost: '0', hubId: '', branchId: '', location: '', notes: '' });
  const hubsQuery = useQuery({ queryKey: ['enterprise', 'hubs-options'], queryFn: () => hubsApi.list({ limit: 100 }) });
  const branchesQuery = useQuery({ queryKey: ['enterprise', 'branches'], queryFn: () => branchesApi.list({ limit: 100 }) });
  const query = useQuery({ queryKey: ['enterprise', 'inventory', search, lowOnly], queryFn: () => inventoryApi.list({ limit: 100, search: search || undefined, lowStock: lowOnly || undefined }) });
  const refresh = () => qc.invalidateQueries({ queryKey: ['enterprise', 'inventory'] });
  const openCreate = () => { setEditing(null); setForm({ sku: '', name: '', category: 'PACKAGING', unit: 'PIECE', quantity: '0', reorderLevel: '10', unitCost: '0', hubId: '', branchId: '', location: '', notes: '' }); setShowForm(true); };
  const openEdit = (i: any) => {
    setEditing(i);
    setForm({ sku: i.sku || '', name: i.name || '', category: i.category || 'PACKAGING', unit: i.unit || 'PIECE', quantity: String(i.quantity ?? 0), reorderLevel: String(i.reorderLevel ?? 0), unitCost: String(i.unitCost ?? 0), hubId: i.hubId || '', branchId: i.branchId || '', location: i.location || '', notes: i.notes || '' });
    setShowForm(true);
  };
  const save = async () => {
    if (!form.sku || !form.name) return toast.error('SKU and name are required');
    try {
      const payload: any = { ...form, quantity: Number(form.quantity) || 0, reorderLevel: Number(form.reorderLevel) || 0, unitCost: Number(form.unitCost) || 0 };
      if (!payload.hubId) delete payload.hubId;
      if (!payload.branchId) delete payload.branchId;
      if (editing) { delete payload.quantity; await inventoryApi.update(editing.id, payload); } else await inventoryApi.create(payload);
      toast.success(editing ? 'Item updated' : 'Item created'); setShowForm(false); await refresh();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const deactivate = async (i: any) => { try { await inventoryApi.deactivate(i.id); toast.success('Item deactivated'); await refresh(); } catch (e) { toast.error(errMsg(e)); } };
  const items = query.data?.data || [];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi label="Items" value={items.length} />
        <Kpi label="Low stock" value={query.data?.summary?.lowStockItems ?? items.filter((i: any) => Number(i.quantity) <= Number(i.reorderLevel)).length} />
        <Kpi label="Stock value" value={money(items.reduce((s: number, i: any) => s + Number(i.quantity || 0) * Number(i.unitCost || 0), 0))} />
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-2">
          <Input aria-label="Search inventory" placeholder="Search SKU, name, location…" value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-xs" />
          <label className="flex items-center gap-1.5 pb-2 text-sm"><input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} /> Low stock only</label>
        </div>
        <Button onClick={openCreate}>New Item</Button>
      </div>
      <Card padding={false} className="p-2 sm:p-4">
        <SimpleTable
          rows={items}
          isLoading={query.isLoading}
          columns={[
            { key: 'sku', label: 'Item', render: (i) => <div><p className="font-medium">{i.name}</p><p className="font-mono text-xs text-muted-foreground">{i.sku}</p></div> },
            { key: 'category', label: 'Category', render: (i) => i.category?.replace(/_/g, ' ') },
            { key: 'quantity', label: 'Stock', render: (i) => <span className={Number(i.quantity) <= Number(i.reorderLevel) ? 'font-semibold text-destructive' : 'font-semibold'}>{i.quantity} {i.unit}</span> },
            { key: 'reorderLevel', label: 'Reorder at' },
            { key: 'unitCost', label: 'Unit cost', render: (i) => money(i.unitCost) },
            { key: 'location', label: 'Location', render: (i) => [i.location, i.hubId, i.branchId].filter(Boolean).join(' · ') || '—' },
            { key: 'status', label: 'Status', render: (i) => <StatusPill status={i.status} /> },
          ]}
          actions={(i) => (
            <>
              <Button size="xs" onClick={() => onAdjust(i)}>Adjust</Button>
              <Button size="xs" variant="outline" onClick={() => openEdit(i)}>Edit</Button>
              {i.status === 'ACTIVE' && <Button size="xs" variant="danger" onClick={() => deactivate(i)}>Deactivate</Button>}
            </>
          )}
        />
      </Card>
      <Modal open={showForm} onClose={() => setShowForm(false)} title={editing ? 'Edit Inventory Item' : 'New Inventory Item'} size="lg" footer={<><Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button><Button onClick={save}>Save</Button></>}>
        <div className="space-y-3">
          <FormRow>
            <Input label="SKU" value={form.sku} disabled={Boolean(editing)} onChange={(e) => setForm({ ...form, sku: e.target.value.toUpperCase() })} />
            <Input label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </FormRow>
          <FormRow cols={3}>
            <Select label="Category" value={form.category} options={CATEGORIES.map((c) => ({ value: c, label: c.replace(/_/g, ' ') }))} onChange={(e) => setForm({ ...form, category: e.target.value })} />
            <Input label="Unit" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value.toUpperCase() })} />
            {!editing && <Input label="Opening quantity" type="number" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />}
          </FormRow>
          <FormRow cols={3}>
            <Input label="Reorder level" type="number" value={form.reorderLevel} onChange={(e) => setForm({ ...form, reorderLevel: e.target.value })} />
            <Input label="Unit cost" type="number" value={form.unitCost} onChange={(e) => setForm({ ...form, unitCost: e.target.value })} />
            <Input label="Location" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
          </FormRow>
          <FormRow>
            <IdSelect label="Hub" value={form.hubId} onChange={(v) => setForm({ ...form, hubId: v })} options={(hubsQuery.data?.data || []).map((h: any) => ({ value: String(h.id), label: `${h.name} (${h.code})` }))} placeholder="No hub" />
            <IdSelect label="Branch" value={form.branchId} onChange={(v) => setForm({ ...form, branchId: v })} options={(branchesQuery.data?.data || []).map((b: any) => ({ value: String(b.id), label: `${b.name} (${b.code})` }))} placeholder="No branch" />
          </FormRow>
          <Textarea label="Notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </div>
      </Modal>
    </div>
  );
}

function AdjustmentsTab({ items, onAdjust }: { items: any[]; onAdjust: (item: any) => void }) {
  const query = useQuery({ queryKey: ['enterprise', 'inventory-adjustments'], queryFn: () => inventoryApi.adjustments({ limit: 100 }) });
  return (
    <div className="space-y-4">
      <Card>
        <h3 className="mb-2 text-sm font-semibold">Quick adjustment</h3>
        <div className="flex flex-wrap gap-2">
          {items.slice(0, 8).map((i) => <Button key={i.id} size="sm" variant="outline" onClick={() => onAdjust(i)}>{i.sku} · {i.quantity}</Button>)}
          {items.length === 0 && <p className="text-sm text-muted-foreground">Create an inventory item first.</p>}
        </div>
      </Card>
      <Card padding={false} className="p-2 sm:p-4">
        <SimpleTable
          rows={query.data?.data || []}
          isLoading={query.isLoading}
          emptyTitle="No adjustments yet"
          columns={[
            { key: 'adjustmentNumber', label: 'Adjustment', render: (a) => <div><p className="font-mono text-xs">{a.adjustmentNumber}</p><p className="text-[11px] text-muted-foreground">{fmtDate(a.createdAt)}</p></div> },
            { key: 'item', label: 'Item', render: (a) => items.find((i) => String(i.id) === String(a.itemId))?.name || a.itemId },
            { key: 'type', label: 'Type', render: (a) => <StatusPill status={a.type} /> },
            { key: 'quantity', label: 'Change', render: (a) => Number(a.quantity) > 0 ? `+${a.quantity}` : a.quantity },
            { key: 'previousQuantity', label: 'Stock', render: (a) => `${a.previousQuantity} → ${a.newQuantity}` },
            { key: 'reason', label: 'Reason' },
          ]}
        />
      </Card>
    </div>
  );
}

function ReconciliationTab({ items }: { items: any[] }) {
  const qc = useQueryClient();
  const [hubId, setHubId] = useState('');
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [apply, setApply] = useState(true);
  const hubsQuery = useQuery({ queryKey: ['enterprise', 'hubs-options'], queryFn: () => hubsApi.list({ limit: 100 }) });
  const historyQuery = useQuery({ queryKey: ['enterprise', 'inventory-reconciliations'], queryFn: () => inventoryApi.reconciliations({ limit: 50 }) });
  const hubItems = items.filter((i) => !hubId || String(i.hubId) === hubId);
  const submit = async () => {
    const payloadCounts = hubItems.map((i) => ({ itemId: i.id, countedQuantity: Number(counts[i.id] ?? i.quantity) })).filter((c) => Number.isFinite(c.countedQuantity));
    if (payloadCounts.length === 0) return toast.error('No items to reconcile');
    try {
      const res = await inventoryApi.reconcile({ hubId: hubId || undefined, counts: payloadCounts, apply, notes: notes || undefined });
      toast.success(`Reconciliation ${res.status} · difference ${res.totalDifference}`);
      setNotes(''); setCounts({});
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['enterprise', 'inventory'] }),
        qc.invalidateQueries({ queryKey: ['enterprise', 'inventory-reconciliations'] }),
        qc.invalidateQueries({ queryKey: ['enterprise', 'inventory-adjustments'] }),
      ]);
    } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className="space-y-4">
      <Card>
        <h3 className="mb-3 text-sm font-semibold">Physical stock count</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <IdSelect label="Filter by hub" value={hubId} onChange={setHubId} options={(hubsQuery.data?.data || []).map((h: any) => ({ value: String(h.id), label: `${h.name} (${h.code})` }))} placeholder="All hubs" />
          <Input label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={apply} onChange={(e) => setApply(e.target.checked)} /> Apply differences as adjustments</label>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead><tr className="border-b border-border text-xs uppercase text-muted-foreground"><th className="px-2 py-2">Item</th><th className="px-2 py-2">System</th><th className="px-2 py-2">Counted</th><th className="px-2 py-2">Difference</th></tr></thead>
            <tbody>
              {hubItems.map((i) => {
                const counted = counts[i.id] !== undefined && counts[i.id] !== '' ? Number(counts[i.id]) : Number(i.quantity);
                const diff = counted - Number(i.quantity);
                return (
                  <tr key={i.id} className="border-b border-border/60">
                    <td className="px-2 py-2"><p className="font-medium">{i.name}</p><p className="font-mono text-xs text-muted-foreground">{i.sku}</p></td>
                    <td className="px-2 py-2">{i.quantity} {i.unit}</td>
                    <td className="px-2 py-2"><input type="number" className="w-24 rounded-lg border border-input bg-background px-2 py-1 text-sm" value={counts[i.id] ?? String(i.quantity)} onChange={(e) => setCounts({ ...counts, [i.id]: e.target.value })} /></td>
                    <td className={`px-2 py-2 font-semibold ${diff === 0 ? 'text-muted-foreground' : diff > 0 ? 'text-success' : 'text-destructive'}`}>{diff > 0 ? `+${diff}` : diff}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-3 flex justify-end"><Button onClick={submit}>Record reconciliation</Button></div>
      </Card>
      <Card padding={false} className="p-2 sm:p-4">
        <SimpleTable
          rows={historyQuery.data?.data || []}
          isLoading={historyQuery.isLoading}
          emptyTitle="No reconciliations yet"
          columns={[
            { key: 'date', label: 'Date' },
            { key: 'hubId', label: 'Hub / branch', render: (r) => r.hubId || r.branchId || '—' },
            { key: 'items', label: 'Items counted', render: (r) => r.items?.length || 0 },
            { key: 'totalDifference', label: 'Total difference', render: (r) => r.totalDifference },
            { key: 'status', label: 'Status', render: (r) => <StatusPill status={r.status} /> },
          ]}
        />
      </Card>
    </div>
  );
}

export function InventoryPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState('items');
  const [adjustItem, setAdjustItem] = useState<any>(null);
  const [adjust, setAdjust] = useState({ type: 'OUT', quantity: '1', reason: '', reference: '', newQuantity: '' });
  const itemsQuery = useQuery({ queryKey: ['enterprise', 'inventory'], queryFn: () => inventoryApi.list({ limit: 200 }) });
  const items = itemsQuery.data?.data || [];

  const submitAdjust = async () => {
    if (!adjust.reason.trim()) return toast.error('Reason is required');
    try {
      await inventoryApi.adjust({
        itemId: adjustItem.id, type: adjust.type, reason: adjust.reason.trim(), reference: adjust.reference || undefined,
        ...(adjust.type === 'ADJUSTMENT' && adjust.newQuantity !== '' ? { newQuantity: Number(adjust.newQuantity) } : { quantity: Number(adjust.quantity) }),
      });
      toast.success('Inventory adjusted');
      setAdjustItem(null); setAdjust({ type: 'OUT', quantity: '1', reason: '', reference: '', newQuantity: '' });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['enterprise', 'inventory'] }),
        qc.invalidateQueries({ queryKey: ['enterprise', 'inventory-adjustments'] }),
      ]);
    } catch (e) { toast.error(errMsg(e)); }
  };

  return (
    <div>
      <PageHeader title="Inventory" subtitle="Parcel supplies, hub stock adjustments and physical reconciliation" />
      <Tabs selectedKey={tab} onSelectionChange={setTab}>
        <TabList>
          <Tab value="items">Items</Tab>
          <Tab value="adjustments">Adjustments</Tab>
          <Tab value="reconciliation">Reconciliation</Tab>
        </TabList>
        <TabPanel value="items"><ItemsTab onAdjust={(item) => { setAdjustItem(item); setAdjust({ type: 'OUT', quantity: '1', reason: '', reference: '', newQuantity: String(item.quantity) }); }} /></TabPanel>
        <TabPanel value="adjustments"><AdjustmentsTab items={items} onAdjust={(item) => { setAdjustItem(item); setAdjust({ type: 'OUT', quantity: '1', reason: '', reference: '', newQuantity: String(item.quantity) }); }} /></TabPanel>
        <TabPanel value="reconciliation"><ReconciliationTab items={items} /></TabPanel>
      </Tabs>
      <Modal open={Boolean(adjustItem)} onClose={() => setAdjustItem(null)} title={`Adjust stock · ${adjustItem?.name || ''}`} footer={<><Button variant="outline" onClick={() => setAdjustItem(null)}>Cancel</Button><Button onClick={submitAdjust}>Apply adjustment</Button></>}>
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">Current stock: <span className="font-semibold text-foreground">{adjustItem?.quantity} {adjustItem?.unit}</span></p>
          <FormRow>
            <Select label="Type" value={adjust.type} options={ADJ_TYPES.map((t) => ({ value: t, label: t }))} onChange={(e) => setAdjust({ ...adjust, type: e.target.value })} />
            {adjust.type === 'ADJUSTMENT' ? (
              <Input label="New quantity" type="number" value={adjust.newQuantity} onChange={(e) => setAdjust({ ...adjust, newQuantity: e.target.value })} />
            ) : (
              <Input label="Quantity" type="number" value={adjust.quantity} onChange={(e) => setAdjust({ ...adjust, quantity: e.target.value })} />
            )}
          </FormRow>
          <Input label="Reason" value={adjust.reason} onChange={(e) => setAdjust({ ...adjust, reason: e.target.value })} />
          <Input label="Reference (optional)" value={adjust.reference} onChange={(e) => setAdjust({ ...adjust, reference: e.target.value })} />
        </div>
      </Modal>
    </div>
  );
}
