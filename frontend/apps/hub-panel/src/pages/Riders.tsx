import React, { useState } from 'react';
import { useCurrentUser, useRiders, useCreateRider, useParcels, useAssignDelivery, usePagination } from '@crosscart/hooks';
import { DataTable, Button, PageHeader, Card, Badge, Modal, Input, Select, toast } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { Bike, CheckCircle2, UserCheck, Users, Plus } from 'lucide-react';
import { useActiveHubId } from '../hooks/useActiveHub';
import HubScopeRequired from '../components/HubScopeRequired';
import { ParcelDetailButton } from '../components/ParcelDetail';

const columnHelper = createColumnHelper<any>();

const parcelColumns = [
  columnHelper.accessor('trackingNumber', { header: 'Tracking #', cell: (info) => (
    <span className="font-mono text-sm font-medium text-primary">{info.getValue()}</span>
  )}),
  columnHelper.accessor('recipientName', { header: 'Recipient' }),
  columnHelper.accessor('recipientCity', { header: 'Destination' }),
  columnHelper.accessor('codAmount', { header: 'COD', cell: (info) => `৳${info.getValue()?.toLocaleString() || '0'}` }),
  columnHelper.display({ header: '', cell: (info) => <ParcelDetailButton parcelId={info.row.original.id} /> }),
];

export default function Riders() {
  const user = useCurrentUser();
  const hubId = useActiveHubId();
  const { page, setPage, queryParams } = usePagination();
  const [assignRider, setAssignRider] = useState<any | null>(null);
  const [selected, setSelected] = useState<any[]>([]);
  const { data, isLoading, refetch } = useRiders({ ...queryParams, hubId: hubId || undefined });
  const { data: parcelData, isLoading: parcelLoading } = useParcels({ statuses: 'ARRIVED_HUB,ARRIVED_DESTINATION_HUB,SORTED', limit: 100, ...(hubId && !user?.hubId ? { hubId } : {}) });
  const assignDelivery = useAssignDelivery();
  const createRider = useCreateRider();

  // Hub managers add riders to their OWN hub (backend forces hubId).
  const canManageRiders = user?.role === 'HUB_MANAGER' || user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN';
  const [showAdd, setShowAdd] = useState(false);
  const [addForm, setAddForm] = useState({
    fullName: '', phone: '', email: '', password: '',
    vehicleType: 'BIKE', vehicleRegNo: '', drivingLicense: '', emergencyContact: '',
  });

  // No hub context — admins pick a hub, hub staff must be assigned first.
  if (!hubId) {
    return (
      <div className="space-y-6">
        <PageHeader title="Hub Riders" subtitle="Riders assigned to this hub and parcel assignment" />
        <HubScopeRequired />
      </div>
    );
  }

  const riders = data?.data ?? [];
  const activeCount = riders.filter((r: any) => r.status === 'ONLINE' || r.status === 'AVAILABLE').length;
  const verifiedCount = riders.filter((r: any) => r.isVerified).length;

  const handleAssign = async () => {
    if (!assignRider || selected.length === 0) return;
    try {
      await assignDelivery.mutateAsync({ parcelIds: selected.map((p: any) => p.id), riderId: assignRider.id });
      toast.success(`${selected.length} parcels assigned to ${assignRider?.user?.fullName || 'rider'}`);
      setAssignRider(null);
      setSelected([]);
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Failed to assign parcels');
    }
  };

  const handleAddRider = async () => {
    if (addForm.fullName.trim().length < 2 || addForm.phone.trim().length < 11 || addForm.password.trim().length < 8) {
      toast.error('Full name (2+), phone (11 digits) and password (8+ characters) are required');
      return;
    }
    try {
      await createRider.mutateAsync({
        phone: addForm.phone.trim(),
        vehicleType: addForm.vehicleType,
        vehicleRegNo: addForm.vehicleRegNo || undefined,
        drivingLicense: addForm.drivingLicense || undefined,
        emergencyContact: addForm.emergencyContact || undefined,
        // Backend forces hubId to the signed-in hub for hub roles.
        ...(hubId ? { hubId } : {}),
        user: { fullName: addForm.fullName.trim(), password: addForm.password, email: addForm.email.trim() || undefined },
      });
      toast.success(`Rider ${addForm.fullName.trim()} added to your hub`);
      setShowAdd(false);
      setAddForm({ fullName: '', phone: '', email: '', password: '', vehicleType: 'BIKE', vehicleRegNo: '', drivingLicense: '', emergencyContact: '' });
      refetch();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Failed to add rider');
    }
  };

  const columns = [
    columnHelper.accessor('user.fullName', { header: 'Rider', cell: (info) => (
      <span className="font-medium text-foreground">{info.row.original?.user?.fullName || '—'}</span>
    )}),
    columnHelper.accessor('phone', { header: 'Phone', cell: (info) => info.getValue() || '—' }),
    columnHelper.accessor('district', { header: 'Area', cell: (info) => info.getValue() || '—' }),
    columnHelper.accessor('status', { header: 'Status', cell: (info) => (
      <Badge variant={info.getValue() === 'OFFLINE' ? 'gray' : 'green'}>{info.getValue() || '—'}</Badge>
    )}),
    columnHelper.accessor('isVerified', { header: 'Verified', cell: (info) => (
      info.getValue() ? <Badge variant="green"><CheckCircle2 className="h-3 w-3 inline mr-1" />Yes</Badge> : <Badge variant="red">No</Badge>
    )}),
    columnHelper.accessor('totalDeliveries', { header: 'Deliveries', cell: (info) => info.getValue() ?? 0 }),
    columnHelper.accessor('rating', { header: 'Rating', cell: (info) => info.getValue() ? Number(info.getValue()).toFixed(1) : '—' }),
    columnHelper.display({
      id: 'actions',
      header: 'Actions',
      cell: (info) => (
        <Button
          variant="ghost"
          size="xs"
          icon={<Bike className="h-3.5 w-3.5 text-primary" />}
          title="Assign Parcels"
          onClick={() => { setAssignRider(info.row.original); setSelected([]); }}
        >
          Assign
        </Button>
      ),
    }),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hub Riders"
        subtitle="Riders assigned to this hub and parcel assignment"
        actions={
          canManageRiders ? (
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setShowAdd(true)}>
              Add Rider
            </Button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Total Riders</p>
              <p className="text-2xl font-bold text-foreground">{data?.meta?.total ?? riders.length}</p>
            </div>
            <Users className="h-6 w-6 text-primary" />
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Available Now</p>
              <p className="text-2xl font-bold text-green-600">{activeCount}</p>
            </div>
            <Bike className="h-6 w-6 text-green-500" />
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Verified</p>
              <p className="text-2xl font-bold text-teal-600">{verifiedCount}</p>
            </div>
            <UserCheck className="h-6 w-6 text-teal-500" />
          </div>
        </Card>
      </div>

      <DataTable
        columns={columns}
        data={riders}
        isLoading={isLoading}
        total={data?.meta?.total}
        page={page}
        onPageChange={setPage}
        emptyMessage="No riders assigned to this hub"
      />

      <Modal
        open={!!assignRider}
        onClose={() => { setAssignRider(null); setSelected([]); }}
        title={`Assign Parcels — ${assignRider?.user?.fullName || ''}`}
        size="lg"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
            <p className="text-sm text-foreground">Select parcels at this hub to assign for delivery</p>
            <Button
              variant="primary"
              size="sm"
              disabled={selected.length === 0}
              isLoading={assignDelivery.isPending}
              onClick={handleAssign}
            >
              Assign ({selected.length})
            </Button>
          </div>

          <DataTable
            columns={parcelColumns}
            data={parcelData?.data ?? []}
            isLoading={parcelLoading}
            selectable
            onSelectionChange={setSelected}
            emptyMessage="No parcels awaiting delivery"
          />
        </div>
      </Modal>

      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add Rider to Your Hub" size="md">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            A login account is created for the rider and they are registered under your hub.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="Full Name *" value={addForm.fullName} onChange={(e) => setAddForm({ ...addForm, fullName: e.target.value })} placeholder="e.g. Kamal Hossain" />
            <Input label="Phone *" value={addForm.phone} onChange={(e) => setAddForm({ ...addForm, phone: e.target.value })} placeholder="01XXXXXXXXX" />
            <Input label="Email" type="email" value={addForm.email} onChange={(e) => setAddForm({ ...addForm, email: e.target.value })} placeholder="rider@example.com" />
            <Input label="Password *" type="password" value={addForm.password} onChange={(e) => setAddForm({ ...addForm, password: e.target.value })} placeholder="At least 8 characters" />
            <Select
              label="Vehicle Type"
              value={addForm.vehicleType}
              onChange={(e) => setAddForm({ ...addForm, vehicleType: e.target.value })}
              options={[
                { value: 'BIKE', label: 'Bike' },
                { value: 'CYCLE', label: 'Cycle' },
                { value: 'VAN', label: 'Van' },
                { value: 'MOTORSCOOTER', label: 'Motor Scooter' },
              ]}
            />
            <Input label="Vehicle Reg No" value={addForm.vehicleRegNo} onChange={(e) => setAddForm({ ...addForm, vehicleRegNo: e.target.value })} placeholder="e.g. DHAKA-GA-1234" />
            <Input label="Driving License" value={addForm.drivingLicense} onChange={(e) => setAddForm({ ...addForm, drivingLicense: e.target.value })} />
            <Input label="Emergency Contact" value={addForm.emergencyContact} onChange={(e) => setAddForm({ ...addForm, emergencyContact: e.target.value })} />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={handleAddRider} isLoading={createRider.isPending}>
              Add Rider
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
