import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRiders, usePagination, useDebounce } from '@crosscart/hooks';
import { DataTable, Button, PageHeader, Card, Badge, StatusBadge, ConfirmDialog, EmptyState, Modal, Input, Select, toast } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { Truck, CheckCircle, XCircle, Star, Plus, Pencil, Trash2 } from 'lucide-react';
import { format } from 'date-fns';
import { ridersApi, hubsApi } from '@crosscart/api-client';
import { useQueryClient, useMutation, useQuery } from '@tanstack/react-query';

const columnHelper = createColumnHelper<any>();

/** Ratings can arrive as a number or an object ({ score }); never blank the table over it. */
function formatRating(value: unknown): string {
  const raw = value && typeof value === 'object' ? (value as any).score : value;
  const num = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(num) && num > 0 ? num.toFixed(1) : '—';
}

const columns = (): any[] => [
  columnHelper.accessor('user', { header: 'Rider', cell: (info) => (
    <div className="flex items-center gap-3">
      <div className="w-8 h-8 rounded-full bg-warning/10 flex items-center justify-center text-warning font-semibold text-sm">
        {info.getValue()?.fullName?.charAt(0) || '?'}
      </div>
      <div>
        <p className="font-medium text-foreground">{info.getValue()?.fullName || 'Unknown'}</p>
        <p className="text-xs text-muted-foreground">{info.getValue()?.phone || info.row.original.phone}</p>
      </div>
    </div>
  )}),
  columnHelper.accessor('vehicleType', { header: 'Vehicle', cell: (info) => info.getValue() || '—' }),
  columnHelper.accessor('hub', { header: 'Hub', cell: (info) => info.getValue()?.name || 'Unassigned' }),
  columnHelper.accessor('isVerified', { header: 'Verified', cell: (info) => (
    info.getValue() ? <Badge variant="green">Verified</Badge> : <Badge variant="amber">Pending</Badge>
  )}),
  columnHelper.accessor('status', { header: 'Status', cell: (info) => <StatusBadge status={info.getValue()} /> }),
  columnHelper.accessor('rating', { header: 'Rating', cell: (info) => (
    <div className="flex items-center gap-1">
      <Star className="h-3.5 w-3.5 text-warning fill-warning" />
      <span>{formatRating(info.getValue())}</span>
    </div>
  )}),
  columnHelper.accessor('totalDeliveries', { header: 'Deliveries', cell: (info) => info.getValue()?.toLocaleString() || '0' }),
];

export default function Riders() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { page, setPage, queryParams } = usePagination();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search);
  const { data, isLoading, isError, refetch } = useRiders({ ...queryParams, search: debouncedSearch || undefined });
  const [verifyId, setVerifyId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [deleting, setDeleting] = useState<any | null>(null);

  const [editForm, setEditForm] = useState({
    alternatePhone: '', vehicleType: '', vehicleRegNo: '', drivingLicense: '', emergencyContact: '', hubId: '',
  });

  const { data: hubsData } = useQuery({
    queryKey: ['hubs', { page: 1, limit: 100 }],
    queryFn: () => hubsApi.list({ page: 1, limit: 100 }),
  });
  const hubs = hubsData?.data ?? [];

  const [form, setForm] = useState({
    fullName: '', phone: '', alternatePhone: '', vehicleType: '', vehicleRegNo: '',
    drivingLicense: '', nidNumber: '', emergencyContact: '', hubId: '', password: '',
  });

  const setField = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((prev) => ({ ...prev, [key]: e.target.value }));
  };

  const createMutation = useMutation({
    mutationFn: () => ridersApi.create({
      ...form,
      user: { fullName: form.fullName, password: form.password },
    }),
    onSuccess: () => {
      toast({ title: 'Rider created successfully', type: 'success' });
      setShowCreate(false);
      setForm({ fullName: '', phone: '', alternatePhone: '', vehicleType: '', vehicleRegNo: '', drivingLicense: '', nidNumber: '', emergencyContact: '', hubId: '', password: '' });
      queryClient.invalidateQueries({ queryKey: ['riders'] });
    },
    onError: () => toast({ title: 'Failed to create rider', type: 'error' }),
  });

  const handleVerify = async () => {
    if (!verifyId) return;
    try {
      await ridersApi.verify(verifyId);
      toast({ title: 'Rider approved successfully', type: "success" });
      queryClient.invalidateQueries({ queryKey: ['riders'] });
      setVerifyId(null);
    } catch {
      toast({ title: 'Failed to approve rider', type: "error" });
    }
  };

  const openEdit = (row: any) => {
    setEditing(row);
    setEditForm({
      alternatePhone: row.alternatePhone || '',
      vehicleType: row.vehicleType || '',
      vehicleRegNo: row.vehicleRegNo || '',
      drivingLicense: row.drivingLicense || '',
      emergencyContact: row.emergencyContact || '',
      hubId: row.hubId || (row.hub?.id) || '',
    });
  };

  const editMutation = useMutation({
    mutationFn: () => {
      const data: Record<string, any> = {
        alternatePhone: editForm.alternatePhone.trim() || undefined,
        vehicleType: editForm.vehicleType || undefined,
        vehicleRegNo: editForm.vehicleRegNo.trim() || undefined,
        drivingLicense: editForm.drivingLicense.trim() || undefined,
        emergencyContact: editForm.emergencyContact.trim() || undefined,
      };
      if (editForm.hubId) data.hubId = editForm.hubId;
      return ridersApi.update(editing.id, data);
    },
    onSuccess: () => {
      toast({ title: 'Rider updated', type: 'success' });
      setEditing(null);
      queryClient.invalidateQueries({ queryKey: ['riders'] });
    },
    onError: () => toast({ title: 'Failed to update rider', type: 'error' }),
  });

  const deleteMutation = useMutation({
    mutationFn: () => ridersApi.remove(deleting.id),
    onSuccess: () => {
      toast({ title: 'Rider deleted', type: 'success' });
      setDeleting(null);
      queryClient.invalidateQueries({ queryKey: ['riders'] });
    },
    onError: () => toast({ title: 'Failed to delete rider', type: 'error' }),
  });

  const renderActions = (row: any) => (
    <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
      {!row.isVerified && (
        <Button size="sm" variant="success" icon={<CheckCircle className="h-3 w-3" />} title="Approve rider"
          onClick={() => setVerifyId(row.id)} />
      )}
      <Button size="sm" variant="outline" icon={<Pencil className="h-3 w-3" />} title="Edit rider" onClick={() => openEdit(row)} />
      <Button size="sm" variant="danger" icon={<Trash2 className="h-3.5 w-3.5" />} title="Delete rider"
        onClick={() => setDeleting(row)} />
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Riders"
        subtitle="Manage delivery riders and their verification"
        actions={
          <Button variant="primary" icon={<Truck className="h-4 w-4" />} onClick={() => setShowCreate(true)}>
            Add Rider
          </Button>
        }
      />

      <DataTable
        columns={columns().concat([columnHelper.display({ id: 'actions', header: 'Actions', cell: (info) => renderActions(info.row.original) })])}
        data={data?.data ?? []}
        isLoading={isLoading}
          isError={isError}
          onRetry={() => refetch()}
        total={data?.meta?.total}
        page={page}
        onPageChange={setPage}
        searchable
        searchPlaceholder="Search riders by name or phone..."
        onSearch={(q) => { setSearch(q); setPage(1); }}
        onRowClick={(row) => navigate(`/riders/${row.id}`)}
        emptyMessage="No riders found"
      />

      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Add Rider" size="lg">
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="Phone *" value={form.phone} onChange={setField('phone')} placeholder="01XXXXXXXXX" />
            <Input label="Alternate Phone" value={form.alternatePhone} onChange={setField('alternatePhone')} placeholder="Optional" />
            <div className="rounded-xl bg-warning/10 border border-warning/20 p-4 md:col-span-2">
              <p className="text-sm font-medium text-warning mb-3">Login Account</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input label="Full Name *" value={form.fullName} onChange={setField('fullName')} placeholder="Rider full name" />
                <Input label="Login Password *" type="password" value={form.password} onChange={setField('password')} placeholder="At least 8 characters" />
              </div>
              <p className="text-xs text-warning mt-2">This creates a rider login (phone + password). Permissions can be managed from the rider detail page.</p>
            </div>
            <Select
              label="Vehicle Type"
              placeholder="Select vehicle type"
              value={form.vehicleType}
              onChange={(e) => setForm((prev) => ({ ...prev, vehicleType: e.target.value }))}
              options={[
                { value: 'BIKE', label: 'Bike' },
                { value: 'CYCLE', label: 'Cycle' },
                { value: 'VAN', label: 'Van' },
                { value: 'CAR', label: 'Car' },
              ]}
            />
            <Input label="Vehicle Reg No" value={form.vehicleRegNo} onChange={setField('vehicleRegNo')} placeholder="e.g. DHAKA-11-1234" />
            <Select
              label="Assigned Hub"
              placeholder="Select a hub"
              value={form.hubId}
              onChange={(e) => setForm((prev) => ({ ...prev, hubId: e.target.value }))}
              options={hubs.map((h: any) => ({ value: h.id, label: `${h.name} (${h.code})` }))}
            />
            <Input label="Driving License" value={form.drivingLicense} onChange={setField('drivingLicense')} placeholder="Optional" />
            <Input label="NID Number" value={form.nidNumber} onChange={setField('nidNumber')} placeholder="Optional" />
            <div className="md:col-span-2">
              <Input label="Emergency Contact" value={form.emergencyContact} onChange={setField('emergencyContact')} placeholder="Optional" />
            </div>
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} isLoading={createMutation.isPending} isDisabled={form.phone.trim().length < 11 || form.fullName.trim().length < 2 || form.password.trim().length < 8} onClick={() => createMutation.mutate()}>
              Create Rider
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!verifyId}
        onClose={() => setVerifyId(null)}
        onConfirm={handleVerify}
        title="Approve Rider"
        message="Are you sure you want to approve this rider? They will be able to accept delivery assignments."
        variant="info"
        confirmLabel="Approve"
      />

      <Modal open={!!editing} onClose={() => setEditing(null)} title="Edit Rider" size="lg">
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Select
              label="Vehicle Type"
              placeholder="Select vehicle type"
              value={editForm.vehicleType}
              onChange={(e) => setEditForm((prev) => ({ ...prev, vehicleType: e.target.value }))}
              options={[
                { value: 'BIKE', label: 'Bike' },
                { value: 'CYCLE', label: 'Cycle' },
                { value: 'VAN', label: 'Van' },
                { value: 'CAR', label: 'Car' },
              ]}
            />
            <Input label="Vehicle Reg No" value={editForm.vehicleRegNo} onChange={(e) => setEditForm((prev) => ({ ...prev, vehicleRegNo: e.target.value }))} placeholder="e.g. DHAKA-11-1234" />
            <Input label="Alternate Phone" value={editForm.alternatePhone} onChange={(e) => setEditForm((prev) => ({ ...prev, alternatePhone: e.target.value }))} placeholder="Optional" />
            <Input label="Driving License" value={editForm.drivingLicense} onChange={(e) => setEditForm((prev) => ({ ...prev, drivingLicense: e.target.value }))} placeholder="Optional" />
            <Input label="Emergency Contact" value={editForm.emergencyContact} onChange={(e) => setEditForm((prev) => ({ ...prev, emergencyContact: e.target.value }))} placeholder="Optional" />
            <Select
              label="Assigned Hub"
              placeholder="Select a hub"
              value={editForm.hubId}
              onChange={(e) => setEditForm((prev) => ({ ...prev, hubId: e.target.value }))}
              options={hubs.map((h: any) => ({ value: h.id, label: `${h.name} (${h.code})` }))}
            />
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button variant="primary" icon={<Pencil className="h-4 w-4" />} isLoading={editMutation.isPending} onClick={() => editMutation.mutate()}>Save Changes</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleteMutation.mutate()}
        title="Delete Rider"
        message={`Are you sure you want to delete this rider? Their account will be deactivated and they will no longer appear in lists.`}
        variant="danger"
        confirmLabel="Delete"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}

