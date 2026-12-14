import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { hubsApi } from '@crosscart/api-client';
import { usePagination } from '@crosscart/hooks';
import { Card, CardHeader, CardContent, PageHeader, Button, Badge, Tabs, TabList, Tab, TabPanel, Spinner, EmptyState, StatCard, DataTable, StatusBadge, Modal, Input, Select, ConfirmDialog, toast, RecipientAddressInput } from '@crosscart/ui';
import type { RecipientAddressSelection } from '@crosscart/ui';
import { format } from 'date-fns';
import { Warehouse, MapPin, Phone, Mail, Package, TrendingUp, ScanLine, Wallet, Truck, Pencil, Trash2, Save } from 'lucide-react';
import { createColumnHelper } from '@tanstack/react-table';
import PermissionsManager from '../components/PermissionsManager';

const columnHelper = createColumnHelper<any>();

/** Surface the server's validation/business error message, else the fallback. */
const serverError = (err: any, fallback: string): string =>
  err?.response?.data?.message || err?.message || fallback;

const inventoryColumns = [
  columnHelper.accessor('date', { header: 'Date', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy') : '—' }),
  columnHelper.accessor('totalInbound', { header: 'Inbound', cell: (info) => info.getValue() ?? 0 }),
  columnHelper.accessor('totalOutbound', { header: 'Outbound', cell: (info) => info.getValue() ?? 0 }),
  columnHelper.accessor('totalOnHand', { header: 'On Hand', cell: (info) => info.getValue() ?? 0 }),
  columnHelper.accessor('totalSorted', { header: 'Sorted', cell: (info) => info.getValue() ?? 0 }),
  columnHelper.accessor('totalReturned', { header: 'Returned', cell: (info) => info.getValue() ?? 0 }),
  columnHelper.accessor('capacityUtilization', { header: 'Utilization', cell: (info) => (info.getValue() != null ? `${info.getValue()}%` : '—') }),
];

const scanColumns = [
  columnHelper.accessor('scanType', { header: 'Scan Type', cell: (info) => <Badge variant="blue">{info.getValue()}</Badge> }),
  columnHelper.accessor('parcel.trackingNumber', { id: 'parcelTracking', header: 'Parcel', cell: (info) => info.getValue() || '—' }),
  columnHelper.accessor('parcel.status', { id: 'parcelStatus', header: 'Parcel Status', cell: (info) => info.getValue() ? <StatusBadge status={info.getValue()} /> : '—' }),
  columnHelper.accessor('location', { header: 'Location', cell: (info) => info.getValue() || '—' }),
  columnHelper.accessor('createdAt', { header: 'Time', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, h:mm a') : '—' }),
];

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2">
      <dt className="text-muted-foreground flex-shrink-0">{label}</dt>
      <dd className="text-foreground text-right">{value}</dd>
    </div>
  );
}

function InventoryTab({ hubId }: { hubId: string }) {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['hub-inventory', hubId],
    queryFn: () => hubsApi.getInventory(hubId),
    enabled: !!hubId,
  });
  const inventory = (data as any);
  const history = inventory?.history ?? [];

  if (isLoading) return <div className="flex justify-center py-8"><Spinner size="lg" /></div>;

  if (isError) {
    return <EmptyState title="Failed to load inventory" description="Inventory data could not be loaded for this hub. Please try again later." action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>} />;
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard label="Current On Hand" value={(inventory?.currentOnHand ?? 0).toLocaleString()} icon={<Package className="h-5 w-5" />} />
        <StatCard label="Capacity" value={inventory?.capacity ? `${inventory.capacity.toLocaleString()} parcels` : '—'} icon={<Warehouse className="h-5 w-5" />} />
        <StatCard label="Utilization" value={inventory?.capacity ? `${Math.min(100, Math.round((inventory.currentOnHand / inventory.capacity) * 100))}%` : '—'} icon={<TrendingUp className="h-5 w-5" />} />
      </div>

      <DataTable
        columns={inventoryColumns}
        data={history}
        total={history.length}
        emptyMessage="No inventory records yet"
      />
    </div>
  );
}

function ScansTab({ hubId }: { hubId: string }) {
  const { page, setPage, queryParams } = usePagination();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['hub-scans', hubId, queryParams],
    queryFn: () => hubsApi.getScans(hubId, queryParams),
    enabled: !!hubId,
  });

  if (isLoading) return <div className="flex justify-center py-8"><Spinner size="lg" /></div>;

  if (isError) {
    return <EmptyState title="Failed to load scans" description="Scan history could not be loaded for this hub. Please try again later." action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>} />;
  }

  return (
    <DataTable
      columns={scanColumns}
      data={data?.data ?? []}
      isLoading={isLoading}
      total={data?.meta?.total}
      page={page}
      onPageChange={setPage}
      emptyMessage="No scans recorded"
    />
  );
}

function CodTab({ hubId }: { hubId: string }) {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['hub-cod-summary', hubId],
    queryFn: () => hubsApi.getCodSummary(hubId),
    enabled: !!hubId,
  });
  const summary = (data as any);

  if (isLoading) return <div className="flex justify-center py-8"><Spinner size="lg" /></div>;
  if (isError) return <EmptyState title="Failed to load COD data" description="COD summary could not be loaded for this hub. Please try again later." action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>} />;
  if (!summary) return <EmptyState title="No COD data" description="COD summary is not available for this hub yet." />;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="COD Collected" value={`৳${(summary.totalCodCollected ?? 0).toLocaleString()}`} icon={<Wallet className="h-5 w-5 text-success" />} />
        <StatCard label="Deposited" value={`৳${(summary.totalDeposited ?? 0).toLocaleString()}`} icon={<Truck className="h-5 w-5 text-primary" />} />
        <StatCard label="Outstanding" value={`৳${(summary.outstanding ?? 0).toLocaleString()}`} icon={<Wallet className="h-5 w-5 text-warning" />} />
        <StatCard label="Pending at Hub" value={`৳${(summary.pendingAtHub ?? 0).toLocaleString()}`} icon={<Package className="h-5 w-5 text-destructive" />} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader><h3 className="text-lg font-semibold">COD Overview</h3></CardHeader>
          <CardContent>
            <dl className="divide-y divide-border text-sm">
              <InfoRow label="Active Riders" value={summary.riderCount ?? 0} />
              <InfoRow label="Pending Parcel Settlement" value={`${summary.pendingParcelCount ?? 0} parcels`} />
              <InfoRow label="Pending COD at Hub" value={`${summary.pendingAtHubCount ?? 0} parcels`} />
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><h3 className="text-lg font-semibold">Recent Deposits</h3></CardHeader>
          <CardContent>
            {(summary.recentDeposits ?? []).length === 0 ? (
              <EmptyState title="No deposits" description="No rider deposits recorded for this hub yet." />
            ) : (
              <ul className="divide-y divide-border">
                {(summary.recentDeposits ?? []).map((d: any) => (
                  <li key={d.id} className="flex items-center justify-between py-3">
                    <div>
                      <p className="text-sm font-medium text-foreground">{d.depositNumber || '—'}</p>
                      <p className="text-xs text-muted-foreground">
                        {d.method || '—'} · {d.createdAt ? format(new Date(d.createdAt), 'MMM d, yyyy') : '—'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-foreground">৳{(d.amount ?? 0).toLocaleString()}</span>
                      <Badge variant={d.status === 'APPROVED' ? 'green' : d.status === 'PENDING' ? 'amber' : 'red'}>{d.status}</Badge>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function HubDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data, isLoading } = useQuery({
    queryKey: ['hub-detail', id],
    queryFn: () => hubsApi.getById(id!),
    enabled: !!id,
  });
  const hub = (data as any);

  const { data: statsData, isLoading: statsLoading, isError: statsError, refetch: refetchStats } = useQuery({
    queryKey: ['hub-stats', id],
    queryFn: () => hubsApi.getStats(id!),
    enabled: !!id,
  });
  const stats = (statsData as any);

  const queryClient = useQueryClient();
  const [showEdit, setShowEdit] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [editForm, setEditForm] = useState({
    name: '', type: '', address: '', city: '', district: '', division: '', postalCode: '',
    phone: '', email: '', capacity: '', latitude: '', longitude: '', isActive: true,
  });
  const [addressSelection, setAddressSelection] = useState<RecipientAddressSelection | null>(null);

  const openEdit = () => {
    setAddressSelection(hub?.deliveryArea ?? null);
    setEditForm({
      name: hub?.name || '',
      type: hub?.type || '',
      address: hub?.address || '',
      city: hub?.city || '',
      district: hub?.district || '',
      division: hub?.division || '',
      postalCode: hub?.postalCode || '',
      phone: hub?.phone || '',
      email: hub?.email || '',
      capacity: hub?.capacity != null ? String(hub.capacity) : '',
      latitude: hub?.latitude != null ? String(hub.latitude) : '',
      longitude: hub?.longitude != null ? String(hub.longitude) : '',
      isActive: hub?.isActive ?? true,
    });
    setShowEdit(true);
  };

  const editMutation = useMutation({
    mutationFn: () => hubsApi.update(id!, {
      name: editForm.name.trim(),
      type: editForm.type || undefined,
      address: editForm.address.trim(),
      city: editForm.city.trim(),
      district: editForm.district.trim(),
      division: editForm.division.trim(),
      postalCode: editForm.postalCode.trim() || undefined,
      phone: editForm.phone.trim() || undefined,
      email: editForm.email.trim() || undefined,
      capacity: editForm.capacity !== '' ? Number(editForm.capacity) : undefined,
      latitude: editForm.latitude !== '' ? Number(editForm.latitude) : undefined,
      longitude: editForm.longitude !== '' ? Number(editForm.longitude) : undefined,
      isActive: editForm.isActive,
      deliveryArea: addressSelection ?? undefined,
    }),
    onSuccess: () => {
      toast({ title: 'Hub updated', type: 'success' });
      setShowEdit(false);
      queryClient.invalidateQueries({ queryKey: ['hub-detail', id] });
      queryClient.invalidateQueries({ queryKey: ['hub-stats', id] });
      queryClient.invalidateQueries({ queryKey: ['hubs'] });
    },
    onError: (err: any) => toast({ title: serverError(err, 'Failed to update hub'), type: 'error' }),
  });

  const deleteMutation = useMutation({
    mutationFn: () => hubsApi.remove(id!),
    onSuccess: () => { toast({ title: 'Hub deleted', type: 'success' }); navigate('/hubs'); },
    onError: (err: any) => toast({ title: serverError(err, 'Failed to delete hub'), type: 'error' }),
  });

  if (isLoading) {
    return <div className="flex items-center justify-center h-96"><Spinner size="lg" /></div>;
  }

  if (!hub) {
    return (
      <EmptyState
        title="Hub not found"
        description="The hub you are looking for does not exist."
        action={<Button variant="primary" onClick={() => navigate('/hubs')}>Back to Hubs</Button>}
      />
    );
  }

  const hubTypeBadge = hub.type === 'NATIONAL_HUB' ? 'purple' : hub.type === 'REGIONAL_HUB' ? 'blue' : 'blue';

  return (
    <div className="space-y-6">
      <PageHeader
        title={hub.name}
        subtitle={`${hub.code} · ${hub.city}, ${hub.district}`}
        onBack={() => navigate('/hubs')}
        actions={
          <div className="flex gap-2">
            <Badge variant={hubTypeBadge}>{hub.type?.replace(/_/g, ' ')}</Badge>
            <Button variant="outline" icon={<Pencil className="h-4 w-4" />} onClick={openEdit}>Edit</Button>
            <Button variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={() => setShowDelete(true)}>Delete</Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="On Hand Parcels" value={(stats?.currentOnHand ?? 0).toLocaleString()} icon={<Package className="h-5 w-5" />} />
        <StatCard label="Capacity Utilization" value={stats?.capacityUtilization != null ? `${stats.capacityUtilization}%` : '—'} icon={<TrendingUp className="h-5 w-5" />} />
        <StatCard label="Today Inbound" value={(stats?.today?.inbound ?? 0).toLocaleString()} icon={<Package className="h-5 w-5 text-primary" />} />
        <StatCard label="Today Outbound" value={(stats?.today?.outbound ?? 0).toLocaleString()} icon={<Truck className="h-5 w-5 text-success" />} />
      </div>

      <Tabs defaultValue="overview">
        <TabList>
          <Tab value="overview">Overview</Tab>
          <Tab value="inventory">Inventory</Tab>
          <Tab value="scans">Scans</Tab>
          <Tab value="cod">COD</Tab>
          <Tab value="permissions">Permissions</Tab>
        </TabList>

        <TabPanel value="overview">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-6">
              <Card>
                <CardHeader><h3 className="text-lg font-semibold">Hub Information</h3></CardHeader>
                <CardContent>
                  <dl className="divide-y divide-border text-sm">
                    <InfoRow label="Hub Name" value={hub.name} />
                    <InfoRow label="Code" value={hub.code} />
                    <InfoRow label="Type" value={hub.type?.replace(/_/g, ' ')} />
                    <InfoRow label="Address" value={<span className="flex items-center justify-end gap-1"><MapPin className="h-3.5 w-3.5 text-muted-foreground/70" />{hub.address}</span>} />
                    <InfoRow label="Location" value={`${hub.city}, ${hub.district}, ${hub.division}`} />
                    <InfoRow label="Postal Code" value={hub.postalCode || '—'} />
                    <InfoRow label="Phone" value={<span className="flex items-center justify-end gap-1"><Phone className="h-3.5 w-3.5 text-muted-foreground/70" />{hub.phone}</span>} />
                    <InfoRow label="Email" value={<span className="flex items-center justify-end gap-1"><Mail className="h-3.5 w-3.5 text-muted-foreground/70" />{hub.email || 'N/A'}</span>} />
                    <InfoRow label="Capacity" value={hub.capacity ? `${hub.capacity.toLocaleString()} parcels` : '—'} />
                    <InfoRow label="Status" value={<Badge variant={hub.isActive ? 'green' : 'gray'}>{hub.isActive ? 'Active' : 'Inactive'}</Badge>} />
                  </dl>
                </CardContent>
              </Card>

              <Card>
                <CardHeader><h3 className="text-lg font-semibold">Hierarchy</h3></CardHeader>
                <CardContent>
                  <dl className="divide-y divide-border text-sm">
                    <InfoRow label="Parent Hub" value={hub.parentHub ? `${hub.parentHub.name} (${hub.parentHub.code})` : '—'} />
                    <InfoRow label="Child Hubs" value={(hub.childHubs ?? []).length} />
                    <InfoRow label="Active Riders" value={(hub.riders ?? []).length} />
                  </dl>
                </CardContent>
              </Card>
            </div>

            <div className="space-y-6">
              <Card>
                <CardHeader><h3 className="text-lg font-semibold">Today's Activity</h3></CardHeader>
                <CardContent>
                  {statsLoading ? (
                    <div className="flex justify-center py-8"><Spinner size="lg" /></div>
                  ) : statsError || !stats ? (
                    <EmptyState title="No stats available" description="Statistics could not be loaded for this hub." action={<Button variant="outline" onClick={() => refetchStats()}>Retry</Button>} />
                  ) : (
                    <>
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        <div className="p-3 rounded-xl bg-muted">
                          <p className="text-xs text-muted-foreground">Inbound</p>
                          <p className="text-lg font-semibold text-foreground">{stats.today?.inbound ?? 0}</p>
                        </div>
                        <div className="p-3 rounded-xl bg-soft-green">
                          <p className="text-xs text-muted-foreground">Outbound</p>
                          <p className="text-lg font-semibold text-foreground">{stats.today?.outbound ?? 0}</p>
                        </div>
                        <div className="p-3 rounded-xl bg-soft-green">
                          <p className="text-xs text-muted-foreground">Sorted</p>
                          <p className="text-lg font-semibold text-foreground">{stats.today?.sorted ?? 0}</p>
                        </div>
                        <div className="p-3 rounded-xl bg-destructive/10">
                          <p className="text-xs text-muted-foreground">Returned</p>
                          <p className="text-lg font-semibold text-foreground">{stats.today?.returned ?? 0}</p>
                        </div>
                      </div>

                      <dl className="divide-y divide-border text-sm mt-4">
                        <InfoRow label="Pending Dispatch" value={`${stats.pendingDispatch ?? 0} parcels`} />
                        <InfoRow label="Pending Manifests" value={stats.pendingManifests ?? 0} />
                        <InfoRow label="Scans Today" value={stats.today?.scans ?? 0} />
                      </dl>
                    </>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader><h3 className="text-lg font-semibold">Top Destinations</h3></CardHeader>
                <CardContent>
                  {(stats?.topDestinations ?? []).length === 0 ? (
                    <EmptyState title="No destinations" description="No parcels are currently routed through this hub." />
                  ) : (
                    <ul className="space-y-2">
                      {(stats?.topDestinations ?? []).map((d: any, i: number) => (
                        <li key={i} className="flex items-center justify-between">
                          <span className="text-sm text-foreground">{d.name}</span>
                          <span className="text-sm font-medium text-foreground">{d.count} parcels</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader><h3 className="text-lg font-semibold">Recent Scans</h3></CardHeader>
                <CardContent>
                  {(stats?.recentScans ?? []).length === 0 ? (
                    <EmptyState title="No recent scans" description="Recent scan activity will appear here." />
                  ) : (
                    <ul className="divide-y divide-border">
                      {(stats?.recentScans ?? []).map((s: any) => (
                        <li key={s.id} className="flex items-center gap-3 py-2">
                          <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
                            <ScanLine className="h-4 w-4 text-primary" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-foreground truncate">{s.parcel?.trackingNumber || 'Unknown parcel'}</p>
                            <p className="text-xs text-muted-foreground">{s.scanType} · {s.location}</p>
                          </div>
                          <span className="text-xs text-muted-foreground/70 flex-shrink-0">{s.createdAt ? format(new Date(s.createdAt), 'h:mm a') : ''}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </TabPanel>

        <TabPanel value="inventory">
          <InventoryTab hubId={id!} />
        </TabPanel>

        <TabPanel value="scans">
          <ScansTab hubId={id!} />
        </TabPanel>

        <TabPanel value="cod">
          <CodTab hubId={id!} />
        </TabPanel>

        <TabPanel value="permissions">
          <PermissionsManager users={hub.users || []} onChanged={() => queryClient.invalidateQueries({ queryKey: ['hub-detail', id] })} />
        </TabPanel>
      </Tabs>

      <Modal open={showEdit} onClose={() => setShowEdit(false)} title="Edit Hub" size="lg">
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="Hub Name *" value={editForm.name} onChange={(e) => setEditForm((prev) => ({ ...prev, name: e.target.value }))} />
            <Select
              label="Type"
              placeholder="Select hub type"
              value={editForm.type}
              onChange={(e) => setEditForm((prev) => ({ ...prev, type: e.target.value }))}
              options={[
                { value: 'NATIONAL_HUB', label: 'National Hub' },
                { value: 'REGIONAL_HUB', label: 'Regional Hub' },
                { value: 'DELIVERY_STATION', label: 'Delivery Station' },
              ]}
            />
            <Input label="Phone" value={editForm.phone} onChange={(e) => setEditForm((prev) => ({ ...prev, phone: e.target.value }))} placeholder="e.g. 017XXXXXXXX" />
            <Input label="Email" type="email" value={editForm.email} onChange={(e) => setEditForm((prev) => ({ ...prev, email: e.target.value }))} placeholder="hub@example.com" />
            <Input label="Capacity (parcels)" type="number" min={0} value={editForm.capacity} onChange={(e) => setEditForm((prev) => ({ ...prev, capacity: e.target.value }))} placeholder="e.g. 5000" />
            <Input label="Postal Code" value={editForm.postalCode} onChange={(e) => setEditForm((prev) => ({ ...prev, postalCode: e.target.value }))} placeholder="Optional" />
            <div className="md:col-span-2">
              <RecipientAddressInput
                label="Hub Address"
                required
                value={editForm.address}
                onValueChange={(value) => setEditForm((prev) => ({ ...prev, address: value }))}
                selection={addressSelection}
                onSelectionChange={(selection) => {
                  setAddressSelection(selection);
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
                helperText="Type the full hub address. We will detect the division, district, thana, area and postal code for you."
              />
            </div>
            <Input label="City *" value={editForm.city} onChange={(e) => setEditForm((prev) => ({ ...prev, city: e.target.value }))} />
            <Input label="District *" value={editForm.district} onChange={(e) => setEditForm((prev) => ({ ...prev, district: e.target.value }))} />
            <Input label="Division *" value={editForm.division} onChange={(e) => setEditForm((prev) => ({ ...prev, division: e.target.value }))} />
            <Input label="Latitude" type="number" step="0.0001" value={editForm.latitude} onChange={(e) => setEditForm((prev) => ({ ...prev, latitude: e.target.value }))} />
            <Input label="Longitude" type="number" step="0.0001" value={editForm.longitude} onChange={(e) => setEditForm((prev) => ({ ...prev, longitude: e.target.value }))} />
            <label className="flex items-center gap-2 text-sm font-medium text-foreground md:col-span-2">
              <input type="checkbox" checked={editForm.isActive} onChange={(e) => setEditForm((prev) => ({ ...prev, isActive: e.target.checked }))} className="rounded border-border text-primary focus:ring-primary" />
              Hub Active
            </label>
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowEdit(false)}>Cancel</Button>
            <Button variant="primary" icon={<Save className="h-4 w-4" />} isLoading={editMutation.isPending} isDisabled={editForm.name.trim().length < 2 || editForm.address.trim().length < 2} onClick={() => editMutation.mutate()}>Save Changes</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={showDelete}
        onClose={() => setShowDelete(false)}
        onConfirm={() => deleteMutation.mutate()}
        title="Delete Hub"
        message="Are you sure you want to delete this hub? It will be deactivated and no longer appear in lists."
        variant="danger"
        confirmLabel="Delete"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
