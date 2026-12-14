import React, { useState } from 'react';
import { useCurrentUser, usePickups, useRiders, useAssignPickup, useCompletePickup, useCancelPickup, usePagination, useDebounce } from '@crosscart/hooks';
import { DataTable, PageHeader, Card, Badge, Button, Modal, toast } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { Truck, Clock, PackageCheck, AlertCircle, Bike, CheckCircle2, XCircle, UserCheck } from 'lucide-react';
import { format } from 'date-fns';
import { useActiveHubId } from '../hooks/useActiveHub';

const columnHelper = createColumnHelper<any>();

const statusVariant: Record<string, any> = {
  PENDING: 'amber',
  ASSIGNED: 'purple',
  COMPLETED: 'green',
  CANCELLED: 'gray',
};

const MANAGER_ROLES = ['HUB_MANAGER', 'SUPER_ADMIN', 'ADMIN'];

export default function Pickups() {
  const user = useCurrentUser();
  // Honour the admin hub picker (hub staff are pinned to their own hub).
  const hubId = useActiveHubId();
  const canAssign = MANAGER_ROLES.includes(user?.role || '');
  const { page, setPage, queryParams } = usePagination();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const debouncedSearch = useDebounce(search);
  const { data, isLoading } = usePickups({
    ...queryParams,
    hubId: hubId || undefined,
    status: statusFilter || undefined,
    search: debouncedSearch || undefined,
  });

  const { data: riderData } = useRiders({ hubId: hubId || undefined, limit: 100 });
  const riders = riderData?.data ?? [];

  const assignPickup = useAssignPickup();
  const completePickup = useCompletePickup();
  const cancelPickup = useCancelPickup();

  const [assignTarget, setAssignTarget] = useState<any | null>(null);
  const [selectedRider, setSelectedRider] = useState('');
  const [completeTarget, setCompleteTarget] = useState<any | null>(null);
  const [collected, setCollected] = useState(0);
  const [cancelTarget, setCancelTarget] = useState<any | null>(null);

  const items = data?.data ?? [];
  const pending = items.filter((p: any) => p.status === 'PENDING').length;
  const assigned = items.filter((p: any) => p.status === 'ASSIGNED').length;
  const completed = items.filter((p: any) => p.status === 'COMPLETED').length;

  const handleAssign = async () => {
    if (!assignTarget || !selectedRider) return;
    try {
      await assignPickup.mutateAsync({ id: assignTarget.id, riderId: selectedRider });
      toast.success(`Rider assigned to ${assignTarget.requestNumber}`);
      setAssignTarget(null);
      setSelectedRider('');
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Failed to assign rider');
    }
  };

  const handleComplete = async () => {
    if (!completeTarget) return;
    try {
      await completePickup.mutateAsync({ id: completeTarget.id, collectedParcels: collected });
      toast.success(`${completeTarget.requestNumber} completed`);
      setCompleteTarget(null);
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Failed to complete pickup');
    }
  };

  const handleCancel = async () => {
    if (!cancelTarget) return;
    try {
      await cancelPickup.mutateAsync(cancelTarget.id);
      toast.success(`${cancelTarget.requestNumber} cancelled`);
      setCancelTarget(null);
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Failed to cancel pickup');
    }
  };

  const columns = [
    columnHelper.accessor('requestNumber', { header: 'Request #', cell: (info) => (
      <span className="font-mono text-sm font-medium text-primary">{info.getValue()}</span>
    )}),
    columnHelper.accessor('merchant.companyName', { header: 'Merchant', cell: (info) => info.getValue() || '—' }),
    columnHelper.accessor('pickupDate', { header: 'Pickup Date', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy') : '—' }),
    columnHelper.accessor('pickupTimeSlot', { header: 'Time Slot', cell: (info) => info.getValue() || '—' }),
    columnHelper.accessor('district', { header: 'Area', cell: (info) => info.getValue() || '—' }),
    columnHelper.accessor('collectedParcels', {
      header: 'Parcels',
      cell: (info) => {
        const collectedVal = info.getValue() ?? 0;
        const total = info.row.original.totalParcels ?? 0;
        return <Badge variant={collectedVal >= total && total > 0 ? 'green' : 'blue'}>{collectedVal}/{total}</Badge>;
      },
    }),
    columnHelper.accessor('status', { header: 'Status', cell: (info) => (
      <Badge variant={statusVariant[info.getValue()] || 'gray'}>{info.getValue() || '—'}</Badge>
    )}),
    columnHelper.accessor('createdAt', { header: 'Requested', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, hh:mm a') : '—' }),
    columnHelper.display({
      id: 'actions',
      header: 'Actions',
      cell: (info) => {
        const row = info.row.original;
        const s = row.status;
        return (
          <div className="flex items-center gap-2">
            {canAssign && (s === 'PENDING' || s === 'ASSIGNED') && (
              <Button
                variant="ghost"
                size="xs"
                icon={<UserCheck className="h-3.5 w-3.5 text-primary" />}
                onClick={() => { setAssignTarget(row); setSelectedRider(row.assignedTo || ''); }}
              >
                {s === 'ASSIGNED' ? 'Reassign' : 'Assign'}
              </Button>
            )}
            {canAssign && s === 'ASSIGNED' && (
              <Button
                variant="ghost"
                size="xs"
                icon={<CheckCircle2 className="h-3.5 w-3.5 text-green-600" />}
                onClick={() => { setCompleteTarget(row); setCollected(row.totalParcels ?? 0); }}
              >
                Complete
              </Button>
            )}
            {canAssign && (s === 'PENDING' || s === 'ASSIGNED') && (
              <Button
                variant="ghost"
                size="xs"
                icon={<XCircle className="h-3.5 w-3.5 text-red-500" />}
                onClick={() => setCancelTarget(row)}
              >
                Cancel
              </Button>
            )}
            {s !== 'PENDING' && s !== 'ASSIGNED' && <span className="text-xs text-muted-foreground/60">—</span>}
          </div>
        );
      },
    }),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pickup Requests"
        subtitle="Merchant pickup requests in this hub's area"
      />

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Total Requests</p>
              <p className="text-2xl font-bold text-foreground">{data?.meta?.total ?? items.length}</p>
            </div>
            <Truck className="h-6 w-6 text-primary" />
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Pending</p>
              <p className="text-2xl font-bold text-amber-600">{pending}</p>
            </div>
            <Clock className="h-6 w-6 text-amber-500" />
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Assigned</p>
              <p className="text-2xl font-bold text-purple-600">{assigned}</p>
            </div>
            <AlertCircle className="h-6 w-6 text-purple-500" />
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Completed</p>
              <p className="text-2xl font-bold text-green-600">{completed}</p>
            </div>
            <PackageCheck className="h-6 w-6 text-green-500" />
          </div>
        </Card>
      </div>

      <DataTable
        columns={columns}
        data={items}
        isLoading={isLoading}
        total={data?.meta?.total}
        page={page}
        onPageChange={setPage}
        searchable
        searchPlaceholder="Search by request number or city..."
        onSearch={(q) => { setSearch(q); setPage(1); }}
        toolbar={
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="rounded-lg border border-border bg-card px-3 py-2 text-sm focus:border-primary focus:outline-none"
          >
            <option value="">All Statuses</option>
            <option value="PENDING">Pending</option>
            <option value="ASSIGNED">Assigned</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        }
        emptyMessage="No pickup requests found"
      />

      <Modal
        open={!!assignTarget}
        onClose={() => { setAssignTarget(null); setSelectedRider(''); }}
        title={`Assign Rider — ${assignTarget?.requestNumber || ''}`}
      >
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Merchant: <span className="font-medium text-foreground">{assignTarget?.merchant?.companyName || '—'}</span>
          </p>
          {riders.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">
              No riders assigned to this hub yet
            </div>
          ) : (
            <select
              value={selectedRider}
              onChange={(e) => setSelectedRider(e.target.value)}
              className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm focus:border-primary focus:outline-none"
            >
              <option value="">Select a rider...</option>
              {riders.map((r: any) => (
                <option key={r.id} value={r.id}>
                  {r.userId?.fullName || r.phone} ({r.phone}){r.status === 'ONLINE' ? ' — Online' : ''}
                </option>
              ))}
            </select>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setAssignTarget(null)}>Cancel</Button>
            <Button
              variant="primary"
              disabled={!selectedRider}
              isLoading={assignPickup.isPending}
              icon={<Bike className="h-4 w-4" />}
              onClick={handleAssign}
            >
              Assign Rider
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={!!completeTarget}
        onClose={() => setCompleteTarget(null)}
        title={`Complete Pickup — ${completeTarget?.requestNumber || ''}`}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Collected Parcels</label>
            <input
              type="number"
              min={0}
              max={completeTarget?.totalParcels ?? 0}
              value={collected}
              onChange={(e) => setCollected(Number(e.target.value))}
              className="w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none"
            />
            <p className="text-xs text-muted-foreground mt-1">Expected: {completeTarget?.totalParcels ?? 0}</p>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCompleteTarget(null)}>Cancel</Button>
            <Button
              variant="success"
              isLoading={completePickup.isPending}
              icon={<CheckCircle2 className="h-4 w-4" />}
              onClick={handleComplete}
            >
              Complete Pickup
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={!!cancelTarget}
        onClose={() => setCancelTarget(null)}
        title={`Cancel Pickup — ${cancelTarget?.requestNumber || ''}`}
      >
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Are you sure you want to cancel this pickup request for{' '}
            <span className="font-medium text-foreground">{cancelTarget?.merchant?.companyName || 'this merchant'}</span>?
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCancelTarget(null)}>No, keep it</Button>
            <Button
              variant="danger"
              isLoading={cancelPickup.isPending}
              icon={<XCircle className="h-4 w-4" />}
              onClick={handleCancel}
            >
              Yes, Cancel
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
