'use client';

import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  branchesApi,
  franchisesApi,
  hubsApi,
  organizationsApi,
  transfersApi,
} from '@crosscart/api-client';
import { PageHeader } from '../components/page-header';
import { Tabs, TabList, Tab, TabPanel } from '../primitives/tabs';
import { Card } from '../primitives/card';
import { Button } from '../primitives/button';
import { Input } from '../primitives/input';
import { Select } from '../primitives/select';
import { Textarea } from '../primitives/textarea';
import { Modal } from '../primitives/modal';
import { toast } from '../feedback/toast';
import {
  AddressField,
  errMsg,
  fmtDate,
  fmtDateTime,
  FormRow,
  IdSelect,
  Kpi,
  money,
  SimpleTable,
  StatusPill,
} from './helpers';

type NetworkTab = 'organizations' | 'franchises' | 'branches' | 'transfers';

const ORG_TYPES = ['FRANCHISE_NETWORK', 'COMPANY', 'PARTNER', 'REGIONAL'];
const BRANCH_TYPES = ['FRANCHISE_BRANCH', 'COMPANY_BRANCH', 'HUB_BRANCH', 'PICKUP_POINT'];
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

function useOptions<T = any>(rows: T[] | undefined, label: (row: T) => string) {
  return useMemo(
    () => (rows || []).map((row: any) => ({ value: String(row.id || row._id), label: label(row) })),
    [rows, label],
  );
}

// ---------------------------------------------------------------------------
// Organizations
// ---------------------------------------------------------------------------
function OrganizationsTab() {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [form, setForm] = useState<any>({ name: '', code: '', type: 'FRANCHISE_NETWORK', phone: '', email: '', address: '', district: '', division: '' });

  const orgsQuery = useQuery({ queryKey: ['enterprise', 'organizations'], queryFn: () => organizationsApi.list({ limit: 100 }) });
  const detailQuery = useQuery({ queryKey: ['enterprise', 'organization', detailId], queryFn: () => organizationsApi.getById(detailId!), enabled: Boolean(detailId) });
  const structureQuery = useQuery({ queryKey: ['enterprise', 'organization-structure', detailId], queryFn: () => organizationsApi.structure(detailId!), enabled: Boolean(detailId) });
  const financeQuery = useQuery({ queryKey: ['enterprise', 'organization-finance', detailId], queryFn: () => organizationsApi.financialSummary(detailId!), enabled: Boolean(detailId) });
  const rows = orgsQuery.data?.data || [];

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', code: '', type: 'FRANCHISE_NETWORK', phone: '', email: '', address: '', district: '', division: '' });
    setShowForm(true);
  };
  const openEdit = (row: any) => {
    setEditing(row);
    setForm({
      name: row.name || '', code: row.code || '', type: row.type || 'FRANCHISE_NETWORK',
      phone: row.phone || '', email: row.email || '', address: row.address || '',
      district: row.district || '', division: row.division || '',
    });
    setShowForm(true);
  };
  const save = async () => {
    if (!form.name || !form.code) return toast.error('Name and code are required');
    try {
      if (editing) await organizationsApi.update(editing.id, form);
      else await organizationsApi.create(form);
      toast.success(editing ? 'Organization updated' : 'Organization created');
      setShowForm(false);
      await qc.invalidateQueries({ queryKey: ['enterprise', 'organizations'] });
    } catch (e) { toast.error(errMsg(e)); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Central business hierarchy: organizations own franchises, branches and hubs.</p>
        <Button onClick={openCreate}>New Organization</Button>
      </div>
      <Card padding={false} className="p-2 sm:p-4">
        <SimpleTable
          rows={rows}
          isLoading={orgsQuery.isLoading}
          onRowClick={(row) => setDetailId(row.id)}
          columns={[
            { key: 'name', label: 'Organization', render: (r) => <div><p className="font-medium">{r.name}</p><p className="text-xs text-muted-foreground">{r.code}</p></div> },
            { key: 'type', label: 'Type' },
            { key: 'contact', label: 'Contact', render: (r) => <div className="text-xs"><p>{r.phone || '—'}</p><p className="text-muted-foreground">{r.email || ''}</p></div> },
            { key: 'district', label: 'Location', render: (r) => [r.district, r.division].filter(Boolean).join(', ') || '—' },
            { key: 'status', label: 'Status', render: (r) => <StatusPill status={r.status} /> },
            { key: 'createdAt', label: 'Created', render: (r) => fmtDate(r.createdAt) },
          ]}
          actions={(r) => <Button size="xs" variant="outline" onClick={() => openEdit(r)}>Edit</Button>}
        />
      </Card>

      <Modal open={showForm} onClose={() => setShowForm(false)} title={editing ? 'Edit Organization' : 'Create Organization'} footer={<><Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button><Button onClick={save}>Save</Button></>}>
        <div className="space-y-3">
          <FormRow>
            <Input label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Input label="Code" value={form.code} disabled={Boolean(editing)} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
          </FormRow>
          <FormRow>
            <Select label="Type" value={form.type} options={ORG_TYPES.map((t) => ({ value: t, label: t.replace(/_/g, ' ') }))} onChange={(e) => setForm({ ...form, type: e.target.value })} />
            <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </FormRow>
          <Input label="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <AddressField value={form.address} onChange={(v) => setForm({ ...form, address: v })} district={form.district} onDistrictChange={(v) => setForm({ ...form, district: v })} division={form.division} onDivisionChange={(v) => setForm({ ...form, division: v })} />
        </div>
      </Modal>

      <Modal open={Boolean(detailId)} onClose={() => setDetailId(null)} title={detailQuery.data?.name || 'Organization'} size="lg">
        {detailQuery.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : detailQuery.data && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Kpi label="Branches" value={detailQuery.data.counts?.branches ?? 0} />
              <Kpi label="Franchises" value={detailQuery.data.counts?.franchises ?? 0} />
              <Kpi label="Credits" value={money(financeQuery.data?.credits)} />
              <Kpi label="Net" value={money(financeQuery.data?.net)} />
            </div>
            <div>
              <p className="mb-2 text-sm font-semibold">Hierarchy</p>
              <div className="space-y-2 rounded-xl border border-border p-3 text-sm">
                {(structureQuery.data?.franchises || []).map((f: any) => (
                  <div key={f.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2 last:border-0 last:pb-0">
                    <div><span className="font-medium">{f.name}</span> <span className="text-xs text-muted-foreground">({f.code})</span></div>
                    <div className="flex flex-wrap gap-1">{(f.branches || []).map((b: any) => <span key={b.id} className="rounded-full bg-muted px-2 py-0.5 text-xs">{b.name}</span>)}</div>
                  </div>
                ))}
                {(structureQuery.data?.unassignedBranches || []).length > 0 && (
                  <div><p className="text-xs text-muted-foreground">Unassigned branches</p><div className="mt-1 flex flex-wrap gap-1">{structureQuery.data.unassignedBranches.map((b: any) => <span key={b.id} className="rounded-full bg-muted px-2 py-0.5 text-xs">{b.name}</span>)}</div></div>
                )}
                {(!structureQuery.data?.franchises?.length && !structureQuery.data?.unassignedBranches?.length) && <p className="text-muted-foreground">No branches or franchises yet.</p>}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Franchises
// ---------------------------------------------------------------------------
function FranchiseDetail({ franchise, organizations, branches, onClose }: { franchise: any; organizations: any[]; branches: any[]; onClose: () => void }) {
  const qc = useQueryClient();
  const id = franchise.id;
  const [assignBranchId, setAssignBranchId] = useState('');
  const [commission, setCommission] = useState({ ratePercent: String(franchise.commissionRate || 0), fixedFee: '0', notes: '' });
  const [period, setPeriod] = useState({ periodStart: new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10), periodEnd: new Date().toISOString().slice(0, 10), grossAmount: '' });
  const [doc, setDoc] = useState({ title: '', type: 'AGREEMENT', url: '' });

  const detailQuery = useQuery({ queryKey: ['enterprise', 'franchise', id], queryFn: () => franchisesApi.getById(id) });
  const fBranchesQuery = useQuery({ queryKey: ['enterprise', 'franchise-branches', id], queryFn: () => franchisesApi.branches(id) });
  const commissionQuery = useQuery({ queryKey: ['enterprise', 'franchise-commission', id], queryFn: () => franchisesApi.commission(id) });
  const settlementsQuery = useQuery({ queryKey: ['enterprise', 'franchise-settlements', id], queryFn: () => franchisesApi.settlements(id, { limit: 50 }) });
  const ledgerQuery = useQuery({ queryKey: ['enterprise', 'franchise-ledger', id], queryFn: () => franchisesApi.ledger(id, { limit: 20 }) });
  const performanceQuery = useQuery({ queryKey: ['enterprise', 'franchise-performance', id], queryFn: () => franchisesApi.performance(id) });
  const docsQuery = useQuery({ queryKey: ['enterprise', 'franchise-docs', id], queryFn: () => franchisesApi.documents(id) });

  React.useEffect(() => {
    if (commissionQuery.data) {
      setCommission({
        ratePercent: String(commissionQuery.data.ratePercent ?? franchise.commissionRate ?? 0),
        fixedFee: String(commissionQuery.data.fixedFee ?? 0),
        notes: commissionQuery.data.rule?.notes || '',
      });
    }
  }, [commissionQuery.data]);

  const invalidate = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['enterprise', 'franchise', id] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'franchises'] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'franchise-branches', id] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'franchise-commission', id] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'franchise-settlements', id] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'franchise-ledger', id] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'franchise-docs', id] }),
  ]);

  const run = async (fn: () => Promise<any>, success: string) => {
    try { await fn(); toast.success(success); await invalidate(); } catch (e) { toast.error(errMsg(e)); }
  };

  const assignBranch = async () => {
    if (!assignBranchId) return toast.error('Select a branch');
    await run(() => franchisesApi.assignBranch(id, assignBranchId), 'Branch assigned');
    setAssignBranchId('');
  };
  const saveCommission = async () => {
    const rate = Number(commission.ratePercent);
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) return toast.error('Rate must be 0–100');
    await run(() => franchisesApi.updateCommission(id, { ratePercent: rate, fixedFee: Number(commission.fixedFee) || 0, notes: commission.notes }), 'Commission rule updated');
  };
  const createSettlement = async () => {
    await run(() => franchisesApi.createSettlement(id, {
      periodStart: period.periodStart, periodEnd: period.periodEnd,
      ...(period.grossAmount !== '' ? { grossAmount: Number(period.grossAmount) } : {}),
    }), 'Settlement created');
  };
  const addDoc = async () => {
    if (!doc.title || !doc.url) return toast.error('Title and URL are required');
    await run(() => franchisesApi.addDocument(id, doc), 'Document added');
    setDoc({ title: '', type: 'AGREEMENT', url: '' });
  };

  const perf = performanceQuery.data || {};
  const list = fBranchesQuery.data?.branches || [];
  const assignedIds = new Set(list.map((b: any) => String(b.id || b._id)));
  const availableBranches = branches.filter((b) => !assignedIds.has(String(b.id)) && (!b.franchiseId || String(b.franchiseId) === String(id)));

  return (
    <Modal open onClose={onClose} title={detailQuery.data?.name || franchise.name} description={`${franchise.code} · ${franchise.status}`} size="xl">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Kpi label="Branches" value={perf.branches?.total ?? list.length} />
          <Kpi label="Parcels" value={perf.parcels?.total ?? 0} />
          <Kpi label="Success rate" value={`${perf.parcels?.deliverySuccessRate ?? 0}%`} />
          <Kpi label="Net settled" value={money(perf.settlements?.netPayable ?? 0)} />
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <h3 className="mb-2 text-sm font-semibold">Branches</h3>
            <div className="space-y-1.5 text-sm">
              {list.length === 0 && <p className="text-muted-foreground">No branches assigned.</p>}
              {list.map((b: any) => (
                <div key={b.id} className="flex items-center justify-between rounded-lg border border-border/60 px-2.5 py-1.5">
                  <span>{b.name} <span className="text-xs text-muted-foreground">({b.code})</span></span>
                  <StatusPill status={b.status} />
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <div className="min-w-[200px] flex-1">
                <IdSelect label="Assign branch" value={assignBranchId} onChange={setAssignBranchId} options={availableBranches.map((b) => ({ value: String(b.id), label: `${b.name} (${b.code})` }))} placeholder="Select branch" />
              </div>
              <Button size="sm" onClick={assignBranch}>Assign</Button>
            </div>
          </Card>

          <Card>
            <h3 className="mb-2 text-sm font-semibold">Commission rule</h3>
            <div className="grid grid-cols-2 gap-3">
              <Input label="Rate %" type="number" value={commission.ratePercent} onChange={(e) => setCommission({ ...commission, ratePercent: e.target.value })} />
              <Input label="Fixed fee" type="number" value={commission.fixedFee} onChange={(e) => setCommission({ ...commission, fixedFee: e.target.value })} />
            </div>
            <Input label="Notes" className="mt-2" value={commission.notes} onChange={(e) => setCommission({ ...commission, notes: e.target.value })} />
            <div className="mt-3 flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">Totals: {money(commissionQuery.data?.summary?.commissionTotal)} commission on {money(commissionQuery.data?.summary?.grossTotal)}</p>
              <Button size="sm" onClick={saveCommission}>Save rule</Button>
            </div>
          </Card>

          <Card className="lg:col-span-2">
            <h3 className="mb-2 text-sm font-semibold">Settlements</h3>
            <FormRow cols={3}>
              <Input label="Period start" type="date" value={period.periodStart} onChange={(e) => setPeriod({ ...period, periodStart: e.target.value })} />
              <Input label="Period end" type="date" value={period.periodEnd} onChange={(e) => setPeriod({ ...period, periodEnd: e.target.value })} />
              <Input label="Gross override (optional)" type="number" value={period.grossAmount} onChange={(e) => setPeriod({ ...period, grossAmount: e.target.value })} />
            </FormRow>
            <div className="my-3 flex justify-end"><Button size="sm" onClick={createSettlement}>Create settlement</Button></div>
            <SimpleTable
              rows={settlementsQuery.data?.data || []}
              isLoading={settlementsQuery.isLoading}
              emptyTitle="No settlements yet"
              columns={[
                { key: 'settlementNumber', label: 'Settlement' },
                { key: 'period', label: 'Period', render: (r) => `${fmtDate(r.periodStart)} – ${fmtDate(r.periodEnd)}` },
                { key: 'grossAmount', label: 'Gross', render: (r) => money(r.grossAmount) },
                { key: 'commissionAmount', label: 'Commission', render: (r) => money(r.commissionAmount) },
                { key: 'netPayable', label: 'Net payable', render: (r) => money(r.netPayable) },
                { key: 'status', label: 'Status', render: (r) => <StatusPill status={r.status} /> },
              ]}
              actions={(r) => r.status === 'PENDING' ? <Button size="xs" onClick={() => run(() => franchisesApi.approveSettlement(id, r.id), 'Settlement approved')}>Approve</Button> : null}
            />
          </Card>

          <Card>
            <h3 className="mb-2 text-sm font-semibold">Ledger</h3>
            <div className="max-h-64 space-y-1.5 overflow-y-auto text-sm">
              {(ledgerQuery.data?.data || []).length === 0 && <p className="text-muted-foreground">No ledger entries.</p>}
              {(ledgerQuery.data?.data || []).map((l: any) => (
                <div key={l.id} className="flex items-center justify-between gap-2 rounded-lg border border-border/60 px-2.5 py-1.5">
                  <div><p className="text-xs font-medium">{l.type?.replace(/_/g, ' ')}</p><p className="text-[11px] text-muted-foreground">{fmtDate(l.createdAt)}</p></div>
                  <span className={l.direction === 'CREDIT' ? 'text-success' : 'text-destructive'}>{l.direction === 'CREDIT' ? '+' : '−'}{money(l.amount)}</span>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <h3 className="mb-2 text-sm font-semibold">Documents</h3>
            <div className="space-y-1.5 text-sm">
              {(docsQuery.data?.documents || []).map((d: any) => (
                <div key={d.id} className="flex items-center justify-between gap-2 rounded-lg border border-border/60 px-2.5 py-1.5">
                  <div><p className="text-xs font-medium">{d.title}</p><p className="text-[11px] text-muted-foreground">{d.type}</p></div>
                  <a className="text-xs text-primary underline" href={d.url} target="_blank" rel="noreferrer">Open</a>
                </div>
              ))}
              {!docsQuery.data?.documents?.length && <p className="text-muted-foreground">No documents.</p>}
            </div>
            <div className="mt-3 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <Input label="Title" value={doc.title} onChange={(e) => setDoc({ ...doc, title: e.target.value })} />
                <Select label="Type" value={doc.type} options={['AGREEMENT', 'LICENSE', 'NID', 'TRADE_LICENSE', 'OTHER'].map((t) => ({ value: t, label: t.replace(/_/g, ' ') }))} onChange={(e) => setDoc({ ...doc, type: e.target.value })} />
              </div>
              <Input label="URL" value={doc.url} onChange={(e) => setDoc({ ...doc, url: e.target.value })} placeholder="https://..." />
              <Button size="sm" onClick={addDoc}>Add document</Button>
            </div>
          </Card>
        </div>
      </div>
    </Modal>
  );
}

function FranchisesTab() {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [selected, setSelected] = useState<any>(null);
  const [rejecting, setRejecting] = useState<any>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [form, setForm] = useState<any>({ organizationId: '', name: '', code: '', ownerName: '', ownerPhone: '', ownerEmail: '', commissionRate: '0', address: '', district: '', division: '', notes: '' });

  const orgsQuery = useQuery({ queryKey: ['enterprise', 'organizations'], queryFn: () => organizationsApi.list({ limit: 100 }) });
  const branchesQuery = useQuery({ queryKey: ['enterprise', 'branches'], queryFn: () => branchesApi.list({ limit: 100 }) });
  const listQuery = useQuery({ queryKey: ['enterprise', 'franchises'], queryFn: () => franchisesApi.list({ limit: 100 }) });
  const orgOptions = useOptions(orgsQuery.data?.data, (o: any) => `${o.name} (${o.code})`);
  const rows = listQuery.data?.data || [];

  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['enterprise', 'franchises'] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'branches'] }),
  ]);
  const run = async (fn: () => Promise<any>, msg: string) => { try { await fn(); toast.success(msg); await refresh(); } catch (e) { toast.error(errMsg(e)); } };

  const openCreate = () => {
    setEditing(null);
    setForm({ organizationId: orgOptions[0]?.value || '', name: '', code: '', ownerName: '', ownerPhone: '', ownerEmail: '', commissionRate: '0', address: '', district: '', division: '', notes: '' });
    setShowForm(true);
  };
  const openEdit = (row: any) => {
    setEditing(row);
    setForm({
      organizationId: row.organizationId || '', name: row.name || '', code: row.code || '', ownerName: row.ownerName || '',
      ownerPhone: row.ownerPhone || '', ownerEmail: row.ownerEmail || '', commissionRate: String(row.commissionRate || 0),
      address: row.address || '', district: row.district || '', division: row.division || '', notes: row.notes || '',
    });
    setShowForm(true);
  };
  const save = async () => {
    if (!form.name || !form.code) return toast.error('Name and code are required');
    if (!editing && !form.organizationId) return toast.error('Select an organization');
    try {
      const payload = { ...form, commissionRate: Number(form.commissionRate) || 0 };
      if (editing) await franchisesApi.update(editing.id, payload);
      else await franchisesApi.create(payload);
      toast.success(editing ? 'Franchise updated' : 'Franchise created');
      setShowForm(false);
      await refresh();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const reject = async () => {
    if (!rejectReason.trim()) return toast.error('Rejection reason is required');
    await run(() => franchisesApi.reject(rejecting.id, rejectReason.trim()), 'Franchise rejected');
    setRejecting(null); setRejectReason('');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Franchise onboarding, approvals, commission, settlements and performance.</p>
        <Button onClick={openCreate}>New Franchise</Button>
      </div>
      <Card padding={false} className="p-2 sm:p-4">
        <SimpleTable
          rows={rows}
          isLoading={listQuery.isLoading}
          onRowClick={(r) => setSelected(r)}
          columns={[
            { key: 'name', label: 'Franchise', render: (r) => <div><p className="font-medium">{r.name}</p><p className="text-xs text-muted-foreground">{r.code}</p></div> },
            { key: 'owner', label: 'Owner', render: (r) => <div className="text-xs"><p>{r.ownerName || '—'}</p><p className="text-muted-foreground">{r.ownerPhone || r.ownerEmail || ''}</p></div> },
            { key: 'commissionRate', label: 'Commission', render: (r) => `${r.commissionRate ?? 0}%` },
            { key: 'status', label: 'Status', render: (r) => <StatusPill status={r.status} /> },
            { key: 'createdAt', label: 'Applied', render: (r) => fmtDate(r.createdAt) },
          ]}
          actions={(r) => (
            <>
              <Button size="xs" variant="outline" onClick={() => setSelected(r)}>Manage</Button>
              {(r.status === 'PENDING' || r.status === 'REJECTED') && <Button size="xs" onClick={() => run(() => franchisesApi.approve(r.id), 'Franchise approved')}>Approve</Button>}
              {(r.status === 'PENDING' || r.status === 'APPROVED') && <Button size="xs" variant="danger" onClick={() => { setRejecting(r); setRejectReason(''); }}>Reject</Button>}
              {r.status === 'ACTIVE' && <Button size="xs" variant="outline" onClick={() => run(() => franchisesApi.setStatus(r.id, 'SUSPENDED'), 'Franchise suspended')}>Suspend</Button>}
              {r.status === 'SUSPENDED' && <Button size="xs" variant="outline" onClick={() => run(() => franchisesApi.setStatus(r.id, 'ACTIVE'), 'Franchise reactivated')}>Activate</Button>}
              <Button size="xs" variant="ghost" onClick={() => openEdit(r)}>Edit</Button>
            </>
          )}
        />
      </Card>

      <Modal open={showForm} onClose={() => setShowForm(false)} title={editing ? 'Edit Franchise' : 'New Franchise'} size="lg" footer={<><Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button><Button onClick={save}>Save</Button></>}>
        <div className="space-y-3">
          <FormRow>
            <IdSelect label="Organization" value={form.organizationId} onChange={(v) => setForm({ ...form, organizationId: v })} options={orgOptions} disabled={Boolean(editing)} />
            <Input label="Franchise code" value={form.code} disabled={Boolean(editing)} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
          </FormRow>
          <FormRow>
            <Input label="Franchise name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Input label="Initial commission %" type="number" value={form.commissionRate} onChange={(e) => setForm({ ...form, commissionRate: e.target.value })} />
          </FormRow>
          <FormRow>
            <Input label="Owner name" value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} />
            <Input label="Owner phone" value={form.ownerPhone} onChange={(e) => setForm({ ...form, ownerPhone: e.target.value })} />
          </FormRow>
          <Input label="Owner email" value={form.ownerEmail} onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })} />
          <AddressField value={form.address} onChange={(v) => setForm({ ...form, address: v })} district={form.district} onDistrictChange={(v) => setForm({ ...form, district: v })} division={form.division} onDivisionChange={(v) => setForm({ ...form, division: v })} />
          <Textarea label="Notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </div>
      </Modal>

      <Modal open={Boolean(rejecting)} onClose={() => setRejecting(null)} title="Reject franchise" footer={<><Button variant="outline" onClick={() => setRejecting(null)}>Cancel</Button><Button variant="danger" onClick={reject}>Reject</Button></>}>
        <Textarea label="Reason" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
      </Modal>

      {selected && <FranchiseDetail franchise={selected} organizations={orgsQuery.data?.data || []} branches={branchesQuery.data?.data || []} onClose={() => setSelected(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Branches
// ---------------------------------------------------------------------------
function BranchDetail({ branch, onClose }: { branch: any; onClose: () => void }) {
  const qc = useQueryClient();
  const id = branch.id;
  const [staffForm, setStaffForm] = useState({ userId: '', designation: 'Staff', role: '' });
  const [capacity, setCapacity] = useState(String(branch.capacity ?? ''));
  const [hours, setHours] = useState<Record<string, { open: string; close: string; closed: boolean }>>(() => {
    const initial: Record<string, { open: string; close: string; closed: boolean }> = {};
    for (const d of DAYS) {
      const found = Array.isArray(branch.workingHours) ? branch.workingHours.find((h: any) => h.day === d) : null;
      initial[d] = { open: found?.open || '09:00', close: found?.close || '18:00', closed: Boolean(found?.closed ?? d === 'FRI') };
    }
    return initial;
  });

  const detailQuery = useQuery({ queryKey: ['enterprise', 'branch', id], queryFn: () => branchesApi.getById(id) });
  const staffQuery = useQuery({ queryKey: ['enterprise', 'branch-staff', id], queryFn: () => branchesApi.staff(id) });
  const ridersQuery = useQuery({ queryKey: ['enterprise', 'branch-riders', id], queryFn: () => branchesApi.riders(id) });
  const codQuery = useQuery({ queryKey: ['enterprise', 'branch-cod', id], queryFn: () => branchesApi.cod(id) });
  const perfQuery = useQuery({ queryKey: ['enterprise', 'branch-perf', id], queryFn: () => branchesApi.performance(id) });
  const ledgerQuery = useQuery({ queryKey: ['enterprise', 'branch-ledger', id], queryFn: () => branchesApi.ledger(id, { limit: 15 }) });

  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['enterprise', 'branch', id] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'branch-staff', id] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'branch-riders', id] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'branch-cod', id] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'branch-perf', id] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'branch-ledger', id] }),
  ]);
  const run = async (fn: () => Promise<any>, msg: string) => { try { await fn(); toast.success(msg); await refresh(); } catch (e) { toast.error(errMsg(e)); } };

  const assignStaff = async () => {
    if (!staffForm.userId.trim()) return toast.error('User ID is required');
    await run(() => branchesApi.assignStaff(id, staffForm), 'Staff assigned');
    setStaffForm({ userId: '', designation: 'Staff', role: '' });
  };
  const saveCapacity = async () => {
    await run(() => hubExtApiUpdateBranchCapacity(branch, capacity), 'Capacity updated');
  };
  const saveHours = async () => {
    const workingHours = DAYS.map((day) => ({ day, ...hours[day] }));
    await run(() => branchesApi.updateWorkingHours(id, workingHours), 'Working hours updated');
  };

  const cod = codQuery.data || {};
  const perf = perfQuery.data || {};
  return (
    <Modal open onClose={onClose} title={detailQuery.data?.name || branch.name} description={`${branch.code} · ${branch.status}`} size="xl">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Kpi label="Parcels" value={perf.parcels?.total ?? 0} />
          <Kpi label="Delivered" value={perf.parcels?.delivered ?? 0} />
          <Kpi label="Staff" value={perf.staff ?? 0} />
          <Kpi label="COD approved" value={money(cod.totals?.approved ?? perf.cod?.approvedAmount ?? 0)} />
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <h3 className="mb-2 text-sm font-semibold">Staff ({staffQuery.data?.total ?? 0})</h3>
            <div className="max-h-44 space-y-1.5 overflow-y-auto text-sm">
              {(staffQuery.data?.staff || []).map((s: any) => (
                <div key={s.id} className="flex items-center justify-between gap-2 rounded-lg border border-border/60 px-2.5 py-1.5">
                  <div><p className="text-xs font-medium">{s.user?.fullName || s.userId}</p><p className="text-[11px] text-muted-foreground">{s.designation || s.role || ''}</p></div>
                  <Button size="xs" variant="ghost" onClick={() => run(() => branchesApi.removeStaff(id, s.userId), 'Staff removed')}>Remove</Button>
                </div>
              ))}
              {!staffQuery.data?.staff?.length && <p className="text-muted-foreground">No staff assigned.</p>}
            </div>
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <div className="min-w-[180px] flex-1"><Input label="User ID" value={staffForm.userId} onChange={(e) => setStaffForm({ ...staffForm, userId: e.target.value })} placeholder="User UUID" /></div>
              <div className="w-32"><Input label="Designation" value={staffForm.designation} onChange={(e) => setStaffForm({ ...staffForm, designation: e.target.value })} /></div>
              <Button size="sm" onClick={assignStaff}>Assign</Button>
            </div>
          </Card>

          <Card>
            <h3 className="mb-2 text-sm font-semibold">Riders ({ridersQuery.data?.total ?? 0})</h3>
            <div className="max-h-44 space-y-1.5 overflow-y-auto text-sm">
              {(ridersQuery.data?.riders || []).map((r: any) => (
                <div key={r.id} className="flex items-center justify-between rounded-lg border border-border/60 px-2.5 py-1.5">
                  <span>{r.user?.fullName || r.id}</span><span className="text-xs text-muted-foreground">{r.user?.phone || ''}</span>
                </div>
              ))}
              {!ridersQuery.data?.riders?.length && <p className="text-muted-foreground">No riders attached.</p>}
            </div>
            <div className="mt-3 rounded-lg bg-muted/50 p-2.5 text-xs text-muted-foreground">
              COD — submitted {money(cod.totals?.submitted)} · verified {money(cod.totals?.verified)} · approved {money(cod.totals?.approved)} · pending handovers {cod.pendingHandovers ?? 0}
            </div>
          </Card>

          <Card>
            <h3 className="mb-2 text-sm font-semibold">Working hours</h3>
            <div className="space-y-1.5">
              {DAYS.map((d) => {
                const day = hours[d] ?? { open: '09:00', close: '18:00', closed: d === 'FRI' };
                return (
                  <div key={d} className="flex items-center gap-2 text-xs">
                    <span className="w-10 font-medium">{d}</span>
                    <label className="flex items-center gap-1"><input type="checkbox" checked={day.closed} onChange={(e) => setHours({ ...hours, [d]: { ...day, closed: e.target.checked } })} /> Closed</label>
                    <input type="time" disabled={day.closed} className="rounded border border-input bg-background px-2 py-1" value={day.open} onChange={(e) => setHours({ ...hours, [d]: { ...day, open: e.target.value } })} />
                    <span>–</span>
                    <input type="time" disabled={day.closed} className="rounded border border-input bg-background px-2 py-1" value={day.close} onChange={(e) => setHours({ ...hours, [d]: { ...day, close: e.target.value } })} />
                  </div>
                );
              })}
            </div>
            <div className="mt-3 flex items-center justify-between">
              <div className="w-32"><Input label="Capacity" type="number" value={capacity} onChange={(e) => setCapacity(e.target.value)} /></div>
              <div className="flex gap-2"><Button size="sm" variant="outline" onClick={saveCapacity}>Save capacity</Button><Button size="sm" onClick={saveHours}>Save hours</Button></div>
            </div>
          </Card>

          <Card>
            <h3 className="mb-2 text-sm font-semibold">Recent ledger</h3>
            <div className="max-h-60 space-y-1.5 overflow-y-auto text-sm">
              {(ledgerQuery.data?.data || []).map((l: any) => (
                <div key={l.id} className="flex items-center justify-between gap-2 rounded-lg border border-border/60 px-2.5 py-1.5">
                  <div><p className="text-xs font-medium">{l.type?.replace(/_/g, ' ')}</p><p className="text-[11px] text-muted-foreground">{fmtDate(l.createdAt)}</p></div>
                  <span className={l.direction === 'CREDIT' ? 'text-success' : 'text-destructive'}>{l.direction === 'CREDIT' ? '+' : '−'}{money(l.amount)}</span>
                </div>
              ))}
              {!ledgerQuery.data?.data?.length && <p className="text-muted-foreground">No ledger entries.</p>}
            </div>
          </Card>
        </div>
      </div>
    </Modal>
  );
}

async function hubExtApiUpdateBranchCapacity(branch: any, capacity: string) {
  // Branch capacity currently lives on the branch document via PUT /branches/:id.
  return branchesApi.update(branch.id, { capacity: Number(capacity) || 0 });
}

function BranchesTab() {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [selected, setSelected] = useState<any>(null);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<any>({ organizationId: '', franchiseId: '', hubId: '', name: '', code: '', type: 'FRANCHISE_BRANCH', phone: '', email: '', address: '', district: '', division: '', capacity: '' });

  const orgsQuery = useQuery({ queryKey: ['enterprise', 'organizations'], queryFn: () => organizationsApi.list({ limit: 100 }) });
  const franchisesQuery = useQuery({ queryKey: ['enterprise', 'franchises'], queryFn: () => franchisesApi.list({ limit: 100 }) });
  const hubsQuery = useQuery({ queryKey: ['enterprise', 'hubs-options'], queryFn: () => hubsApi.list({ limit: 100 }) });
  const listQuery = useQuery({ queryKey: ['enterprise', 'branches', search], queryFn: () => branchesApi.list({ limit: 100, search: search || undefined }) });
  const orgOptions = useOptions(orgsQuery.data?.data, (o: any) => `${o.name} (${o.code})`);
  const franchiseOptions = useOptions(franchisesQuery.data?.data, (f: any) => `${f.name} (${f.code})`);
  const hubOptions = useOptions(hubsQuery.data?.data, (h: any) => `${h.name} (${h.code})`);
  const rows = listQuery.data?.data || [];

  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['enterprise', 'branches'] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'franchises'] }),
  ]);
  const run = async (fn: () => Promise<any>, msg: string) => { try { await fn(); toast.success(msg); await refresh(); } catch (e) { toast.error(errMsg(e)); } };

  const openCreate = () => {
    setEditing(null);
    setForm({ organizationId: orgOptions[0]?.value || '', franchiseId: '', hubId: '', name: '', code: '', type: 'FRANCHISE_BRANCH', phone: '', email: '', address: '', district: '', division: '', capacity: '' });
    setShowForm(true);
  };
  const openEdit = (row: any) => {
    setEditing(row);
    setForm({
      organizationId: row.organizationId || '', franchiseId: row.franchiseId || '', hubId: row.hubId || '',
      name: row.name || '', code: row.code || '', type: row.type || 'FRANCHISE_BRANCH', phone: row.phone || '',
      email: row.email || '', address: row.address || '', district: row.district || '', division: row.division || '',
      capacity: row.capacity != null ? String(row.capacity) : '',
    });
    setShowForm(true);
  };
  const save = async () => {
    if (!form.name || !form.code) return toast.error('Name and code are required');
    if (!editing && !form.organizationId) return toast.error('Select an organization');
    try {
      const payload: any = { ...form, capacity: form.capacity !== '' ? Number(form.capacity) : undefined };
      if (!payload.franchiseId) delete payload.franchiseId;
      if (!payload.hubId) delete payload.hubId;
      if (editing) await branchesApi.update(editing.id, payload);
      else await branchesApi.create(payload);
      toast.success(editing ? 'Branch updated' : 'Branch created');
      setShowForm(false);
      await refresh();
    } catch (e) { toast.error(errMsg(e)); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Input aria-label="Search branches" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search branch name, code or district" className="max-w-sm" />
        <Button onClick={openCreate}>New Branch</Button>
      </div>
      <Card padding={false} className="p-2 sm:p-4">
        <SimpleTable
          rows={rows}
          isLoading={listQuery.isLoading}
          onRowClick={(r) => setSelected(r)}
          columns={[
            { key: 'name', label: 'Branch', render: (r) => <div><p className="font-medium">{r.name}</p><p className="text-xs text-muted-foreground">{r.code}</p></div> },
            { key: 'type', label: 'Type', render: (r) => r.type?.replace(/_/g, ' ') },
            { key: 'district', label: 'Location', render: (r) => [r.district, r.division].filter(Boolean).join(', ') || '—' },
            { key: 'phone', label: 'Phone', render: (r) => r.phone || '—' },
            { key: 'status', label: 'Status', render: (r) => <StatusPill status={r.status} /> },
          ]}
          actions={(r) => (
            <>
              <Button size="xs" variant="outline" onClick={() => setSelected(r)}>Manage</Button>
              {r.status === 'ACTIVE' && <Button size="xs" variant="outline" onClick={() => run(() => branchesApi.setStatus(r.id, 'SUSPENDED'), 'Branch suspended')}>Suspend</Button>}
              {r.status === 'SUSPENDED' && <Button size="xs" variant="outline" onClick={() => run(() => branchesApi.setStatus(r.id, 'ACTIVE'), 'Branch activated')}>Activate</Button>}
              <Button size="xs" variant="ghost" onClick={() => openEdit(r)}>Edit</Button>
              {r.status !== 'ARCHIVED' && <Button size="xs" variant="danger" onClick={() => run(() => branchesApi.archive(r.id), 'Branch archived')}>Archive</Button>}
            </>
          )}
        />
      </Card>

      <Modal open={showForm} onClose={() => setShowForm(false)} title={editing ? 'Edit Branch' : 'New Branch'} size="lg" footer={<><Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button><Button onClick={save}>Save</Button></>}>
        <div className="space-y-3">
          <FormRow>
            <IdSelect label="Organization" value={form.organizationId} onChange={(v) => setForm({ ...form, organizationId: v })} options={orgOptions} />
            <IdSelect label="Franchise (optional)" value={form.franchiseId} onChange={(v) => setForm({ ...form, franchiseId: v })} options={franchiseOptions} placeholder="No franchise" />
          </FormRow>
          <FormRow>
            <IdSelect label="Linked hub (optional)" value={form.hubId} onChange={(v) => setForm({ ...form, hubId: v })} options={hubOptions} placeholder="No hub" />
            <Select label="Branch type" value={form.type} options={BRANCH_TYPES.map((t) => ({ value: t, label: t.replace(/_/g, ' ') }))} onChange={(e) => setForm({ ...form, type: e.target.value })} />
          </FormRow>
          <FormRow>
            <Input label="Branch name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Input label="Branch code" value={form.code} disabled={Boolean(editing)} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
          </FormRow>
          <FormRow cols={3}>
            <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <Input label="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <Input label="Parcel capacity" type="number" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
          </FormRow>
          <AddressField value={form.address} onChange={(v) => setForm({ ...form, address: v })} district={form.district} onDistrictChange={(v) => setForm({ ...form, district: v })} division={form.division} onDivisionChange={(v) => setForm({ ...form, division: v })} />
        </div>
      </Modal>

      {selected && <BranchDetail branch={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Transfers
// ---------------------------------------------------------------------------
function TransfersTab() {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [manifestId, setManifestId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [form, setForm] = useState<any>({ fromType: 'BRANCH', fromId: '', toType: 'BRANCH', toId: '', parcelIds: '', notes: '', driverName: '', vehicleId: '' });

  const branchesQuery = useQuery({ queryKey: ['enterprise', 'branches'], queryFn: () => branchesApi.list({ limit: 100 }) });
  const hubsQuery = useQuery({ queryKey: ['enterprise', 'hubs-options'], queryFn: () => hubsApi.list({ limit: 100 }) });
  const listQuery = useQuery({ queryKey: ['enterprise', 'transfers', statusFilter], queryFn: () => transfersApi.list({ limit: 100, status: statusFilter || undefined }) });
  const manifestQuery = useQuery({ queryKey: ['enterprise', 'transfer-manifest', manifestId], queryFn: () => transfersApi.manifest(manifestId!), enabled: Boolean(manifestId) });
  const timelineQuery = useQuery({ queryKey: ['enterprise', 'transfer-timeline', manifestId], queryFn: () => transfersApi.timeline(manifestId!), enabled: Boolean(manifestId) });

  const branchOptions = useOptions(branchesQuery.data?.data, (b: any) => `${b.name} (${b.code})`);
  const hubOptions = useOptions(hubsQuery.data?.data, (h: any) => `${h.name} (${h.code})`);
  const rows = listQuery.data?.data || [];
  const refresh = () => qc.invalidateQueries({ queryKey: ['enterprise', 'transfers'] });
  const run = async (fn: () => Promise<any>, msg: string) => { try { await fn(); toast.success(msg); await refresh(); } catch (e) { toast.error(errMsg(e)); } };

  const partyOptions = (type: string) => (type === 'HUB' ? hubOptions : branchOptions);
  const create = async () => {
    if (!form.fromId || !form.toId) return toast.error('Select source and destination');
    if (form.fromType === form.toType && form.fromId === form.toId) return toast.error('Source and destination must differ');
    try {
      const parcelIds = String(form.parcelIds || '').split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
      await transfersApi.create({
        fromType: form.fromType, fromId: form.fromId, toType: form.toType, toId: form.toId,
        parcelIds, notes: form.notes || undefined, driverName: form.driverName || undefined, vehicleId: form.vehicleId || undefined,
      });
      toast.success('Transfer created');
      setShowForm(false);
      setForm({ fromType: 'BRANCH', fromId: '', toType: 'BRANCH', toId: '', parcelIds: '', notes: '', driverName: '', vehicleId: '' });
      await refresh();
    } catch (e) { toast.error(errMsg(e)); }
  };

  const manifest = manifestQuery.data;
  const timeline = timelineQuery.data?.timeline || [];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Select aria-label="Status filter" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} placeholder="All statuses" options={['DRAFT', 'VERIFIED', 'DISPATCHED', 'IN_TRANSIT', 'RECEIVED', 'PARTIALLY_RECEIVED', 'DISCREPANCY', 'CANCELLED'].map((s) => ({ value: s, label: s.replace(/_/g, ' ') }))} />
        </div>
        <Button onClick={() => setShowForm(true)}>New Transfer</Button>
      </div>
      <Card padding={false} className="p-2 sm:p-4">
        <SimpleTable
          rows={rows}
          isLoading={listQuery.isLoading}
          onRowClick={(r) => setManifestId(r.id)}
          columns={[
            { key: 'transferNumber', label: 'Transfer', render: (r) => <div><p className="font-medium">{r.transferNumber}</p><p className="text-xs text-muted-foreground">{r.manifestNumber || ''}</p></div> },
            { key: 'route', label: 'Route', render: (r) => <div className="text-xs"><p>{r.fromType}: {r.fromId?.slice(0, 8)}</p><p className="text-muted-foreground">→ {r.toType}: {r.toId?.slice(0, 8)}</p></div> },
            { key: 'parcels', label: 'Parcels', render: (r) => `${r.receivedCount ?? 0}/${r.parcelCount ?? r.items?.length ?? 0} received` },
            { key: 'driverName', label: 'Driver', render: (r) => r.driverName || '—' },
            { key: 'status', label: 'Status', render: (r) => <StatusPill status={r.status} /> },
            { key: 'createdAt', label: 'Created', render: (r) => fmtDate(r.createdAt) },
          ]}
          actions={(r) => (
            <>
              <Button size="xs" variant="outline" onClick={() => setManifestId(r.id)}>Manifest</Button>
              {r.status === 'DRAFT' && <Button size="xs" onClick={() => run(() => transfersApi.verify(r.id), 'Transfer verified')}>Verify</Button>}
              {r.status === 'VERIFIED' && <Button size="xs" onClick={() => run(() => transfersApi.dispatch(r.id), 'Transfer dispatched')}>Dispatch</Button>}
              {['IN_TRANSIT', 'DISPATCHED'].includes(r.status) && <Button size="xs" variant="success" onClick={() => run(() => transfersApi.receive(r.id), 'Transfer received')}>Receive</Button>}
            </>
          )}
        />
      </Card>

      <Modal open={showForm} onClose={() => setShowForm(false)} title="Create Inter-Branch Transfer" size="lg" footer={<><Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button><Button onClick={create}>Create draft</Button></>}>
        <div className="space-y-3">
          <FormRow>
            <Select label="From type" value={form.fromType} options={[{ value: 'BRANCH', label: 'Branch' }, { value: 'HUB', label: 'Hub' }]} onChange={(e) => setForm({ ...form, fromType: e.target.value, fromId: '' })} />
            <IdSelect label="From" value={form.fromId} onChange={(v) => setForm({ ...form, fromId: v })} options={partyOptions(form.fromType)} />
          </FormRow>
          <FormRow>
            <Select label="To type" value={form.toType} options={[{ value: 'BRANCH', label: 'Branch' }, { value: 'HUB', label: 'Hub' }]} onChange={(e) => setForm({ ...form, toType: e.target.value, toId: '' })} />
            <IdSelect label="To" value={form.toId} onChange={(v) => setForm({ ...form, toId: v })} options={partyOptions(form.toType)} />
          </FormRow>
          <Textarea label="Parcel IDs (comma or newline separated)" value={form.parcelIds} onChange={(e) => setForm({ ...form, parcelIds: e.target.value })} placeholder="parcelId1, parcelId2" />
          <FormRow>
            <Input label="Driver name" value={form.driverName} onChange={(e) => setForm({ ...form, driverName: e.target.value })} />
            <Input label="Vehicle ID (optional)" value={form.vehicleId} onChange={(e) => setForm({ ...form, vehicleId: e.target.value })} />
          </FormRow>
          <Textarea label="Notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </div>
      </Modal>

      <Modal open={Boolean(manifestId)} onClose={() => setManifestId(null)} title={manifest?.transferNumber ? `Manifest · ${manifest.transferNumber}` : 'Transfer Manifest'} size="xl">
        {manifestQuery.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : manifest && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Kpi label="Status" value={<StatusPill status={manifest.status} />} />
              <Kpi label="Parcels" value={manifest.totals?.parcels ?? manifest.items?.length ?? 0} />
              <Kpi label="Total weight" value={`${manifest.totals?.totalWeightKg ?? 0} kg`} />
              <Kpi label="Total COD" value={money(manifest.totals?.totalCod ?? 0)} />
            </div>
            <SimpleTable
              rows={manifest.items || []}
              columns={[
                { key: 'trackingNumber', label: 'Parcel', render: (i) => i.parcel?.trackingNumber || i.trackingNumber || i.parcelId },
                { key: 'recipient', label: 'Recipient', render: (i) => i.parcel?.recipientName || '—' },
                { key: 'weight', label: 'Weight', render: (i) => i.parcel?.weight != null ? `${i.parcel.weight} kg` : '—' },
                { key: 'cod', label: 'COD', render: (i) => money(i.parcel?.codAmount) },
                { key: 'status', label: 'Item status', render: (i) => <StatusPill status={i.status} /> },
              ]}
            />
            <div>
              <p className="mb-2 text-sm font-semibold">Timeline</p>
              <div className="space-y-2">
                {timeline.map((t: any, idx: number) => (
                  <div key={idx} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 px-3 py-2 text-sm">
                    <div><StatusPill status={t.status} /> <span className="ml-2 text-xs text-muted-foreground">{t.note || ''}</span></div>
                    <span className="text-xs text-muted-foreground">{fmtDateTime(t.at)}</span>
                  </div>
                ))}
              </div>
            </div>
            {['IN_TRANSIT', 'DISPATCHED'].includes(manifest.status) && (
              <div className="flex justify-end"><Button onClick={() => run(() => transfersApi.receive(manifest.id || manifestId!), 'Transfer received')}>Receive all</Button></div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

export function NetworkPage({ initialTab = 'organizations' }: { initialTab?: NetworkTab }) {
  const [tab, setTab] = useState<NetworkTab>(initialTab);
  return (
    <div>
      <PageHeader title="Network Management" subtitle="Organizations, franchises, branches and inter-branch transfers" />
      <Tabs selectedKey={tab} onSelectionChange={(k) => setTab(k as NetworkTab)}>
        <TabList>
          <Tab value="organizations">Organizations</Tab>
          <Tab value="franchises">Franchises</Tab>
          <Tab value="branches">Branches</Tab>
          <Tab value="transfers">Transfers</Tab>
        </TabList>
        <TabPanel value="organizations"><OrganizationsTab /></TabPanel>
        <TabPanel value="franchises"><FranchisesTab /></TabPanel>
        <TabPanel value="branches"><BranchesTab /></TabPanel>
        <TabPanel value="transfers"><TransfersTab /></TabPanel>
      </Tabs>
    </div>
  );
}

export function TransfersPage() {
  return <NetworkPage initialTab="transfers" />;
}
