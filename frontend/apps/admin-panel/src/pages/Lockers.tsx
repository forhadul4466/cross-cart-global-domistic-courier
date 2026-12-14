import React, { useState } from 'react';
import { useLockers, useLockerOccupancy, useCreateLocker, useUpdateLocker, useDeleteLocker, useUpdateLockerCompartments, useUpdateLockerStatus, usePagination } from '@crosscart/hooks';
import { DataTable, Button, PageHeader, Card, CardContent, Badge, StatusBadge, Modal, Input, Select, Spinner, StatCard, toast, RecipientAddressInput, ConfirmDialog, LockerCompartmentsEditor } from '@crosscart/ui';
import type { RecipientAddressSelection } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { lockersApi, parcelsApi } from '@crosscart/api-client';
import { config } from '@crosscart/config';
import { Plus, Warehouse, Box, CheckCircle, Lock, KeyRound, Power, PowerOff, PackagePlus, Search, X, Pencil, Trash2, Monitor, Copy } from 'lucide-react';

const COMPARTMENT_SIZES = [
  { value: '', label: 'Any Size' },
  { value: 'SMALL', label: 'Small' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'LARGE', label: 'Large' },
  { value: 'XLARGE', label: 'Extra large' },
];

export default function Lockers() {
  const qc = useQueryClient();
  const { page, setPage, queryParams } = usePagination();
  const { data, isLoading, isError, refetch } = useLockers(queryParams);
  const { data: stats, isLoading: statsLoading } = useLockerOccupancy();
  const createLocker = useCreateLocker();
  const updateLocker = useUpdateLocker();
  const deleteLocker = useDeleteLocker();
  const updateCompartments = useUpdateLockerCompartments();
  const updateStatus = useUpdateLockerStatus();

  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({ code: '', name: '', address: '', city: '', district: '', division: '', postalCode: '', totalSlots: '', lockerFee: '' });
  const [addressSelection, setAddressSelection] = useState<RecipientAddressSelection | null>(null);
  const [editRow, setEditRow] = useState<any>(null);
  const [editForm, setEditForm] = useState({ name: '', address: '', city: '', district: '', division: '', postalCode: '', totalSlots: '', lockerFee: '' });
  const [editAddressSelection, setEditAddressSelection] = useState<RecipientAddressSelection | null>(null);
  const [compartmentRow, setCompartmentRow] = useState<any>(null);
  const [compartmentLoading, setCompartmentLoading] = useState(false);
  const [deleteRow, setDeleteRow] = useState<any>(null);
  const [deleting, setDeleting] = useState(false);
  const [unlockingId, setUnlockingId] = useState<string | null>(null);
  const [statusUpdatingId, setStatusUpdatingId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ type: 'unlock' | 'maintenance'; locker: any } | null>(null);

  const [pairRow, setPairRow] = useState<any>(null);
  const [pairing, setPairing] = useState<any>(null);
  const [pairingLoading, setPairingLoading] = useState(false);
  const [revoking, setRevoking] = useState(false);

  const [assignRow, setAssignRow] = useState<any>(null);
  const [assignParcel, setAssignParcel] = useState<any>(null);
  const [assignSize, setAssignSize] = useState('');
  const [assignSearch, setAssignSearch] = useState('');
  const [assignResult, setAssignResult] = useState<any>(null);
  const assignSearchQuery = useQuery({
    queryKey: ['lockers', 'parcel-search', assignSearch],
    queryFn: () => parcelsApi.list({
      search: assignSearch || undefined,
      limit: 10,
      statuses: 'CREATED,SORTED,IN_TRANSIT,ARRIVED_DESTINATION_HUB',
    }),
    enabled: !!assignRow,
  });
  const assignMutation = useMutation({
    mutationFn: () => lockersApi.assignCompartment(assignRow.id, { parcelId: assignParcel.id, size: assignSize || undefined }),
    onSuccess: (res: any) => {
      setAssignResult(res);
      setAssignParcel(null); setAssignSize(''); setAssignSearch('');
      toast({ title: 'Parcel assigned to locker', description: `Compartment ${res.compartment} · ${res.locker}`, type: 'success' });
      qc.invalidateQueries({ queryKey: ['lockers'] });
    },
    onError: (err: any) => toast({ title: err?.response?.data?.message || 'Failed to assign parcel', type: 'error' }),
  });

  const columnHelper = createColumnHelper<any>();

  const handleCreate = async () => {
    const missing: string[] = [];
    if (createForm.code.trim().length < 3) missing.push('Code (min 3 characters)');
    if (createForm.name.trim().length < 2) missing.push('Name (min 2 characters)');
    if (createForm.address.trim().length < 5) missing.push('Address');
    if (createForm.city.trim().length < 2) missing.push('City');
    if (createForm.district.trim().length < 2) missing.push('District');
    if (createForm.division.trim().length < 2) missing.push('Division');
    if (!createForm.totalSlots || Number(createForm.totalSlots) < 1) missing.push('Capacity');
    if (missing.length) {
      toast({ title: 'Missing required fields', description: `Please fill in: ${missing.join(', ')}.`, type: 'error' });
      return;
    }
    try {
      await createLocker.mutateAsync({
        code: createForm.code.trim(),
        name: createForm.name.trim(),
        address: createForm.address.trim(),
        city: createForm.city.trim(),
        district: createForm.district.trim(),
        division: createForm.division.trim(),
        postalCode: createForm.postalCode.trim() || undefined,
        totalSlots: Number(createForm.totalSlots),
        lockerFee: Number(createForm.lockerFee) || 0,
        deliveryArea: addressSelection ?? undefined,
      });
      toast({ title: 'Locker created', type: 'success' });
      setShowCreate(false);
      setCreateForm({ code: '', name: '', address: '', city: '', district: '', division: '', postalCode: '', totalSlots: '', lockerFee: '' });
      setAddressSelection(null);
    } catch (err: any) {
      toast({ title: err?.response?.data?.message || 'Failed to create locker', type: 'error' });
    }
  };

  const handleToggleStatus = async (locker: any) => {
    if (statusUpdatingId) return;
    setStatusUpdatingId(locker.id);
    try {
      const next = locker.status === 'MAINTENANCE' ? 'AVAILABLE' : 'MAINTENANCE';
      await updateStatus.mutateAsync({ id: locker.id, status: next });
      toast({ title: next === 'MAINTENANCE' ? 'Locker moved to maintenance' : 'Locker set active', type: 'success' });
    } catch (err: any) {
      toast({ title: err?.response?.data?.message || 'Failed to update locker status', type: 'error' });
    } finally {
      setStatusUpdatingId(null);
    }
  };

  const handleUnlock = async (locker: any) => {
    if (unlockingId) return;
    setUnlockingId(locker.id);
    try {
      let target = locker;
      if (!target.compartments?.length) {
        const detail = await lockersApi.getById(target.id);
        target = detail;
      }
      const occupied = (target.compartments ?? []).find((c: any) => c.status === 'OCCUPIED');
      const compartmentId = occupied?.id;
      if (!compartmentId) {
        toast({ title: 'No occupied compartment', description: 'There is no stored parcel to release in this locker.', type: 'error' });
        return;
      }
      await lockersApi.unlockCompartment(target.id, compartmentId, {});
      qc.invalidateQueries({ queryKey: ['lockers'] });
      toast({ title: 'Compartment unlocked', type: 'success' });
    } catch (err: any) {
      toast({ title: err?.response?.data?.message || 'Failed to unlock compartment', type: 'error' });
    } finally {
      setUnlockingId(null);
    }
  };

  const openEdit = (locker: any) => {
    setEditRow(locker);
    setEditAddressSelection(locker.deliveryArea ?? null);
    setEditForm({
      name: locker.name ?? '',
      address: locker.address ?? '',
      city: locker.city ?? '',
      district: locker.district ?? '',
      division: locker.division ?? '',
      postalCode: locker.postalCode ?? '',
      totalSlots: locker.totalSlots != null ? String(locker.totalSlots) : '',
      lockerFee: locker.lockerFee != null ? String(locker.lockerFee) : '',
    });
  };

  const openCompartments = async (locker: any) => {
    setCompartmentRow({ ...locker, compartments: [] });
    setCompartmentLoading(true);
    try {
      const detail = await lockersApi.getById(locker.id);
      setCompartmentRow(detail);
    } catch (err: any) {
      setCompartmentRow(null);
      toast({ title: err?.response?.data?.message || 'Failed to load compartments', type: 'error' });
    } finally {
      setCompartmentLoading(false);
    }
  };

  const handleCompartmentsSave = async (updates: Array<{ id: string; size?: string; isActive?: boolean }>) => {
    if (!compartmentRow) return;
    try {
      const detail = await updateCompartments.mutateAsync({ id: compartmentRow.id, compartments: updates });
      setCompartmentRow(detail);
      toast({ title: 'Compartment setup updated', type: 'success' });
    } catch (err: any) {
      toast({ title: err?.response?.data?.message || 'Failed to update compartments', type: 'error' });
    }
  };

  const handleEditSave = async () => {
    if (!editRow) return;
    const data: Record<string, any> = {
      name: editForm.name.trim(),
      address: editForm.address.trim(),
      city: editForm.city.trim(),
      district: editForm.district.trim(),
      division: editForm.division.trim(),
      postalCode: editForm.postalCode.trim() || undefined,
      lockerFee: Number(editForm.lockerFee) || 0,
      deliveryArea: editAddressSelection ?? undefined,
    };
    if (editForm.totalSlots && Number(editForm.totalSlots) > 0) data.totalSlots = Number(editForm.totalSlots);
    try {
      await updateLocker.mutateAsync({ id: editRow.id, data });
      toast({ title: 'Locker updated', type: 'success' });
      setEditRow(null);
    } catch (err: any) {
      toast({ title: err?.response?.data?.message || 'Failed to update locker', type: 'error' });
    }
  };

  const handleDelete = async () => {
    if (!deleteRow) return;
    setDeleting(true);
    try {
      await deleteLocker.mutateAsync(deleteRow.id);
      toast({ title: 'Locker deleted', type: 'success' });
      setDeleteRow(null);
    } catch (err: any) {
      toast({ title: err?.response?.data?.message || 'Failed to delete locker', description: 'A locker cannot be deleted while parcels are stored in it.', type: 'error' });
    } finally {
      setDeleting(false);
    }
  };

  const openPairDisplay = (locker: any) => {
    setPairRow(locker);
    setPairing(null);
  };

  const handleGeneratePairing = async () => {
    if (!pairRow || pairingLoading) return;
    setPairingLoading(true);
    try {
      const result = await lockersApi.pairingCode(pairRow.id);
      setPairing(result);
      qc.invalidateQueries({ queryKey: ['lockers'] });
      toast({ title: 'Pairing code generated', description: 'Enter it on the locker display within 15 minutes.', type: 'success' });
    } catch (err: any) {
      toast({ title: err?.response?.data?.message || 'Failed to generate pairing code', type: 'error' });
    } finally {
      setPairingLoading(false);
    }
  };

  const handleRevokeDisplay = async () => {
    if (!pairRow || revoking) return;
    setRevoking(true);
    try {
      await lockersApi.revokeKiosk(pairRow.id);
      setPairing(null);
      setPairRow({ ...pairRow, kioskPaired: false });
      qc.invalidateQueries({ queryKey: ['lockers'] });
      toast({ title: 'Display access revoked', type: 'success' });
    } catch (err: any) {
      toast({ title: err?.response?.data?.message || 'Failed to revoke display', type: 'error' });
    } finally {
      setRevoking(false);
    }
  };

  const copyPairingDetails = async () => {
    if (!pairing) return;
    const text = [
      `Locker: ${pairing.lockerCode} (${pairing.lockerName})`,
      `Pairing code: ${pairing.pairingCode}`,
      `Staff PIN: ${pairing.staffPin}`,
      `Display: ${config.lockerPanelUrl}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: 'Pairing details copied', type: 'success' });
    } catch {
      toast({ title: 'Could not copy', description: 'Select the codes and copy them manually.', type: 'error' });
    }
  };

  const columns = [
    columnHelper.accessor('name', {
      header: 'Name',
      cell: (info) => (
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center text-primary font-semibold text-sm">
            {info.getValue()?.charAt(0) || 'L'}
          </div>
          <div>
            <p className="font-medium text-foreground">{info.getValue()}</p>
            <p className="text-xs text-muted-foreground">Code: {info.row.original.code}</p>
            {info.row.original.kioskPaired ? (
              <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                <Monitor className="h-3 w-3" /> Display linked
              </span>
            ) : null}
          </div>
        </div>
      ),
    }),
    columnHelper.accessor('address', {
      header: 'Location',
      cell: (info) => {
        const locker = info.row.original;
        const parts = [locker.address, locker.city, locker.district].filter(Boolean);
        return parts.length ? parts.join(', ') : '—';
      },
    }),
    columnHelper.accessor('type', {
      header: 'Type',
      cell: (info) => {
        const locker = info.row.original;
        const isTemp = locker.temperature != null;
        return <Badge variant={isTemp ? 'blue' : 'gray'}>{isTemp ? 'Temperature Controlled' : 'Standard'}</Badge>;
      },
    }),
    columnHelper.accessor('totalSlots', {
      header: 'Capacity',
      cell: (info) => `${info.getValue() ?? '—'} compartments`,
    }),
    columnHelper.accessor('occupiedSlots', {
      header: 'Occupied',
      cell: (info) => {
        const locker = info.row.original;
        const occupied = locker.occupiedSlots ?? ((locker.totalSlots - locker.availableSlots) || 0);
        return <span>{occupied} / {locker.totalSlots ?? '—'}</span>;
      },
    }),
    columnHelper.accessor('status', {
      header: 'Status',
      cell: (info) => <StatusBadge status={info.getValue()} />,
    }),
    columnHelper.display({
      id: 'actions',
      header: '',
      cell: (info) => {
        const locker = info.row.original;
        const isMaintenance = locker.status === 'MAINTENANCE';
        return (
          <div className="flex gap-1">
            <Button
              size="sm"
              variant="outline"
              icon={<Monitor className="h-3.5 w-3.5" />}
              title="Pair smart locker display"
              onClick={() => openPairDisplay(locker)}
            />
            <Button
              size="sm"
              variant="outline"
              icon={<Box className="h-3.5 w-3.5" />}
              title="Set compartment sizes"
              onClick={() => void openCompartments(locker)}
            />
            <Button
              size="sm"
              variant="outline"
              icon={<Pencil className="h-3.5 w-3.5" />}
              title="Edit locker"
              onClick={() => openEdit(locker)}
            />
            <Button
              size="sm"
              variant="outline"
              icon={<Trash2 className="h-3.5 w-3.5 text-destructive" />}
              title="Delete locker"
              onClick={() => setDeleteRow(locker)}
            />
            <Button
              size="sm"
              variant="outline"
              icon={<PackagePlus className="h-3.5 w-3.5" />}
              title="Assign parcel to compartment"
              onClick={() => { setAssignRow(locker); setAssignParcel(null); setAssignSize(''); setAssignSearch(''); setAssignResult(null); }}
            />
            <Button
              size="sm"
              variant="outline"
              icon={<KeyRound className="h-3.5 w-3.5" />}
              title="Staff override: open first occupied compartment"
              onClick={() => setConfirmAction({ type: 'unlock', locker })}
              isLoading={unlockingId === locker.id}
            />
            <Button
              size="sm"
              variant={isMaintenance ? 'success' : 'danger'}
              icon={isMaintenance ? <Power className="h-3.5 w-3.5" /> : <PowerOff className="h-3.5 w-3.5" />}
              title={isMaintenance ? 'Set locker active' : 'Set locker to maintenance'}
              onClick={() => setConfirmAction({ type: 'maintenance', locker })}
              isLoading={statusUpdatingId === locker.id}
            />
          </div>
        );
      },
    }),
  ];

  const summary = stats?.summary;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Locker Management"
        subtitle="Manage parcel lockers, compartments, and occupancy"
        actions={
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setShowCreate(true)}>
            Add Locker
          </Button>
        }
      />

      {statsLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i}>
              <CardContent>
                <div className="h-4 w-24 bg-muted rounded animate-pulse" />
                <div className="h-8 w-16 bg-muted rounded animate-pulse mt-2" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <StatCard label="Total Lockers" value={summary?.totalLockers ?? 0} icon={<Warehouse className="h-5 w-5" />} />
          <StatCard label="Total Compartments" value={summary?.totalSlots ?? 0} icon={<Box className="h-5 w-5" />} />
          <StatCard label="Available" value={summary?.totalAvailable ?? 0} icon={<CheckCircle className="h-5 w-5" />} />
          <StatCard label="Occupied" value={summary?.totalOccupied ?? 0} icon={<Lock className="h-5 w-5" />} />
        </div>
      )}

      <DataTable
        columns={columns}
        data={data?.data ?? []}
        isLoading={isLoading}
          isError={isError}
          onRetry={() => refetch()}
        total={data?.meta?.total}
        page={page}
        onPageChange={setPage}
        emptyMessage="No lockers found"
      />

      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Add Locker" size="md">
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="Code *" placeholder="e.g. LKR-DHK-001" value={createForm.code} onChange={(e) => setCreateForm({ ...createForm, code: e.target.value })} />
            <Input label="Name *" placeholder="e.g. Dhanmondi Locker" value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} />
            <div className="md:col-span-2">
              <RecipientAddressInput
                label="Locker Address"
                required
                value={createForm.address}
                onValueChange={(value) => setCreateForm((prev) => ({ ...prev, address: value }))}
                selection={addressSelection}
                onSelectionChange={(selection) => {
                  setAddressSelection(selection);
                  if (!selection) return;
                  setCreateForm((prev) => ({
                    ...prev,
                    division: selection.divisionName ?? prev.division,
                    district: selection.districtName ?? prev.district,
                    city: selection.thanaName ?? selection.upazilaName ?? selection.areaName ?? prev.city,
                    postalCode: selection.postalCode ?? prev.postalCode,
                  }));
                }}
                helperText="Type the full locker address. We will detect the division, district, thana, area and postal code for you."
              />
            </div>
            <Input label="City *" placeholder="e.g. Dhaka" value={createForm.city} onChange={(e) => setCreateForm({ ...createForm, city: e.target.value })} />
            <Input label="District *" placeholder="e.g. Dhaka" value={createForm.district} onChange={(e) => setCreateForm({ ...createForm, district: e.target.value })} />
            <Input label="Division *" placeholder="e.g. Dhaka" value={createForm.division} onChange={(e) => setCreateForm({ ...createForm, division: e.target.value })} />
            <Input label="Capacity (Compartments) *" type="number" min={1} placeholder="e.g. 40" value={createForm.totalSlots} onChange={(e) => setCreateForm({ ...createForm, totalSlots: e.target.value })} />
            <Input label="Locker fee (৳ per leg)" type="number" min={0} placeholder="e.g. 30" value={createForm.lockerFee} onChange={(e) => setCreateForm({ ...createForm, lockerFee: e.target.value })} />
          </div>
          <p className="text-xs text-muted-foreground">The fee is charged once per locker leg. The sender or receiver can be selected as payer at parcel booking.</p>
          <p className="text-xs text-muted-foreground">
            Compartments are auto-generated in mixed sizes (Small/Medium/Large/XL) when the locker is created.
            Use the compartment setup button afterwards to set each A1, A10, ... cell individually.
          </p>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleCreate} isLoading={createLocker.isPending}>Create</Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={!!assignRow}
        onClose={() => { setAssignRow(null); setAssignParcel(null); setAssignSize(''); setAssignSearch(''); setAssignResult(null); }}
        title={`Assign Parcel — ${assignRow?.name || ''}`}
        size="md"
      >
        {assignResult ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center">
              <p className="text-sm font-medium text-emerald-800">
                Parcel stored in compartment <span className="font-mono text-lg font-bold">{assignResult.compartment}</span>
              </p>
              <p className="mt-1 text-xs text-emerald-700">
                Tracking {assignResult.trackingNumber} · {assignResult.locker}
              </p>
              <p className="mt-3 text-xs font-medium uppercase tracking-wide text-emerald-700">Pickup PIN</p>
              <p className="font-mono text-3xl font-bold tracking-[0.3em] text-emerald-900">{assignResult.code}</p>
              <p className="mt-2 text-xs text-emerald-700/80">
                The recipient receives this by SMS when the provider is configured. Otherwise share this PIN with them.
              </p>
            </div>
            <div className="flex justify-end">
              <Button variant="primary" onClick={() => { setAssignRow(null); setAssignResult(null); }}>Done</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground/70" />
              <Input className="pl-9" aria-label="Search parcel by tracking number" placeholder="Search parcel by tracking number..." value={assignSearch} onChange={(e) => setAssignSearch(e.target.value)} />
            </div>
            <div className="rounded-xl border border-border divide-y divide-border max-h-44 overflow-y-auto">
              {(assignSearchQuery.data?.data ?? []).map((p: any) => (
                <button key={p.id} type="button"
                  onClick={() => setAssignParcel(p)}
                  className={`w-full flex items-center justify-between px-4 py-2 text-left text-sm hover:bg-accent ${assignParcel?.id === p.id ? 'bg-soft-green' : ''}`}>
                  <span>
                    <span className="font-mono font-medium text-primary">{p.trackingNumber}</span>
                    <span className="text-muted-foreground/70 ml-2">→ {p.recipientName}</span>
                  </span>
                  {assignParcel?.id === p.id ? <CheckCircle className="h-4 w-4 text-primary" /> : <X className="h-4 w-4 text-muted-foreground/50" />}
                </button>
              ))}
              {(assignSearchQuery.data?.data ?? []).length === 0 && <p className="px-4 py-3 text-sm text-muted-foreground/70">No parcels found.</p>}
            </div>
            {assignParcel && (
              <div className="rounded-xl bg-soft-green p-3 text-sm flex items-center justify-between">
                <span className="font-mono font-medium text-success">{assignParcel.trackingNumber} — {assignParcel.recipientName}</span>
                <button type="button" className="text-success hover:text-success" onClick={() => setAssignParcel(null)}><X className="h-4 w-4" /></button>
              </div>
            )}
            <Select label="Compartment Size (optional)" options={COMPARTMENT_SIZES} value={assignSize} onChange={(e) => setAssignSize(e.target.value)} />
            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={() => setAssignRow(null)}>Cancel</Button>
              <Button variant="primary" icon={<PackagePlus className="h-4 w-4" />} isDisabled={!assignParcel} isLoading={assignMutation.isPending} onClick={() => assignMutation.mutate()}>Assign</Button>
            </div>
          </div>
        )}
      </Modal>
      <Modal open={!!editRow} onClose={() => setEditRow(null)} title={`Edit Locker — ${editRow?.code || ''}`} size="md">
        <div className="space-y-4">
          <Input label="Name *" value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} />
          <RecipientAddressInput
            label="Address"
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
              }));
            }}
            helperText="Type the full locker address. We will detect the division, district, thana, area and postal code for you."
          />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Input label="City *" value={editForm.city} onChange={(e) => setEditForm({ ...editForm, city: e.target.value })} />
            <Input label="District *" value={editForm.district} onChange={(e) => setEditForm({ ...editForm, district: e.target.value })} />
            <Input label="Division *" value={editForm.division} onChange={(e) => setEditForm({ ...editForm, division: e.target.value })} />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Input label="Postal Code" value={editForm.postalCode} onChange={(e) => setEditForm({ ...editForm, postalCode: e.target.value })} />
            <div>
              <Input
                label="Capacity (Compartments)"
                type="number"
                min={1}
                value={editForm.totalSlots}
                onChange={(e) => setEditForm({ ...editForm, totalSlots: e.target.value })}
              />
              <p className="mt-1 text-xs text-muted-foreground">Growing adds empty compartments; shrinking is refused if surplus compartments are occupied.</p>
            </div>
            <div>
              <Input
                label="Locker fee (৳ per leg)"
                type="number"
                min={0}
                value={editForm.lockerFee}
                onChange={(e) => setEditForm({ ...editForm, lockerFee: e.target.value })}
              />
              <p className="mt-1 text-xs text-muted-foreground">0 = free locker booking.</p>
            </div>
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setEditRow(null)}>Cancel</Button>
            <Button variant="primary" onClick={handleEditSave} isLoading={updateLocker.isPending}>Save Changes</Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={!!compartmentRow}
        onClose={() => setCompartmentRow(null)}
        title={`Compartment setup - ${compartmentRow?.code || ''}`}
        description="Set the size of each physical compartment and take free compartments out of service."
        size="xl"
      >
        {compartmentLoading ? (
          <div className="flex justify-center py-12">
            <Spinner size="lg" />
          </div>
        ) : compartmentRow ? (
          <LockerCompartmentsEditor
            compartments={compartmentRow.compartments ?? []}
            saving={updateCompartments.isPending}
            onSave={handleCompartmentsSave}
          />
        ) : null}
      </Modal>

      <Modal
        open={!!pairRow}
        onClose={() => { setPairRow(null); setPairing(null); }}
        title={`Smart Display - ${pairRow?.name || ''}`}
        size="md"
      >
        {!pairing ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-border bg-muted/40 p-4 text-sm">
              <p className="font-medium text-foreground">How the locker display works</p>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted-foreground">
                <li>Open <span className="font-mono text-primary">{config.lockerPanelUrl}</span> on the display at this locker.</li>
                <li>Generate a pairing code below and enter it with the locker code on the display.</li>
                <li>Give the 6-digit staff PIN to the locker staff for drop-off and maintenance.</li>
              </ol>
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">Locker code</p>
                <p className="mt-1 font-mono font-semibold text-foreground">{pairRow?.code}</p>
              </div>
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">Display status</p>
                <p className="mt-1 font-medium text-foreground">
                  {pairRow?.kioskPaired ? 'Linked' : 'Not paired'}
                  {pairRow?.lastPingAt ? <span className="block text-xs font-normal text-muted-foreground">Last ping {new Date(pairRow.lastPingAt).toLocaleString()}</span> : null}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-3">
              {pairRow?.kioskPaired ? (
                <Button variant="danger" onClick={handleRevokeDisplay} isLoading={revoking}>
                  Revoke display
                </Button>
              ) : null}
              <Button variant="outline" onClick={() => { setPairRow(null); setPairing(null); }}>Cancel</Button>
              <Button variant="primary" icon={<Monitor className="h-4 w-4" />} onClick={handleGeneratePairing} isLoading={pairingLoading}>
                {pairRow?.kioskPaired ? 'Re-pair display' : 'Generate pairing code'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Enter these codes on <span className="font-mono text-primary">{config.lockerPanelUrl}</span>. They are shown only once.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-border p-4 text-center">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Locker code</p>
                <p className="mt-1 font-mono text-xl font-bold text-foreground">{pairing.lockerCode}</p>
              </div>
              <div className="rounded-xl border border-border p-4 text-center">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Pairing code</p>
                <p className="mt-1 font-mono text-3xl font-bold tracking-[0.3em] text-primary">{pairing.pairingCode}</p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-center sm:col-span-2">
                <p className="text-xs font-medium uppercase tracking-wide text-amber-700">Staff PIN (drop-off / maintenance)</p>
                <p className="mt-1 font-mono text-3xl font-bold tracking-[0.3em] text-amber-900">{pairing.staffPin}</p>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Pairing code expires at {new Date(pairing.expiresAt).toLocaleTimeString()}. The staff PIN stays valid until the display is re-paired.
            </p>
            <div className="flex flex-wrap justify-end gap-3">
              <Button variant="outline" icon={<Copy className="h-4 w-4" />} onClick={copyPairingDetails}>Copy details</Button>
              <Button variant="primary" onClick={() => { setPairRow(null); setPairing(null); }}>Done</Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteRow}
        onClose={() => setDeleteRow(null)}
        onConfirm={handleDelete}
        title="Delete Locker"
        message={`Permanently delete "${deleteRow?.name || ''}" (${deleteRow?.code || ''})? This cannot be undone. Lockers with parcels still stored inside them cannot be deleted.`}
        confirmLabel="Delete"
        variant="danger"
        isLoading={deleting}
      />

      <ConfirmDialog
        open={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => {
          const action = confirmAction;
          setConfirmAction(null);
          if (!action) return;
          if (action.type === 'unlock') handleUnlock(action.locker);
          else handleToggleStatus(action.locker);
        }}
        title={confirmAction?.type === 'unlock' ? 'Unlock compartment' : 'Change locker status'}
        message={
          confirmAction?.type === 'unlock'
            ? `Open the first occupied compartment of "${confirmAction?.locker?.name || ''}" (${confirmAction?.locker?.code || ''})? This is a staff override: the parcel is marked delivered and the compartment is freed.`
            : `Move "${confirmAction?.locker?.name || ''}" (${confirmAction?.locker?.code || ''}) to ${
                confirmAction?.locker?.status === 'MAINTENANCE' ? 'available' : 'maintenance'
              }? Parcels cannot be assigned while a locker is under maintenance.`
        }
        variant={confirmAction?.type === 'unlock' ? 'warning' : 'info'}
        confirmLabel={confirmAction?.type === 'unlock' ? 'Unlock' : 'Confirm'}
      />
    </div>
  );
}
