'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { pricingExtApi } from '@crosscart/api-client';
import { PageHeader } from '../components/page-header';
import { Tabs, TabList, Tab, TabPanel } from '../primitives/tabs';
import { Card } from '../primitives/card';
import { Button } from '../primitives/button';
import { Input } from '../primitives/input';
import { Select } from '../primitives/select';
import { Modal } from '../primitives/modal';
import { toast } from '../feedback/toast';
import { errMsg, fmtDateTime, FormRow, money, SimpleTable, StatusPill } from './helpers';

const ZONE_TYPES = ['DIVISION', 'DISTRICT', 'UPAZILA', 'ZONE', 'CUSTOM'];
const SURCHARGE_TYPES = ['FUEL', 'REMOTE_AREA', 'PEAK_HOUR', 'WEIGHT', 'COD', 'FRAGILE', 'INSURANCE', 'OCCASIONAL', 'OTHER'];

export function PricingExtPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState('zones');
  const [zoneFormOpen, setZoneFormOpen] = useState(false);
  const [zoneEdit, setZoneEdit] = useState<any>(null);
  const [zoneForm, setZoneForm] = useState<any>({ code: '', name: '', type: 'ZONE', baseRate: '', perKgRate: '0', codFeePercent: '0', minCharge: '', priority: '0', coverage: '', notes: '' });
  const [surFormOpen, setSurFormOpen] = useState(false);
  const [surEdit, setSurEdit] = useState<any>(null);
  const [surForm, setSurForm] = useState<any>({ code: '', name: '', type: 'FUEL', amountType: 'FIXED', amount: '', conditions: '', effectiveFrom: '', effectiveTo: '' });

  const zonesQuery = useQuery({ queryKey: ['enterprise', 'pricing-zones'], queryFn: () => pricingExtApi.zones({ limit: 100 }) });
  const surchargesQuery = useQuery({ queryKey: ['enterprise', 'pricing-surcharges'], queryFn: () => pricingExtApi.surcharges({ limit: 100 }) });
  const historyQuery = useQuery({ queryKey: ['enterprise', 'pricing-history'], queryFn: () => pricingExtApi.history({ limit: 100 }) });
  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['enterprise', 'pricing-zones'] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'pricing-surcharges'] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'pricing-history'] }),
  ]);

  const openZoneCreate = () => { setZoneEdit(null); setZoneForm({ code: '', name: '', type: 'ZONE', baseRate: '', perKgRate: '0', codFeePercent: '0', minCharge: '', priority: '0', coverage: '', notes: '' }); setZoneFormOpen(true); };
  const openZoneEdit = (z: any) => { setZoneEdit(z); setZoneForm({ code: z.code || '', name: z.name || '', type: z.type || 'ZONE', baseRate: String(z.baseRate ?? ''), perKgRate: String(z.perKgRate ?? 0), codFeePercent: String(z.codFeePercent ?? 0), minCharge: z.minCharge != null ? String(z.minCharge) : '', priority: String(z.priority ?? 0), coverage: z.coverage ? JSON.stringify(z.coverage) : '', notes: '' }); setZoneFormOpen(true); };
  const saveZone = async () => {
    if (!zoneForm.name || !zoneForm.code) return toast.error('Code and name are required');
    if (zoneForm.baseRate === '') return toast.error('Base rate is required');
    try {
      let coverage: any;
      if (zoneForm.coverage) { try { coverage = JSON.parse(zoneForm.coverage); } catch { return toast.error('Coverage must be valid JSON'); } }
      const payload: any = {
        code: zoneForm.code, name: zoneForm.name, type: zoneForm.type, baseRate: Number(zoneForm.baseRate),
        perKgRate: Number(zoneForm.perKgRate) || 0, codFeePercent: Number(zoneForm.codFeePercent) || 0,
        priority: Number(zoneForm.priority) || 0, ...(zoneForm.minCharge !== '' ? { minCharge: Number(zoneForm.minCharge) } : {}),
        ...(coverage !== undefined ? { coverage } : {}),
      };
      if (zoneEdit) await pricingExtApi.updateZone(zoneEdit.id, payload); else await pricingExtApi.createZone(payload);
      toast.success(zoneEdit ? 'Zone updated' : 'Zone created'); setZoneFormOpen(false); await refresh();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const zoneStatus = async (z: any, isActive: boolean) => { try { await pricingExtApi.setZoneStatus(z.id, isActive); toast.success('Zone updated'); await refresh(); } catch (e) { toast.error(errMsg(e)); } };

  const openSurCreate = () => { setSurEdit(null); setSurForm({ code: '', name: '', type: 'FUEL', amountType: 'FIXED', amount: '', conditions: '', effectiveFrom: '', effectiveTo: '' }); setSurFormOpen(true); };
  const openSurEdit = (s: any) => { setSurEdit(s); setSurForm({ code: s.code || '', name: s.name || '', type: s.type || 'OTHER', amountType: s.amountType || 'FIXED', amount: String(s.amount ?? ''), conditions: s.conditions ? JSON.stringify(s.conditions) : '', effectiveFrom: s.effectiveFrom ? String(s.effectiveFrom).slice(0, 10) : '', effectiveTo: s.effectiveTo ? String(s.effectiveTo).slice(0, 10) : '' }); setSurFormOpen(true); };
  const saveSurcharge = async () => {
    if (!surForm.name || !surForm.code) return toast.error('Code and name are required');
    if (surForm.amount === '') return toast.error('Amount is required');
    try {
      let conditions: any;
      if (surForm.conditions) { try { conditions = JSON.parse(surForm.conditions); } catch { return toast.error('Conditions must be valid JSON'); } }
      const payload: any = {
        code: surForm.code, name: surForm.name, type: surForm.type, amountType: surForm.amountType, amount: Number(surForm.amount),
        ...(conditions !== undefined ? { conditions } : {}),
        ...(surForm.effectiveFrom ? { effectiveFrom: new Date(surForm.effectiveFrom).toISOString() } : {}),
        ...(surForm.effectiveTo ? { effectiveTo: new Date(surForm.effectiveTo).toISOString() } : {}),
      };
      if (surEdit) await pricingExtApi.updateSurcharge(surEdit.id, payload); else await pricingExtApi.createSurcharge(payload);
      toast.success(surEdit ? 'Surcharge updated' : 'Surcharge created'); setSurFormOpen(false); await refresh();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const surStatus = async (s: any, isActive: boolean) => { try { await pricingExtApi.setSurchargeStatus(s.id, isActive); toast.success('Surcharge updated'); await refresh(); } catch (e) { toast.error(errMsg(e)); } };

  return (
    <div>
      <PageHeader title="Zones & Surcharges" subtitle="Zone-based pricing, conditional surcharges and full charge change history" />
      <Tabs selectedKey={tab} onSelectionChange={setTab}>
        <TabList>
          <Tab value="zones">Pricing Zones</Tab>
          <Tab value="surcharges">Surcharges</Tab>
          <Tab value="history">History</Tab>
        </TabList>
        <TabPanel value="zones">
          <div className="space-y-4">
            <div className="flex justify-end"><Button onClick={openZoneCreate}>New Pricing Zone</Button></div>
            <Card padding={false} className="p-2 sm:p-4">
              <SimpleTable
                rows={zonesQuery.data?.data || []}
                isLoading={zonesQuery.isLoading}
                emptyTitle="No pricing zones"
                columns={[
                  { key: 'code', label: 'Zone', render: (z) => <div><p className="font-medium">{z.name}</p><p className="font-mono text-xs text-muted-foreground">{z.code} · {z.type}</p></div> },
                  { key: 'baseRate', label: 'Base rate', render: (z) => money(z.baseRate) },
                  { key: 'perKgRate', label: 'Per kg', render: (z) => money(z.perKgRate) },
                  { key: 'codFeePercent', label: 'COD fee', render: (z) => `${z.codFeePercent || 0}%` },
                  { key: 'minCharge', label: 'Min charge', render: (z) => z.minCharge != null ? money(z.minCharge) : '—' },
                  { key: 'priority', label: 'Priority' },
                  { key: 'isActive', label: 'Status', render: (z) => <StatusPill status={z.isActive ? 'ACTIVE' : 'INACTIVE'} /> },
                ]}
                actions={(z) => (
                  <>
                    <Button size="xs" variant="outline" onClick={() => openZoneEdit(z)}>Edit</Button>
                    <Button size="xs" variant="ghost" onClick={() => zoneStatus(z, !z.isActive)}>{z.isActive ? 'Disable' : 'Enable'}</Button>
                  </>
                )}
              />
            </Card>
          </div>
        </TabPanel>
        <TabPanel value="surcharges">
          <div className="space-y-4">
            <div className="flex justify-end"><Button onClick={openSurCreate}>New Surcharge</Button></div>
            <Card padding={false} className="p-2 sm:p-4">
              <SimpleTable
                rows={surchargesQuery.data?.data || []}
                isLoading={surchargesQuery.isLoading}
                emptyTitle="No surcharges"
                columns={[
                  { key: 'code', label: 'Surcharge', render: (s) => <div><p className="font-medium">{s.name}</p><p className="font-mono text-xs text-muted-foreground">{s.code} · {s.type?.replace(/_/g, ' ')}</p></div> },
                  { key: 'amount', label: 'Amount', render: (s) => s.amountType === 'PERCENT' ? `${s.amount}%` : money(s.amount) },
                  { key: 'conditions', label: 'Conditions', render: (s) => s.conditions ? <code className="text-[11px]">{JSON.stringify(s.conditions)}</code> : '—' },
                  { key: 'effective', label: 'Effective', render: (s) => s.effectiveFrom ? `${String(s.effectiveFrom).slice(0, 10)}${s.effectiveTo ? ` → ${String(s.effectiveTo).slice(0, 10)}` : ''}` : 'Always' },
                  { key: 'isActive', label: 'Status', render: (s) => <StatusPill status={s.isActive ? 'ACTIVE' : 'INACTIVE'} /> },
                ]}
                actions={(s) => (
                  <>
                    <Button size="xs" variant="outline" onClick={() => openSurEdit(s)}>Edit</Button>
                    <Button size="xs" variant="ghost" onClick={() => surStatus(s, !s.isActive)}>{s.isActive ? 'Disable' : 'Enable'}</Button>
                  </>
                )}
              />
            </Card>
          </div>
        </TabPanel>
        <TabPanel value="history">
          <Card padding={false} className="p-2 sm:p-4">
            <SimpleTable
              rows={historyQuery.data?.data || []}
              isLoading={historyQuery.isLoading}
              emptyTitle="No pricing changes recorded"
              columns={[
                { key: 'createdAt', label: 'Changed', render: (h) => fmtDateTime(h.createdAt) },
                { key: 'ruleType', label: 'Rule type' },
                { key: 'action', label: 'Action', render: (h) => <StatusPill status={h.action} /> },
                { key: 'ruleId', label: 'Rule ID', render: (h) => <span className="font-mono text-xs">{h.ruleId}</span> },
                { key: 'changedBy', label: 'By', render: (h) => <span className="font-mono text-xs">{h.changedBy || '—'}</span> },
                { key: 'note', label: 'Note', render: (h) => h.note || '—' },
              ]}
            />
          </Card>
        </TabPanel>
      </Tabs>

      <Modal open={zoneFormOpen} onClose={() => setZoneFormOpen(false)} title={zoneEdit ? 'Edit Pricing Zone' : 'New Pricing Zone'} footer={<><Button variant="outline" onClick={() => setZoneFormOpen(false)}>Cancel</Button><Button onClick={saveZone}>Save</Button></>}>
        <div className="space-y-3">
          <FormRow>
            <Input label="Code" value={zoneForm.code} disabled={Boolean(zoneEdit)} onChange={(e) => setZoneForm({ ...zoneForm, code: e.target.value.toUpperCase() })} />
            <Input label="Name" value={zoneForm.name} onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })} />
          </FormRow>
          <FormRow cols={3}>
            <Select label="Type" value={zoneForm.type} options={ZONE_TYPES.map((t) => ({ value: t, label: t.replace(/_/g, ' ') }))} onChange={(e) => setZoneForm({ ...zoneForm, type: e.target.value })} />
            <Input label="Base rate" type="number" value={zoneForm.baseRate} onChange={(e) => setZoneForm({ ...zoneForm, baseRate: e.target.value })} />
            <Input label="Per kg rate" type="number" value={zoneForm.perKgRate} onChange={(e) => setZoneForm({ ...zoneForm, perKgRate: e.target.value })} />
            <Input label="COD fee %" type="number" value={zoneForm.codFeePercent} onChange={(e) => setZoneForm({ ...zoneForm, codFeePercent: e.target.value })} />
            <Input label="Min charge" type="number" value={zoneForm.minCharge} onChange={(e) => setZoneForm({ ...zoneForm, minCharge: e.target.value })} />
            <Input label="Priority" type="number" value={zoneForm.priority} onChange={(e) => setZoneForm({ ...zoneForm, priority: e.target.value })} />
          </FormRow>
          <Input label="Coverage JSON (optional)" value={zoneForm.coverage} onChange={(e) => setZoneForm({ ...zoneForm, coverage: e.target.value })} placeholder='{"districts":["Dhaka"]}' />
        </div>
      </Modal>

      <Modal open={surFormOpen} onClose={() => setSurFormOpen(false)} title={surEdit ? 'Edit Surcharge' : 'New Surcharge'} footer={<><Button variant="outline" onClick={() => setSurFormOpen(false)}>Cancel</Button><Button onClick={saveSurcharge}>Save</Button></>}>
        <div className="space-y-3">
          <FormRow>
            <Input label="Code" value={surForm.code} disabled={Boolean(surEdit)} onChange={(e) => setSurForm({ ...surForm, code: e.target.value.toUpperCase() })} />
            <Input label="Name" value={surForm.name} onChange={(e) => setSurForm({ ...surForm, name: e.target.value })} />
          </FormRow>
          <FormRow>
            <Select label="Type" value={surForm.type} options={SURCHARGE_TYPES.map((t) => ({ value: t, label: t.replace(/_/g, ' ') }))} onChange={(e) => setSurForm({ ...surForm, type: e.target.value })} />
            <Select label="Amount type" value={surForm.amountType} options={[{ value: 'FIXED', label: 'Fixed (BDT)' }, { value: 'PERCENT', label: 'Percent' }]} onChange={(e) => setSurForm({ ...surForm, amountType: e.target.value })} />
          </FormRow>
          <FormRow cols={3}>
            <Input label="Amount" type="number" value={surForm.amount} onChange={(e) => setSurForm({ ...surForm, amount: e.target.value })} />
            <Input label="Effective from" type="date" value={surForm.effectiveFrom} onChange={(e) => setSurForm({ ...surForm, effectiveFrom: e.target.value })} />
            <Input label="Effective to" type="date" value={surForm.effectiveTo} onChange={(e) => setSurForm({ ...surForm, effectiveTo: e.target.value })} />
          </FormRow>
          <Input label="Conditions JSON (optional)" value={surForm.conditions} onChange={(e) => setSurForm({ ...surForm, conditions: e.target.value })} placeholder='{"zones":["CHT"],"minWeight":2}' />
        </div>
      </Modal>
    </div>
  );
}
