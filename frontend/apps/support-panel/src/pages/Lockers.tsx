import React, { useState } from 'react';
import {
  useLockers,
  useLockerOccupancy,
  usePagination,
  useUpdateLocker,
  useUpdateLockerCompartments,
  useUpdateLockerStatus,
} from '@crosscart/hooks';
import {
  Button,
  Card,
  CardContent,
  Input,
  LockerCompartmentsEditor,
  Modal,
  PageHeader,
  Pagination,
  RecipientAddressInput,
  Select,
  Spinner,
  StatusBadge,
  toast,
  type RecipientAddressSelection,
} from '@crosscart/ui';
import { lockersApi } from '@crosscart/api-client';
import { Box, MapPin, Pencil, Power, PowerOff, RefreshCw, Warehouse } from 'lucide-react';

const LOCKER_STATUS = [
  { value: 'AVAILABLE', label: 'Available' },
  { value: 'MAINTENANCE', label: 'Maintenance' },
  { value: 'OFFLINE', label: 'Offline' },
];

const EMPTY_EDIT = {
  name: '',
  address: '',
  city: '',
  district: '',
  division: '',
  postalCode: '',
  totalSlots: '',
  lockerFee: '',
  status: 'AVAILABLE',
};

export default function Lockers() {
  const { page, setPage, queryParams } = usePagination();
  const { data, isLoading, isError, refetch } = useLockers(queryParams);
  const { data: stats } = useLockerOccupancy();
  const updateLocker = useUpdateLocker();
  const updateCompartments = useUpdateLockerCompartments();
  const updateStatus = useUpdateLockerStatus();

  const [compartmentRow, setCompartmentRow] = useState<any>(null);
  const [compartmentLoading, setCompartmentLoading] = useState(false);
  const [editRow, setEditRow] = useState<any>(null);
  const [editForm, setEditForm] = useState({ ...EMPTY_EDIT });
  const [editSelection, setEditSelection] = useState<RecipientAddressSelection | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [statusBusyId, setStatusBusyId] = useState<string | null>(null);

  const lockers = data?.data ?? [];
  const summary = stats?.summary;

  const openCompartments = async (locker: any) => {
    setCompartmentRow({ ...locker, compartments: [] });
    setCompartmentLoading(true);
    try {
      const detail = await lockersApi.getById(locker.id);
      setCompartmentRow(detail);
    } catch (err: any) {
      setCompartmentRow(null);
      toast.error('Could not load compartments', err?.response?.data?.message || 'Please try again.');
    } finally {
      setCompartmentLoading(false);
    }
  };

  const saveCompartments = async (updates: Array<{ id: string; size?: string; isActive?: boolean }>) => {
    if (!compartmentRow) return;
    try {
      const detail = await updateCompartments.mutateAsync({ id: compartmentRow.id, compartments: updates });
      setCompartmentRow(detail);
      toast.success('Compartment setup updated');
    } catch (err: any) {
      toast.error('Could not update compartments', err?.response?.data?.message || 'Please try again.');
    }
  };

  const openEdit = (locker: any) => {
    setEditRow(locker);
    setEditSelection(null);
    setEditForm({
      name: locker.name ?? '',
      address: locker.address ?? '',
      city: locker.city ?? '',
      district: locker.district ?? '',
      division: locker.division ?? '',
      postalCode: locker.postalCode ?? '',
      totalSlots: locker.totalSlots != null ? String(locker.totalSlots) : '',
      lockerFee: locker.lockerFee != null ? String(locker.lockerFee) : '',
      status: locker.status ?? 'AVAILABLE',
    });
  };

  const saveEdit = async () => {
    if (!editRow || savingEdit) return;
    if (editForm.name.trim().length < 2 || editForm.address.trim().length < 5) {
      toast.error('Missing details', 'Name and address are required.');
      return;
    }
    setSavingEdit(true);
    try {
      const payload: Record<string, any> = {
        name: editForm.name.trim(),
        address: editForm.address.trim(),
        city: editForm.city.trim(),
        district: editForm.district.trim(),
        division: editForm.division.trim(),
        postalCode: editForm.postalCode.trim() || undefined,
        lockerFee: Number(editForm.lockerFee) || 0,
        status: editForm.status,
        ...(editSelection?.latitude != null ? { latitude: editSelection.latitude } : {}),
        ...(editSelection?.longitude != null ? { longitude: editSelection.longitude } : {}),
        ...(editSelection?.areaId
          ? {
              deliveryArea: {
                areaId: editSelection.areaId,
                areaName: editSelection.areaName,
                breadcrumb: editSelection.breadcrumb,
                thanaId: editSelection.thanaId,
                thanaName: editSelection.thanaName,
                upazilaId: editSelection.upazilaId,
                upazilaName: editSelection.upazilaName,
                districtId: editSelection.districtId,
                districtName: editSelection.districtName,
                divisionId: editSelection.divisionId,
                divisionName: editSelection.divisionName,
                postalCode: editSelection.postalCode,
                postalCodes: editSelection.postalCodes,
                zoneId: editSelection.zoneId,
                zoneCode: editSelection.zoneCode,
                zoneType: editSelection.zoneType,
                latitude: editSelection.latitude,
                longitude: editSelection.longitude,
                deliveryAvailable: editSelection.deliveryAvailable,
              },
            }
          : {}),
      };
      if (editForm.totalSlots && Number(editForm.totalSlots) > 0) payload.totalSlots = Number(editForm.totalSlots);
      await updateLocker.mutateAsync({ id: editRow.id, data: payload });
      toast.success('Locker updated');
      setEditRow(null);
    } catch (err: any) {
      toast.error('Could not update locker', err?.response?.data?.message || 'Please try again.');
    } finally {
      setSavingEdit(false);
    }
  };

  const toggleStatus = async (locker: any) => {
    if (statusBusyId) return;
    setStatusBusyId(locker.id);
    try {
      const next = locker.status === 'MAINTENANCE' ? 'AVAILABLE' : 'MAINTENANCE';
      await updateStatus.mutateAsync({ id: locker.id, status: next });
      toast.success(next === 'MAINTENANCE' ? 'Locker moved to maintenance' : 'Locker set active');
    } catch (err: any) {
      toast.error('Could not update locker status', err?.response?.data?.message || 'Please try again.');
    } finally {
      setStatusBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Locker Setup"
        subtitle="Set compartment sizes, capacity, fees, address and operating status"
        actions={
          <Button variant="outline" icon={<RefreshCw className="h-4 w-4" />} onClick={() => void refetch()}>
            Refresh
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card padding={false} className="p-4">
          <p className="text-xs text-muted-foreground">Lockers</p>
          <p className="mt-1 text-2xl font-bold text-foreground">{summary?.totalLockers ?? 0}</p>
        </Card>
        <Card padding={false} className="p-4">
          <p className="text-xs text-muted-foreground">Compartments</p>
          <p className="mt-1 text-2xl font-bold text-foreground">{summary?.totalSlots ?? 0}</p>
        </Card>
        <Card padding={false} className="p-4">
          <p className="text-xs text-muted-foreground">Available</p>
          <p className="mt-1 text-2xl font-bold text-emerald-600">{summary?.totalAvailable ?? 0}</p>
        </Card>
        <Card padding={false} className="p-4">
          <p className="text-xs text-muted-foreground">Occupied</p>
          <p className="mt-1 text-2xl font-bold text-amber-600">{summary?.totalOccupied ?? 0}</p>
        </Card>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><Spinner size="lg" /></div>
      ) : isError ? (
        <Card>
          <CardContent>
            <p className="text-sm text-muted-foreground">Could not load lockers.</p>
            <Button variant="outline" className="mt-3" onClick={() => void refetch()}>Retry</Button>
          </CardContent>
        </Card>
      ) : lockers.length === 0 ? (
        <Card>
          <CardContent>
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Warehouse className="h-4 w-4" /> No lockers configured yet.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {lockers.map((locker: any) => (
            <Card key={locker.id}>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-mono text-sm font-semibold text-foreground">{locker.code}</p>
                      <StatusBadge status={locker.status} />
                      {locker.kioskPaired ? (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                          Display linked
                        </span>
                      ) : null}
                    </div>
                    <h3 className="mt-1 text-base font-semibold text-foreground">{locker.name}</h3>
                    <p className="mt-1 flex items-start gap-1.5 text-xs text-muted-foreground">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      {[locker.address, locker.city, locker.district].filter(Boolean).join(', ') || 'No address'}
                    </p>
                  </div>
                  <div className="rounded-xl bg-muted px-3 py-2 text-right">
                    <p className="text-xs text-muted-foreground">Compartments</p>
                    <p className="text-lg font-bold text-foreground">{locker.totalSlots ?? 0}</p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded-lg border border-border p-2">
                    <p className="font-semibold text-foreground">{locker.availableSlots ?? 0}</p>
                    <p className="text-muted-foreground">Available</p>
                  </div>
                  <div className="rounded-lg border border-border p-2">
                    <p className="font-semibold text-foreground">{locker.occupiedSlots ?? 0}</p>
                    <p className="text-muted-foreground">Occupied</p>
                  </div>
                  <div className="rounded-lg border border-border p-2">
                    <p className="font-semibold text-foreground">৳{Number(locker.lockerFee || 0).toLocaleString()}</p>
                    <p className="text-muted-foreground">Fee / leg</p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="primary" icon={<Box className="h-3.5 w-3.5" />} onClick={() => void openCompartments(locker)}>
                    Compartments
                  </Button>
                  <Button size="sm" variant="outline" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => openEdit(locker)}>
                    Edit locker
                  </Button>
                  <Button
                    size="sm"
                    variant={locker.status === 'MAINTENANCE' ? 'success' : 'danger'}
                    icon={locker.status === 'MAINTENANCE' ? <Power className="h-3.5 w-3.5" /> : <PowerOff className="h-3.5 w-3.5" />}
                    isLoading={statusBusyId === locker.id}
                    onClick={() => void toggleStatus(locker)}
                  >
                    {locker.status === 'MAINTENANCE' ? 'Set active' : 'Maintenance'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Pagination
        page={page}
        totalPages={data?.meta?.totalPages ?? 1}
        onPageChange={setPage}
        className="justify-center"
      />

      <Modal
        open={!!compartmentRow}
        onClose={() => setCompartmentRow(null)}
        title={`Compartment setup - ${compartmentRow?.code || ''}`}
        description="Each cell (A1, A10, ...) can have its own size. Occupied or reserved cells cannot be deactivated."
        size="xl"
      >
        {compartmentLoading ? (
          <div className="flex justify-center py-12"><Spinner size="lg" /></div>
        ) : compartmentRow ? (
          <LockerCompartmentsEditor
            compartments={compartmentRow.compartments ?? []}
            saving={updateCompartments.isPending}
            onSave={saveCompartments}
          />
        ) : null}
      </Modal>

      <Modal
        open={!!editRow}
        onClose={() => setEditRow(null)}
        title={`Edit locker - ${editRow?.code || ''}`}
        size="md"
      >
        <div className="space-y-4">
          <Input label="Name *" value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} />
          <RecipientAddressInput
            label="Address"
            required
            value={editForm.address}
            onValueChange={(value) => setEditForm({ ...editForm, address: value })}
            selection={editSelection}
            onSelectionChange={(selection) => {
              setEditSelection(selection);
              if (!selection) return;
              setEditForm((current) => ({
                ...current,
                city: selection.thanaName ?? selection.upazilaName ?? selection.areaName ?? current.city,
                district: selection.districtName ?? current.district,
                division: selection.divisionName ?? current.division,
                postalCode: selection.postalCode ?? current.postalCode,
              }));
            }}
            helperText="Type the locker address. We will detect the city, thana, area and postal code."
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input label="City" value={editForm.city} onChange={(e) => setEditForm({ ...editForm, city: e.target.value })} />
            <Input label="District" value={editForm.district} onChange={(e) => setEditForm({ ...editForm, district: e.target.value })} />
            <Input label="Division" value={editForm.division} onChange={(e) => setEditForm({ ...editForm, division: e.target.value })} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input label="Postal code" value={editForm.postalCode} onChange={(e) => setEditForm({ ...editForm, postalCode: e.target.value })} />
            <Input
              label="Locker fee (৳ per leg)"
              type="number"
              min={0}
              value={editForm.lockerFee}
              onChange={(e) => setEditForm({ ...editForm, lockerFee: e.target.value })}
            />
            <Input
              label="Capacity (compartments)"
              type="number"
              min={1}
              value={editForm.totalSlots}
              onChange={(e) => setEditForm({ ...editForm, totalSlots: e.target.value })}
            />
            <Select
              label="Status"
              options={LOCKER_STATUS}
              value={editForm.status}
              onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Growing adds empty compartments. Shrinking is refused while surplus compartments are occupied.
          </p>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setEditRow(null)} disabled={savingEdit}>Cancel</Button>
            <Button variant="primary" onClick={() => void saveEdit()} isLoading={savingEdit}>Save changes</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
