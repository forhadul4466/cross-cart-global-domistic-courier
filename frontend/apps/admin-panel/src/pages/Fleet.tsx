import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { hubsApi, ridersApi, vehiclesApi } from '@crosscart/api-client';
import { useDebounce, usePagination } from '@crosscart/hooks';
import {
  Badge, Button, Card, CardContent, ConfirmDialog, DataTable, Input, Modal, PageHeader, Select, Textarea, toast,
} from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { format } from 'date-fns';
import { Bike, CalendarClock, Pencil, Plus, Search, ShieldAlert, Trash2, Truck, UserCheck, Wrench } from 'lucide-react';

const columnHelper = createColumnHelper<any>();

const serverError = (err: any, fallback: string): string =>
  err?.response?.data?.message || err?.message || fallback;

const TYPES = ['MOTORCYCLE', 'BICYCLE', 'VAN', 'PICKUP', 'TRUCK', 'CAR', 'OTHER'];
const STATUSES = ['ACTIVE', 'MAINTENANCE', 'SUSPENDED', 'RETIRED'];
const OWNERSHIPS = ['COMPANY', 'RIDER', 'PARTNER'];

const EMPTY_FORM = {
  registrationNumber: '',
  type: 'MOTORCYCLE',
  brand: '',
  modelName: '',
  color: '',
  year: '',
  capacityKg: '',
  ownership: 'COMPANY',
  riderId: '',
  hubId: '',
  status: 'ACTIVE',
  insuranceProvider: '',
  insurancePolicyNo: '',
  insuranceExpiry: '',
  fitnessExpiry: '',
  taxTokenExpiry: '',
  registrationExpiry: '',
  nextMaintenanceAt: '',
  odometerKm: '',
  notes: '',
};

type FormState = typeof EMPTY_FORM;

function dateInput(value?: string | null) {
  if (!value) return '';
  try {
    return new Date(value).toISOString().slice(0, 10);
  } catch {
    return '';
  }
}

function fmtDate(value?: string | null) {
  if (!value) return '—';
  try {
    return format(new Date(value), 'dd MMM yyyy');
  } catch {
    return '—';
  }
}

const statusVariant = (status: string) => {
  if (status === 'ACTIVE') return 'green' as const;
  if (status === 'MAINTENANCE') return 'amber' as const;
  if (status === 'RETIRED') return 'gray' as const;
  return 'red' as const;
};

export default function Fleet() {
  const queryClient = useQueryClient();
  const { page, setPage, queryParams } = usePagination();
  const [searchText, setSearchText] = useState('');
  const search = useDebounce(searchText);
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>({ ...EMPTY_FORM });
  const [assigning, setAssigning] = useState<any | null>(null);
  const [assignRiderId, setAssignRiderId] = useState('');
  const [odometerStart, setOdometerStart] = useState('');
  const [maintenanceFor, setMaintenanceFor] = useState<any | null>(null);
  const [maintenance, setMaintenance] = useState({
    type: 'SERVICE',
    description: '',
    cost: '',
    odometerKm: '',
    vendor: '',
    performedAt: new Date().toISOString().slice(0, 10),
    nextDueAt: '',
    status: 'ACTIVE',
  });
  const [retiring, setRetiring] = useState<any | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['vehicles', page, status, type, search],
    queryFn: () => vehiclesApi.list({
      ...queryParams,
      status: status || undefined,
      type: type || undefined,
      search: search || undefined,
    }),
  });
  const { data: stats } = useQuery({ queryKey: ['vehicles', 'stats'], queryFn: () => vehiclesApi.stats() });
  const { data: ridersData } = useQuery({
    queryKey: ['riders-options'],
    queryFn: () => ridersApi.list({ page: 1, limit: 200 }),
    staleTime: 120_000,
  });
  const { data: hubsData } = useQuery({
    queryKey: ['hubs-options'],
    queryFn: () => hubsApi.list({ page: 1, limit: 100 }),
    staleTime: 120_000,
  });
  const riders = ridersData?.data ?? [];
  const hubs = hubsData?.data ?? [];
  const rows = data?.data ?? [];
  const meta: any = data?.meta ?? {};

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['vehicles'] });

  const createMutation = useMutation({
    mutationFn: (payload: any) => vehiclesApi.create(payload),
    onSuccess: () => { toast({ title: 'Vehicle added', type: 'success' }); closeForm(); refresh(); },
    onError: (err: any) => toast({ title: serverError(err, 'Could not add vehicle'), type: 'error' }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: any }) => vehiclesApi.update(id, payload),
    onSuccess: () => { toast({ title: 'Vehicle updated', type: 'success' }); closeForm(); refresh(); },
    onError: (err: any) => toast({ title: serverError(err, 'Could not update vehicle'), type: 'error' }),
  });

  const assignMutation = useMutation({
    mutationFn: ({ id }: { id: string }) => vehiclesApi.assign(id, {
      riderId: assignRiderId,
      odometerStart: odometerStart ? Number(odometerStart) : undefined,
    }),
    onSuccess: () => { toast({ title: 'Rider assigned', type: 'success' }); setAssigning(null); setAssignRiderId(''); setOdometerStart(''); refresh(); },
    onError: (err: any) => toast({ title: serverError(err, 'Could not assign rider'), type: 'error' }),
  });

  const unassignMutation = useMutation({
    mutationFn: (id: string) => vehiclesApi.unassign(id),
    onSuccess: () => { toast({ title: 'Rider unassigned', type: 'success' }); refresh(); },
    onError: (err: any) => toast({ title: serverError(err, 'Could not unassign rider'), type: 'error' }),
  });

  const maintenanceMutation = useMutation({
    mutationFn: ({ id }: { id: string }) => vehiclesApi.addMaintenance(id, {
      ...maintenance,
      cost: maintenance.cost ? Number(maintenance.cost) : undefined,
      odometerKm: maintenance.odometerKm ? Number(maintenance.odometerKm) : undefined,
      performedAt: maintenance.performedAt || undefined,
      nextDueAt: maintenance.nextDueAt || undefined,
    }),
    onSuccess: () => {
      toast({ title: 'Maintenance recorded', type: 'success' });
      setMaintenanceFor(null);
      refresh();
    },
    onError: (err: any) => toast({ title: serverError(err, 'Could not record maintenance'), type: 'error' }),
  });

  const retireMutation = useMutation({
    mutationFn: (id: string) => vehiclesApi.remove(id),
    onSuccess: () => { toast({ title: 'Vehicle retired', type: 'success' }); setRetiring(null); refresh(); },
    onError: (err: any) => toast({ title: serverError(err, 'Could not retire vehicle'), type: 'error' }),
  });

  const closeForm = () => {
    setShowForm(false);
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
  };

  const openCreate = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
    setShowForm(true);
  };

  const openEdit = (row: any) => {
    setEditingId(row.id);
    setForm({
      registrationNumber: row.registrationNumber ?? '',
      type: row.type ?? 'MOTORCYCLE',
      brand: row.brand ?? '',
      modelName: row.modelName ?? '',
      color: row.color ?? '',
      year: row.year != null ? String(row.year) : '',
      capacityKg: row.capacityKg != null ? String(row.capacityKg) : '',
      ownership: row.ownership ?? 'COMPANY',
      riderId: row.riderId ?? '',
      hubId: row.hubId ?? '',
      status: row.status ?? 'ACTIVE',
      insuranceProvider: row.insuranceProvider ?? '',
      insurancePolicyNo: row.insurancePolicyNo ?? '',
      insuranceExpiry: dateInput(row.insuranceExpiry),
      fitnessExpiry: dateInput(row.fitnessExpiry),
      taxTokenExpiry: dateInput(row.taxTokenExpiry),
      registrationExpiry: dateInput(row.registrationExpiry),
      nextMaintenanceAt: dateInput(row.nextMaintenanceAt),
      odometerKm: row.odometerKm != null ? String(row.odometerKm) : '',
      notes: row.notes ?? '',
    });
    setShowForm(true);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload: Record<string, any> = {
      ...form,
      year: form.year ? Number(form.year) : undefined,
      capacityKg: form.capacityKg ? Number(form.capacityKg) : undefined,
      odometerKm: form.odometerKm ? Number(form.odometerKm) : undefined,
      riderId: form.riderId || undefined,
      hubId: form.hubId || undefined,
      insuranceExpiry: form.insuranceExpiry || undefined,
      fitnessExpiry: form.fitnessExpiry || undefined,
      taxTokenExpiry: form.taxTokenExpiry || undefined,
      registrationExpiry: form.registrationExpiry || undefined,
      nextMaintenanceAt: form.nextMaintenanceAt || undefined,
    };
    if (editingId) updateMutation.mutate({ id: editingId, payload });
    else createMutation.mutate(payload);
  };

  const columns = useMemo(() => [
    columnHelper.accessor('registrationNumber', {
      header: 'Vehicle',
      cell: (info) => (
        <div>
          <p className="font-mono text-sm font-semibold">{info.getValue()}</p>
          <p className="text-xs text-muted-foreground">{[info.row.original.brand, info.row.original.modelName].filter(Boolean).join(' ') || info.row.original.type}</p>
        </div>
      ),
    }),
    columnHelper.accessor('type', {
      header: 'Type',
      cell: (info) => <Badge variant="blue">{String(info.getValue()).replace(/_/g, ' ')}</Badge>,
    }),
    columnHelper.accessor('rider.fullName', {
      header: 'Rider',
      cell: (info) => (
        <div>
          <p className="text-sm">{info.getValue() || 'Unassigned'}</p>
          {info.row.original.rider?.phone ? <p className="text-xs text-muted-foreground">{info.row.original.rider.phone}</p> : null}
        </div>
      ),
    }),
    columnHelper.accessor('hub.name', {
      header: 'Hub',
      cell: (info) => info.getValue() || '—',
    }),
    columnHelper.accessor('status', {
      header: 'Status',
      cell: (info) => <Badge variant={statusVariant(info.getValue())}>{String(info.getValue())}</Badge>,
    }),
    columnHelper.accessor('insuranceExpiry', {
      header: 'Insurance',
      cell: (info) => fmtDate(info.getValue()),
    }),
    columnHelper.accessor('nextMaintenanceAt', {
      header: 'Next service',
      cell: (info) => fmtDate(info.getValue()),
    }),
    columnHelper.display({
      id: 'actions',
      header: '',
      cell: (info) => {
        const row = info.row.original;
        return (
          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            <Button variant="ghost" size="xs" icon={<Pencil className="h-4 w-4" />} onClick={() => openEdit(row)} title="Edit" />
            <Button
              variant="ghost"
              size="xs"
              icon={<UserCheck className="h-4 w-4" />}
              title={row.riderId ? 'Reassign rider' : 'Assign rider'}
              onClick={() => { setAssigning(row); setAssignRiderId(row.riderId ?? ''); setOdometerStart(row.odometerKm != null ? String(row.odometerKm) : ''); }}
            />
            <Button
              variant="ghost"
              size="xs"
              icon={<Wrench className="h-4 w-4" />}
              title="Record maintenance"
              onClick={() => {
                setMaintenanceFor(row);
                setMaintenance({
                  type: 'SERVICE', description: '', cost: '', odometerKm: row.odometerKm != null ? String(row.odometerKm) : '',
                  vendor: '', performedAt: new Date().toISOString().slice(0, 10), nextDueAt: '', status: row.status ?? 'ACTIVE',
                });
              }}
            />
            <Button variant="ghost" size="xs" icon={<Trash2 className="h-4 w-4 text-destructive" />} title="Retire" onClick={() => setRetiring(row)} />
          </div>
        );
      },
    }),
  ], [riders.length]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fleet & Vehicles"
        subtitle="Company vehicles, rider assignments, document expiry and maintenance."
        actions={
          <Button icon={<Plus className="h-4 w-4" />} onClick={openCreate}>
            Add vehicle
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Fleet size', value: stats?.total ?? 0, icon: Truck },
          { label: 'Active', value: stats?.byStatus?.find((row: any) => row.status === 'ACTIVE')?.count ?? 0, icon: Bike },
          { label: 'Insurance due (30d)', value: stats?.expiring?.insurance ?? 0, icon: ShieldAlert },
          { label: 'Service due (30d)', value: stats?.expiring?.maintenance ?? 0, icon: CalendarClock },
        ].map((card) => (
          <Card key={card.label}>
            <CardContent className="flex items-center gap-3 p-5">
              <span className="rounded-xl bg-primary/10 p-2.5 text-primary"><card.icon className="h-5 w-5" /></span>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{card.label}</p>
                <p className="text-xl font-bold">{card.value}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <DataTable
        columns={columns}
        data={rows}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => refetch()}
        total={meta.total}
        page={page}
        onPageChange={setPage}
        emptyMessage="No vehicles match these filters"
        toolbar={
          <div className="flex w-full flex-col gap-2 sm:flex-row">
            <div className="relative sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Search vehicles"
                className="pl-9"
                placeholder="Plate, brand or policy"
                value={searchText}
                onChange={(e) => { setSearchText(e.target.value); setPage(1); }}
              />
            </div>
            <div className="sm:w-40">
              <Select
                aria-label="Filter by status"
                value={status}
                onChange={(e) => { setStatus(e.target.value); setPage(1); }}
                options={[{ value: '', label: 'All statuses' }, ...STATUSES.map((value) => ({ value, label: value }))]}
              />
            </div>
            <div className="sm:w-40">
              <Select
                aria-label="Filter by type"
                value={type}
                onChange={(e) => { setType(e.target.value); setPage(1); }}
                options={[{ value: '', label: 'All types' }, ...TYPES.map((value) => ({ value, label: value.replace(/_/g, ' ') }))]}
              />
            </div>
          </div>
        }
      />

      <Modal open={showForm} onClose={closeForm} title={editingId ? 'Edit vehicle' : 'Add vehicle'} size="lg">
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Input label="Registration *" value={form.registrationNumber} onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })} placeholder="DHAKA-METRO-LA-1234" required />
            <Select label="Type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} options={TYPES.map((value) => ({ value, label: value.replace(/_/g, ' ') }))} />
            <Select label="Ownership" value={form.ownership} onChange={(e) => setForm({ ...form, ownership: e.target.value })} options={OWNERSHIPS.map((value) => ({ value, label: value }))} />
            <Input label="Brand" value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} />
            <Input label="Model" value={form.modelName} onChange={(e) => setForm({ ...form, modelName: e.target.value })} />
            <Input label="Color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} />
            <Input label="Year" type="number" value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value })} />
            <Input label="Capacity (kg)" type="number" value={form.capacityKg} onChange={(e) => setForm({ ...form, capacityKg: e.target.value })} />
            <Input label="Odometer (km)" type="number" value={form.odometerKm} onChange={(e) => setForm({ ...form, odometerKm: e.target.value })} />
            <Select label="Hub" value={form.hubId} onChange={(e) => setForm({ ...form, hubId: e.target.value })} options={[{ value: '', label: 'No hub' }, ...hubs.map((hub: any) => ({ value: hub.id, label: hub.name }))]} />
            <Select label="Rider" value={form.riderId} onChange={(e) => setForm({ ...form, riderId: e.target.value })} options={[{ value: '', label: 'Unassigned' }, ...riders.map((rider: any) => ({ value: rider.id, label: [rider.user?.fullName, rider.phone].filter(Boolean).join(' — ') || rider.id }))]} />
            <Select label="Status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} options={STATUSES.map((value) => ({ value, label: value }))} />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Insurance provider" value={form.insuranceProvider} onChange={(e) => setForm({ ...form, insuranceProvider: e.target.value })} />
            <Input label="Policy number" value={form.insurancePolicyNo} onChange={(e) => setForm({ ...form, insurancePolicyNo: e.target.value })} />
            <Input label="Insurance expiry" type="date" value={form.insuranceExpiry} onChange={(e) => setForm({ ...form, insuranceExpiry: e.target.value })} />
            <Input label="Fitness expiry" type="date" value={form.fitnessExpiry} onChange={(e) => setForm({ ...form, fitnessExpiry: e.target.value })} />
            <Input label="Tax token expiry" type="date" value={form.taxTokenExpiry} onChange={(e) => setForm({ ...form, taxTokenExpiry: e.target.value })} />
            <Input label="Registration expiry" type="date" value={form.registrationExpiry} onChange={(e) => setForm({ ...form, registrationExpiry: e.target.value })} />
            <Input label="Next service due" type="date" value={form.nextMaintenanceAt} onChange={(e) => setForm({ ...form, nextMaintenanceAt: e.target.value })} />
          </div>

          <Textarea label="Notes" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />

          <div className="flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={closeForm}>Cancel</Button>
            <Button type="submit" isLoading={createMutation.isPending || updateMutation.isPending}>
              {editingId ? 'Save changes' : 'Add vehicle'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!assigning} onClose={() => setAssigning(null)} title="Assign rider" size="sm">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">{assigning?.registrationNumber}</p>
          <Select
            label="Rider *"
            value={assignRiderId}
            onChange={(e) => setAssignRiderId(e.target.value)}
            options={[{ value: '', label: 'Select a rider' }, ...riders.map((rider: any) => ({ value: rider.id, label: [rider.user?.fullName, rider.phone].filter(Boolean).join(' — ') || rider.id }))]}
          />
          <Input label="Odometer start (km)" type="number" value={odometerStart} onChange={(e) => setOdometerStart(e.target.value)} />
          {assigning?.riderId ? (
            <Button
              variant="outline"
              className="w-full"
              isLoading={unassignMutation.isPending}
              onClick={() => { unassignMutation.mutate(assigning.id); setAssigning(null); }}
            >
              Unassign current rider
            </Button>
          ) : null}
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setAssigning(null)}>Cancel</Button>
            <Button
              isLoading={assignMutation.isPending}
              isDisabled={!assignRiderId}
              onClick={() => assignMutation.mutate({ id: assigning.id })}
            >
              Assign
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!maintenanceFor} onClose={() => setMaintenanceFor(null)} title="Record maintenance" size="md">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">{maintenanceFor?.registrationNumber}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label="Type" value={maintenance.type} onChange={(e) => setMaintenance({ ...maintenance, type: e.target.value })} options={['SERVICE', 'REPAIR', 'INSPECTION', 'TYRE', 'INSURANCE', 'OTHER'].map((value) => ({ value, label: value }))} />
            <Input label="Vendor" value={maintenance.vendor} onChange={(e) => setMaintenance({ ...maintenance, vendor: e.target.value })} />
            <Input label="Cost (BDT)" type="number" value={maintenance.cost} onChange={(e) => setMaintenance({ ...maintenance, cost: e.target.value })} />
            <Input label="Odometer (km)" type="number" value={maintenance.odometerKm} onChange={(e) => setMaintenance({ ...maintenance, odometerKm: e.target.value })} />
            <Input label="Performed on" type="date" value={maintenance.performedAt} onChange={(e) => setMaintenance({ ...maintenance, performedAt: e.target.value })} />
            <Input label="Next due" type="date" value={maintenance.nextDueAt} onChange={(e) => setMaintenance({ ...maintenance, nextDueAt: e.target.value })} />
            <Select label="Vehicle status" value={maintenance.status} onChange={(e) => setMaintenance({ ...maintenance, status: e.target.value })} options={STATUSES.map((value) => ({ value, label: value }))} />
          </div>
          <Textarea label="Description" rows={2} value={maintenance.description} onChange={(e) => setMaintenance({ ...maintenance, description: e.target.value })} />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setMaintenanceFor(null)}>Cancel</Button>
            <Button isLoading={maintenanceMutation.isPending} onClick={() => maintenanceMutation.mutate({ id: maintenanceFor.id })}>
              Save record
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!retiring}
        onClose={() => setRetiring(null)}
        onConfirm={() => retiring && retireMutation.mutate(retiring.id)}
        title="Retire vehicle?"
        message={`${retiring?.registrationNumber ?? 'This vehicle'} will be removed from the active fleet and its rider assignment closed.`}
        confirmLabel="Retire vehicle"
        variant="danger"
        isLoading={retireMutation.isPending}
      />
    </div>
  );
}
