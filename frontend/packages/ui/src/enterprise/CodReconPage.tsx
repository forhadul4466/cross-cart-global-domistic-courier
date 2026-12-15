'use client';

import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  branchesApi,
  codExtApi,
  financeApi,
  hubExtApi,
  merchantsApi,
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
import { errMsg, fmtDate, FormRow, IdSelect, Kpi, money, SimpleTable, StatusPill } from './helpers';

const today = () => new Date().toISOString().slice(0, 10);

function HandoversTab() {
  const qc = useQueryClient();
  const [date, setDate] = useState(today());
  const [status, setStatus] = useState('');
  const [showHandover, setShowHandover] = useState(false);
  const [dispute, setDispute] = useState<any>(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [handover, setHandover] = useState({ riderId: '', branchId: '', parcelIds: '', amount: '', method: 'CASH', note: '' });

  const summaryQuery = useQuery({ queryKey: ['enterprise', 'cod-daily', date], queryFn: () => codExtApi.dailySummary({ date }) });
  const depositsQuery = useQuery({ queryKey: ['enterprise', 'cod-deposits', status], queryFn: () => codExtApi.deposits({ limit: 100, status: status || undefined }) });
  const branchesQuery = useQuery({ queryKey: ['enterprise', 'branches'], queryFn: () => branchesApi.list({ limit: 100 }) });
  const branchOptions = (branchesQuery.data?.data || []).map((b: any) => ({ value: String(b.id), label: `${b.name} (${b.code})` }));
  const summary = summaryQuery.data || {};
  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['enterprise', 'cod-daily'] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'cod-deposits'] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'cod-reconciliations'] }),
  ]);
  const run = async (fn: () => Promise<any>, msg: string) => { try { await fn(); toast.success(msg); await refresh(); } catch (e) { toast.error(errMsg(e)); } };

  const submitHandover = async () => {
    if (!handover.riderId.trim()) return toast.error('Rider ID is required');
    if (!handover.parcelIds.trim() && !handover.amount) return toast.error('Provide parcel IDs or allow auto-collection');
    try {
      await codExtApi.handover(handover.riderId.trim(), {
        branchId: handover.branchId || undefined,
        parcelIds: handover.parcelIds.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean),
        ...(handover.amount ? { amount: Number(handover.amount) } : {}),
        method: handover.method,
        note: handover.note || undefined,
      });
      toast.success('Cash handover submitted');
      setShowHandover(false);
      setHandover({ riderId: '', branchId: '', parcelIds: '', amount: '', method: 'CASH', note: '' });
      await refresh();
    } catch (e) { toast.error(errMsg(e)); }
  };

  const submitDispute = async () => {
    if (!disputeReason.trim()) return toast.error('Reason is required');
    await run(() => codExtApi.disputeHandover(dispute.id, disputeReason.trim()), 'Cash mismatch dispute recorded');
    setDispute(null); setDisputeReason('');
  };

  const t = summary.totals || {};
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-2">
          <Input label="Summary date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <Select label="Handover status" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="All statuses" options={['SUBMITTED', 'VERIFIED', 'APPROVED', 'DISPUTED', 'REJECTED'].map((s) => ({ value: s, label: s }))} />
        </div>
        <Button onClick={() => setShowHandover(true)}>Record Rider Handover</Button>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Kpi label="Submitted" value={money(t.submitted)} />
        <Kpi label="Branch verified" value={money(t.verified)} />
        <Kpi label="Finance approved" value={money(t.approved)} />
        <Kpi label="Disputed" value={money(t.disputed)} />
        <Kpi label="Pending handovers" value={t.pendingCount ?? 0} hint={`Delivered COD: ${money(summary.deliveredCod?.totalCod)}`} />
      </div>
      <Card padding={false} className="p-2 sm:p-4">
        <SimpleTable
          rows={depositsQuery.data?.data || []}
          isLoading={depositsQuery.isLoading}
          columns={[
            { key: 'depositNumber', label: 'Deposit / handover', render: (r) => <div><p className="font-mono text-xs">{r.depositNumber || r.id}</p><p className="text-[11px] text-muted-foreground">{fmtDate(r.createdAt)}</p></div> },
            { key: 'riderId', label: 'Rider', render: (r) => <span className="font-mono text-xs">{r.riderId}</span> },
            { key: 'hubId', label: 'Branch / hub', render: (r) => r.hubId || '—' },
            { key: 'amount', label: 'Amount', render: (r) => <span className="font-semibold">{money(r.amount)}</span> },
            { key: 'parcelCount', label: 'Parcels', render: (r) => r.parcelIds?.length || 0 },
            { key: 'status', label: 'Status', render: (r) => <StatusPill status={r.status} /> },
          ]}
          actions={(r) => (
            <>
              {r.status === 'SUBMITTED' && <Button size="xs" onClick={() => run(() => codExtApi.confirmHandover(r.id), 'Handover confirmed by branch')}>Branch Confirm</Button>}
              {['SUBMITTED', 'VERIFIED'].includes(r.status) && <Button size="xs" variant="outline" onClick={() => { setDispute(r); setDisputeReason(''); }}>Dispute</Button>}
            </>
          )}
        />
      </Card>
      <Modal open={showHandover} onClose={() => setShowHandover(false)} title="Record Rider Cash Handover" size="lg" footer={<><Button variant="outline" onClick={() => setShowHandover(false)}>Cancel</Button><Button onClick={submitHandover}>Submit handover</Button></>}>
        <div className="space-y-3">
          <FormRow>
            <Input label="Rider ID" value={handover.riderId} onChange={(e) => setHandover({ ...handover, riderId: e.target.value })} placeholder="Rider profile UUID" />
            <IdSelect label="Receiving branch" value={handover.branchId} onChange={(v) => setHandover({ ...handover, branchId: v })} options={branchOptions} placeholder="Select branch" />
          </FormRow>
          <Textarea label="Parcel IDs (blank = all collected parcels)" value={handover.parcelIds} onChange={(e) => setHandover({ ...handover, parcelIds: e.target.value })} placeholder="parcelId1, parcelId2" />
          <FormRow cols={3}>
            <Input label="Amount override (optional)" type="number" value={handover.amount} onChange={(e) => setHandover({ ...handover, amount: e.target.value })} />
            <Select label="Method" value={handover.method} options={['CASH', 'BKASH', 'NAGAD', 'BANK'].map((m) => ({ value: m, label: m }))} onChange={(e) => setHandover({ ...handover, method: e.target.value })} />
            <Input label="Note" value={handover.note} onChange={(e) => setHandover({ ...handover, note: e.target.value })} />
          </FormRow>
        </div>
      </Modal>
      <Modal open={Boolean(dispute)} onClose={() => setDispute(null)} title="Record Cash Mismatch" footer={<><Button variant="outline" onClick={() => setDispute(null)}>Cancel</Button><Button variant="danger" onClick={submitDispute}>Mark disputed</Button></>}>
        <Textarea label="Reason" value={disputeReason} onChange={(e) => setDisputeReason(e.target.value)} placeholder="Short by 500, torn note, etc." />
      </Modal>
    </div>
  );
}

function BranchReconciliationTab() {
  const qc = useQueryClient();
  const [branchId, setBranchId] = useState('');
  const [date, setDate] = useState(today());
  const [physicalCount, setPhysicalCount] = useState('');
  const [notes, setNotes] = useState('');

  const branchesQuery = useQuery({ queryKey: ['enterprise', 'branches'], queryFn: () => branchesApi.list({ limit: 100 }) });
  const listQuery = useQuery({ queryKey: ['enterprise', 'cod-reconciliations'], queryFn: () => codExtApi.reconciliations({ limit: 50 }) });
  const detailQuery = useQuery({
    queryKey: ['enterprise', 'cod-branch-recon', branchId, date],
    queryFn: () => codExtApi.branchReconciliation(branchId, { date }),
    enabled: Boolean(branchId),
  });
  const branchOptions = (branchesQuery.data?.data || []).map((b: any) => ({ value: String(b.id), label: `${b.name} (${b.code})` }));
  const detail = detailQuery.data;
  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['enterprise', 'cod-reconciliations'] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'cod-branch-recon'] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'cod-daily'] }),
  ]);
  const run = async (fn: () => Promise<any>, msg: string) => { try { await fn(); toast.success(msg); await refresh(); } catch (e) { toast.error(errMsg(e)); } };

  const recordHubCount = async () => {
    if (!branchId) return toast.error('Select a branch first');
    if (physicalCount === '') return toast.error('Enter physical parcel count');
    try {
      await codExtApi.branchReconciliation(branchId);
      const branch = (branchesQuery.data?.data || []).find((b: any) => String(b.id) === branchId);
      if (!branch?.hubId) return toast.error('Selected branch has no linked hub for stock reconciliation');
      await hubExtApi.recordReconciliation(branch.hubId, { date, physicalParcels: Number(physicalCount), notes: notes || undefined });
      toast.success('Hub stock count recorded');
      setPhysicalCount(''); setNotes('');
    } catch (e) { toast.error(errMsg(e)); }
  };

  return (
    <div className="space-y-4">
      <Card>
        <FormRow cols={3}>
          <IdSelect label="Branch" value={branchId} onChange={setBranchId} options={branchOptions} placeholder="Select branch" />
          <Input label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <div className="flex items-end"><Button variant="outline" onClick={() => detailQuery.refetch()}>Refresh</Button></div>
        </FormRow>
      </Card>
      {detail && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <Kpi label="Status" value={<StatusPill status={detail.status} />} />
            <Kpi label="Submitted" value={money(detail.totals?.submitted)} />
            <Kpi label="Branch confirmed" value={money(detail.totals?.verified)} />
            <Kpi label="Finance approved" value={money(detail.totals?.approved)} />
            <Kpi label="Pending / disputed" value={`${detail.totals?.pendingHandovers ?? 0} / ${money(detail.totals?.disputed)}`} />
          </div>
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold">Reconciliation #{String(detail.id || '').slice(0, 8)} · {detail.date || date}</p>
                <p className="text-xs text-muted-foreground">Finance verification is required before merchant COD settlements can be approved.</p>
              </div>
              <div className="flex gap-2">
                {['OPEN', 'DISPUTED'].includes(detail.status) && <Button size="sm" onClick={() => run(() => codExtApi.verifyReconciliation(detail.id), 'Reconciliation verified')}>Verify</Button>}
                {detail.status === 'VERIFIED' && <Button size="sm" variant="success" onClick={() => run(() => codExtApi.closeReconciliation(detail.id), 'Reconciliation closed')}>Close day</Button>}
              </div>
            </div>
            <div className="mt-3">
              <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">Pending handovers</p>
              <SimpleTable
                rows={detail.pendingHandovers || []}
                emptyTitle="No pending handovers"
                columns={[
                  { key: 'depositNumber', label: 'Deposit' },
                  { key: 'riderId', label: 'Rider', render: (r) => <span className="font-mono text-xs">{r.riderId}</span> },
                  { key: 'amount', label: 'Amount', render: (r) => money(r.amount) },
                  { key: 'status', label: 'Status', render: (r) => <StatusPill status={r.status} /> },
                ]}
              />
            </div>
          </Card>
        </>
      )}
      <Card>
        <h3 className="mb-2 text-sm font-semibold">All daily reconciliations</h3>
        <SimpleTable
          rows={listQuery.data?.data || []}
          isLoading={listQuery.isLoading}
          columns={[
            { key: 'date', label: 'Date' },
            { key: 'branchId', label: 'Branch', render: (r) => <span className="font-mono text-xs">{r.branchId || r.hubId || '—'}</span> },
            { key: 'approved', label: 'Approved COD', render: (r) => money(r.totals?.approved) },
            { key: 'status', label: 'Status', render: (r) => <StatusPill status={r.status} /> },
            { key: 'closedAt', label: 'Closed', render: (r) => fmtDate(r.closedAt) },
          ]}
          actions={(r) => (
            <>
              {['OPEN', 'DISPUTED'].includes(r.status) && <Button size="xs" onClick={() => run(() => codExtApi.verifyReconciliation(r.id), 'Reconciliation verified')}>Verify</Button>}
              {r.status === 'VERIFIED' && <Button size="xs" variant="success" onClick={() => run(() => codExtApi.closeReconciliation(r.id), 'Reconciliation closed')}>Close</Button>}
            </>
          )}
        />
      </Card>
      <Card>
        <h3 className="mb-2 text-sm font-semibold">Hub stock count (optional physical count)</h3>
        <FormRow cols={3}>
          <Input label="Physical parcels" type="number" value={physicalCount} onChange={(e) => setPhysicalCount(e.target.value)} />
          <Input label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          <div className="flex items-end"><Button variant="outline" onClick={recordHubCount}>Record hub count</Button></div>
        </FormRow>
      </Card>
    </div>
  );
}

function MerchantSettlementsTab() {
  const qc = useQueryClient();
  const [merchantId, setMerchantId] = useState('');
  const [periodStart, setPeriodStart] = useState(new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10));
  const [periodEnd, setPeriodEnd] = useState(today());
  const [calc, setCalc] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const merchantsQuery = useQuery({ queryKey: ['enterprise', 'merchants'], queryFn: () => merchantsApi.list({ limit: 200 }) });
  const settlementsQuery = useQuery({
    queryKey: ['enterprise', 'merchant-cod-settlements', merchantId],
    queryFn: () => financeApi.listSettlements({ limit: 50, merchantId: merchantId || undefined }),
  });
  const merchantOptions = (merchantsQuery.data?.data || []).map((m: any) => ({ value: String(m.id || m._id), label: `${m.companyName || m.name || m.id} (${m.phone || ''})` }));
  const period = () => ({ periodStart: new Date(periodStart).toISOString(), periodEnd: new Date(`${periodEnd}T23:59:59.999Z`).toISOString() });
  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['enterprise', 'merchant-cod-settlements'] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'cod-reconciliations'] }),
  ]);

  const calculate = async () => {
    if (!merchantId) return toast.error('Select a merchant');
    setBusy(true);
    try { setCalc(await codExtApi.calculateMerchantSettlement({ merchantId, ...period() })); toast.success('Payable calculated'); }
    catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const createSettlement = async () => {
    if (!merchantId) return toast.error('Select a merchant');
    try {
      await codExtApi.createMerchantSettlement({ merchantId, ...period() });
      toast.success('Merchant settlement created');
      setCalc(null);
      await refresh();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const action = async (fn: () => Promise<any>, msg: string) => { try { await fn(); toast.success(msg); await refresh(); } catch (e) { toast.error(errMsg(e)); } };

  return (
    <div className="space-y-4">
      <Card>
        <FormRow cols={3}>
          <IdSelect label="Merchant" value={merchantId} onChange={(v) => { setMerchantId(v); setCalc(null); }} options={merchantOptions} placeholder="Select merchant" />
          <Input label="Period start" type="date" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} />
          <Input label="Period end" type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} />
        </FormRow>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={calculate} isLoading={busy}>Calculate payable</Button>
          <Button variant="outline" onClick={() => merchantId && codExtApi.merchantPayable(merchantId, period()).then(setCalc).catch((e) => toast.error(errMsg(e)))}>Load COD readiness</Button>
          <Button variant="success" onClick={createSettlement}>Create settlement</Button>
        </div>
      </Card>
      {calc && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Kpi label="Gross COD" value={money(calc.grossCod ?? calc.totalCodAmount ?? calc.grossAmount)} />
          <Kpi label="Net payable" value={money(calc.netPayable ?? calc.netAmount)} />
          <Kpi label="COD reconciled" value={<StatusPill status={calc.codReconciled === false || calc.settlementReady === false ? 'PENDING' : 'VERIFIED'} />} />
          <Kpi label="Pending COD parcels" value={calc.pendingCodParcels?.length ?? calc.pendingParcels?.length ?? 0} hint="Handover → branch confirm → finance approve required" />
        </div>
      )}
      <Card>
        <h3 className="mb-2 text-sm font-semibold">Settlements</h3>
        <SimpleTable
          rows={settlementsQuery.data?.data || []}
          isLoading={settlementsQuery.isLoading}
          columns={[
            { key: 'settlementNumber', label: 'Settlement', render: (s) => <div><p className="font-medium">{s.settlementNumber}</p><p className="text-xs text-muted-foreground">{s.merchantId}</p></div> },
            { key: 'period', label: 'Period', render: (s) => `${fmtDate(s.periodStart)} – ${fmtDate(s.periodEnd)}` },
            { key: 'netAmount', label: 'Net payable', render: (s) => money(s.netAmount) },
            { key: 'status', label: 'Status', render: (s) => <StatusPill status={s.status} /> },
          ]}
          actions={(s) => (
            <>
              {s.status === 'PENDING' && <Button size="xs" onClick={() => action(() => codExtApi.approveMerchantSettlement(s.id), 'Settlement approved')}>Approve</Button>}
              {['APPROVED', 'PROCESSING'].includes(s.status) && <Button size="xs" variant="success" onClick={() => action(() => codExtApi.payMerchantSettlement(s.id, { paymentMethod: 'BANK_TRANSFER' }), 'Settlement paid')}>Pay</Button>}
            </>
          )}
        />
      </Card>
    </div>
  );
}

export function CodReconPage() {
  const [tab, setTab] = useState('handovers');
  return (
    <div>
      <PageHeader title="COD Reconciliation" subtitle="Rider handover → branch confirmation → finance verification → merchant settlement" />
      <div className="mb-4 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-xs text-foreground">
        Merchant settlement cannot be approved until every cash-COD parcel has an approved handover and the daily branch reconciliation is verified and closed.
      </div>
      <Tabs selectedKey={tab} onSelectionChange={setTab}>
        <TabList>
          <Tab value="handovers">Handovers & Daily Summary</Tab>
          <Tab value="reconciliation">Branch Reconciliation</Tab>
          <Tab value="settlements">Merchant Settlements</Tab>
        </TabList>
        <TabPanel value="handovers"><HandoversTab /></TabPanel>
        <TabPanel value="reconciliation"><BranchReconciliationTab /></TabPanel>
        <TabPanel value="settlements"><MerchantSettlementsTab /></TabPanel>
      </Tabs>
    </div>
  );
}
