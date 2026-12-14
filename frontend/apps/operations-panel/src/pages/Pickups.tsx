import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePickups, usePagination, useDebounce, useAssignPickup, useRiders, useCompletePickup, useCancelPickup } from '@crosscart/hooks';
import { DataTable, Button, PageHeader, Card, Badge, StatusBadge, Modal, ConfirmDialog, toast } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { CheckCircle, Plus, XCircle } from 'lucide-react';
import { format } from 'date-fns';

const columnHelper = createColumnHelper<any>();

const baseColumns = [
  columnHelper.accessor('id', { header: 'Pickup ID', cell: (info) => (
    <span className="font-mono text-sm font-medium text-primary">PKP-{info.getValue().slice(0, 8).toUpperCase()}</span>
  )}),
  columnHelper.accessor('merchant.companyName', { header: 'Merchant', cell: (info) => (
    <span className="font-medium text-foreground">{info.getValue() || info.row.original.merchantId}</span>
  )}),
  columnHelper.accessor('address', { header: 'Address', cell: (info) => (
    <span className="text-sm text-muted-foreground truncate max-w-[200px] block">{info.getValue()}</span>
  )}),
  columnHelper.accessor('totalParcels', { header: 'Parcels' }),
  columnHelper.accessor('status', { header: 'Status', cell: (info) => <StatusBadge status={info.getValue()} /> }),
  columnHelper.accessor('pickupDate', { header: 'Scheduled', cell: (info) => {
    const value = info.getValue();
    const date = value ? new Date(value) : null;
    if (!date || isNaN(date.getTime())) return <span className="text-sm text-muted-foreground">—</span>;
    return <span className="text-sm">{format(date, 'MMM d, HH:mm')}</span>;
  }}),
];

export default function Pickups() {
  const navigate = useNavigate();
  const { page, setPage, queryParams } = usePagination();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search);
  const { data: pickupsData, isLoading } = usePickups({ ...queryParams, search: debouncedSearch || undefined });
  const { data: ridersData } = useRiders({ limit: 100 });
  const assignPickup = useAssignPickup();
  const completePickup = useCompletePickup();
  const cancelPickup = useCancelPickup();
  const [assignModal, setAssignModal] = useState<{ open: boolean; pickupId: string }>({ open: false, pickupId: '' });
  const [selectedRider, setSelectedRider] = useState('');
  const [pendingAction, setPendingAction] = useState<{ type: 'complete' | 'cancel'; pickup: any } | null>(null);

  const riderNameById = new Map<string, string>();
  (ridersData?.data ?? []).forEach((rider: any) => {
    riderNameById.set(String(rider.id), rider.user?.fullName || rider.phone || String(rider.id).slice(0, 8).toUpperCase());
  });

  const columns = [
    ...baseColumns,
    columnHelper.accessor('assignedTo', { header: 'Rider', cell: (info) => {
      const riderId = info.getValue();
      if (!riderId) return <Badge variant="amber">Unassigned</Badge>;
      return (
        <div>
          <p className="text-sm text-foreground">{riderNameById.get(String(riderId)) || 'Rider'}</p>
          <p className="text-xs font-mono text-muted-foreground">{String(riderId).slice(0, 8).toUpperCase()}</p>
        </div>
      );
    }}),
    columnHelper.display({
      id: 'actions',
      header: 'Actions',
      cell: (info) => {
        const row = info.row.original;
        const open = row.status === 'PENDING' || row.status === 'ASSIGNED' || row.status === 'IN_PROGRESS';
        if (!open) return null;
        return (
          <div className="flex items-center gap-2">
            {row.status === 'PENDING' && (
              <Button
                variant="ghost"
                size="sm"
                onClick={(e) => { e.stopPropagation(); setAssignModal({ open: true, pickupId: row.id }); }}
              >
                Assign
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              icon={<CheckCircle className="h-4 w-4 text-green-600" />}
              title="Complete pickup"
              onClick={(e) => { e.stopPropagation(); setPendingAction({ type: 'complete', pickup: row }); }}
            />
            <Button
              variant="ghost"
              size="sm"
              icon={<XCircle className="h-4 w-4 text-red-500" />}
              title="Cancel pickup"
              onClick={(e) => { e.stopPropagation(); setPendingAction({ type: 'cancel', pickup: row }); }}
            />
          </div>
        );
      },
    }),
  ];

  const handleAssign = async () => {
    if (!selectedRider) return;
    try {
      await assignPickup.mutateAsync({ id: assignModal.pickupId, riderId: selectedRider });
      toast.success('Rider assigned successfully');
      setAssignModal({ open: false, pickupId: '' });
      setSelectedRider('');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to assign rider');
    }
  };

  const handlePendingAction = async () => {
    if (!pendingAction) return;
    try {
      if (pendingAction.type === 'complete') {
        await completePickup.mutateAsync({ id: pendingAction.pickup.id });
        toast.success('Pickup completed');
      } else {
        await cancelPickup.mutateAsync(pendingAction.pickup.id);
        toast.success('Pickup cancelled');
      }
      setPendingAction(null);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || `Failed to ${pendingAction.type} pickup`);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pickup Requests"
        subtitle="Manage and assign pickup requests"
        actions={
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => navigate('/pickups/schedule')}>
            Schedule Pickup
          </Button>
        }
      />

      <Card padding={false}>
        <DataTable
          columns={columns}
          data={pickupsData?.data ?? []}
          isLoading={isLoading}
          total={pickupsData?.meta?.total}
          page={page}
          onPageChange={setPage}
          searchable
          searchPlaceholder="Search by request number, merchant, phone or city..."
          onSearch={(q) => { setSearch(q); setPage(1); }}
          emptyMessage="No pickup requests found"
          onRowClick={(row) => {
            if (row.status === 'PENDING') setAssignModal({ open: true, pickupId: row.id });
          }}
        />
      </Card>

      <Modal open={assignModal.open} onClose={() => setAssignModal({ open: false, pickupId: '' })} size="sm">
        <div className="space-y-4">
          <h3 className="text-lg font-semibold text-foreground">Assign Rider</h3>
          <select
            value={selectedRider}
            onChange={(e) => setSelectedRider(e.target.value)}
            className="block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="">Select a rider...</option>
            {(ridersData?.data ?? []).map((rider: any) => (
              <option key={rider.id} value={rider.id}>
                {rider.user?.fullName || rider.id} - {rider.phone}
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setAssignModal({ open: false, pickupId: '' })}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleAssign} loading={assignPickup.isPending} disabled={!selectedRider}>
              Assign
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!pendingAction}
        onClose={() => setPendingAction(null)}
        onConfirm={handlePendingAction}
        title={pendingAction?.type === 'complete' ? 'Complete pickup' : 'Cancel pickup'}
        message={
          pendingAction?.type === 'complete'
            ? `Mark pickup ${pendingAction?.pickup?.requestNumber ?? ''} as completed? All linked parcels will be marked picked up.`
            : `Cancel pickup ${pendingAction?.pickup?.requestNumber ?? ''}? Uncollected parcels will return to the created state.`
        }
        variant={pendingAction?.type === 'complete' ? 'info' : 'danger'}
        confirmLabel={pendingAction?.type === 'complete' ? 'Complete Pickup' : 'Cancel Pickup'}
        isLoading={completePickup.isPending || cancelPickup.isPending}
      />
    </div>
  );
}
