import React, { useState } from 'react';
import { useParcels, usePagination, useDebounce, useCurrentUser } from '@crosscart/hooks';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { parcelsApi } from '@crosscart/api-client';
import { DataTable, Button, PageHeader, Card, Badge, ConfirmDialog, toast } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { ArrowUp, Trash2 } from 'lucide-react';
import { format } from 'date-fns';
import { ParcelStatus, DeliveryPriority, UserRole } from '@crosscart/types';

const columnHelper = createColumnHelper<any>();

const columns = [
  columnHelper.accessor('trackingNumber', { header: 'Tracking', cell: (info) => (
    <span className="font-mono text-sm font-medium text-primary">{info.getValue()}</span>
  )}),
  columnHelper.accessor('recipientName', { header: 'Recipient' }),
  columnHelper.accessor('recipientDistrict', { header: 'District' }),
  columnHelper.accessor('priority', { header: 'Priority', cell: (info) => {
    const priority = info.getValue();
    const variant = priority === 'EXPRESS' ? 'red' : priority === 'SAME_DAY' ? 'amber' : priority === 'SCHEDULED' ? 'purple' : 'blue';
    return <Badge variant={variant}>{priority}</Badge>;
  }}),
  columnHelper.accessor('codAmount', { header: 'COD', cell: (info) => `৳${(info.getValue() ?? 0).toLocaleString()}` }),
  columnHelper.accessor('weight', { header: 'Weight', cell: (info) => `${info.getValue()} kg` }),
  columnHelper.accessor('createdAt', { header: 'Queued', cell: (info) => format(new Date(info.getValue()), 'MMM d, HH:mm') }),
];

export default function DeliveryQueue() {
  const { page, setPage, queryParams } = usePagination();
  const [search, setSearch] = useState('');
  const [pendingCancel, setPendingCancel] = useState<any>(null);
  const debouncedSearch = useDebounce(search);
  const { data: parcelsData, isLoading } = useParcels({
    ...queryParams,
    search: debouncedSearch || undefined,
    statuses: [ParcelStatus.ARRIVED_HUB, ParcelStatus.SORTED].join(','),
  });
  const queryClient = useQueryClient();
  const currentUser = useCurrentUser();
  const isAdmin = currentUser?.role === UserRole.SUPER_ADMIN || currentUser?.role === UserRole.ADMIN;

  const promoteMutation = useMutation({
    mutationFn: (id: string) => parcelsApi.updatePriority(id, { priority: DeliveryPriority.EXPRESS }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['parcels'] });
      toast.success('Priority upgraded');
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Failed to update priority'),
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => parcelsApi.cancel(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['parcels'] });
      toast.success('Parcel cancelled');
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Failed to remove parcel'),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Delivery Queue"
        subtitle="Manage queued deliveries and prioritize shipments"
      />

      <Card padding={false}>
        <DataTable
          columns={[
            ...columns,
            columnHelper.display({
              id: 'actions',
              header: 'Actions',
              cell: (info) => (
                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<ArrowUp className="h-4 w-4" />}
                    onClick={(e) => { e.stopPropagation(); promoteMutation.mutate(info.row.original.id); }}
                    title="Promote priority"
                  />
                  {isAdmin && (
                    <Button
                      variant="danger"
                      size="sm"
                      icon={<Trash2 className="h-4 w-4 text-red-500" />}
                      onClick={(e) => { e.stopPropagation(); setPendingCancel(info.row.original); }}
                      title="Cancel parcel (admin only — queued parcels are past the cancellable stage)"
                    />
                  )}
                </div>
              ),
            }),
          ]}
          data={parcelsData?.data ?? []}
          isLoading={isLoading}
          total={parcelsData?.meta?.total}
          page={page}
          onPageChange={setPage}
          searchable
          searchPlaceholder="Search queue..."
          onSearch={(q) => { setSearch(q); setPage(1); }}
          emptyMessage="No parcels in queue"
        />
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <div className="p-4 text-center">
            <p className="text-2xl font-bold text-foreground">{parcelsData?.meta?.total ?? 0}</p>
            <p className="text-sm text-muted-foreground">Total in Queue</p>
          </div>
        </Card>
        <Card>
          <div className="p-4 text-center">
            <p className="text-2xl font-bold text-amber-600">
              {(parcelsData?.data ?? []).filter((p: any) => p.priority === 'EXPRESS').length}
            </p>
            <p className="text-sm text-muted-foreground">Express Priority</p>
          </div>
        </Card>
        <Card>
          <div className="p-4 text-center">
            <p className="text-2xl font-bold text-primary">
              {(parcelsData?.data ?? []).filter((p: any) => p.priority === 'STANDARD').length}
            </p>
            <p className="text-sm text-muted-foreground">Standard Priority</p>
          </div>
        </Card>
      </div>

      <ConfirmDialog
        open={!!pendingCancel}
        onClose={() => setPendingCancel(null)}
        onConfirm={() => {
          if (pendingCancel) removeMutation.mutate(pendingCancel.id);
          setPendingCancel(null);
        }}
        title="Cancel parcel"
        message={`Cancel parcel ${pendingCancel?.trackingNumber ?? ''}? This removes it from the delivery queue permanently.`}
        variant="danger"
        confirmLabel="Cancel Parcel"
        isLoading={removeMutation.isPending}
      />
    </div>
  );
}
