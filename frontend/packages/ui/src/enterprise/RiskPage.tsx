'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fraudApi, slaApi } from '@crosscart/api-client';
import { PageHeader } from '../components/page-header';
import { Tabs, TabList, Tab, TabPanel } from '../primitives/tabs';
import { Card } from '../primitives/card';
import { Button } from '../primitives/button';
import { Input } from '../primitives/input';
import { Select } from '../primitives/select';
import { Modal } from '../primitives/modal';
import { toast } from '../feedback/toast';
import { errMsg, fmtDate, fmtDateTime, FormRow, Kpi, SimpleTable, StatusPill } from './helpers';

const SLA_METRICS = ['DELIVERY_TIME', 'PICKUP_TIME', 'TRANSIT_TIME', 'ATTEMPT_COUNT'];
const FRAUD_TYPES = ['MAX_COD', 'MAX_WEIGHT', 'HIGH_FREQUENCY', 'BLACKLIST_PHONE', 'DUPLICATE_ORDER', 'MISMATCH_ADDRESS', 'CUSTOM'];
const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

function SlaRulesTab() {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<any>({ code: '', name: '', metric: 'DELIVERY_TIME', targetMinutes: '1440', priority: '', fromDistrict: '', toDistrict: '', notes: '' });
  const query = useQuery({ queryKey: ['enterprise', 'sla-rules'], queryFn: () => slaApi.rules({ limit: 100 }) });
  const refresh = () => qc.invalidateQueries({ queryKey: ['enterprise', 'sla-rules'] });
  const openCreate = () => { setEditing(null); setForm({ code: '', name: '', metric: 'DELIVERY_TIME', targetMinutes: '1440', priority: '', fromDistrict: '', toDistrict: '', notes: '' }); setShowForm(true); };
  const openEdit = (r: any) => { setEditing(r); setForm({ code: r.code, name: r.name, metric: r.metric, targetMinutes: String(r.targetMinutes), priority: r.priority || '', fromDistrict: r.fromDistrict || '', toDistrict: r.toDistrict || '', notes: r.notes || '' }); setShowForm(true); };
  const save = async () => {
    if (!form.name || !form.code) return toast.error('Name and code are required');
    try {
      const payload: any = { ...form, targetMinutes: Number(form.targetMinutes) };
      if (!payload.priority) delete payload.priority;
      if (editing) await slaApi.updateRule(editing.id, payload); else await slaApi.createRule(payload);
      toast.success(editing ? 'SLA rule updated' : 'SLA rule created'); setShowForm(false); await refresh();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const remove = async (r: any) => { try { await slaApi.deleteRule(r.id); toast.success('SLA rule deleted'); await refresh(); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><Button onClick={openCreate}>New SLA Rule</Button></div>
      <Card padding={false} className="p-2 sm:p-4">
        <SimpleTable
          rows={query.data?.data || []}
          isLoading={query.isLoading}
          columns={[
            { key: 'name', label: 'Rule', render: (r) => <div><p className="font-medium">{r.name}</p><p className="font-mono text-xs text-muted-foreground">{r.code}</p></div> },
            { key: 'metric', label: 'Metric', render: (r) => r.metric?.replace(/_/g, ' ') },
            { key: 'targetMinutes', label: 'Target', render: (r) => `${r.targetMinutes} min` },
            { key: 'filters', label: 'Filters', render: (r) => [r.priority, r.fromDistrict, r.toDistrict].filter(Boolean).join(' · ') || 'All parcels' },
            { key: 'isActive', label: 'Status', render: (r) => <StatusPill status={r.isActive ? 'ACTIVE' : 'INACTIVE'} /> },
          ]}
          actions={(r) => <><Button size="xs" variant="outline" onClick={() => openEdit(r)}>Edit</Button><Button size="xs" variant="danger" onClick={() => remove(r)}>Delete</Button></>}
        />
      </Card>
      <Modal open={showForm} onClose={() => setShowForm(false)} title={editing ? 'Edit SLA Rule' : 'New SLA Rule'} footer={<><Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button><Button onClick={save}>Save</Button></>}>
        <div className="space-y-3">
          <FormRow>
            <Input label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Input label="Code" value={form.code} disabled={Boolean(editing)} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
          </FormRow>
          <FormRow>
            <Select label="Metric" value={form.metric} options={SLA_METRICS.map((m) => ({ value: m, label: m.replace(/_/g, ' ') }))} onChange={(e) => setForm({ ...form, metric: e.target.value })} />
            <Input label="Target minutes" type="number" value={form.targetMinutes} onChange={(e) => setForm({ ...form, targetMinutes: e.target.value })} />
          </FormRow>
          <FormRow cols={3}>
            <Input label="Priority (optional)" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value.toUpperCase() })} placeholder="EXPRESS" />
            <Input label="From district (optional)" value={form.fromDistrict} onChange={(e) => setForm({ ...form, fromDistrict: e.target.value })} />
            <Input label="To district (optional)" value={form.toDistrict} onChange={(e) => setForm({ ...form, toDistrict: e.target.value })} />
          </FormRow>
          <Input label="Notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </div>
      </Modal>
    </div>
  );
}

function SlaViolationsTab() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('');
  const violationsQuery = useQuery({ queryKey: ['enterprise', 'sla-violations', status], queryFn: () => slaApi.violations({ limit: 100, status: status || undefined }) });
  const reportsQuery = useQuery({ queryKey: ['enterprise', 'sla-reports'], queryFn: () => slaApi.reports() });
  const refresh = async () => { await qc.invalidateQueries({ queryKey: ['enterprise', 'sla-violations'] }); await qc.invalidateQueries({ queryKey: ['enterprise', 'sla-reports'] }); };
  const update = async (id: string, next: string) => { try { await slaApi.updateViolation(id, { status: next }); toast.success('Violation updated'); await refresh(); } catch (e) { toast.error(errMsg(e)); } };
  const reports = reportsQuery.data?.rules || [];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi label="Active rules" value={reportsQuery.data?.totals?.rules ?? 0} />
        <Kpi label="Total violations" value={reportsQuery.data?.totals?.violations ?? 0} />
        <Kpi label="Open violations" value={reportsQuery.data?.totals?.openViolations ?? 0} />
        <Kpi label="Generated" value={fmtDateTime(reportsQuery.data?.generatedAt)} />
      </div>
      <Card>
        <h3 className="mb-2 text-sm font-semibold">Compliance by rule</h3>
        <SimpleTable
          rows={reports}
          isLoading={reportsQuery.isLoading}
          emptyTitle="No active SLA rules"
          columns={[
            { key: 'name', label: 'Rule' },
            { key: 'metric', label: 'Metric', render: (r) => r.metric?.replace(/_/g, ' ') },
            { key: 'targetMinutes', label: 'Target', render: (r) => `${r.targetMinutes} min` },
            { key: 'parcelsEvaluated', label: 'Evaluated', render: (r) => r.parcelsEvaluated },
            { key: 'violations', label: 'Violations', render: (r) => r.violations },
            { key: 'openViolations', label: 'Open', render: (r) => r.openViolations },
            { key: 'complianceRate', label: 'Compliance', render: (r) => <span className={r.complianceRate >= 95 ? 'text-success' : r.complianceRate >= 85 ? 'text-warning' : 'text-destructive'}>{r.complianceRate}%</span> },
            { key: 'averageActualMinutes', label: 'Avg minutes', render: (r) => Math.round(r.averageActualMinutes) },
          ]}
        />
      </Card>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <Select label="Violation status" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="All" options={['OPEN', 'ACKNOWLEDGED', 'RESOLVED', 'WAIVED'].map((s) => ({ value: s, label: s }))} />
        <Button variant="outline" onClick={() => violationsQuery.refetch()}>Refresh violations</Button>
      </div>
      <Card padding={false} className="p-2 sm:p-4">
        <SimpleTable
          rows={violationsQuery.data?.data || []}
          isLoading={violationsQuery.isLoading}
          emptyTitle="No SLA violations"
          columns={[
            { key: 'trackingNumber', label: 'Parcel', render: (v) => <div><p className="font-mono text-xs">{v.trackingNumber || v.parcelId}</p><p className="text-[11px] text-muted-foreground">{v.metric?.replace(/_/g, ' ')}</p></div> },
            { key: 'overdueMinutes', label: 'Overdue', render: (v) => `${Math.round(v.overdueMinutes)} min` },
            { key: 'actualMinutes', label: 'Actual / target', render: (v) => `${Math.round(v.actualMinutes)} / ${v.targetMinutes} min` },
            { key: 'status', label: 'Status', render: (v) => <StatusPill status={v.status} /> },
            { key: 'detectedAt', label: 'Detected', render: (v) => fmtDate(v.detectedAt) },
          ]}
          actions={(v) => (
            <>
              {v.status === 'OPEN' && <Button size="xs" variant="outline" onClick={() => update(v.id, 'ACKNOWLEDGED')}>Acknowledge</Button>}
              {['OPEN', 'ACKNOWLEDGED'].includes(v.status) && <Button size="xs" onClick={() => update(v.id, 'RESOLVED')}>Resolve</Button>}
              {!['RESOLVED', 'WAIVED'].includes(v.status) && <Button size="xs" variant="ghost" onClick={() => update(v.id, 'WAIVED')}>Waive</Button>}
            </>
          )}
        />
      </Card>
    </div>
  );
}

function FraudRulesTab() {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<any>({ code: '', name: '', type: 'MAX_COD', threshold: '', windowMinutes: '', severity: 'MEDIUM', phones: '', notes: '' });
  const query = useQuery({ queryKey: ['enterprise', 'fraud-rules'], queryFn: () => fraudApi.rules({ limit: 100 }) });
  const refresh = () => qc.invalidateQueries({ queryKey: ['enterprise', 'fraud-rules'] });
  const openCreate = () => { setEditing(null); setForm({ code: '', name: '', type: 'MAX_COD', threshold: '', windowMinutes: '', severity: 'MEDIUM', phones: '', notes: '' }); setShowForm(true); };
  const openEdit = (r: any) => { setEditing(r); setForm({ code: r.code, name: r.name, type: r.type, threshold: r.threshold != null ? String(r.threshold) : '', windowMinutes: r.windowMinutes != null ? String(r.windowMinutes) : '', severity: r.severity || 'MEDIUM', phones: (r.conditions?.phones || []).join(', '), notes: r.notes || '' }); setShowForm(true); };
  const save = async () => {
    if (!form.name || !form.code) return toast.error('Name and code are required');
    try {
      const conditions: Record<string, any> = {};
      if (form.type === 'BLACKLIST_PHONE') conditions.phones = String(form.phones).split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
      const payload: any = { code: form.code, name: form.name, type: form.type, severity: form.severity, notes: form.notes || undefined, conditions, ...(form.threshold !== '' ? { threshold: Number(form.threshold) } : {}), ...(form.windowMinutes !== '' ? { windowMinutes: Number(form.windowMinutes) } : {}) };
      if (editing) await fraudApi.updateRule(editing.id, payload); else await fraudApi.createRule(payload);
      toast.success(editing ? 'Fraud rule updated' : 'Fraud rule created'); setShowForm(false); await refresh();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const remove = async (r: any) => { try { await fraudApi.deleteRule(r.id); toast.success('Fraud rule deleted'); await refresh(); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><Button onClick={openCreate}>New Fraud Rule</Button></div>
      <Card padding={false} className="p-2 sm:p-4">
        <SimpleTable
          rows={query.data?.data || []}
          isLoading={query.isLoading}
          columns={[
            { key: 'name', label: 'Rule', render: (r) => <div><p className="font-medium">{r.name}</p><p className="font-mono text-xs text-muted-foreground">{r.code}</p></div> },
            { key: 'type', label: 'Type', render: (r) => r.type?.replace(/_/g, ' ') },
            { key: 'threshold', label: 'Threshold', render: (r) => r.threshold != null ? r.threshold : '—' },
            { key: 'severity', label: 'Severity', render: (r) => <StatusPill status={r.severity} /> },
            { key: 'isActive', label: 'Status', render: (r) => <StatusPill status={r.isActive ? 'ACTIVE' : 'INACTIVE'} /> },
          ]}
          actions={(r) => <><Button size="xs" variant="outline" onClick={() => openEdit(r)}>Edit</Button><Button size="xs" variant="danger" onClick={() => remove(r)}>Delete</Button></>}
        />
      </Card>
      <Modal open={showForm} onClose={() => setShowForm(false)} title={editing ? 'Edit Fraud Rule' : 'New Fraud Rule'} footer={<><Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button><Button onClick={save}>Save</Button></>}>
        <div className="space-y-3">
          <FormRow>
            <Input label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Input label="Code" value={form.code} disabled={Boolean(editing)} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
          </FormRow>
          <FormRow>
            <Select label="Type" value={form.type} options={FRAUD_TYPES.map((t) => ({ value: t, label: t.replace(/_/g, ' ') }))} onChange={(e) => setForm({ ...form, type: e.target.value })} />
            <Select label="Severity" value={form.severity} options={SEVERITIES.map((s) => ({ value: s, label: s }))} onChange={(e) => setForm({ ...form, severity: e.target.value })} />
          </FormRow>
          <FormRow>
            <Input label="Threshold" type="number" value={form.threshold} onChange={(e) => setForm({ ...form, threshold: e.target.value })} />
            <Input label="Window minutes (frequency rule)" type="number" value={form.windowMinutes} onChange={(e) => setForm({ ...form, windowMinutes: e.target.value })} />
          </FormRow>
          {form.type === 'BLACKLIST_PHONE' && <Input label="Blacklisted phones (comma separated)" value={form.phones} onChange={(e) => setForm({ ...form, phones: e.target.value })} />}
          <Input label="Notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </div>
      </Modal>
    </div>
  );
}

function FraudAlertsTab() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('');
  const [investigating, setInvestigating] = useState<any>(null);
  const [investigation, setInvestigation] = useState({ status: 'INVESTIGATING', note: '' });
  const [checkForm, setCheckForm] = useState({ merchantId: '', codAmount: '', weight: '', phone: '', orderId: '', orderCount: '' });
  const [checkResult, setCheckResult] = useState<any>(null);

  const alertsQuery = useQuery({ queryKey: ['enterprise', 'fraud-alerts', status], queryFn: () => fraudApi.alerts({ limit: 100, status: status || undefined }) });
  const refresh = async () => { await qc.invalidateQueries({ queryKey: ['enterprise', 'fraud-alerts'] }); };
  const submitInvestigation = async () => {
    try {
      await fraudApi.investigate(investigating.id, { status: investigation.status, note: investigation.note || undefined });
      toast.success('Fraud alert updated'); setInvestigating(null); await refresh();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const runCheck = async () => {
    try {
      const result = await fraudApi.check({
        merchantId: checkForm.merchantId || undefined,
        codAmount: checkForm.codAmount ? Number(checkForm.codAmount) : undefined,
        weight: checkForm.weight ? Number(checkForm.weight) : undefined,
        phone: checkForm.phone || undefined,
        orderId: checkForm.orderId || undefined,
        orderCount: checkForm.orderCount ? Number(checkForm.orderCount) : undefined,
      });
      setCheckResult(result);
      toast[result.triggeredCount ? 'warning' : 'success'](result.triggeredCount ? `${result.triggeredCount} rule(s) triggered` : 'No fraud rule triggered');
      await refresh();
    } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className="space-y-4">
      <Card>
        <h3 className="mb-2 text-sm font-semibold">Run fraud check</h3>
        <FormRow cols={3}>
          <Input label="Merchant ID" value={checkForm.merchantId} onChange={(e) => setCheckForm({ ...checkForm, merchantId: e.target.value })} />
          <Input label="COD amount" type="number" value={checkForm.codAmount} onChange={(e) => setCheckForm({ ...checkForm, codAmount: e.target.value })} />
          <Input label="Weight (kg)" type="number" value={checkForm.weight} onChange={(e) => setCheckForm({ ...checkForm, weight: e.target.value })} />
          <Input label="Phone" value={checkForm.phone} onChange={(e) => setCheckForm({ ...checkForm, phone: e.target.value })} />
          <Input label="Order ID (duplicate check)" value={checkForm.orderId} onChange={(e) => setCheckForm({ ...checkForm, orderId: e.target.value })} />
          <Input label="Order count (frequency override)" type="number" value={checkForm.orderCount} onChange={(e) => setCheckForm({ ...checkForm, orderCount: e.target.value })} />
        </FormRow>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">{checkResult ? `${checkResult.checked} rule(s) checked · ${checkResult.triggeredCount} alert(s) created` : 'Evaluates against active fraud rules.'}</p>
          <Button onClick={runCheck}>Run check</Button>
        </div>
      </Card>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <Select label="Alert status" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="All" options={['OPEN', 'INVESTIGATING', 'CONFIRMED', 'DISMISSED'].map((s) => ({ value: s, label: s }))} />
        <Button variant="outline" onClick={() => alertsQuery.refetch()}>Refresh alerts</Button>
      </div>
      <Card padding={false} className="p-2 sm:p-4">
        <SimpleTable
          rows={alertsQuery.data?.data || []}
          isLoading={alertsQuery.isLoading}
          emptyTitle="No fraud alerts"
          columns={[
            { key: 'alertNumber', label: 'Alert', render: (a) => <div><p className="font-mono text-xs">{a.alertNumber}</p><p className="text-[11px] text-muted-foreground">{fmtDateTime(a.detectedAt)}</p></div> },
            { key: 'title', label: 'Rule / title', render: (a) => <div><p className="font-medium">{a.title}</p><p className="text-xs text-muted-foreground">{a.description || ''}</p></div> },
            { key: 'severity', label: 'Severity', render: (a) => <StatusPill status={a.severity} /> },
            { key: 'status', label: 'Status', render: (a) => <StatusPill status={a.status} /> },
            { key: 'investigation', label: 'Resolution', render: (a) => a.resolution ? <span className="text-xs">{a.resolution}{a.resolutionNote ? ` · ${a.resolutionNote}` : ''}</span> : '—' },
          ]}
          actions={(a) => (
            <>
              {['OPEN', 'INVESTIGATING'].includes(a.status) && <Button size="xs" onClick={() => { setInvestigating(a); setInvestigation({ status: 'INVESTIGATING', note: '' }); }}>Investigate</Button>}
              {!['CONFIRMED', 'DISMISSED'].includes(a.status) && <Button size="xs" variant="outline" onClick={() => { setInvestigating(a); setInvestigation({ status: 'DISMISSED', note: 'False positive' }); }}>Dismiss</Button>}
            </>
          )}
        />
      </Card>
      <Modal open={Boolean(investigating)} onClose={() => setInvestigating(null)} title={`Investigate ${investigating?.alertNumber || ''}`} footer={<><Button variant="outline" onClick={() => setInvestigating(null)}>Cancel</Button><Button onClick={submitInvestigation}>Save</Button></>}>
        <div className="space-y-3">
          <Select label="Status" value={investigation.status} options={['INVESTIGATING', 'CONFIRMED', 'DISMISSED'].map((s) => ({ value: s, label: s }))} onChange={(e) => setInvestigation({ ...investigation, status: e.target.value })} />
          <Input label="Resolution / note" value={investigation.note} onChange={(e) => setInvestigation({ ...investigation, note: e.target.value })} />
        </div>
      </Modal>
    </div>
  );
}

export function RiskPage({ initialTab = 'sla-rules' }: { initialTab?: 'sla-rules' | 'sla-violations' | 'fraud-rules' | 'fraud-alerts' }) {
  const [tab, setTab] = useState(initialTab);
  return (
    <div>
      <PageHeader title="SLA & Fraud Risk" subtitle="Delivery SLA monitoring, violations and suspicious booking detection" />
      <Tabs selectedKey={tab} onSelectionChange={(k) => setTab(k as typeof tab)}>
        <TabList>
          <Tab value="sla-rules">SLA Rules</Tab>
          <Tab value="sla-violations">SLA Violations & Reports</Tab>
          <Tab value="fraud-rules">Fraud Rules</Tab>
          <Tab value="fraud-alerts">Fraud Alerts</Tab>
        </TabList>
        <TabPanel value="sla-rules"><SlaRulesTab /></TabPanel>
        <TabPanel value="sla-violations"><SlaViolationsTab /></TabPanel>
        <TabPanel value="fraud-rules"><FraudRulesTab /></TabPanel>
        <TabPanel value="fraud-alerts"><FraudAlertsTab /></TabPanel>
      </Tabs>
    </div>
  );
}
