import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePickups, usePagination, useDebounce, useAssignPickup, useCompletePickup, useCancelPickup } from '@crosscart/hooks';
import { DataTable, Button, PageHeader, Card, StatusBadge, Modal, Select, toast, ConfirmDialog } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ridersApi } from '@crosscart/api-client';
import { CheckCircle, XCircle, UserCheck } from 'lucide-react';
import { format } from 'date-fns';

const getErrMsg = (err: any, fallback: string): string =>
  err?.response?.data?.message || err?.response?.data?.error || err?.message || fallback;

const PICKUP_STATUS_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'ASSIGNED', label: 'Assigned' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

export default function Pickups() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { page, setPage, queryParams } = usePagination();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search);
  const [status, setStatus] = useState('');
  const { data, isLoading, isError, refetch } = usePickups({ ...queryParams, search: debouncedSearch || undefined, status: status || undefined });
  const assignPickup = useAssignPickup();
  const completePickup = useCompletePickup();
  const cancelPickup = useCancelPickup();

  const { data: ridersData } = useQuery({
    queryKey: ['riders-options'],
    queryFn: () => ridersApi.list({ page: 1, limit: 100 }),
  });
  const riderOptions = (ridersData?.data ?? []).map((r: any) => ({
    value: r?.id ? String(r.id) : String(r?._id ?? ''),
    label: [r?.user?.fullName, r?.phone].filter(Boolean).join(' — ') || 'Rider',
  }));

  const [assignId, setAssignId] = useState<string | null>(null);
  const [riderId, setRiderId] = useState('');
  const [completeId, setCompleteId] = useState<string | null>(null);
  const [cancelId, setCancelId] = useState<string | null>(null);

  const columnHelper = createColumnHelper<any>();
  const columns = useMemo(() => [
    columnHelper.accessor('requestNumber', { header: 'Pickup ID', cell: (info) => <span className="font-mono text-sm text-primary">{info.getValue() || info.row.original.id?.slice(0, 8) || '—'}</span> }),
    columnHelper.accessor('merchant', { header: 'Merchant', cell: (info) => {
      const m = info.row.original.merchant;
      return m ? `${m.companyName || m.tradeName || '—'}` : (info.getValue() || '—');
    }}),
    columnHelper.accessor('address', { header: 'Address', cell: (info) => <span className="text-sm">{info.getValue() || info.row.original.pickupAddress || '—'}</span> }),
    columnHelper.accessor('totalParcels', { header: 'Parcels', cell: (info) => info.row.original.parcels?.length ?? info.getValue() ?? '—' }),
    columnHelper.accessor('status', { header: 'Status', cell: (info) => <StatusBadge status={info.getValue()} /> }),
    columnHelper.accessor('assignedTo', { header: 'Rider', cell: (info) => {
      const rider = info.row.original.rider;
      if (rider) return rider?.user?.fullName || rider?.name || rider.phoneNumber || 'Assigned';
      return 'Unassigned';
    }}),
    columnHelper.accessor('pickupDate', { header: 'Scheduled', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy') : '—' }),
    columnHelper.accessor('createdAt', { header: 'Created', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy') : '—' }),
    columnHelper.display({ id: 'actions', header: 'Actions', cell: (info) => {
      const row = info.row.original;
      const rowId = row.id || row._id;
      if (!rowId) return <span className="text-xs text-muted-foreground/50">—</span>;
      return <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
        {row.status === 'PENDING' && <Button size="sm" variant="primary" title="Assign rider" icon={<UserCheck className="h-3 w-3" />} onClick={() => { setAssignId(rowId); setRiderId(''); }} />}
        {row.status === 'ASSIGNED' && <Button size="sm" variant="success" title="Complete pickup" icon={<CheckCircle className="h-3 w-3" />} onClick={() => setCompleteId(rowId)} />}
        {['PENDING', 'ASSIGNED'].includes(row.status) && <Button size="sm" variant="danger" title="Cancel pickup" icon={<XCircle className="h-3 w-3" />} onClick={() => setCancelId(rowId)} />}
      </div>;
    }}),
  ], []);

  return (
    <div className="space-y-6">
      <PageHeader title="Pickups" subtitle="Manage pickup requests" />
      <DataTable columns={columns} data={data?.data ?? []} isLoading={isLoading}
          isError={isError}
          onRetry={() => refetch()} total={data?.meta?.total} page={page} onPageChange={setPage}
        searchable searchPlaceholder="Search by pickup number or city..." onSearch={(q) => { setSearch(q); setPage(1); }} emptyMessage="No pickups found"
        onRowClick={(row: any) => navigate(`/pickups/${row.id || row._id}`)}
        toolbar={
          <div className="w-full sm:w-48">
            <Select aria-label="Filter pickups by status" placeholder="Filter by status" options={PICKUP_STATUS_OPTIONS} value={status}
              onChange={(e) => { setStatus(e.target.value); setPage(1); }} />
          </div>
        } />

      <Modal open={!!assignId} onClose={() => setAssignId(null)} title="Assign Rider" size="md">
        <div className="space-y-4">
          <Select label="Rider" placeholder="Select a rider" options={riderOptions} value={riderId} onChange={(e) => setRiderId(e.target.value)} />
          {riderOptions.length === 0 && <p className="text-xs text-muted-foreground">No riders available.</p>}
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setAssignId(null)}>Cancel</Button>
            <Button variant="primary" icon={<UserCheck className="h-4 w-4" />} onClick={async () => { if (!assignId || !riderId) return; try { await assignPickup.mutateAsync({ id: assignId, riderId }); toast({ title: 'Pickup assigned', type: 'success' }); setAssignId(null); setRiderId(''); qc.invalidateQueries({ queryKey: ['pickups'] }); } catch (err) { toast({ title: getErrMsg(err, 'Failed to assign'), type: 'error' }); } }} isLoading={assignPickup.isPending} isDisabled={!riderId}>Assign</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog open={!!completeId} onClose={() => setCompleteId(null)} onConfirm={async () => { try { await completePickup.mutateAsync({ id: completeId! }); toast({ title: 'Pickup completed', type: 'success' }); setCompleteId(null); qc.invalidateQueries({ queryKey: ['pickups'] }); } catch (err) { toast({ title: getErrMsg(err, 'Failed to complete pickup'), type: 'error' }); } }} title="Complete Pickup" message="Mark this pickup as completed? All linked parcels will be marked as picked up." variant="info" confirmLabel="Complete" isLoading={completePickup.isPending} />
      <ConfirmDialog open={!!cancelId} onClose={() => setCancelId(null)} onConfirm={async () => { try { await cancelPickup.mutateAsync(cancelId!); toast({ title: 'Pickup cancelled', type: 'success' }); setCancelId(null); qc.invalidateQueries({ queryKey: ['pickups'] }); } catch (err) { toast({ title: getErrMsg(err, 'Failed to cancel pickup'), type: 'error' }); } }} title="Cancel Pickup" message="Cancel this pickup request?" variant="danger" confirmLabel="Cancel" isLoading={cancelPickup.isPending} />
    </div>
  );
}
