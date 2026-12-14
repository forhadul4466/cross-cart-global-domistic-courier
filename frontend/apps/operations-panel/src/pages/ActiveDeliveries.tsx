import React, { useState } from 'react';
import { useParcels, usePagination, useDebounce, useCurrentUser, useRiders, useRiderHeatmap, useAssignDelivery } from '@crosscart/hooks';
import { DataTable, Button, PageHeader, Card, CardHeader, CardContent, Badge, StatusBadge, Modal, LocationMap, toast } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { MapPin } from 'lucide-react';
import { ParcelStatus } from '@crosscart/types';

const columnHelper = createColumnHelper<any>();

export default function ActiveDeliveries() {
  const { page, setPage, queryParams } = usePagination();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search);
  const user = useCurrentUser();
  const { data: parcelsData, isLoading } = useParcels({
    ...queryParams,
    search: debouncedSearch || undefined,
    statuses: [ParcelStatus.OUT_FOR_DELIVERY, ParcelStatus.DISPATCHED, ParcelStatus.IN_TRANSIT].join(','),
  });
  // Hub staff are pinned to their own hub by the API; include every status so
  // riders who are already busy still resolve to a readable name.
  const { data: ridersData } = useRiders({ limit: 100 });
  const { data: heatmap } = useRiderHeatmap(user?.hubId ? { hubId: user.hubId } : undefined);
  const assignDelivery = useAssignDelivery();
  const [selectedRiderId, setSelectedRiderId] = useState<string | null>(null);
  const liveRiders = (heatmap ?? []) as any[];
  const activeRider = liveRiders.find((r) => String(r._id || r.id) === selectedRiderId) ?? liveRiders[0];
  const [assignModal, setAssignModal] = useState<{ open: boolean; parcelId: string }>({ open: false, parcelId: '' });
  const [selectedRider, setSelectedRider] = useState('');

  const riders = ridersData?.data ?? [];
  const riderNameById = new Map<string, string>();
  riders.forEach((rider: any) => {
    riderNameById.set(String(rider.id), rider.user?.fullName || rider.phone || String(rider.id).slice(0, 8).toUpperCase());
  });

  const columns = [
    columnHelper.accessor('trackingNumber', { header: 'Tracking', cell: (info) => (
      <span className="font-mono text-sm font-medium text-primary">{info.getValue()}</span>
    )}),
    columnHelper.accessor('recipientName', { header: 'Recipient', cell: (info) => (
      <div>
        <p className="font-medium text-foreground">{info.getValue()}</p>
        <p className="text-xs text-muted-foreground">{info.row.original.recipientPhone}</p>
      </div>
    )}),
    columnHelper.accessor('recipientAddress', { header: 'Address', cell: (info) => (
      <span className="text-sm text-muted-foreground truncate max-w-[200px] block">{info.getValue()}</span>
    )}),
    columnHelper.accessor('status', { header: 'Status', cell: (info) => <StatusBadge status={info.getValue()} /> }),
    columnHelper.accessor('deliveryAssignedTo', { header: 'Rider', cell: (info) => {
      const riderId = info.getValue();
      if (!riderId) return <Badge variant="amber">Unassigned</Badge>;
      const name = riderNameById.get(String(riderId));
      return (
        <div>
          <p className="text-sm text-foreground">{name || 'Rider'}</p>
          <p className="text-xs font-mono text-muted-foreground">{String(riderId).slice(0, 8).toUpperCase()}</p>
        </div>
      );
    }}),
    columnHelper.accessor('priority', { header: 'Priority', cell: (info) => (
      <Badge variant={info.getValue() === 'EXPRESS' ? 'red' : info.getValue() === 'SAME_DAY' ? 'amber' : 'blue'}>
        {info.getValue()}
      </Badge>
    )}),
  ];

  const handleAssignRider = async () => {
    if (!selectedRider || !assignModal.parcelId) return;
    try {
      await assignDelivery.mutateAsync({ parcelIds: [assignModal.parcelId], riderId: selectedRider });
      toast.success('Rider assigned to delivery');
      setAssignModal({ open: false, parcelId: '' });
      setSelectedRider('');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to assign rider');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Active Deliveries"
        subtitle="Monitor and manage ongoing deliveries"
      />

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-lg font-semibold text-foreground">Live Map</h3>
            <Badge variant="blue">{liveRiders.length} rider{liveRiders.length === 1 ? '' : 's'} online</Badge>
          </div>
        </CardHeader>
        <CardContent>
          {activeRider ? (
            <div className="space-y-3">
              <LocationMap
                latitude={activeRider.currentLatitude}
                longitude={activeRider.currentLongitude}
                label={`Rider ${String(activeRider._id || activeRider.id).slice(0, 8).toUpperCase()}`}
                description={activeRider.status}
                height={260}
              />
              {liveRiders.length > 1 && (
                <div className="flex flex-wrap gap-2">
                  {liveRiders.map((rider) => {
                    const id = String(rider._id || rider.id);
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setSelectedRiderId(id)}
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                          activeRider === rider
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border text-muted-foreground hover:border-border'
                        }`}
                      >
                        {id.slice(0, 8).toUpperCase()} · {rider.status}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="h-64 bg-muted rounded-xl flex items-center justify-center">
              <div className="text-center">
                <MapPin className="h-10 w-10 text-muted-foreground mx-auto mb-2" />
                <p className="text-sm text-muted-foreground">No rider locations available</p>
                <p className="text-xs text-muted-foreground mt-1">Riders appear here once they go online and share GPS</p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card padding={false}>
        <DataTable
          columns={columns}
          data={parcelsData?.data ?? []}
          isLoading={isLoading}
          total={parcelsData?.meta?.total}
          page={page}
          onPageChange={setPage}
          searchable
          searchPlaceholder="Search by tracking number or recipient..."
          onSearch={(q) => { setSearch(q); setPage(1); }}
          emptyMessage="No active deliveries"
          onRowClick={(row) => setAssignModal({ open: true, parcelId: row.id })}
        />
      </Card>

      <Modal open={assignModal.open} onClose={() => setAssignModal({ open: false, parcelId: '' })} size="sm">
        <div className="space-y-4">
          <h3 className="text-lg font-semibold text-foreground">Assign Rider to Delivery</h3>
          <select
            value={selectedRider}
            onChange={(e) => setSelectedRider(e.target.value)}
            className="block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="">Select a rider...</option>
            {(ridersData?.data ?? []).map((rider: any) => (
              <option key={rider.id} value={rider.id}>
                {rider.user?.fullName || rider.id} - {rider.phone} ({rider.vehicleType || 'N/A'}){rider.status ? ` · ${rider.status}` : ''}
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setAssignModal({ open: false, parcelId: '' })}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleAssignRider} loading={assignDelivery.isPending} disabled={!selectedRider}>
              Assign
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
