import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { integrationsApi } from '@crosscart/api-client';
import {
  PageHeader, Card, CardContent, DataTable, Badge, Button, Input, Modal, Select, StatCard, Tabs, TabList, Tab, TabPanel, toast,
} from '@crosscart/ui';
import { ColumnDef } from '@tanstack/react-table';
import {
  CheckCircle2, Link2, RefreshCw, ShoppingBag, Trash2, Truck, XCircle,
} from 'lucide-react';
import { format } from 'date-fns';

interface ConnectionRow {
  id: string;
  provider: string;
  storeUrl?: string;
  merchantId?: string;
  status?: string;
  lastSyncAt?: string;
  lastSyncStatus?: string;
  createdAt?: string;
}

const PROVIDERS = ['SHOPIFY', 'WOOCOMMERCE'];

const statusVariant = (status?: string) => {
  if (status === 'ACTIVE' || status === 'CONNECTED' || status === 'SUCCESS') return 'green';
  if (status === 'ERROR' || status === 'FAILED' || status === 'DISCONNECTED') return 'red';
  return 'gray';
};

export default function Integrations() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState('storefronts');
  const [page, setPage] = useState(1);
  const [providerFilter, setProviderFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [logsTarget, setLogsTarget] = useState<ConnectionRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ConnectionRow | null>(null);

  const [courierForm, setCourierForm] = useState({ provider: 'PATHAO', parcelId: '' });
  const [courierResult, setCourierResult] = useState<any>(null);
  const [linksResult, setLinksResult] = useState<any>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['integrations', 'admin', page, providerFilter, statusFilter],
    queryFn: () => integrationsApi.adminList({
      page,
      limit: 20,
      ...(providerFilter ? { provider: providerFilter } : {}),
      ...(statusFilter ? { status: statusFilter } : {}),
    }),
  });

  const { data: providersData } = useQuery({
    queryKey: ['integrations', 'courier-providers'],
    queryFn: () => integrationsApi.courierProviders(),
  });

  const { data: logsData, isLoading: logsLoading } = useQuery({
    queryKey: ['integrations', 'logs', logsTarget?.id],
    queryFn: () => integrationsApi.syncLogs(logsTarget!.id, { limit: 50 }),
    enabled: !!logsTarget,
  });

  const sync = useMutation({
    mutationFn: (id: string) => integrationsApi.sync(id),
    onSuccess: (result: any) => {
      queryClient.invalidateQueries({ queryKey: ['integrations'] });
      toast.success('Sync finished', `${result?.imported ?? 0} imported, ${result?.skipped ?? 0} skipped, ${result?.failed ?? 0} failed`);
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => integrationsApi.remove(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['integrations'] });
      toast.success('Integration removed');
      setDeleteTarget(null);
    },
  });

  const bookCourier = useMutation({
    mutationFn: () => integrationsApi.bookCourier(courierForm.provider as any, courierForm.parcelId.trim()),
    onSuccess: (result: any) => {
      setCourierResult(result);
      toast.success('Courier booking created');
    },
  });

  const checkCourier = useMutation({
    mutationFn: () => integrationsApi.courierStatus(courierForm.provider as any, courierForm.parcelId.trim()),
    onSuccess: (result: any) => {
      setCourierResult(result);
      toast.success('Courier status refreshed');
    },
  });

  const loadLinks = useMutation({
    mutationFn: () => integrationsApi.courierLinks(courierForm.parcelId.trim(), { limit: 50 }),
    onSuccess: (result: any) => setLinksResult(result),
  });

  const connections: ConnectionRow[] = data?.data ?? [];
  const logs: any[] = logsData?.data ?? [];

  const counts = useMemo(
    () =>
      connections.reduce(
        (acc, row) => {
          if (row.status === 'ACTIVE' || row.status === 'CONNECTED') acc.active += 1;
          if (row.status === 'ERROR' || row.status === 'DISCONNECTED') acc.problem += 1;
          return acc;
        },
        { active: 0, problem: 0 },
      ),
    [connections],
  );

  const columns: ColumnDef<ConnectionRow>[] = [
    {
      header: 'Store',
      id: 'store',
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-foreground">{row.original.storeUrl || '—'}</p>
          <p className="font-mono text-xs text-muted-foreground">{row.original.merchantId || '—'}</p>
        </div>
      ),
    },
    {
      header: 'Provider',
      accessorKey: 'provider',
      cell: ({ row }) => <Badge variant="blue">{row.original.provider}</Badge>,
    },
    {
      header: 'Status',
      accessorKey: 'status',
      cell: ({ row }) => (
        <Badge variant={statusVariant(row.original.status) as any}>{row.original.status || 'UNKNOWN'}</Badge>
      ),
    },
    {
      header: 'Last sync',
      id: 'lastSync',
      cell: ({ row }) => (
        <div>
          <p className="text-sm text-foreground">{row.original.lastSyncAt ? format(new Date(row.original.lastSyncAt), 'MMM d, yyyy HH:mm') : 'Never'}</p>
          <p className="text-xs text-muted-foreground">{row.original.lastSyncStatus || ''}</p>
        </div>
      ),
    },
    {
      header: 'Actions',
      id: 'actions',
      cell: ({ row }) => (
        <div className="flex flex-wrap items-center gap-1">
          <Button
            size="sm"
            variant="outline"
            icon={<RefreshCw className="h-4 w-4" />}
            isLoading={sync.isPending && sync.variables === row.original.id}
            onClick={() => sync.mutate(row.original.id)}
          >
            Sync
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setLogsTarget(row.original)}>Logs</Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-red-600"
            icon={<Trash2 className="h-4 w-4" />}
            onClick={() => setDeleteTarget(row.original)}
          >
            Remove
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Integrations"
        subtitle="Storefront connections, order sync and courier partner bookings. Merchants connect their own stores from the merchant portal."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Connections (page)" value={connections.length} icon={<ShoppingBag className="h-5 w-5" />} />
        <StatCard label="Active" value={counts.active} icon={<CheckCircle2 className="h-5 w-5" />} />
        <StatCard label="Needs attention" value={counts.problem} icon={<XCircle className="h-5 w-5" />} />
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabList>
          <Tab value="storefronts">Storefronts</Tab>
          <Tab value="couriers">Courier Partners</Tab>
        </TabList>

        <TabPanel value="storefronts">
          <Card>
            <CardContent>
              <DataTable
                columns={columns}
                data={connections}
                isLoading={isLoading}
                isError={isError}
                onRetry={refetch}
                total={data?.meta?.total}
                page={page}
                onPageChange={setPage}
                pageSize={20}
                emptyMessage="No storefront integrations connected yet"
                toolbar={
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Select value={providerFilter} onChange={(event) => { setProviderFilter(event.target.value); setPage(1); }} className="w-full sm:w-48">
                      <option value="">All providers</option>
                      {PROVIDERS.map((provider) => <option key={provider} value={provider}>{provider}</option>)}
                    </Select>
                    <Select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }} className="w-full sm:w-44">
                      <option value="">All statuses</option>
                      <option value="ACTIVE">Active</option>
                      <option value="ERROR">Error</option>
                      <option value="DISCONNECTED">Disconnected</option>
                    </Select>
                  </div>
                }
              />
            </CardContent>
          </Card>
        </TabPanel>

        <TabPanel value="couriers">
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {['PATHAO', 'STEADFAST', 'REDX'].map((provider) => {
                const configured = Boolean((providersData as any)?.[provider]);
                return (
                  <Card key={provider}>
                    <CardContent className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <Truck className="h-6 w-6 text-primary" />
                        <div>
                          <p className="font-semibold text-foreground">{provider}</p>
                          <p className="text-xs text-muted-foreground">Courier partner</p>
                        </div>
                      </div>
                      <Badge variant={configured ? 'green' : 'gray'}>{configured ? 'Configured' : 'Not configured'}</Badge>
                    </CardContent>
                  </Card>
                );
              })}
            </div>

            <Card>
              <CardContent className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">Book or refresh a consignment</h3>
                  <p className="text-xs text-muted-foreground">Use the parcel ID; the provider credentials come from backend environment variables.</p>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Select value={courierForm.provider} onChange={(event) => setCourierForm({ ...courierForm, provider: event.target.value })}>
                    <option value="PATHAO">PATHAO</option>
                    <option value="STEADFAST">STEADFAST</option>
                    <option value="REDX">REDX</option>
                  </Select>
                  <Input
                    placeholder="Parcel ID"
                    value={courierForm.parcelId}
                    onChange={(event) => setCourierForm({ ...courierForm, parcelId: event.target.value })}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="primary"
                      isLoading={bookCourier.isPending}
                      disabled={!courierForm.parcelId.trim()}
                      onClick={() => bookCourier.mutate()}
                    >
                      Book
                    </Button>
                    <Button
                      variant="outline"
                      isLoading={checkCourier.isPending}
                      disabled={!courierForm.parcelId.trim()}
                      onClick={() => checkCourier.mutate()}
                    >
                      Status
                    </Button>
                    <Button
                      variant="ghost"
                      icon={<Link2 className="h-4 w-4" />}
                      isLoading={loadLinks.isPending}
                      disabled={!courierForm.parcelId.trim()}
                      onClick={() => loadLinks.mutate()}
                    >
                      Links
                    </Button>
                  </div>
                </div>
                {courierResult && (
                  <pre className="max-h-64 overflow-auto rounded-lg bg-muted/50 p-3 text-xs text-foreground">
                    {JSON.stringify(courierResult, null, 2)}
                  </pre>
                )}
                {linksResult && (
                  <div>
                    <p className="mb-1 text-xs font-medium text-muted-foreground">Courier links for this parcel</p>
                    <pre className="max-h-64 overflow-auto rounded-lg bg-muted/50 p-3 text-xs text-foreground">
                      {JSON.stringify(linksResult, null, 2)}
                    </pre>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabPanel>
      </Tabs>

      <Modal
        open={!!logsTarget}
        onClose={() => setLogsTarget(null)}
        title="Sync Logs"
        description={logsTarget ? `${logsTarget.provider} — ${logsTarget.storeUrl || logsTarget.id}` : ''}
        size="lg"
        footer={<Button variant="outline" onClick={() => setLogsTarget(null)}>Close</Button>}
      >
        {logsLoading ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Loading logs…</p>
        ) : logs.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No sync logs yet.</p>
        ) : (
          <div className="max-h-[55vh] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-muted/50 text-left text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Order</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Message</th>
                  <th className="px-3 py-2">When</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {logs.map((log: any) => (
                  <tr key={log.id || log._id}>
                    <td className="px-3 py-2 font-mono text-xs">{log.externalOrderId || log.orderId || '—'}</td>
                    <td className="px-3 py-2">
                      <Badge variant={log.status === 'SUCCESS' || log.status === 'IMPORTED' ? 'green' : log.status === 'FAILED' ? 'red' : 'gray'}>
                        {log.status || '—'}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">{log.message || log.error || '—'}</td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">
                      {log.createdAt ? format(new Date(log.createdAt), 'MMM d, HH:mm') : '—'}
                    </td>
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
        description={deleteTarget ? `${deleteTarget.provider} — ${deleteTarget.storeUrl || deleteTarget.id}` : ''}
        footer={
          <>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button
              variant="danger"
              isLoading={remove.isPending}
              icon={<Trash2 className="h-4 w-4" />}
              onClick={() => deleteTarget && remove.mutate(deleteTarget.id)}
            >
              Remove Connection
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted-foreground">
          Removing this connection stops future order syncs and deletes its sync logs. Imported parcels are kept.
        </p>
      </Modal>
    </div>
  );
}
