import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient, useQuery, useMutation } from '@tanstack/react-query';
import { useHubs, usePagination, useDebounce } from '@crosscart/hooks';
import { DataTable, Button, PageHeader, Card, Badge, StatusBadge, Modal, Input, Select, ConfirmDialog, toast, RecipientAddressInput } from '@crosscart/ui';
import type { RecipientAddressSelection } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { Warehouse, Plus, MapPin, Phone, X, Pencil, Trash2, Save, Power, PowerOff, Users as UsersIcon } from 'lucide-react';
import { format } from 'date-fns';
import { hubsApi, usersApi } from '@crosscart/api-client';

const columnHelper = createColumnHelper<any>();

/** Surface the server's validation/business error message, else the fallback. */
const serverError = (err: any, fallback: string): string =>
  err?.response?.data?.message || err?.message || fallback;

const columns: any[] = [
  columnHelper.accessor('name', { header: 'Hub', cell: (info) => (
    <div className="flex items-center gap-3">
      <div className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center text-primary font-semibold text-sm">
        {info.getValue().charAt(0)}
      </div>
      <div>
        <p className="font-medium text-foreground">{info.getValue()}</p>
        <p className="text-xs text-muted-foreground">Code: {info.row.original.code}</p>
      </div>
    </div>
  )}),
  columnHelper.accessor('type', { header: 'Type', cell: (info) => (
    <Badge variant={info.getValue() === 'NATIONAL_HUB' ? 'purple' : info.getValue() === 'REGIONAL_HUB' ? 'blue' : 'blue'}>
      {info.getValue().replace(/_/g, ' ')}
    </Badge>
  )}),
  columnHelper.accessor('city', { header: 'Location', cell: (info) => `${info.getValue()}, ${info.row.original.district}` }),
  columnHelper.accessor('phone', { header: 'Phone', cell: (info) => (
    <div className="flex items-center gap-1">
      <Phone className="h-3.5 w-3.5 text-muted-foreground/70" />
      <span>{info.getValue()}</span>
    </div>
  )}),
  columnHelper.accessor('capacity', { header: 'Capacity', cell: (info) => info.getValue() ? `${info.getValue()} parcels` : '—' }),
  columnHelper.accessor('isActive', { header: 'Status', cell: (info) => (
    <Badge variant={info.getValue() ? 'green' : 'gray'}>{info.getValue() ? 'Active' : 'Inactive'}</Badge>
  )}),
  columnHelper.accessor('createdAt', { header: 'Created', cell: (info) => format(new Date(info.getValue()), 'MMM d, yyyy') }),
];

function HubMap({ hubs }: { hubs: any[] }) {
  const BOUNDS = { latMin: 20.5, latMax: 26.8, lngMin: 88.0, lngMax: 93.0 };
  const toX = (lng: number) => ((lng - BOUNDS.lngMin) / (BOUNDS.lngMax - BOUNDS.lngMin)) * 100;
  const toY = (lat: number) => 100 - ((lat - BOUNDS.latMin) / (BOUNDS.latMax - BOUNDS.latMin)) * 100;

  const positioned = hubs.map((h, i) => {
    const lng = h.longitude != null ? h.longitude : BOUNDS.lngMin + ((i * 1.7) % 5);
    const lat = h.latitude != null ? h.latitude : BOUNDS.latMax - ((i * 1.3) % 5);
    return { ...h, x: Math.max(5, Math.min(95, toX(lng))), y: Math.max(5, Math.min(95, toY(lat))) };
  });

  return (
    <div className="relative bg-muted rounded-xl border border-border overflow-hidden" style={{ height: '28rem' }}>
      {Array.from({ length: 8 }).map((_, row) => (
        <div key={row} className="absolute left-0 right-0 border-t border-border" style={{ top: `${row * 12.5}%` }} />
      ))}
      {Array.from({ length: 8 }).map((_, col) => (
        <div key={col} className="absolute top-0 bottom-0 border-l border-border" style={{ left: `${col * 12.5}%` }} />
      ))}
      {positioned.map((h: any) => (
        <div key={h.id} className="absolute -translate-x-1/2 -translate-y-full group" style={{ left: `${h.x}%`, top: `${h.y}%` }}>
          <div className="flex flex-col items-center">
            <div className="rounded-full bg-primary text-white text-xs font-semibold flex items-center justify-center shadow-md group-hover:scale-110 transition-transform" style={{ width: '1.75rem', height: '1.75rem' }}>
              {h.name?.charAt(0)}
            </div>
            <div className="w-px h-3 bg-border" />
            <div className="hidden group-hover:block absolute top-full left-1/2 -translate-x-1/2 bg-card border border-border rounded-lg shadow-lg px-2.5 py-1.5 text-xs z-10 min-w-max">
              <p className="font-medium text-foreground">{h.name}</p>
              <p className="text-muted-foreground">{h.city}, {h.district}</p>
              {h.latitude != null && <p className="text-muted-foreground/70">{h.latitude.toFixed(4)}, {h.longitude.toFixed(4)}</p>}
            </div>
          </div>
        </div>
      ))}
      <div className="absolute bottom-2 right-2 text-[11px] text-muted-foreground/70">Approximate positions based on hub coordinates</div>
    </div>
  );
}

export default function Hubs() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { page, setPage, queryParams } = usePagination();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search);
  const { data, isLoading, isError, refetch } = useHubs({ ...queryParams, search: debouncedSearch || undefined });
  const [showMap, setShowMap] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [deleting, setDeleting] = useState<any | null>(null);
  const [toggling, setToggling] = useState<any | null>(null);

  // ===== Per-hub staff management (HUB_MANAGER / HUB_OPERATOR) =====
  const [staffRow, setStaffRow] = useState<any | null>(null);
  const [assignUserId, setAssignUserId] = useState('');
  const [assignRoleValue, setAssignRoleValue] = useState('HUB_MANAGER');
  const [newStaff, setNewStaff] = useState({ fullName: '', phone: '', email: '', password: '', role: 'HUB_MANAGER' });

  // Staff currently attached to the selected hub.
  const staffQuery = useQuery({
    queryKey: ['users', 'hub-staff', staffRow?.id],
    enabled: !!staffRow,
    queryFn: async () => {
      const [managers, operators] = await Promise.all([
        usersApi.list({ hubId: staffRow.id, role: 'HUB_MANAGER', limit: 50 }),
        usersApi.list({ hubId: staffRow.id, role: 'HUB_OPERATOR', limit: 50 }),
      ]);
      return [...(managers.data ?? []), ...(operators.data ?? [])];
    },
  });

  // All hub staff platform-wide (to move someone into this hub).
  const candidatesQuery = useQuery({
    queryKey: ['users', 'hub-staff-candidates'],
    enabled: !!staffRow,
    queryFn: async () => {
      const [managers, operators] = await Promise.all([
        usersApi.list({ role: 'HUB_MANAGER', limit: 200 }),
        usersApi.list({ role: 'HUB_OPERATOR', limit: 200 }),
      ]);
      return [...(managers.data ?? []), ...(operators.data ?? [])];
    },
  });

  const assignStaffMutation = useMutation({
    mutationFn: (userId: string) => usersApi.assignRole(userId, assignRoleValue, staffRow!.id),
    onSuccess: () => {
      toast({ title: 'Staff assigned to hub', type: 'success' });
      setAssignUserId('');
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err: any) => toast({ title: err?.response?.data?.message || 'Failed to assign staff', type: 'error' }),
  });

  const createStaffMutation = useMutation({
    mutationFn: () => usersApi.create({
      fullName: newStaff.fullName.trim(),
      phone: newStaff.phone.trim(),
      email: newStaff.email.trim() || undefined,
      password: newStaff.password,
      role: newStaff.role,
      hubId: staffRow!.id,
    }),
    onSuccess: (_d: any) => {
      toast({ title: `${newStaff.role === 'HUB_MANAGER' ? 'Hub manager' : 'Hub operator'} created for ${staffRow?.name}`, type: 'success' });
      setNewStaff({ fullName: '', phone: '', email: '', password: '', role: 'HUB_MANAGER' });
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err: any) => toast({ title: err?.response?.data?.message || 'Failed to create staff account', type: 'error' }),
  });

  const unassignStaffMutation = useMutation({
    // Moving a staff off this hub requires attaching them to another hub,
    // which happens from the Users page or by re-assigning them elsewhere.
    mutationFn: (user: any) => usersApi.update(user.id, { isActive: false }),
    onSuccess: (_d: any, user: any) => {
      toast({ title: `${user.fullName} deactivated`, type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err: any) => toast({ title: err?.response?.data?.message || 'Failed to deactivate staff', type: 'error' }),
  });

  const [editForm, setEditForm] = useState({
    name: '', type: '', address: '', city: '', district: '', division: '', postalCode: '',
    phone: '', email: '', capacity: '', latitude: '', longitude: '', isActive: true,
  });

  const [form, setForm] = useState({
    name: '', code: '', type: '', address: '', city: '', district: '',
    division: '', postalCode: '', phone: '', email: '', capacity: '', latitude: '', longitude: '',
  });
  const [addressSelection, setAddressSelection] = useState<RecipientAddressSelection | null>(null);
  const [editAddressSelection, setEditAddressSelection] = useState<RecipientAddressSelection | null>(null);

  const setField = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((prev) => ({ ...prev, [key]: e.target.value }));
  };

  const createMutation = useMutation({
    mutationFn: () => hubsApi.create({
      ...form,
      capacity: form.capacity ? Number(form.capacity) : undefined,
      latitude: form.latitude ? Number(form.latitude) : undefined,
      longitude: form.longitude ? Number(form.longitude) : undefined,
      postalCode: form.postalCode || undefined,
      email: form.email || undefined,
      deliveryArea: addressSelection ?? undefined,
    }),
    onSuccess: () => {
      toast({ title: 'Hub created successfully', type: 'success' });
      setShowCreate(false);
      setForm({ name: '', code: '', type: '', address: '', city: '', district: '', division: '', postalCode: '', phone: '', email: '', capacity: '', latitude: '', longitude: '' });
      setAddressSelection(null);
      queryClient.invalidateQueries({ queryKey: ['hubs'] });
    },
    onError: (err: any) => toast({ title: serverError(err, 'Failed to create hub'), type: 'error' }),
  });

  const canSubmit = form.name.trim().length >= 2 && form.code.trim().length >= 1 && !!form.type && form.phone.trim().length >= 6 && form.city.trim().length >= 2 && form.district.trim().length >= 2 && form.division.trim().length >= 2 && form.address.trim().length >= 2;

  const openEdit = (row: any) => {
    setEditing(row);
    setEditAddressSelection(row.deliveryArea ?? null);
    setEditForm({
      name: row.name || '',
      type: row.type || '',
      address: row.address || '',
      city: row.city || '',
      district: row.district || '',
      division: row.division || '',
      postalCode: row.postalCode || '',
      phone: row.phone || '',
      email: row.email || '',
      capacity: row.capacity != null ? String(row.capacity) : '',
      latitude: row.latitude != null ? String(row.latitude) : '',
      longitude: row.longitude != null ? String(row.longitude) : '',
      isActive: row.isActive ?? true,
    });
  };

  const editMutation = useMutation({
    mutationFn: () => hubsApi.update(editing.id, {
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
      deliveryArea: editAddressSelection ?? undefined,
    }),
    onSuccess: () => {
      toast({ title: 'Hub updated', type: 'success' });
      setEditing(null);
      queryClient.invalidateQueries({ queryKey: ['hubs'] });
    },
    onError: (err: any) => toast({ title: serverError(err, 'Failed to update hub'), type: 'error' }),
  });

  const toggleMutation = useMutation({
    mutationFn: (row: any) => hubsApi.update(row.id, { isActive: !row.isActive }),
    onSuccess: () => {
      toast({ title: 'Hub status updated', type: 'success' });
      setToggling(null);
      queryClient.invalidateQueries({ queryKey: ['hubs'] });
    },
    onError: (err: any) => toast({ title: serverError(err, 'Failed to update hub status'), type: 'error' }),
  });

  const deleteMutation = useMutation({
    mutationFn: () => hubsApi.remove(deleting.id),
    onSuccess: () => {
      toast({ title: 'Hub deleted', type: 'success' });
      setDeleting(null);
      queryClient.invalidateQueries({ queryKey: ['hubs'] });
    },
    onError: (err: any) => toast({ title: serverError(err, 'Failed to delete hub'), type: 'error' }),
  });

  const renderActions = (row: any) => (
    <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
      <Button size="sm" variant="outline" icon={<UsersIcon className="h-3 w-3" />} title="Manage hub staff" onClick={() => { setStaffRow(row); setAssignUserId(''); setAssignRoleValue('HUB_MANAGER'); }} />
      <Button size="sm" variant="outline" icon={<Pencil className="h-3 w-3" />} title="Edit hub" onClick={() => openEdit(row)} />
      <Button size="sm" variant={row.isActive ? 'danger' : 'success'} icon={row.isActive ? <PowerOff className="h-3 w-3" /> : <Power className="h-3 w-3" />}
        title={row.isActive ? 'Deactivate hub' : 'Activate hub'} onClick={() => setToggling(row)} />
      <Button size="sm" variant="danger" icon={<Trash2 className="h-3.5 w-3.5" />} title="Delete hub"
        onClick={() => setDeleting(row)} />
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hubs"
        subtitle="Manage hub locations and operations"
        actions={
          <div className="flex gap-2">
            <Button variant="outline" icon={<MapPin className="h-4 w-4" />} onClick={() => setShowMap(true)}>
              View Map
            </Button>
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setShowCreate(true)}>
              Add Hub
            </Button>
          </div>
        }
      />

      <DataTable
        columns={columns.concat([columnHelper.display({ id: 'actions', header: 'Actions', cell: (info) => renderActions(info.row.original) })])}
        data={data?.data ?? []}
        isLoading={isLoading}
          isError={isError}
          onRetry={() => refetch()}
        total={data?.meta?.total}
        page={page}
        onPageChange={setPage}
        searchable
        searchPlaceholder="Search hubs by name, code, or city..."
        onSearch={(q) => { setSearch(q); setPage(1); }}
        onRowClick={(row) => navigate(`/hubs/${row.id}`)}
        emptyMessage="No hubs found"
      />

      <Modal open={showMap} onClose={() => setShowMap(false)} title="Hub Map" size="lg">
        {isLoading ? (
          <div className="h-96 flex items-center justify-center text-muted-foreground/70">Loading hub locations...</div>
        ) : (data?.data ?? []).length === 0 ? (
          <div className="h-96 flex items-center justify-center text-muted-foreground/70">No hubs to display on the map.</div>
        ) : (
          <HubMap hubs={data?.data ?? []} />
        )}
      </Modal>

      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Add Hub" size="lg">
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="Hub Name *" value={form.name} onChange={setField('name')} placeholder="e.g. Dhaka South Hub" />
            <Input label="Hub Code *" value={form.code} onChange={setField('code')} placeholder="e.g. DSH-01" />
            <Select
              label="Type *"
              placeholder="Select hub type"
              value={form.type}
              onChange={(e) => setForm((prev) => ({ ...prev, type: e.target.value }))}
              options={[
                { value: 'NATIONAL_HUB', label: 'National Hub' },
                { value: 'REGIONAL_HUB', label: 'Regional Hub' },
                { value: 'DELIVERY_STATION', label: 'Delivery Station' },
              ]}
            />
            <Input label="Phone *" value={form.phone} onChange={setField('phone')} placeholder="e.g. 017XXXXXXXX" />
            <Input label="Email" value={form.email} onChange={setField('email')} placeholder="hub@example.com" />
            <Input label="Capacity (parcels)" type="number" value={form.capacity} onChange={setField('capacity')} placeholder="e.g. 5000" />
            <div className="md:col-span-2">
              <RecipientAddressInput
                label="Hub Address"
                required
                value={form.address}
                onValueChange={(value) => setForm((prev) => ({ ...prev, address: value }))}
                selection={addressSelection}
                onSelectionChange={(selection) => {
                  setAddressSelection(selection);
                  if (!selection) return;
                  setForm((prev) => ({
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
            <Input label="City *" value={form.city} onChange={setField('city')} placeholder="e.g. Dhaka" />
            <Input label="District *" value={form.district} onChange={setField('district')} placeholder="e.g. Dhaka" />
            <Input label="Division *" value={form.division} onChange={setField('division')} placeholder="e.g. Dhaka" />
            <Input label="Postal Code" value={form.postalCode} onChange={setField('postalCode')} placeholder="Optional" />
            <Input label="Latitude" type="number" step="0.0001" value={form.latitude} onChange={setField('latitude')} placeholder="e.g. 23.8103" />
            <Input label="Longitude" type="number" step="0.0001" value={form.longitude} onChange={setField('longitude')} placeholder="e.g. 90.4125" />
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} isLoading={createMutation.isPending} isDisabled={!canSubmit} onClick={() => createMutation.mutate()}>
              Create Hub
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!editing} onClose={() => setEditing(null)} title="Edit Hub" size="lg">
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
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button variant="primary" icon={<Save className="h-4 w-4" />} isLoading={editMutation.isPending} isDisabled={editForm.name.trim().length < 2 || editForm.address.trim().length < 2} onClick={() => editMutation.mutate()}>Save Changes</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!toggling}
        onClose={() => setToggling(null)}
        onConfirm={() => toggling && toggleMutation.mutate(toggling)}
        title={toggling?.isActive ? 'Deactivate Hub' : 'Activate Hub'}
        message={`Are you sure you want to ${toggling?.isActive ? 'deactivate' : 'activate'} ${toggling?.name || 'this hub'}?`}
        variant={toggling?.isActive ? 'danger' : 'info'}
        confirmLabel={toggling?.isActive ? 'Deactivate' : 'Activate'}
        isLoading={toggleMutation.isPending}
      />

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleteMutation.mutate()}
        title="Delete Hub"
        message={`Are you sure you want to delete this hub? It will be deactivated and no longer appear in lists.`}
        variant="danger"
        confirmLabel="Delete"
        isLoading={deleteMutation.isPending}
      />

      <Modal open={!!staffRow} onClose={() => setStaffRow(null)} title={`Hub Staff — ${staffRow?.name || ''}`} size="lg">
        <div className="space-y-6">
          {/* Current staff of this hub */}
          <div>
            <h4 className="text-sm font-semibold text-foreground mb-2">Staff working at this hub</h4>
            {staffQuery.isLoading ? (
              <p className="text-sm text-muted-foreground py-3">Loading…</p>
            ) : (staffQuery.data ?? []).length === 0 ? (
              <p className="text-sm text-warning border border-warning/20 bg-warning/10 rounded-lg px-3 py-2">
                No hub manager / operator is assigned to this hub yet — staff cannot work in the hub panel until you assign them below.
              </p>
            ) : (
              <div className="space-y-2">
                {(staffQuery.data ?? []).map((u: any) => (
                  <div key={u.id} className="flex items-center justify-between rounded-lg border border-border bg-muted px-4 py-2.5">
                    <div>
                      <p className="text-sm font-medium text-foreground">{u.fullName}</p>
                      <p className="text-xs text-muted-foreground">
                        {u.phone} · <Badge variant={u.role === 'HUB_MANAGER' ? 'purple' : 'blue'}>{u.role.replace(/_/g, ' ')}</Badge>
                        {!u.isActive && <span className="ml-2 text-destructive">(inactive)</span>}
                      </p>
                    </div>
                    {u.isActive && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => unassignStaffMutation.mutate(u)}
                        isLoading={unassignStaffMutation.isPending}
                      >
                        Deactivate
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Assign an existing hub staff member from another hub */}
          <div className="rounded-xl border border-border p-4 space-y-3">
            <h4 className="text-sm font-semibold text-foreground">Assign existing staff to this hub</h4>
            <p className="text-xs text-muted-foreground">Pick any existing HUB_MANAGER / HUB_OPERATOR — they will be moved to this hub and signed out everywhere.</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2">
                <Select
                  label="Staff member"
                  value={assignUserId}
                  onChange={(e) => setAssignUserId(e.target.value)}
                  options={[
                    { value: '', label: 'Select a staff member…' },
                    ...(candidatesQuery.data ?? []).map((u: any) => ({
                      value: u.id,
                      label: `${u.fullName} (${u.role.replace(/_/g, ' ')})`,
                    })),
                  ]}
                />
              </div>
              <Select
                label="Role"
                value={assignRoleValue}
                onChange={(e) => setAssignRoleValue(e.target.value)}
                options={[
                  { value: 'HUB_MANAGER', label: 'Hub Manager' },
                  { value: 'HUB_OPERATOR', label: 'Hub Operator' },
                ]}
              />
            </div>
            <div className="flex justify-end">
              <Button
                variant="primary"
                isDisabled={!assignUserId}
                isLoading={assignStaffMutation.isPending}
                onClick={() => assignStaffMutation.mutate(assignUserId)}
              >
                Assign to this hub
              </Button>
            </div>
          </div>

          {/* Create a brand-new staff account directly under this hub */}
          <div className="rounded-xl border border-border p-4 space-y-3">
            <h4 className="text-sm font-semibold text-foreground">Or create a new staff account</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <Input label="Full Name *" value={newStaff.fullName} onChange={(e) => setNewStaff({ ...newStaff, fullName: e.target.value })} />
              <Input label="Phone *" value={newStaff.phone} onChange={(e) => setNewStaff({ ...newStaff, phone: e.target.value })} placeholder="01XXXXXXXXX" />
              <Input label="Email" type="email" value={newStaff.email} onChange={(e) => setNewStaff({ ...newStaff, email: e.target.value })} />
              <Input label="Password *" type="password" value={newStaff.password} onChange={(e) => setNewStaff({ ...newStaff, password: e.target.value })} placeholder="At least 8 characters" />
              <Select
                label="Role *"
                value={newStaff.role}
                onChange={(e) => setNewStaff({ ...newStaff, role: e.target.value })}
                options={[
                  { value: 'HUB_MANAGER', label: 'Hub Manager' },
                  { value: 'HUB_OPERATOR', label: 'Hub Operator' },
                ]}
              />
            </div>
            <div className="flex justify-end">
              <Button
                variant="primary"
                isDisabled={newStaff.fullName.trim().length < 2 || newStaff.phone.trim().length < 11 || newStaff.password.trim().length < 8}
                isLoading={createStaffMutation.isPending}
                onClick={() => createStaffMutation.mutate()}
              >
                Create staff for this hub
              </Button>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}

