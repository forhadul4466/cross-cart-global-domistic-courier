'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { integrationsApi } from '@crosscart/api-client';
import { Modal, Input, Select, EmptyState, toast } from '@crosscart/ui';
import { formatDate } from '@crosscart/utils';
import { PlugZap, RefreshCw, ShoppingBag, Trash2 } from 'lucide-react';

export default function IntegrationsPage() {
  const queryClient = useQueryClient();
  const [connectOpen, setConnectOpen] = useState(false);
  const [logsTarget, setLogsTarget] = useState<any | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [form, setForm] = useState({
    provider: 'SHOPIFY',
    storeUrl: '',
    accessToken: '',
    consumerKey: '',
    consumerSecret: '',
    webhookSecret: '',
  });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['merchant-integrations'],
    queryFn: () => integrationsApi.list(),
  });

  const { data: logsData, isLoading: logsLoading } = useQuery({
    queryKey: ['merchant-integration-logs', logsTarget?.id],
    queryFn: () => integrationsApi.syncLogs(logsTarget!.id, { limit: 50 }),
    enabled: !!logsTarget,
  });

  const connect = useMutation({
    mutationFn: (payload: any) => payload.provider === 'SHOPIFY'
      ? integrationsApi.connectShopify({
          storeUrl: payload.storeUrl,
          accessToken: payload.accessToken,
          ...(payload.webhookSecret ? { webhookSecret: payload.webhookSecret } : {}),
        })
      : integrationsApi.connectWoo({
          storeUrl: payload.storeUrl,
          consumerKey: payload.consumerKey,
          consumerSecret: payload.consumerSecret,
          ...(payload.webhookSecret ? { webhookSecret: payload.webhookSecret } : {}),
        }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['merchant-integrations'] });
      toast.success('Store connected', 'Orders will import on the next sync.');
      setConnectOpen(false);
      setForm({ provider: 'SHOPIFY', storeUrl: '', accessToken: '', consumerKey: '', consumerSecret: '', webhookSecret: '' });
    },
  });

  const sync = useMutation({
    mutationFn: (id: string) => integrationsApi.sync(id),
    onSuccess: (result: any) => {
      queryClient.invalidateQueries({ queryKey: ['merchant-integrations'] });
      toast.success('Sync finished', `${result?.imported ?? 0} imported, ${result?.skipped ?? 0} skipped, ${result?.failed ?? 0} failed`);
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => integrationsApi.remove(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['merchant-integrations'] });
      toast.success('Integration removed');
      setDeleteTarget(null);
    },
  });

  const connections: any[] = Array.isArray(data) ? data : (data as any)?.data ?? [];
  const logs: any[] = logsData?.data ?? [];

  const handleConnect = () => {
    if (!form.storeUrl.trim()) {
      toast.error('Store URL is required');
      return;
    }
    if (form.provider === 'SHOPIFY' && !form.accessToken.trim()) {
      toast.error('Shopify Admin API access token is required');
      return;
    }
    if (form.provider === 'WOOCOMMERCE' && (!form.consumerKey.trim() || !form.consumerSecret.trim())) {
      toast.error('WooCommerce consumer key and secret are required');
      return;
    }
    connect.mutate(form);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-brand-600">Settings</p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink-900">Integrations</h1>
          <p className="mt-1 text-sm text-ink-500">
            Connect Shopify or WooCommerce so new orders become Cross Cart parcels automatically.
          </p>
        </div>
        <button onClick={() => setConnectOpen(true)} className="mp-btn-primary">
          <PlugZap className="h-4 w-4" /> Connect Store
        </button>
      </div>

      {isLoading ? (
        <div className="mp-card p-10 text-center text-sm text-ink-500">Loading connections…</div>
      ) : isError ? (
        <div className="mp-card p-10 text-center">
          <p className="text-sm text-ink-500">Could not load integrations.</p>
          <button onClick={() => refetch()} className="mp-btn-secondary mt-4">Retry</button>
        </div>
      ) : connections.length === 0 ? (
        <EmptyState
          icon={<ShoppingBag className="h-12 w-12" />}
          title="No stores connected"
          description="Connect your Shopify or WooCommerce store to import orders automatically."
        />
      ) : (
        <div className="space-y-3">
          {connections.map((connection) => (
            <div key={connection.id} className="mp-card p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <div className="rounded-xl bg-brand-50 p-2.5">
                    <ShoppingBag className="h-5 w-5 text-brand-600" />
                  </div>
                  <div>
                    <p className="font-semibold text-ink-900">{connection.storeUrl || 'Store'}</p>
                    <p className="text-xs text-ink-500">
                      {connection.provider} · {connection.status || 'UNKNOWN'}
                      {connection.lastSyncAt ? ` · last sync ${formatDate(connection.lastSyncAt)}` : ' · never synced'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => sync.mutate(connection.id)}
                    disabled={sync.isPending}
                    className="mp-btn-secondary"
                  >
                    <RefreshCw className={`h-4 w-4 ${sync.isPending ? 'animate-spin' : ''}`} /> Sync now
                  </button>
                  <button onClick={() => setLogsTarget(connection)} className="mp-btn-secondary">Logs</button>
                  <button onClick={() => setDeleteTarget(connection)} className="mp-btn-danger">
                    <Trash2 className="h-4 w-4" /> Remove
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={connectOpen}
        onClose={() => setConnectOpen(false)}
        size="lg"
        title="Connect Store"
        description="Orders are imported as parcels on the next sync."
        footer={
          <div className="flex justify-end gap-3">
            <button onClick={() => setConnectOpen(false)} className="mp-btn-secondary">Cancel</button>
            <button onClick={handleConnect} disabled={connect.isPending} className="mp-btn-primary">
              {connect.isPending ? 'Connecting...' : 'Connect Store'}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-ink-700">Provider *</label>
            <Select value={form.provider} onChange={(event) => setForm({ ...form, provider: event.target.value })}>
              <option value="SHOPIFY">Shopify</option>
              <option value="WOOCOMMERCE">WooCommerce</option>
            </Select>
          </div>
          <Input
            label="Store URL *"
            placeholder="https://your-store.myshopify.com"
            value={form.storeUrl}
            onChange={(event) => setForm({ ...form, storeUrl: event.target.value })}
          />
          {form.provider === 'SHOPIFY' ? (
            <Input
              label="Admin API access token *"
              value={form.accessToken}
              onChange={(event) => setForm({ ...form, accessToken: event.target.value })}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Consumer key *"
                value={form.consumerKey}
                onChange={(event) => setForm({ ...form, consumerKey: event.target.value })}
              />
              <Input
                label="Consumer secret *"
                type="password"
                value={form.consumerSecret}
                onChange={(event) => setForm({ ...form, consumerSecret: event.target.value })}
              />
            </div>
          )}
          <Input
            label="Webhook secret"
            type="password"
            value={form.webhookSecret}
            onChange={(event) => setForm({ ...form, webhookSecret: event.target.value })}
            placeholder="Optional"
          />
        </div>
      </Modal>

      <Modal
        open={!!logsTarget}
        onClose={() => setLogsTarget(null)}
        size="lg"
        title="Sync Logs"
        description={logsTarget?.storeUrl || ''}
        footer={<button onClick={() => setLogsTarget(null)} className="mp-btn-secondary">Close</button>}
      >
        {logsLoading ? (
          <p className="py-6 text-center text-sm text-ink-500">Loading logs…</p>
        ) : logs.length === 0 ? (
          <p className="py-6 text-center text-sm text-ink-500">No sync logs yet.</p>
        ) : (
          <div className="max-h-[55vh] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-ink-50 text-left text-xs uppercase text-ink-500">
                <tr>
                  <th className="px-3 py-2">Order</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Message</th>
                  <th className="px-3 py-2">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {logs.map((log: any) => (
                  <tr key={log.id || log._id}>
                    <td className="px-3 py-2 font-mono text-xs">{log.externalOrderId || log.orderId || '—'}</td>
                    <td className="px-3 py-2 text-xs">{log.status || '—'}</td>
                    <td className="px-3 py-2 text-xs text-ink-600">{log.message || log.error || '—'}</td>
                    <td className="px-3 py-2 text-xs text-ink-500">{log.createdAt ? formatDate(log.createdAt) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>

      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Remove Integration"
        description={deleteTarget?.storeUrl || ''}
        footer={
          <div className="flex justify-end gap-3">
            <button onClick={() => setDeleteTarget(null)} className="mp-btn-secondary">Cancel</button>
            <button onClick={() => deleteTarget && remove.mutate(deleteTarget.id)} disabled={remove.isPending} className="mp-btn-danger">
              {remove.isPending ? 'Removing...' : 'Remove Connection'}
            </button>
          </div>
        }
      >
        <p className="text-sm text-ink-600">
          This stops future order imports. Parcels already imported are kept.
        </p>
      </Modal>
    </div>
  );
}
