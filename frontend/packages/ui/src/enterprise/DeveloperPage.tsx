'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@crosscart/auth';
import { developerApi, merchantsApi } from '@crosscart/api-client';
import { PageHeader } from '../components/page-header';
import { Tabs, TabList, Tab, TabPanel } from '../primitives/tabs';
import { Card } from '../primitives/card';
import { Button } from '../primitives/button';
import { Input } from '../primitives/input';
import { Textarea } from '../primitives/textarea';
import { Modal } from '../primitives/modal';
import { toast } from '../feedback/toast';
import { errMsg, fmtDate, fmtDateTime, FormRow, IdSelect, SimpleTable, StatusPill } from './helpers';

function useMerchantScope() {
  const user = useAuth((s) => s.user) as any;
  const isMerchant = user?.role === 'MERCHANT' || user?.role === 'MERCHANT_STAFF';
  const [merchantId, setMerchantId] = useState<string>(isMerchant ? String(user?.merchantId || '') : '');
  const merchantsQuery = useQuery({ queryKey: ['enterprise', 'merchants'], queryFn: () => merchantsApi.list({ limit: 200 }), enabled: !isMerchant });
  const options = (merchantsQuery.data?.data || []).map((m: any) => ({ value: String(m.id || m._id), label: `${m.companyName || m.name || m.id} (${m.phone || ''})` }));
  return { merchantId, setMerchantId, isMerchant, options };
}

function ApiKeysTab({ scope }: { scope: ReturnType<typeof useMerchantScope> }) {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ label: '', permissions: '*', expiresAt: '' });
  const [created, setCreated] = useState<any>(null);
  const query = useQuery({ queryKey: ['enterprise', 'dev-keys', scope.merchantId], queryFn: () => developerApi.apiKeys({ limit: 100, merchantId: scope.merchantId || undefined }) });
  const refresh = () => qc.invalidateQueries({ queryKey: ['enterprise', 'dev-keys'] });
  const create = async () => {
    if (!form.label.trim()) return toast.error('Label is required');
    if (!scope.isMerchant && !scope.merchantId) return toast.error('Select a merchant');
    try {
      const res = await developerApi.createApiKey({
        merchantId: scope.merchantId || undefined,
        label: form.label.trim(),
        permissions: form.permissions.split(',').map((p) => p.trim()).filter(Boolean),
        expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : undefined,
      });
      setCreated(res); setShowForm(false); setForm({ label: '', permissions: '*', expiresAt: '' });
      await refresh();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const revoke = async (k: any) => { try { await developerApi.revokeApiKey(k.id); toast.success('API key revoked'); await refresh(); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><Button onClick={() => setShowForm(true)}>Create API Key</Button></div>
      <Card padding={false} className="p-2 sm:p-4">
        <SimpleTable
          rows={query.data?.data || []}
          isLoading={query.isLoading}
          emptyTitle="No API keys"
          columns={[
            { key: 'label', label: 'Label', render: (k) => <div><p className="font-medium">{k.label}</p><p className="font-mono text-[11px] text-muted-foreground">{k.id}</p></div> },
            { key: 'permissions', label: 'Permissions', render: (k) => <div className="flex flex-wrap gap-1">{(k.permissions || []).map((p: string) => <span key={p} className="rounded-full bg-muted px-2 py-0.5 font-mono text-[11px]">{p}</span>)}</div> },
            { key: 'lastUsedAt', label: 'Last used', render: (k) => fmtDateTime(k.lastUsedAt) },
            { key: 'expiresAt', label: 'Expires', render: (k) => fmtDate(k.expiresAt) },
            { key: 'isActive', label: 'Status', render: (k) => <StatusPill status={k.isActive ? 'ACTIVE' : 'REVOKED'} /> },
          ]}
          actions={(k) => k.isActive ? <Button size="xs" variant="danger" onClick={() => revoke(k)}>Revoke</Button> : null}
        />
      </Card>
      <Modal open={showForm} onClose={() => setShowForm(false)} title="Create Merchant API Key" footer={<><Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button><Button onClick={create}>Create key</Button></>}>
        <div className="space-y-3">
          <Input label="Label" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Shopify integration" />
          <Input label="Permissions (comma separated)" value={form.permissions} onChange={(e) => setForm({ ...form, permissions: e.target.value })} placeholder="parcels:read, parcels:create" />
          <Input label="Expires at (optional)" type="date" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} />
        </div>
      </Modal>
      <Modal open={Boolean(created)} onClose={() => setCreated(null)} title="Copy your API key now" description="This key is shown only once and stored hashed on the server." footer={<Button onClick={() => setCreated(null)}>Done</Button>}>
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">API key</p>
          <code className="block break-all rounded-xl bg-muted p-3 font-mono text-xs">{created?.key}</code>
          <Button size="sm" variant="outline" onClick={() => { navigator.clipboard?.writeText(created?.key); toast.success('Copied'); }}>Copy key</Button>
        </div>
      </Modal>
    </div>
  );
}

function WebhooksTab({ scope }: { scope: ReturnType<typeof useMerchantScope> }) {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [createdSecret, setCreatedSecret] = useState<any>(null);
  const [form, setForm] = useState({ url: '', events: '*', secret: '', isActive: true });
  const query = useQuery({ queryKey: ['enterprise', 'dev-webhooks', scope.merchantId], queryFn: () => developerApi.webhooks({ limit: 100, merchantId: scope.merchantId || undefined }) });
  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['enterprise', 'dev-webhooks'] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'dev-logs'] }),
  ]);
  const openCreate = () => { setEditing(null); setForm({ url: '', events: '*', secret: '', isActive: true }); setShowForm(true); };
  const openEdit = (w: any) => { setEditing(w); setForm({ url: w.url || '', events: (w.events || []).join(', '), secret: '', isActive: w.isActive !== false }); setShowForm(true); };
  const save = async () => {
    if (!form.url.trim()) return toast.error('URL is required');
    if (!scope.isMerchant && !scope.merchantId) return toast.error('Select a merchant');
    try {
      const payload: any = { url: form.url.trim(), events: form.events.split(',').map((e) => e.trim()).filter(Boolean), isActive: form.isActive };
      if (form.secret.trim()) payload.secret = form.secret.trim();
      if (editing) { delete payload.secret; await developerApi.updateWebhook(editing.id, payload); toast.success('Webhook updated'); }
      else {
        payload.merchantId = scope.merchantId;
        const res = await developerApi.createWebhook(payload);
        setCreatedSecret(res);
        toast.success('Webhook created');
      }
      setShowForm(false); await refresh();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const remove = async (w: any) => { try { await developerApi.deleteWebhook(w.id); toast.success('Webhook deleted'); await refresh(); } catch (e) { toast.error(errMsg(e)); } };
  const toggle = async (w: any) => { try { await developerApi.updateWebhook(w.id, { isActive: !w.isActive }); await refresh(); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><Button onClick={openCreate}>Create Webhook</Button></div>
      <Card padding={false} className="p-2 sm:p-4">
        <SimpleTable
          rows={query.data?.data || []}
          isLoading={query.isLoading}
          emptyTitle="No webhooks configured"
          columns={[
            { key: 'url', label: 'Endpoint', render: (w) => <span className="break-all font-mono text-xs">{w.url}</span> },
            { key: 'events', label: 'Events', render: (w) => <div className="flex flex-wrap gap-1">{(w.events || []).map((e: string) => <span key={e} className="rounded-full bg-muted px-2 py-0.5 text-[11px]">{e}</span>)}</div> },
            { key: 'delivery', label: 'Last delivery', render: (w) => <div className="text-xs"><p>Triggered: {fmtDate(w.lastTriggeredAt)}</p><p className="text-destructive">{w.lastFailedAt ? `Failed: ${fmtDate(w.lastFailedAt)}` : ''}</p></div> },
            { key: 'isActive', label: 'Status', render: (w) => <StatusPill status={w.isActive ? 'ACTIVE' : 'INACTIVE'} /> },
          ]}
          actions={(w) => (
            <>
              <Button size="xs" variant="ghost" onClick={() => toggle(w)}>{w.isActive ? 'Disable' : 'Enable'}</Button>
              <Button size="xs" variant="outline" onClick={() => openEdit(w)}>Edit</Button>
              <Button size="xs" variant="danger" onClick={() => remove(w)}>Delete</Button>
            </>
          )}
        />
      </Card>
      <Modal open={showForm} onClose={() => setShowForm(false)} title={editing ? 'Edit Webhook' : 'Create Webhook'} footer={<><Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button><Button onClick={save}>Save</Button></>}>
        <div className="space-y-3">
          <Input label="Endpoint URL" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://your-app.com/hooks/crosscart" />
          <Input label="Events (comma separated, * = all)" value={form.events} onChange={(e) => setForm({ ...form, events: e.target.value })} placeholder="parcel.created, parcel.delivered" />
          {!editing && <Input label="Secret (optional, generated when blank)" value={form.secret} onChange={(e) => setForm({ ...form, secret: e.target.value })} />}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> Active</label>
        </div>
      </Modal>
      <Modal open={Boolean(createdSecret)} onClose={() => setCreatedSecret(null)} title="Webhook secret" description="Store this secret — it is omitted from list responses." footer={<Button onClick={() => setCreatedSecret(null)}>Done</Button>}>
        <code className="block break-all rounded-xl bg-muted p-3 font-mono text-xs">{createdSecret?.secret}</code>
        <Button size="sm" className="mt-3" variant="outline" onClick={() => { navigator.clipboard?.writeText(createdSecret?.secret); toast.success('Copied'); }}>Copy secret</Button>
      </Modal>
    </div>
  );
}

function LogsTab({ scope }: { scope: ReturnType<typeof useMerchantScope> }) {
  const query = useQuery({ queryKey: ['enterprise', 'dev-logs', scope.merchantId], queryFn: () => developerApi.logs({ limit: 100, merchantId: scope.merchantId || undefined }) });
  return (
    <Card padding={false} className="p-2 sm:p-4">
      <SimpleTable
        rows={query.data?.data || []}
        isLoading={query.isLoading}
        emptyTitle="No webhook deliveries yet"
        columns={[
          { key: 'event', label: 'Event', render: (l) => <div><p className="font-medium">{l.event}</p><p className="font-mono text-[11px] text-muted-foreground">{l.webhookId}</p></div> },
          { key: 'status', label: 'Status', render: (l) => <StatusPill status={l.status} /> },
          { key: 'responseCode', label: 'Response', render: (l) => l.responseCode || '—' },
          { key: 'attempt', label: 'Attempt' },
          { key: 'createdAt', label: 'Time', render: (l) => fmtDateTime(l.createdAt) },
        ]}
      />
    </Card>
  );
}

export function DeveloperPage() {
  const [tab, setTab] = useState('keys');
  const scope = useMerchantScope();
  return (
    <div>
      <PageHeader title="Developer" subtitle="Merchant API keys, webhooks and delivery logs" />
      {!scope.isMerchant && (
        <Card className="mb-4">
          <IdSelect label="Merchant scope" value={scope.merchantId} onChange={scope.setMerchantId} options={scope.options} placeholder="Select merchant to manage" />
        </Card>
      )}
      <Tabs selectedKey={tab} onSelectionChange={setTab}>
        <TabList>
          <Tab value="keys">API Keys</Tab>
          <Tab value="webhooks">Webhooks</Tab>
          <Tab value="logs">Delivery Logs</Tab>
        </TabList>
        <TabPanel value="keys"><ApiKeysTab scope={scope} /></TabPanel>
        <TabPanel value="webhooks"><WebhooksTab scope={scope} /></TabPanel>
        <TabPanel value="logs"><LogsTab scope={scope} /></TabPanel>
      </Tabs>
    </div>
  );
}
