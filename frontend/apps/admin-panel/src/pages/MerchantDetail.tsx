import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useMerchant, useMerchantWallet, useMerchantSettlements, useVerifyMerchant, useRejectMerchant, useMerchantDashboard, useMerchantEarnings, useMerchantApiKeys, useMerchantWebhooks } from '@crosscart/hooks';
import { merchantsApi, usersApi, financeApi } from '@crosscart/api-client';
import { useAuth } from '@crosscart/auth';
import { UserRole } from '@crosscart/types';
import { Card, CardHeader, CardContent, PageHeader, Button, Badge, StatusBadge, Tabs, TabList, Tab, TabPanel, Spinner, EmptyState, ConfirmDialog, StatCard, DataTable, Modal, Input, Select, toast, RecipientAddressInput } from '@crosscart/ui';
import { ContractCreditTab, CrmTab } from './MerchantContractTabs';
import type { RecipientAddressSelection } from '@crosscart/ui';
import { format } from 'date-fns';
import { DollarSign, CheckCircle, Key, Webhook, Shield, FileText, Plus, Copy, Trash2, Clock, PackageCheck, MapPin, Star, Calculator, Printer, Save, Users, XCircle, FileImage, Pencil, RefreshCw, Eye, Receipt, Store, ExternalLink, Percent } from 'lucide-react';
import { createColumnHelper } from '@tanstack/react-table';
import PermissionsManager from '../components/PermissionsManager';

const settlementColumnHelper = createColumnHelper<any>();

/** Surface the server's validation/business error message, else the fallback. */
const serverError = (err: any, fallback: string): string =>
  err?.response?.data?.message || err?.message || fallback;

const settlementColumns = [
  settlementColumnHelper.accessor('settlementNumber', { header: 'Settlement #' }),
  settlementColumnHelper.accessor('totalParcels', { header: 'Parcels' }),
  settlementColumnHelper.accessor('totalCodAmount', { header: 'COD Amount', cell: (info) => `৳${info.getValue()?.toLocaleString() || '0'}` }),
  settlementColumnHelper.accessor('netAmount', { header: 'Net Amount', cell: (info) => `৳${info.getValue()?.toLocaleString() || '0'}` }),
  settlementColumnHelper.accessor('status', { header: 'Status', cell: (info) => <StatusBadge status={info.getValue()} /> }),
  settlementColumnHelper.accessor('createdAt', { header: 'Date', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy') : '—' }),
];

function SettlementsTab({ merchantId }: { merchantId: string }) {
  const queryClient = useQueryClient();
  const currentUser = useAuth((s) => s.user);
  // Approve/process endpoints are restricted to SUPER_ADMIN and FINANCE_MANAGER.
  const canManage = currentUser?.role === UserRole.SUPER_ADMIN || currentUser?.role === UserRole.FINANCE_MANAGER;

  const [status, setStatus] = useState('');
  const [approving, setApproving] = useState<any>(null);
  const [processing, setProcessing] = useState<any>(null);
  const [paymentMethod, setPaymentMethod] = useState('BANK_TRANSFER');
  const [paymentReference, setPaymentReference] = useState('');

  const { data, isLoading, isError, refetch } = useMerchantSettlements(merchantId, status ? { status } : undefined);
  const rows = data?.data ?? [];

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['merchants', merchantId, 'settlements'] });
    queryClient.invalidateQueries({ queryKey: ['merchants', merchantId, 'wallet'] });
    queryClient.invalidateQueries({ queryKey: ['merchants', merchantId, 'earnings'] });
    queryClient.invalidateQueries({ queryKey: ['merchants', merchantId] });
  };

  const approveMutation = useMutation({
    mutationFn: (settlementId: string) => financeApi.approveSettlement(settlementId),
    onSuccess: () => { toast({ title: 'Settlement approved', type: 'success' }); setApproving(null); refresh(); },
    onError: (err: any) => toast({ title: 'Failed to approve settlement', description: serverError(err, 'Could not approve the settlement.'), type: 'error' }),
  });

  const processMutation = useMutation({
    mutationFn: ({ settlementId, payload }: { settlementId: string; payload: any }) =>
      financeApi.processSettlement(settlementId, payload),
    onSuccess: () => { toast({ title: 'Settlement processed', type: 'success' }); setProcessing(null); refresh(); },
    onError: (err: any) => toast({ title: 'Failed to process settlement', description: serverError(err, 'Could not process the settlement.'), type: 'error' }),
  });

  const columns = React.useMemo(() => {
    if (!canManage) return settlementColumns;
    return [
      ...settlementColumns,
      settlementColumnHelper.display({
        id: 'actions',
        header: 'Actions',
        cell: ({ row }) => {
          const settlement: any = row.original;
          if (settlement.status === 'PENDING') {
            return (
              <Button variant="primary" size="xs" onClick={() => setApproving(settlement)}>
                Approve
              </Button>
            );
          }
          if (settlement.status === 'APPROVED') {
            return (
              <Button
                variant="primary"
                size="xs"
                onClick={() => {
                  setProcessing(settlement);
                  setPaymentMethod(settlement.paymentMethod || 'BANK_TRANSFER');
                  setPaymentReference(settlement.paymentReference || '');
                }}
              >
                Process
              </Button>
            );
          }
          return <span className="text-xs text-muted-foreground/70">—</span>;
        },
      }),
    ];
  }, [canManage]);

  if (isLoading) return <div className="flex justify-center py-8"><Spinner size="lg" /></div>;

  if (isError) {
    return (
      <EmptyState
        title="Failed to load settlements"
        description="Settlement history for this merchant could not be loaded. Please try again."
        action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>}
      />
    );
  }

  const totalCod = rows.reduce((sum: number, row: any) => sum + (Number(row.totalCodAmount) || 0), 0);
  const totalNet = rows.reduce((sum: number, row: any) => sum + (Number(row.netAmount) || 0), 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Settlements" value={String(data?.meta?.total ?? rows.length)} icon={<Receipt className="h-5 w-5" />} />
        <StatCard label="Total COD" value={`৳${totalCod.toLocaleString()}`} icon={<DollarSign className="h-5 w-5" />} />
        <StatCard label="Total Net" value={`৳${totalNet.toLocaleString()}`} icon={<Calculator className="h-5 w-5" />} />
      </div>
      <Card padding={false}>
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <p className="text-sm text-muted-foreground">Settlement history for this merchant.</p>
          <div className="w-48">
            <Select
              aria-label="Filter settlements by status"
              placeholder=""
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              options={[
                { value: '', label: 'All statuses' },
                { value: 'PENDING', label: 'Pending' },
                { value: 'APPROVED', label: 'Approved' },
                { value: 'PROCESSING', label: 'Processing' },
                { value: 'COMPLETED', label: 'Completed' },
                { value: 'FAILED', label: 'Failed' },
              ]}
            />
          </div>
        </div>
        <DataTable
          columns={columns}
          data={rows}
          total={data?.meta?.total}
          emptyMessage="No settlements found"
        />
      </Card>

      <ConfirmDialog
        open={!!approving}
        onClose={() => setApproving(null)}
        onConfirm={() => approving && approveMutation.mutate(approving.id)}
        title="Approve Settlement"
        message={`Approve settlement ${approving?.settlementNumber ?? ''} for ৳${Number(approving?.netAmount ?? 0).toLocaleString()}? This unlocks the processing step.`}
        confirmLabel="Approve"
        isLoading={approveMutation.isPending}
      />

      <Modal open={!!processing} onClose={() => setProcessing(null)} title="Process Settlement" size="sm">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Mark settlement {processing?.settlementNumber ?? ''} (৳{Number(processing?.netAmount ?? 0).toLocaleString()}) as paid.
          </p>
          <Select
            label="Payment Method"
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
            options={[
              { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
              { value: 'COD', label: 'COD' },
              { value: 'ONLINE', label: 'Online' },
              { value: 'WALLET', label: 'Wallet' },
            ]}
          />
          <Input
            label="Payment Reference"
            value={paymentReference}
            onChange={(e) => setPaymentReference(e.target.value)}
            placeholder="Bank txn / cheque / gateway reference"
          />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setProcessing(null)}>Cancel</Button>
            <Button
              variant="primary"
              icon={<CheckCircle className="h-4 w-4" />}
              isLoading={processMutation.isPending}
              onClick={() => processing && processMutation.mutate({
                settlementId: processing.id,
                payload: { paymentMethod, paymentReference: paymentReference.trim() || undefined },
              })}
            >
              Mark Processed
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function ActivityTab({ userId }: { userId: string }) {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['merchant-activity', userId],
    queryFn: () => usersApi.activity(userId, { page: 1, limit: 20 }),
    enabled: !!userId,
  });

  if (isLoading) return <div className="flex justify-center py-8"><Spinner size="lg" /></div>;

  if (isError) {
    return (
      <EmptyState
        title="Failed to load activity"
        description="Activity for this merchant could not be loaded. Please try again."
        action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>}
      />
    );
  }

  const items = data?.data ?? [];

  if (items.length === 0) {
    return <EmptyState title="No activity yet" description="No audit events recorded for this merchant user yet." />;
  }

  return (
    <ul className="divide-y divide-border">
      {items.map((log: any) => (
        <li key={log.id} className="flex items-start gap-4 px-4 py-3">
          <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center flex-shrink-0 mt-0.5">
            <PackageCheck className="h-4 w-4 text-muted-foreground" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-foreground">{log.action}</p>
            {log.details && (
              <p className="text-xs text-muted-foreground mt-0.5 break-words line-clamp-2">
                {typeof log.details === 'string' ? log.details : JSON.stringify(log.details)}
              </p>
            )}
            <p className="text-xs text-muted-foreground/70 mt-0.5">
              {log.resourceType} · {log.resourceId ? String(log.resourceId).slice(0, 13) + '…' : '—'}
            </p>
          </div>
          <span className="text-xs text-muted-foreground/70 flex items-center gap-1 flex-shrink-0">
            <Clock className="h-3 w-3" />
            {format(new Date(log.createdAt), 'MMM d, h:mm a')}
          </span>
        </li>
      ))}
    </ul>
  );
}

function ApiKeysTab({ merchantId }: { merchantId: string }) {
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [label, setLabel] = useState('');
  const [permissions, setPermissions] = useState('');
  const [revoking, setRevoking] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['merchants', merchantId, 'api-keys'],
    queryFn: () => merchantsApi.getApiKeys(merchantId),
  });
  const keys = Array.isArray(data) ? data : ((data as any)?.apiKeys ?? []);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['merchants', merchantId, 'api-keys'] });
    queryClient.invalidateQueries({ queryKey: ['merchants', merchantId] });
  };

  const createMutation = useMutation({
    mutationFn: (payload: { label: string; permissions: string[] }) => merchantsApi.createApiKey(merchantId, payload),
    onSuccess: (res) => {
      const created = (res as any)?.apiKey ?? (res as any);
      toast({ title: 'API key created', description: created?.key ? `Key: ${created.key}` : undefined, type: 'success' });
      setShowCreate(false); setLabel(''); setPermissions(''); invalidate();
    },
    onError: (err: any) => toast({ title: 'Failed to create API key', description: serverError(err, 'Could not create the API key.'), type: 'error' }),
  });

  const revokeMutation = useMutation({
    mutationFn: (keyId: string) => merchantsApi.revokeApiKey(merchantId, keyId),
    onSuccess: () => { toast({ title: 'API key revoked', type: 'success' }); setRevoking(null); invalidate(); },
    onError: () => toast({ title: 'Failed to revoke API key', type: 'error' }),
  });

  const copyKey = (key: string) => {
    navigator.clipboard?.writeText(key).then(() => toast({ title: 'API key copied', type: 'success' }));
  };

  return (
    <Card>
      <CardHeader>
        <h3 className="text-lg font-semibold">API Keys</h3>
        <Button variant="primary" size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setShowCreate(true)}>
          Generate Key
        </Button>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex justify-center py-8"><Spinner size="lg" /></div>
        ) : keys.length === 0 ? (
          <EmptyState title="No API keys" description="This merchant has not generated any API keys yet." />
        ) : (
          <ul className="divide-y divide-border">
            {keys.map((k: any) => (
              <li key={k.id} className="flex items-center justify-between py-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-foreground">{k.label}</span>
                    <Badge variant={k.isActive ? 'green' : 'gray'}>{k.isActive ? 'Active' : 'Revoked'}</Badge>
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <code className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded">
                      {k.key ? `${k.key.slice(0, 8)}…${k.key.slice(-4)}` : '—'}
                    </code>
                    {k.key && (
                      <button onClick={() => copyKey(k.key)} className="text-muted-foreground/70 hover:text-foreground" title="Copy key">
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground/70 mt-1">
                    Created {format(new Date(k.createdAt), 'MMM d, yyyy')}
                    {k.lastUsedAt ? ` · Last used ${format(new Date(k.lastUsedAt), 'MMM d, yyyy')}` : ''}
                  </p>
                  {(k.permissions || []).length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {(k.permissions || []).map((perm: string) => (
                        <Badge key={perm} variant="purple">{perm}</Badge>
                      ))}
                    </div>
                  )}
                </div>
                {k.isActive && (
                  <Button variant="ghost" size="xs" icon={<Trash2 className="h-4 w-4 text-destructive" />} title="Revoke key"
                    onClick={() => setRevoking(k.id)} />
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Generate API Key" size="sm">
        <div className="space-y-4">
          <Input label="Key Label *" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Production server" />
          <div>
            <Input
              label="Permissions (comma separated)"
              value={permissions}
              onChange={(e) => setPermissions(e.target.value)}
              placeholder="e.g. parcels:read, parcels:write"
            />
            <p className="mt-1 text-xs text-muted-foreground">Optional. Leave blank to use the merchant's default scopes.</p>
          </div>
          <p className="text-xs text-muted-foreground">The full key will be shown once after creation. Copy and store it securely.</p>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button
              variant="primary"
              icon={<Key className="h-4 w-4" />}
              isLoading={createMutation.isPending}
              isDisabled={!label.trim()}
              onClick={() => createMutation.mutate({
                label: label.trim(),
                permissions: permissions.split(',').map((p) => p.trim()).filter(Boolean),
              })}
            >
              Generate
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!revoking}
        onClose={() => setRevoking(null)}
        onConfirm={() => revoking && revokeMutation.mutate(revoking)}
        title="Revoke API Key"
        message="This key will stop working immediately. Requests made with it will be rejected."
        variant="danger"
        confirmLabel="Revoke"
        isLoading={revokeMutation.isPending}
      />
    </Card>
  );
}

function WebhooksTab({ merchantId }: { merchantId: string }) {
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [url, setUrl] = useState('');
  const [events, setEvents] = useState('');
  const [editingHook, setEditingHook] = useState<any>(null);
  const [editUrl, setEditUrl] = useState('');
  const [editEvents, setEditEvents] = useState('');
  const [deleteHook, setDeleteHook] = useState<any>(null);
  const [viewingHook, setViewingHook] = useState<any>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['merchants', merchantId, 'webhooks'],
    queryFn: () => merchantsApi.getWebhooks(merchantId),
  });
  const webhooks = Array.isArray(data) ? data : ((data as any)?.webhooks ?? []);

  const { data: deliveriesData, isLoading: deliveriesLoading } = useQuery({
    queryKey: ['merchants', merchantId, 'webhooks', viewingHook?.id, 'deliveries'],
    queryFn: () => merchantsApi.getWebhookDeliveries(merchantId, viewingHook.id, { page: 1, limit: 20 }),
    enabled: !!viewingHook?.id,
  });
  const deliveries = (deliveriesData as any)?.data ?? [];

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['merchants', merchantId, 'webhooks'] });
    queryClient.invalidateQueries({ queryKey: ['merchants', merchantId] });
  };

  const createMutation = useMutation({
    mutationFn: (payload: { url: string; events: string[] }) => merchantsApi.createWebhook(merchantId, payload),
    onSuccess: () => { toast({ title: 'Webhook added', type: 'success' }); setShowCreate(false); setUrl(''); setEvents(''); invalidate(); },
    onError: (err: any) => toast({ title: 'Failed to add webhook', description: serverError(err, 'Could not add the webhook.'), type: 'error' }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ hook, payload }: { hook: any; payload: any }) => merchantsApi.updateWebhook(merchantId, hook.id, payload),
    onSuccess: () => { toast({ title: 'Webhook updated', type: 'success' }); setEditingHook(null); invalidate(); },
    onError: (err: any) => toast({ title: 'Failed to update webhook', description: serverError(err, 'Could not update the webhook.'), type: 'error' }),
  });

  const deleteMutation = useMutation({
    mutationFn: (hook: any) => merchantsApi.deleteWebhook(merchantId, hook.id),
    onSuccess: () => { toast({ title: 'Webhook deleted', type: 'success' }); setDeleteHook(null); invalidate(); },
    onError: (err: any) => toast({ title: 'Failed to delete webhook', description: serverError(err, 'Could not delete the webhook.'), type: 'error' }),
  });

  const replayMutation = useMutation({
    mutationFn: (delivery: any) => merchantsApi.replayWebhookDelivery(merchantId, viewingHook.id, delivery.id),
    onSuccess: () => {
      toast({ title: 'Delivery replayed', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['merchants', merchantId, 'webhooks', viewingHook?.id, 'deliveries'] });
    },
    onError: (err: any) => toast({ title: 'Failed to replay delivery', description: serverError(err, 'Could not replay the delivery.'), type: 'error' }),
  });

  const handleCreate = () => {
    if (!url.trim()) { toast({ title: 'Webhook URL is required', type: 'error' }); return; }
    const eventList = events.split(',').map((e) => e.trim()).filter(Boolean);
    if (!eventList.length) { toast({ title: 'At least one event is required', type: 'error' }); return; }
    createMutation.mutate({ url: url.trim(), events: eventList });
  };

  const openEdit = (hook: any) => {
    setEditingHook(hook);
    setEditUrl(hook.url ?? '');
    setEditEvents((hook.events ?? []).join(', '));
  };

  const handleUpdate = () => {
    if (!editUrl.trim()) { toast({ title: 'Webhook URL is required', type: 'error' }); return; }
    const eventList = editEvents.split(',').map((e) => e.trim()).filter(Boolean);
    if (!eventList.length) { toast({ title: 'At least one event is required', type: 'error' }); return; }
    updateMutation.mutate({
      hook: editingHook,
      payload: { url: editUrl.trim(), events: eventList, isActive: editingHook.isActive },
    });
  };

  return (
    <Card>
      <CardHeader>
        <div>
          <h3 className="text-lg font-semibold">Webhooks</h3>
          <p className="text-xs text-muted-foreground">Event endpoints, delivery history and manual replay for this merchant.</p>
        </div>
        <Button variant="primary" size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setShowCreate(true)}>
          Add Webhook
        </Button>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex justify-center py-8"><Spinner size="lg" /></div>
        ) : webhooks.length === 0 ? (
          <EmptyState title="No webhooks configured" description="This merchant has not set up any webhooks." />
        ) : (
          <ul className="divide-y divide-border">
            {webhooks.map((h: any) => (
              <li key={h.id} className="py-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground break-all">{h.url}</p>
                    <div className="flex flex-wrap items-center gap-2 mt-1">
                      <Badge variant={h.isActive ? 'green' : 'gray'}>{h.isActive ? 'Active' : 'Inactive'}</Badge>
                      {(h.events || []).map((ev: string) => (
                        <Badge key={ev} variant="blue">{ev}</Badge>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground/70 mt-1">
                      Secret: {h.secret ? `${String(h.secret).slice(0, 6)}…${String(h.secret).slice(-4)}` : '—'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <Button variant="ghost" size="xs" icon={<Eye className="h-4 w-4" />} title="View deliveries" onClick={() => setViewingHook(h)} />
                    <Button variant="ghost" size="xs" icon={<Pencil className="h-4 w-4" />} title="Edit webhook" onClick={() => openEdit(h)} />
                    <Button
                      variant={h.isActive ? 'outline' : 'primary'}
                      size="xs"
                      isLoading={updateMutation.isPending}
                      onClick={() => updateMutation.mutate({ hook: h, payload: { url: h.url, events: h.events, isActive: !h.isActive } })}
                    >
                      {h.isActive ? 'Disable' : 'Enable'}
                    </Button>
                    <Button variant="ghost" size="xs" icon={<Trash2 className="h-4 w-4 text-destructive" />} title="Delete webhook" onClick={() => setDeleteHook(h)} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Add Webhook" size="md">
        <div className="space-y-4">
          <Input label="Webhook URL *" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://api.example.com/hooks/courier" />
          <Input label="Events (comma separated) *" value={events} onChange={(e) => setEvents(e.target.value)} placeholder="e.g. parcel.created, parcel.delivered" />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button variant="primary" icon={<Webhook className="h-4 w-4" />} onClick={handleCreate} isLoading={createMutation.isPending}>
              Add Webhook
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!editingHook} onClose={() => setEditingHook(null)} title="Edit Webhook" size="md">
        <div className="space-y-4">
          <Input label="Webhook URL *" value={editUrl} onChange={(e) => setEditUrl(e.target.value)} placeholder="https://api.example.com/hooks/courier" />
          <Input label="Events (comma separated) *" value={editEvents} onChange={(e) => setEditEvents(e.target.value)} placeholder="e.g. parcel.created, parcel.delivered" />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setEditingHook(null)}>Cancel</Button>
            <Button variant="primary" icon={<Save className="h-4 w-4" />} onClick={handleUpdate} isLoading={updateMutation.isPending}>
              Save Changes
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!viewingHook} onClose={() => setViewingHook(null)} title={`Deliveries — ${viewingHook?.url ?? ''}`} size="lg">
        <div className="space-y-3">
          {deliveriesLoading ? (
            <div className="flex justify-center py-8"><Spinner size="lg" /></div>
          ) : deliveries.length === 0 ? (
            <EmptyState title="No deliveries yet" description="This webhook has not been triggered yet." />
          ) : (
            <ul className="divide-y divide-border">
              {deliveries.map((d: any) => (
                <li key={d.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Badge variant={d.status === 'DELIVERED' || d.status === 'SUCCESS' ? 'green' : d.status === 'FAILED' ? 'red' : 'amber'}>
                        {d.status}
                      </Badge>
                      <span className="text-sm font-medium text-foreground">{d.event}</span>
                      <span className="text-xs text-muted-foreground/70">attempt {d.attempt ?? 0}</span>
                    </div>
                    <p className="text-xs text-muted-foreground/70 mt-0.5">
                      {d.createdAt ? format(new Date(d.createdAt), 'MMM d, yyyy h:mm a') : '—'}
                      {d.responseStatus ? ` · HTTP ${d.responseStatus}` : ''}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="xs"
                    icon={<RefreshCw className="h-3.5 w-3.5" />}
                    isLoading={replayMutation.isPending}
                    onClick={() => replayMutation.mutate(d)}
                  >
                    Replay
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteHook}
        onClose={() => setDeleteHook(null)}
        onConfirm={() => deleteHook && deleteMutation.mutate(deleteHook)}
        title="Delete Webhook"
        message="This webhook and its delivery history will be removed permanently."
        variant="danger"
        confirmLabel="Delete"
        isLoading={deleteMutation.isPending}
      />
    </Card>
  );
}

function AddressesTab({ merchantId }: { merchantId: string }) {
  const queryClient = useQueryClient();
  const [showAdd, setShowAdd] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<any>({});
  const [addressSelection, setAddressSelection] = useState<RecipientAddressSelection | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['merchant-addresses', merchantId],
    queryFn: () => merchantsApi.getAddresses(merchantId),
  });
  const addresses = Array.isArray(data) ? data : ((data as any)?.addresses ?? []);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['merchant-addresses', merchantId] });

  const closeForm = () => {
    setShowAdd(false);
    setEditingId(null);
    setForm({});
    setAddressSelection(null);
    setErrors({});
  };

  const createMutation = useMutation({
    mutationFn: (payload: any) => merchantsApi.createAddress(merchantId, payload),
    onSuccess: () => { toast({ title: 'Address added', type: 'success' }); closeForm(); invalidate(); },
    onError: (err: any) => toast({ title: 'Failed to add address', description: serverError(err, 'Could not add the address.'), type: 'error' }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ addressId, payload }: { addressId: string; payload: any }) => merchantsApi.updateAddress(merchantId, addressId, payload),
    onSuccess: () => { toast({ title: 'Address updated', type: 'success' }); closeForm(); invalidate(); },
    onError: (err: any) => toast({ title: 'Failed to update address', description: serverError(err, 'Could not update the address.'), type: 'error' }),
  });

  const setDefaultMutation = useMutation({
    mutationFn: (id: string) => merchantsApi.setDefaultAddress(merchantId, id),
    onSuccess: () => { toast({ title: 'Default address set', type: 'success' }); invalidate(); },
    onError: () => toast({ title: 'Failed to set default', type: 'error' }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => merchantsApi.deleteAddress(merchantId, id),
    onSuccess: () => { toast({ title: 'Address deleted', type: 'success' }); setDeleteId(null); invalidate(); },
    onError: () => toast({ title: 'Failed to delete address', type: 'error' }),
  });

  const handleAdd = () => {
    const e: Record<string, string> = {};
    if (!form.fullName || form.fullName.length < 2) e.fullName = 'Contact name is required';
    if (!form.phone || form.phone.length < 11) e.phone = 'Phone must be at least 11 digits';
    if (!form.address || form.address.length < 5) e.address = 'Address is required';
    if (!form.city || form.city.length < 2) e.city = 'City is required';
    if (!form.district || form.district.length < 2) e.district = 'District is required';
    if (!form.division || form.division.length < 2) e.division = 'Division is required';
    setErrors(e);
    if (Object.keys(e).length > 0) return;
    const payload = { ...form, isDefault: Boolean(form.isDefault), deliveryArea: addressSelection ?? undefined };
    if (editingId) updateMutation.mutate({ addressId: editingId, payload });
    else createMutation.mutate(payload);
  };

  const openAdd = () => {
    setEditingId(null);
    setForm({});
    setAddressSelection(null);
    setErrors({});
    setShowAdd(true);
  };

  const openEdit = (address: any) => {
    setEditingId(address.id);
    setForm({ ...address });
    setAddressSelection(address.deliveryArea ?? null);
    setErrors({});
    setShowAdd(true);
  };

  return (
    <Card>
      <CardHeader>
        <h3 className="text-lg font-semibold">Saved Addresses</h3>
        <Button variant="primary" size="sm" icon={<Plus className="h-4 w-4" />} onClick={openAdd}>Add Address</Button>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex justify-center py-8"><Spinner size="lg" /></div>
        ) : addresses.length === 0 ? (
          <EmptyState title="No saved addresses" description="This merchant has not saved any return or pickup addresses." />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {addresses.map((a: any) => (
              <div key={a.id} className="rounded-xl border border-border p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm font-medium text-foreground">{a.label || 'Address'}</span>
                    {a.isDefault && <Badge variant="green">Default</Badge>}
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" className="text-muted-foreground/70 hover:text-primary" title="Edit address" onClick={() => openEdit(a)}>
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button type="button" className="text-muted-foreground/70 hover:text-danger" title="Delete address" onClick={() => setDeleteId(a.id)}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <p className="text-sm text-foreground mt-2">{a.fullName}</p>
                <p className="text-xs text-muted-foreground">{a.phone}</p>
                <p className="text-xs text-muted-foreground mt-1">{a.address}, {a.city}, {a.district}, {a.division}{a.postalCode ? ` — ${a.postalCode}` : ''}</p>
                {!a.isDefault && (
                  <button type="button" onClick={() => setDefaultMutation.mutate(a.id)} className="mt-3 text-xs text-primary flex items-center gap-1 hover:underline">
                    <Star className="h-3 w-3" /> Set as default
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>

      <Modal open={showAdd} onClose={closeForm} title={editingId ? 'Edit Saved Address' : 'Add Saved Address'} size="md">
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="Label" value={form.label ?? ''} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="e.g. Office, Warehouse" />
            <Input label="Contact Name *" value={form.fullName ?? ''} onChange={(e) => setForm({ ...form, fullName: e.target.value })} error={errors.fullName} />
            <Input label="Phone *" value={form.phone ?? ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} error={errors.phone} />
            <Input label="Alternate Phone" value={form.alternatePhone ?? ''} onChange={(e) => setForm({ ...form, alternatePhone: e.target.value })} />
            <div className="md:col-span-2">
              <RecipientAddressInput
                label="Address"
                value={form.address ?? ''}
                onValueChange={(value) => setForm({ ...form, address: value })}
                selection={addressSelection}
                onSelectionChange={(selection) => {
                  setAddressSelection(selection);
                  if (!selection) return;
                  setForm((prev: any) => ({
                    ...prev,
                    division: selection.divisionName ?? prev.division,
                    district: selection.districtName ?? prev.district,
                    city: selection.thanaName ?? selection.upazilaName ?? selection.areaName ?? prev.city,
                    postalCode: selection.postalCode ?? prev.postalCode,
                  }));
                }}
                error={errors.address}
                helperText="Type the full address. We will detect the division, district, thana, area and postal code for you."
              />
            </div>
            <Input label="City *" value={form.city ?? ''} onChange={(e) => setForm({ ...form, city: e.target.value })} error={errors.city} />
            <Input label="District *" value={form.district ?? ''} onChange={(e) => setForm({ ...form, district: e.target.value })} error={errors.district} />
            <Input label="Division *" value={form.division ?? ''} onChange={(e) => setForm({ ...form, division: e.target.value })} error={errors.division} />
            <Input label="Postal Code" value={form.postalCode ?? ''} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} />
          </div>
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input type="checkbox" checked={Boolean(form.isDefault)} onChange={(e) => setForm({ ...form, isDefault: e.target.checked })} className="rounded border-border" />
            Set as default return address
          </label>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={closeForm}>Cancel</Button>
            <Button variant="primary" onClick={handleAdd} isLoading={createMutation.isPending || updateMutation.isPending}>
              {editingId ? 'Save Changes' : 'Add Address'}
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog open={!!deleteId} onClose={() => setDeleteId(null)} onConfirm={() => deleteId && deleteMutation.mutate(deleteId)} title="Delete Address" message="Are you sure you want to delete this saved address?" variant="danger" confirmLabel="Delete" isLoading={deleteMutation.isPending} />
    </Card>
  );
}

const LABEL_TOGGLES: [string, string][] = [
  ['showMerchantName', 'Merchant Name'],
  ['showTrackingNumber', 'Tracking Number'],
  ['showBarcode', 'Barcode'],
  ['showQrCode', 'QR Code'],
  ['showRecipientName', 'Recipient Name'],
  ['showRecipientPhone', 'Recipient Phone'],
  ['showRecipientAddress', 'Recipient Address'],
  ['showSenderName', 'Sender Name'],
  ['showWeight', 'Weight'],
  ['showCodAmount', 'COD Amount'],
  ['showPackageType', 'Package Type'],
];

function LabelDesignTab({ merchantId }: { merchantId: string }) {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['merchants', merchantId, 'label-design'],
    queryFn: () => merchantsApi.getLabelDesign(merchantId),
  });
  // The API returns the design object directly; tolerate the wrapped shape too.
  const design = (data as any)?.labelDesign ?? (data as any) ?? {};
  const [form, setForm] = useState<any>(null);

  React.useEffect(() => {
    if (!isLoading && form === null) setForm({ ...design });
  }, [isLoading, design, form]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['merchants', merchantId, 'label-design'] });
    queryClient.invalidateQueries({ queryKey: ['merchants', merchantId] });
  };

  const updateMutation = useMutation({
    mutationFn: (payload: any) => merchantsApi.updateLabelDesign(merchantId, payload),
    onSuccess: () => { toast({ title: 'Label design saved', type: 'success' }); invalidate(); },
    onError: (err: any) => toast({ title: 'Failed to save label design', description: serverError(err, 'Could not save the label design.'), type: 'error' }),
  });

  if (isLoading || form === null) return <div className="flex justify-center py-8"><Spinner size="lg" /></div>;

  const toggle = (key: string) => setForm({ ...form, [key]: !form[key] });

  const handleSave = () => {
    updateMutation.mutate({
      widthCm: Number(form.widthCm) || 4,
      heightCm: Number(form.heightCm) || 8,
      fontSize: Number(form.fontSize) || 11,
      logoUrl: form.logoUrl || '',
      headerText: form.headerText || 'Cross Cart Bangladesh',
      footerText: form.footerText || '',
      ...Object.fromEntries(LABEL_TOGGLES.map(([key]) => [key, Boolean(form[key])])),
    });
  };

  return (
    <Card>
      <CardHeader>
        <div>
          <h3 className="text-lg font-semibold">Label Design <span className="text-xs text-muted-foreground font-normal">(thermal label)</span></h3>
          <p className="text-xs text-muted-foreground">Controls the parcel label printed by this merchant and the admin panel.</p>
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Input label="Header Text" value={form.headerText ?? ''} onChange={(e) => setForm({ ...form, headerText: e.target.value })} placeholder="e.g. Express Delivery" />
          <Input label="Footer Text" value={form.footerText ?? ''} onChange={(e) => setForm({ ...form, footerText: e.target.value })} placeholder="e.g. Call 1234567890" />
          <Input label="Logo URL" value={form.logoUrl ?? ''} onChange={(e) => setForm({ ...form, logoUrl: e.target.value })} placeholder="https://.../logo.png" />
          <Input label="Font Size (pt)" type="number" value={String(form.fontSize ?? 11)} onChange={(e) => setForm({ ...form, fontSize: Number(e.target.value) })} />
          <Input label="Width (cm)" type="number" value={String(form.widthCm ?? 4)} onChange={(e) => setForm({ ...form, widthCm: Number(e.target.value) })} />
          <Input label="Height (cm)" type="number" value={String(form.heightCm ?? 8)} onChange={(e) => setForm({ ...form, heightCm: Number(e.target.value) })} />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mt-4">
          {LABEL_TOGGLES.map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 text-sm text-foreground rounded-xl border border-border px-3 py-2 cursor-pointer">
              <input type="checkbox" checked={Boolean(form[key])} onChange={() => toggle(key)} className="rounded border-border" />
              {label}
            </label>
          ))}
        </div>
        <div className="mt-4 flex justify-end">
          <Button variant="primary" icon={<Save className="h-4 w-4" />} onClick={handleSave} isLoading={updateMutation.isPending}>Save Design</Button>
        </div>
      </CardContent>
    </Card>
  );
}

const ZONE_OPTIONS = [
  { value: 'LOCAL', label: 'Local' },
  { value: 'IN_CITY', label: 'In City' },
  { value: 'IN_DIVISION', label: 'In Division' },
  { value: 'OUT_OF_DIVISION', label: 'Out of Division' },
];

const emptyPricingRule = {
  zoneType: 'IN_CITY',
  weightMin: 0,
  weightMax: 1,
  basePrice: 0,
  additionalWeightPrice: 0,
  codFeePct: 0,
  priority: 0,
};

function PricingTab({ merchantId }: { merchantId: string }) {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['merchants', merchantId, 'pricing'],
    queryFn: () => merchantsApi.getPricing(merchantId),
  });
  const pricing = Array.isArray(data) ? data : ((data as any)?.pricing ?? []);

  const [weight, setWeight] = useState('1');
  const [cod, setCod] = useState('');
  const [dimensions, setDimensions] = useState({ length: '', width: '', height: '' });
  const [quote, setQuote] = useState<any>(null);

  const [showRule, setShowRule] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [ruleForm, setRuleForm] = useState<any>({ ...emptyPricingRule });
  const [deleteIndex, setDeleteIndex] = useState<number | null>(null);

  const quoteMutation = useMutation({
    mutationFn: (params: Record<string, any>) => merchantsApi.getQuote(merchantId, params),
    onSuccess: (res) => setQuote(res),
    onError: () => toast({ title: 'Quote calculation failed', type: 'error' }),
  });

  const saveRules = useMutation({
    mutationFn: (rules: any[]) =>
      merchantsApi.setPricing(
        merchantId,
        rules.map((r) => ({
          zoneType: r.zoneType,
          weightMin: Number(r.weightMin) || 0,
          weightMax: Number(r.weightMax) || 0,
          basePrice: Number(r.basePrice) || 0,
          additionalWeightPrice: Number(r.additionalWeightPrice) || 0,
          codFeePct: Number(r.codFeePct) || 0,
          priority: Number(r.priority) || 0,
        })),
      ),
    onSuccess: () => {
      toast({ title: 'Pricing rules saved', type: 'success' });
      setShowRule(false);
      setEditingIndex(null);
      setDeleteIndex(null);
      queryClient.invalidateQueries({ queryKey: ['merchants', merchantId, 'pricing'] });
      queryClient.invalidateQueries({ queryKey: ['merchants', merchantId] });
    },
    onError: (err: any) =>
      toast({ title: 'Failed to save pricing rules', description: serverError(err, 'Could not save the pricing rules.'), type: 'error' }),
  });

  const calculate = () => {
    quoteMutation.mutate({
      weight: Number(weight) || 0,
      codAmount: cod ? Number(cod) : undefined,
      length: dimensions.length ? Number(dimensions.length) : undefined,
      width: dimensions.width ? Number(dimensions.width) : undefined,
      height: dimensions.height ? Number(dimensions.height) : undefined,
    });
  };

  const openAddRule = () => {
    setRuleForm({ ...emptyPricingRule, priority: pricing.length });
    setEditingIndex(null);
    setShowRule(true);
  };

  const openEditRule = (index: number) => {
    setRuleForm({ ...emptyPricingRule, ...pricing[index] });
    setEditingIndex(index);
    setShowRule(true);
  };

  const handleSaveRule = () => {
    const rule = {
      zoneType: ruleForm.zoneType,
      weightMin: Number(ruleForm.weightMin) || 0,
      weightMax: Number(ruleForm.weightMax) || 0,
      basePrice: Number(ruleForm.basePrice) || 0,
      additionalWeightPrice: Number(ruleForm.additionalWeightPrice) || 0,
      codFeePct: Number(ruleForm.codFeePct) || 0,
      priority: Number(ruleForm.priority) || 0,
    };
    if (rule.weightMax < rule.weightMin) {
      toast({ title: 'Max weight must be greater than or equal to min weight', type: 'error' });
      return;
    }
    if (rule.basePrice < 0) {
      toast({ title: 'Base price cannot be negative', type: 'error' });
      return;
    }
    const next = [...pricing];
    if (editingIndex === null) next.push(rule);
    else next[editingIndex] = rule;
    saveRules.mutate(next);
  };

  const handleDeleteRule = () => {
    if (deleteIndex === null) return;
    saveRules.mutate(pricing.filter((_: any, i: number) => i !== deleteIndex));
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><h3 className="text-lg font-semibold">Quote Calculator</h3></CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            <Input label="Weight (kg)" type="number" value={weight} onChange={(e) => setWeight(e.target.value)} />
            <Input label="COD Amount (৳)" type="number" value={cod} onChange={(e) => setCod(e.target.value)} />
            <Input label="Length (cm)" type="number" value={dimensions.length} onChange={(e) => setDimensions({ ...dimensions, length: e.target.value })} />
            <Input label="Width (cm)" type="number" value={dimensions.width} onChange={(e) => setDimensions({ ...dimensions, width: e.target.value })} />
            <Input label="Height (cm)" type="number" value={dimensions.height} onChange={(e) => setDimensions({ ...dimensions, height: e.target.value })} />
          </div>
          <div className="mt-4 flex justify-end">
            <Button variant="primary" icon={<Calculator className="h-4 w-4" />} onClick={calculate} isLoading={quoteMutation.isPending}>Calculate Quote</Button>
          </div>
          {quote && (
            <div className="mt-4 grid grid-cols-2 md:grid-cols-3 gap-4">
              <div className="p-3 bg-muted rounded-lg text-center"><p className="text-xs text-muted-foreground">Effective Weight</p><p className="text-lg font-semibold">{quote.effectiveWeight ?? quote.weight} kg</p></div>
              <div className="p-3 bg-muted rounded-lg text-center"><p className="text-xs text-muted-foreground">Delivery Charge</p><p className="text-lg font-semibold">৳{quote.deliveryCharge ?? 0}</p></div>
              <div className="p-3 bg-muted rounded-lg text-center"><p className="text-xs text-muted-foreground">COD Fee</p><p className="text-lg font-semibold">৳{quote.codFee ?? 0}</p></div>
              <div className="p-3 bg-muted rounded-lg text-center"><p className="text-xs text-muted-foreground">VAT</p><p className="text-lg font-semibold">৳{quote.vatAmount ?? 0}</p></div>
              <div className="p-3 bg-soft-green rounded-lg text-center col-span-2"><p className="text-xs text-muted-foreground">Total Charge</p><p className="text-xl font-bold text-primary">৳{quote.totalCharge ?? 0}</p></div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-semibold">Pricing Rules</h3>
              <p className="text-xs text-muted-foreground">Zone / weight based delivery and COD pricing for this merchant.</p>
            </div>
            <Button variant="primary" size="sm" icon={<Plus className="h-4 w-4" />} onClick={openAddRule}>
              Add Rule
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex justify-center py-8"><Spinner size="lg" /></div>
          ) : pricing.length === 0 ? (
            <EmptyState
              title="No pricing rules"
              description="This merchant has no custom pricing rules yet. Add one to control their delivery charges."
              action={<Button variant="primary" size="sm" icon={<Plus className="h-4 w-4" />} onClick={openAddRule}>Add Rule</Button>}
            />
          ) : (
            <div className="space-y-3">
              {pricing.map((r: any, i: number) => (
                <div key={r.id ?? i} className="flex items-center justify-between rounded-xl border border-border p-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge variant="blue">{r.zoneType?.replace(/_/g, ' ')}</Badge>
                      <span className="text-sm font-medium text-foreground">{r.weightMin}–{r.weightMax} kg</span>
                      {r.priority != null && <span className="text-xs text-muted-foreground/70">priority {r.priority}</span>}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      Base ৳{r.basePrice}{r.additionalWeightPrice ? ` + ৳${r.additionalWeightPrice}/kg` : ''}{r.codFeePct != null ? ` · COD fee ${r.codFeePct}%` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-primary">৳{r.basePrice}</span>
                    <Button variant="ghost" size="xs" icon={<Pencil className="h-4 w-4" />} title="Edit rule" onClick={() => openEditRule(i)} />
                    <Button variant="ghost" size="xs" icon={<Trash2 className="h-4 w-4 text-destructive" />} title="Delete rule" onClick={() => setDeleteIndex(i)} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Modal open={showRule} onClose={() => setShowRule(false)} title={editingIndex === null ? 'Add Pricing Rule' : 'Edit Pricing Rule'} size="md">
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Select
              label="Zone Type"
              value={ruleForm.zoneType}
              onChange={(e) => setRuleForm({ ...ruleForm, zoneType: e.target.value })}
              options={ZONE_OPTIONS}
            />
            <Input label="Priority" type="number" value={String(ruleForm.priority ?? 0)} onChange={(e) => setRuleForm({ ...ruleForm, priority: e.target.value })} />
            <Input label="Min Weight (kg)" type="number" value={String(ruleForm.weightMin ?? 0)} onChange={(e) => setRuleForm({ ...ruleForm, weightMin: e.target.value })} />
            <Input label="Max Weight (kg)" type="number" value={String(ruleForm.weightMax ?? 0)} onChange={(e) => setRuleForm({ ...ruleForm, weightMax: e.target.value })} />
            <Input label="Base Price (৳)" type="number" value={String(ruleForm.basePrice ?? 0)} onChange={(e) => setRuleForm({ ...ruleForm, basePrice: e.target.value })} />
            <Input label="Additional per kg (৳)" type="number" value={String(ruleForm.additionalWeightPrice ?? 0)} onChange={(e) => setRuleForm({ ...ruleForm, additionalWeightPrice: e.target.value })} />
            <Input label="COD Fee (%)" type="number" value={String(ruleForm.codFeePct ?? 0)} onChange={(e) => setRuleForm({ ...ruleForm, codFeePct: e.target.value })} />
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowRule(false)}>Cancel</Button>
            <Button variant="primary" icon={<Save className="h-4 w-4" />} isLoading={saveRules.isPending} onClick={handleSaveRule}>
              {editingIndex === null ? 'Add Rule' : 'Save Rule'}
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteIndex !== null}
        onClose={() => setDeleteIndex(null)}
        onConfirm={handleDeleteRule}
        title="Delete Pricing Rule"
        message="This pricing rule will be removed for this merchant. The remaining rules stay active."
        variant="danger"
        confirmLabel="Delete"
        isLoading={saveRules.isPending}
      />
    </div>
  );
}

export default function MerchantDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: merchant, isLoading, isError, refetch } = useMerchant(id!);
  const { data: wallet } = useMerchantWallet(id!);
  const { data: dashboard } = useMerchantDashboard(id!);
  const { data: earnings } = useMerchantEarnings(id!);
  const { data: apiKeys } = useMerchantApiKeys(id!);
  const { data: webhooks } = useMerchantWebhooks(id!);
  const verifyMerchant = useVerifyMerchant();
  const rejectMerchant = useRejectMerchant();
  const [tab, setTab] = useState('overview');
  const [showVerify, setShowVerify] = useState(false);
  const [showReject, setShowReject] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [showEdit, setShowEdit] = useState(false);
  const [showToggle, setShowToggle] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [editForm, setEditForm] = useState({
    companyName: '', tradeName: '', businessType: '', registrationNumber: '', taxId: '',
    website: '', email: '', phone: '', alternatePhone: '', logo: '',
    address: '', city: '', district: '', division: '', postalCode: '',
    googleMapsLink: '', latitude: '', longitude: '',
    verificationStatus: 'PENDING', rejectionReason: '',
    codEnabled: true, codLimit: '', isActive: true,
  });
  const [editAddressSelection, setEditAddressSelection] = useState<RecipientAddressSelection | null>(null);

  const setEditField = (key: keyof typeof editForm) => (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
  ) => {
    setEditForm((prev) => ({ ...prev, [key]: e.target.value }));
  };

  const openEdit = () => {
    setEditAddressSelection(merchant.deliveryArea ?? null);
    setEditForm({
      companyName: merchant.companyName || '',
      tradeName: merchant.tradeName || '',
      businessType: merchant.businessType || '',
      registrationNumber: merchant.registrationNumber || '',
      taxId: merchant.taxId || '',
      website: merchant.website || '',
      email: merchant.email || '',
      phone: merchant.phone || '',
      alternatePhone: merchant.alternatePhone || '',
      logo: merchant.logo || '',
      address: merchant.address || '',
      city: merchant.city || '',
      district: merchant.district || '',
      division: merchant.division || '',
      postalCode: merchant.postalCode || '',
      googleMapsLink: merchant.googleMapsLink || '',
      latitude: merchant.latitude != null ? String(merchant.latitude) : '',
      longitude: merchant.longitude != null ? String(merchant.longitude) : '',
      verificationStatus: merchant.verificationStatus || 'PENDING',
      rejectionReason: merchant.rejectionReason || '',
      codEnabled: merchant.codEnabled ?? true,
      codLimit: merchant.codLimit != null ? String(merchant.codLimit) : '',
      isActive: merchant.isActive ?? true,
    });
    setShowEdit(true);
  };

  const updateMutation = useMutation({
    mutationFn: (data: any) => merchantsApi.update(id!, data),
    onSuccess: () => {
      toast({ title: 'Merchant updated', type: 'success' });
      setShowEdit(false);
      queryClient.invalidateQueries({ queryKey: ['merchants', id] });
      queryClient.invalidateQueries({ queryKey: ['merchants'] });
    },
    onError: (err: any) => toast({
      title: 'Failed to update merchant',
      description: err?.response?.data?.message || err?.message,
      type: 'error',
    }),
  });

  const toggleMutation = useMutation({
    mutationFn: () => merchantsApi.update(id!, { isActive: !merchant.isActive }),
    onSuccess: () => {
      toast({ title: merchant.isActive ? 'Merchant deactivated' : 'Merchant activated', type: 'success' });
      setShowToggle(false);
      queryClient.invalidateQueries({ queryKey: ['merchants', id] });
      queryClient.invalidateQueries({ queryKey: ['merchants'] });
    },
    onError: () => toast({ title: 'Failed to update merchant status', type: 'error' }),
  });

  const deleteMutation = useMutation({
    mutationFn: () => merchantsApi.remove(id!),
    onSuccess: () => {
      toast({ title: 'Merchant deleted', type: 'success' });
      navigate('/merchants');
    },
    onError: () => toast({ title: 'Failed to delete merchant', type: 'error' }),
  });

  const handleUpdate = () => {
    // Client-side guards mirroring the backend zod schema (min 2 company name,
    // min 11-char phone, valid email) so users get instant feedback.
    if (editForm.companyName.trim().length < 2) {
      toast({ title: 'Company name is required (min 2 characters)', type: 'error' });
      return;
    }
    const phone = editForm.phone.trim();
    if (phone && phone.length < 11) {
      toast({ title: 'Phone must be at least 11 characters', type: 'error' });
      return;
    }
    const email = editForm.email.trim();
    if (email && !/^\S+@\S+\.\S+$/.test(email)) {
      toast({ title: 'Email address is not valid', type: 'error' });
      return;
    }

    const numeric = (value: string) => {
      const trimmed = value.trim();
      // Leave the stored value untouched when the input is blank. Sending
      // `null` would be coerced to 0 by the JSON schema validator.
      if (!trimmed) return undefined;
      const parsed = Number(trimmed);
      return Number.isFinite(parsed) ? parsed : undefined;
    };

    // Fields without `| z.literal('')` in the backend schema (registrationNumber,
    // phone, city, district, division) reject empty strings — omit them instead.
    updateMutation.mutate({
      companyName: editForm.companyName.trim(),
      tradeName: editForm.tradeName.trim(),
      businessType: editForm.businessType.trim(),
      registrationNumber: editForm.registrationNumber.trim() || undefined,
      taxId: editForm.taxId.trim(),
      website: editForm.website.trim(),
      email: editForm.email.trim(),
      phone: editForm.phone.trim() || undefined,
      alternatePhone: editForm.alternatePhone.trim(),
      logo: editForm.logo.trim(),
      address: editForm.address.trim(),
      city: editForm.city.trim() || undefined,
      district: editForm.district.trim() || undefined,
      division: editForm.division.trim() || undefined,
      postalCode: editForm.postalCode.trim(),
      googleMapsLink: editForm.googleMapsLink.trim(),
      latitude: numeric(editForm.latitude),
      longitude: numeric(editForm.longitude),
      verificationStatus: editForm.verificationStatus,
      rejectionReason: editForm.verificationStatus === 'REJECTED' ? editForm.rejectionReason.trim() : undefined,
      codEnabled: editForm.codEnabled,
      codLimit: numeric(editForm.codLimit),
      isActive: editForm.isActive,
      deliveryArea: editAddressSelection ?? undefined,
    });
  };

  const handleVerify = async () => {
    try {
      await verifyMerchant.mutateAsync(id!);
      toast({ title: 'Merchant verified successfully', type: "success" });
      setShowVerify(false);
    } catch (err) {
      toast({ title: serverError(err, 'Failed to verify merchant'), type: "error" });
    }
  };

  const handleReject = async () => {
    try {
      await rejectMerchant.mutateAsync({ id: id!, reason: rejectReason || undefined });
      toast({ title: 'Merchant verification rejected', type: 'success' });
      setShowReject(false);
      setRejectReason('');
    } catch (err) {
      toast({ title: serverError(err, 'Failed to reject merchant'), type: 'error' });
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    );
  }

if (isError) {
    return (
      <EmptyState
        title="Failed to load merchant"
        description="The merchant could not be loaded. Check the connection and try again."
        action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>}
      />
    );
  }


  if (!merchant) {
    return (
      <EmptyState
        title="Merchant not found"
        description="The merchant you are looking for does not exist."
        action={<Button variant="primary" onClick={() => navigate('/merchants')}>Back to Merchants</Button>}
      />
    );
  }


  return (
    <div className="space-y-6">
      <PageHeader
        title={merchant.companyName}
        subtitle={`Merchant since ${format(new Date(merchant.createdAt), 'MMMM yyyy')}`}
        onBack={() => navigate('/merchants')}
        actions={
          <div className="flex flex-wrap gap-2">
            {merchant.verificationStatus === 'PENDING' && (
              <>
                <Button variant="success" icon={<CheckCircle className="h-4 w-4" />} onClick={() => setShowVerify(true)}>
                  Verify Merchant
                </Button>
                <Button variant="danger" icon={<XCircle className="h-4 w-4" />} onClick={() => setShowReject(true)}>
                  Reject
                </Button>
              </>
            )}
            <Button variant="outline" icon={<Save className="h-4 w-4" />} onClick={openEdit}>Edit</Button>
            <Button variant={merchant.isActive ? 'danger' : 'success'} onClick={() => setShowToggle(true)}>
              {merchant.isActive ? 'Deactivate' : 'Activate'}
            </Button>
            <Button variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={() => setShowDelete(true)}>
              Delete
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard label="Wallet Balance" value={`৳${(wallet?.balance ?? 0).toLocaleString()}`} icon={<DollarSign className="h-5 w-5" />} />
        <StatCard label="Pending Balance" value={`৳${(wallet?.pendingBalance ?? 0).toLocaleString()}`} icon={<Clock className="h-5 w-5" />} />
        <StatCard label="Total Parcels" value={String(dashboard?.overview?.totalParcels ?? 0)} icon={<PackageCheck className="h-5 w-5" />} />
        <StatCard label="Delivered" value={String(dashboard?.overview?.deliveredTotal ?? 0)} icon={<CheckCircle className="h-5 w-5" />} />
        <StatCard label="Earnings This Month" value={`৳${Number(dashboard?.overview?.earningsThisMonth ?? 0).toLocaleString()}`} icon={<Receipt className="h-5 w-5" />} />
        <StatCard label="Pending Settlement" value={`৳${Number(earnings?.summary?.pendingSettlement ?? 0).toLocaleString()}`} icon={<Calculator className="h-5 w-5" />} />
        <StatCard label="COD Enabled" value={merchant.codEnabled ? 'Yes' : 'No'} icon={<FileText className="h-5 w-5" />} />
        <StatCard label="Verification" value={merchant.verificationStatus} icon={<Shield className="h-5 w-5" />} />
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabList>
          <Tab value="overview">Overview</Tab>
          <Tab value="activity">Activity</Tab>
          <Tab value="settlements">Settlements</Tab>
          <Tab value="addresses">Addresses</Tab>
          <Tab value="pricing">Pricing & Quote</Tab>
          <Tab value="contract">Contract & Credit</Tab>
          <Tab value="crm">CRM</Tab>
          <Tab value="labelDesign">Label Design</Tab>
          <Tab value="apiKeys">API Keys</Tab>
          <Tab value="webhooks">Webhooks</Tab>
          <Tab value="permissions">Permissions</Tab>
        </TabList>

        <TabPanel value="overview">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader><h3 className="text-lg font-semibold">Company Information</h3></CardHeader>
              <CardContent>
                <dl className="space-y-3 text-sm">
                  <div className="flex justify-between"><dt className="text-muted-foreground">Company Name</dt><dd className="text-foreground">{merchant.companyName}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted-foreground">Trade Name</dt><dd className="text-foreground">{merchant.tradeName || 'N/A'}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted-foreground">Business Type</dt><dd className="text-foreground">{merchant.businessType || 'N/A'}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted-foreground">Registration No.</dt><dd className="text-foreground">{merchant.registrationNumber || 'N/A'}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted-foreground">Tax ID</dt><dd className="text-foreground">{merchant.taxId || 'N/A'}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted-foreground">Phone</dt><dd className="text-foreground">{merchant.phone}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted-foreground">Alternate Phone</dt><dd className="text-foreground">{merchant.alternatePhone || 'N/A'}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted-foreground">Email</dt><dd className="text-foreground">{merchant.email || 'N/A'}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted-foreground">Website</dt><dd className="text-foreground">{merchant.website || 'N/A'}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted-foreground">Address</dt><dd className="text-right text-foreground">{merchant.address || 'N/A'}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted-foreground">Location</dt><dd className="text-foreground">{merchant.city}, {merchant.district}, {merchant.division}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted-foreground">Postal Code</dt><dd className="text-foreground">{merchant.postalCode || 'N/A'}</dd></div>
                  {merchant.googleMapsLink && (
                    <div className="flex justify-between"><dt className="text-muted-foreground">Google Maps</dt><dd><a href={merchant.googleMapsLink} target="_blank" rel="noreferrer" className="text-primary hover:underline">Open map</a></dd></div>
                  )}
                  <div className="flex justify-between"><dt className="text-muted-foreground">Status</dt><dd><StatusBadge status={merchant.verificationStatus} /></dd></div>
                  <div className="flex justify-between"><dt className="text-muted-foreground">Account Active</dt><dd className="text-foreground">{merchant.isActive ? 'Yes' : 'No'}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted-foreground">COD</dt><dd className="text-foreground">{merchant.codEnabled ? `Enabled${merchant.codLimit != null ? ` · ৳${merchant.codLimit}` : ''}` : 'Disabled'}</dd></div>
                  {merchant.verifiedAt && (
                    <div className="flex justify-between"><dt className="text-muted-foreground">Verified At</dt><dd className="text-foreground">{format(new Date(merchant.verifiedAt), 'MMM d, yyyy')}</dd></div>
                  )}
                  {merchant.rejectionReason && (
                    <div className="flex justify-between"><dt className="text-muted-foreground">Rejection Reason</dt><dd className="text-right text-foreground">{merchant.rejectionReason}</dd></div>
                  )}
                </dl>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><h3 className="text-lg font-semibold">Recent Activity</h3></CardHeader>
              <CardContent className="p-0">
                <ActivityTab userId={merchant.userId} />
              </CardContent>
            </Card>
          </div>

          <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-lg font-semibold">Linked Accounts</h3>
                    <p className="text-xs text-muted-foreground">Login accounts and sub-accounts that can act for this merchant.</p>
                  </div>
                  <Button variant="outline" size="sm" icon={<Shield className="h-4 w-4" />} onClick={() => setTab('permissions')}>
                    Permissions
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {(merchant.users || []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">No login account is linked to this merchant yet.</p>
                ) : (
                  <ul className="divide-y divide-border">
                    {(merchant.users || []).map((user: any) => (
                      <li key={user.id} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-foreground truncate">{user.fullName || 'Unknown'}</p>
                          <p className="text-xs text-muted-foreground">{user.phone}{user.email ? ` · ${user.email}` : ''}</p>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <Badge variant="blue">{(user.role || '').replace(/_/g, ' ')}</Badge>
                          <Badge variant={user.isActive === false ? 'gray' : 'green'}>{user.isActive === false ? 'Inactive' : 'Active'}</Badge>
                          <Badge variant="purple">{(user.permissions || []).length} perms</Badge>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <h3 className="text-lg font-semibold">Management</h3>
                  <p className="text-xs text-muted-foreground">Jump to any merchant control panel.</p>
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <Button variant="outline" size="sm" icon={<Key className="h-4 w-4" />} onClick={() => setTab('apiKeys')}>
                    API Keys ({(apiKeys || []).filter((k: any) => k.isActive).length})
                  </Button>
                  <Button variant="outline" size="sm" icon={<Webhook className="h-4 w-4" />} onClick={() => setTab('webhooks')}>
                    Webhooks ({(webhooks || []).filter((w: any) => w.isActive).length})
                  </Button>
                  <Button variant="outline" size="sm" icon={<MapPin className="h-4 w-4" />} onClick={() => setTab('addresses')}>
                    Addresses
                  </Button>
                  <Button variant="outline" size="sm" icon={<Percent className="h-4 w-4" />} onClick={() => setTab('pricing')}>
                    Pricing
                  </Button>
                  <Button variant="outline" size="sm" icon={<Printer className="h-4 w-4" />} onClick={() => setTab('labelDesign')}>
                    Label Design
                  </Button>
                  <Button variant="outline" size="sm" icon={<Receipt className="h-4 w-4" />} onClick={() => setTab('settlements')}>
                    Settlements
                  </Button>
                  <Button variant="outline" size="sm" icon={<Clock className="h-4 w-4" />} onClick={() => setTab('activity')}>
                    Activity
                  </Button>
                  <Button variant="outline" size="sm" icon={<Users className="h-4 w-4" />} onClick={() => setTab('permissions')}>
                    Permissions
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="mt-6">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold">KYC Documents</h3>
                  {merchant.rejectionReason && (
                    <span className="text-xs text-destructive">{merchant.rejectionReason}</span>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {(merchant.merchantDocuments || []).map((doc: any) => (
                    <a key={doc.id} href={doc.documentUrl} target="_blank" rel="noreferrer" className="group block">
                      <div className="relative overflow-hidden rounded-lg border border-border bg-muted">
                        <img src={doc.documentUrl} alt={doc.documentType} className="h-36 w-full object-cover transition-transform group-hover:scale-105" />
                        <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/40">
                          <span className="text-xs font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">View</span>
                        </div>
                      </div>
                      <p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <FileImage className="h-3.5 w-3.5" />
                        {doc.documentType}
                        <Badge variant={doc.verified ? 'green' : 'amber'}>{doc.verified ? 'Verified' : 'Pending review'}</Badge>
                      </p>
                    </a>
                  ))}
                  {(!merchant.merchantDocuments || merchant.merchantDocuments.length === 0) && (
                    <p className="text-sm text-muted-foreground">No KYC documents uploaded yet.</p>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabPanel>

        <TabPanel value="activity">
          <Card padding={false}>
            <ActivityTab userId={merchant.userId} />
          </Card>
        </TabPanel>

        <TabPanel value="settlements">
          <SettlementsTab merchantId={id!} />
        </TabPanel>

        <TabPanel value="addresses">
          <AddressesTab merchantId={id!} />
        </TabPanel>

        <TabPanel value="pricing">
          <PricingTab merchantId={id!} />
        </TabPanel>

        <TabPanel value="labelDesign">
          <LabelDesignTab merchantId={id!} />
        </TabPanel>

        <TabPanel value="apiKeys">
          <ApiKeysTab merchantId={id!} />
        </TabPanel>

        <TabPanel value="webhooks">
          <WebhooksTab merchantId={id!} />
        </TabPanel>

        <TabPanel value="permissions">
          <PermissionsManager users={merchant.users || []} onChanged={() => queryClient.invalidateQueries({ queryKey: ['merchant', id] })} />
        </TabPanel>

        <TabPanel value="contract">
          <ContractCreditTab merchantId={id!} />
        </TabPanel>

        <TabPanel value="crm">
          <CrmTab merchantId={id!} />
        </TabPanel>
      </Tabs>

      <ConfirmDialog
        open={showVerify}
        onClose={() => setShowVerify(false)}
        onConfirm={handleVerify}
        title="Verify Merchant"
        message="Are you sure you want to verify this merchant? They will gain access to all merchant features."
        variant="info"
        confirmLabel="Verify"
        isLoading={verifyMerchant.isPending}
      />

      <Modal open={showReject} onClose={() => setShowReject(false)} title="Reject Merchant Verification" size="md">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Rejecting this merchant will keep their account blocked from creating parcels until re-approved. You can add a reason for the rejection (shown to the merchant).
          </p>
          <Input
            label="Reason (optional)"
            placeholder="e.g. Invalid trade license"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
          />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowReject(false)}>Cancel</Button>
            <Button variant="danger" icon={<XCircle className="h-4 w-4" />} isLoading={rejectMerchant.isPending} onClick={handleReject}>
              Reject
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={showEdit} onClose={() => setShowEdit(false)} title="Edit Merchant" size="lg">
        <div className="space-y-5">
          <div>
            <h4 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Company</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input label="Company Name" value={editForm.companyName} onChange={setEditField('companyName')} />
              <Input label="Trade Name" value={editForm.tradeName} onChange={setEditField('tradeName')} />
              <Input label="Business Type" value={editForm.businessType} onChange={setEditField('businessType')} />
              <Input label="Registration Number" value={editForm.registrationNumber} onChange={setEditField('registrationNumber')} />
              <Input label="Tax ID" value={editForm.taxId} onChange={setEditField('taxId')} />
              <Input label="Website" value={editForm.website} onChange={setEditField('website')} placeholder="https://example.com" />
            </div>
          </div>

          <div>
            <h4 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Contact</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input label="Phone" value={editForm.phone} onChange={setEditField('phone')} placeholder="01XXXXXXXXX" />
              <Input label="Alternate Phone" value={editForm.alternatePhone} onChange={setEditField('alternatePhone')} placeholder="01XXXXXXXXX" />
              <Input label="Email" type="email" value={editForm.email} onChange={setEditField('email')} />
              <Input label="Logo URL" value={editForm.logo} onChange={setEditField('logo')} placeholder="https://.../logo.png" />
            </div>
          </div>

          <div>
            <h4 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Address</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <RecipientAddressInput
                  label="Address"
                  value={editForm.address}
                  onValueChange={(value) => setEditForm((prev) => ({ ...prev, address: value }))}
                  selection={editAddressSelection}
                  onSelectionChange={(selection) => {
                    setEditAddressSelection(selection);
                    if (!selection) return;
                    setEditForm((prev) => ({
                      ...prev,
                      division: selection.divisionName ?? prev.division,
                      district: selection.districtName ?? prev.district,
                      city: selection.thanaName ?? selection.upazilaName ?? selection.areaName ?? prev.city,
                      postalCode: selection.postalCode ?? prev.postalCode,
                      latitude: selection.latitude != null ? String(selection.latitude) : prev.latitude,
                      longitude: selection.longitude != null ? String(selection.longitude) : prev.longitude,
                    }));
                  }}
                  helperText="Type the full address. We will detect the division, district, thana, area and postal code for you."
                />
              </div>
              <Input label="City" value={editForm.city} onChange={setEditField('city')} />
              <Input label="District" value={editForm.district} onChange={setEditField('district')} />
              <Input label="Division" value={editForm.division} onChange={setEditField('division')} />
              <Input label="Postal Code" value={editForm.postalCode} onChange={setEditField('postalCode')} />
              <div className="md:col-span-2">
                <Input label="Google Maps Link" value={editForm.googleMapsLink} onChange={setEditField('googleMapsLink')} placeholder="https://maps.google.com/?q=..." />
              </div>
              <Input label="Latitude" type="number" step="any" min={-90} max={90} value={editForm.latitude} onChange={setEditField('latitude')} />
              <Input label="Longitude" type="number" step="any" min={-180} max={180} value={editForm.longitude} onChange={setEditField('longitude')} />
            </div>
          </div>

          <div>
            <h4 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Account</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Select
                label="Verification Status"
                placeholder=""
                value={editForm.verificationStatus}
                onChange={setEditField('verificationStatus')}
                options={[
                  { value: 'PENDING', label: 'Pending' },
                  { value: 'VERIFIED', label: 'Verified' },
                  { value: 'REJECTED', label: 'Rejected' },
                  { value: 'SUSPENDED', label: 'Suspended' },
                ]}
              />
              <Input label="COD Limit (৳)" type="number" min={0} value={editForm.codLimit} onChange={setEditField('codLimit')} />
              {editForm.verificationStatus === 'REJECTED' && (
                <div className="md:col-span-2">
                  <Input
                    label="Rejection Reason"
                    value={editForm.rejectionReason}
                    onChange={setEditField('rejectionReason')}
                    placeholder="Why was this merchant rejected?"
                  />
                </div>
              )}
              <label className="flex items-center gap-2 text-sm font-medium text-foreground">
                <input type="checkbox" checked={editForm.codEnabled} onChange={(e) => setEditForm({ ...editForm, codEnabled: e.target.checked })} className="rounded border-border text-primary focus:ring-primary" />
                COD Enabled
              </label>
              <label className="flex items-center gap-2 text-sm font-medium text-foreground">
                <input type="checkbox" checked={editForm.isActive} onChange={(e) => setEditForm({ ...editForm, isActive: e.target.checked })} className="rounded border-border text-primary focus:ring-primary" />
                Account Active
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowEdit(false)}>Cancel</Button>
            <Button variant="primary" icon={<Save className="h-4 w-4" />} isLoading={updateMutation.isPending}
              isDisabled={editForm.companyName.trim().length < 2 || (editForm.phone.trim() !== '' && editForm.phone.trim().length < 11)}
              onClick={handleUpdate}>Save Changes</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={showToggle}
        onClose={() => setShowToggle(false)}
        onConfirm={() => toggleMutation.mutate()}
        title={merchant.isActive ? 'Deactivate Merchant' : 'Activate Merchant'}
        message={merchant.isActive ? 'This merchant will not be able to create parcels or use services.' : 'This merchant will be able to create parcels again.'}
        variant={merchant.isActive ? 'danger' : 'info'}
        confirmLabel={merchant.isActive ? 'Deactivate' : 'Activate'}
        isLoading={toggleMutation.isPending}
      />

      <ConfirmDialog
        open={showDelete}
        onClose={() => setShowDelete(false)}
        onConfirm={() => deleteMutation.mutate()}
        title="Delete Merchant"
        message={`Are you sure you want to delete "${merchant.companyName}"? Their account will be deactivated and they will no longer appear in lists.`}
        variant="danger"
        confirmLabel="Delete"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
