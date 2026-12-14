import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useCurrentUser, useReturns, useRiders, usePagination, useDebounce } from '@crosscart/hooks';
import { returnsApi } from '@crosscart/api-client';
import { DataTable, PageHeader, Card, Badge, Button, Modal, Input, Select, ConfirmDialog, toast } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { PackageX, RotateCcw, Timer, CheckCircle2, ShieldCheck, Bike, PackageCheck, Ban } from 'lucide-react';
import { format } from 'date-fns';
import { useActiveHubId } from '../hooks/useActiveHub';

const columnHelper = createColumnHelper<any>();

const statusVariant: Record<string, any> = {
  PENDING: 'amber',
  APPROVED: 'blue',
  ASSIGNED: 'purple',
  COMPLETED: 'green',
  CANCELLED: 'gray',
};

export default function Returns() {
  const queryClient = useQueryClient();
  const user = useCurrentUser();
  // Honour the admin hub picker (hub staff are pinned to their own hub).
  const hubId = useActiveHubId();
  // Only admins and hub managers can approve / reject / assign / process returns.
  const canManage = user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN' || user?.role === 'HUB_MANAGER';

  const { page, setPage, queryParams } = usePagination();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const debouncedSearch = useDebounce(search);

  const { data, isLoading, refetch } = useReturns({
    ...queryParams,
    hubId: hubId || undefined,
    search: debouncedSearch || undefined,
    ...(statusFilter ? { status: statusFilter } : {}),
  });

  // Riders of this hub (backend scopes hub roles automatically). No status
  // filter: 'ACTIVE' is not a rider status (ONLINE/BUSY/ON_DELIVERY/...) and
  // silently returned an empty list.
  const { data: ridersData } = useRiders({ limit: 100 });
  const riderRows: any[] = ((ridersData as any)?.data ?? []).filter((r: any) => r.status !== 'OFFLINE');

  // ---- Action state ----
  const [confirmAction, setConfirmAction] = useState<{ id: string; type: 'approve' | 'reject'; row: any } | null>(null);
  const [assignRow, setAssignRow] = useState<any | null>(null);
  const [riderId, setRiderId] = useState('');
  const [processRow, setProcessRow] = useState<any | null>(null);
  const [processAction, setProcessAction] = useState<'RESTOCK' | 'REFUND' | 'DISPOSE'>('RESTOCK');
  const [refundAmount, setRefundAmount] = useState('');
  const [busy, setBusy] = useState(false);

  const invalidate = (msg: string) => {
    queryClient.invalidateQueries({ queryKey: ['returns'] });
    queryClient.invalidateQueries({ queryKey: ['parcels'] });
    toast.success(msg);
  };

  const runConfirm = async () => {
    if (!confirmAction) return;
    setBusy(true);
    try {
      if (confirmAction.type === 'approve') {
        await returnsApi.approve(confirmAction.id);
        invalidate('Return approved');
      } else {
        await returnsApi.reject(confirmAction.id);
        invalidate('Return rejected');
      }
      setConfirmAction(null);
      refetch();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  const runAssign = async () => {
    if (!assignRow || !riderId) return;
    setBusy(true);
    try {
      await returnsApi.assign(assignRow.id, { riderId });
      setAssignRow(null);
      setRiderId('');
      invalidate('Rider assigned to return');
      refetch();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Failed to assign rider');
    } finally {
      setBusy(false);
    }
  };

  const runProcess = async () => {
    if (!processRow) return;
    const payload: Record<string, any> = { action: processAction, notes: undefined };
    if (processAction === 'REFUND') {
      const amount = Number(refundAmount);
      if (!refundAmount || Number.isNaN(amount) || amount < 0) {
        toast.error('Enter a valid refund amount');
        return;
      }
      payload.refundAmount = amount;
    }
    setBusy(true);
    try {
      await returnsApi.process(processRow.id, payload);
      setProcessRow(null);
      setRefundAmount('');
      invalidate(`Return ${processAction.toLowerCase()}d and completed`);
      refetch();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Failed to process return');
    } finally {
      setBusy(false);
    }
  };

  const columns = [
    columnHelper.accessor('parcel.trackingNumber', { header: 'Tracking #', cell: (info) => (
      <span className="font-mono text-sm font-medium text-primary">{info.getValue() || '—'}</span>
    )}),
    columnHelper.accessor('merchant.companyName', { header: 'Merchant', cell: (info) => info.getValue() || '—' }),
    columnHelper.accessor('parcel.recipientName', { header: 'Recipient', cell: (info) => info.getValue() || '—' }),
    columnHelper.accessor('reason', { header: 'Reason', cell: (info) => (
      <span className="text-sm text-muted-foreground max-w-[200px] truncate inline-block">{info.getValue() || '—'}</span>
    )}),
    columnHelper.accessor('returnDistrict', { header: 'Return To', cell: (info) => info.getValue() || '—' }),
    columnHelper.accessor('parcel.codAmount', { header: 'COD', cell: (info) => `৳${info.getValue()?.toLocaleString() || '0'}` }),
    columnHelper.accessor('status', { header: 'Status', cell: (info) => (
      <Badge variant={statusVariant[info.getValue()] || 'gray'}>{info.getValue() || '—'}</Badge>
    )}),
    columnHelper.accessor('createdAt', { header: 'Requested', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, hh:mm a') : '—' }),
    columnHelper.display({
      id: 'actions',
      header: 'Actions',
      cell: (info) => {
        const row = info.row.original;
        if (!canManage) return null;
        return (
          <div className="flex gap-1">
            {row.status === 'PENDING' && (
              <>
                <Button
                  variant="ghost"
                  size="xs"
                  icon={<ShieldCheck className="h-3.5 w-3.5 text-green-600" />}
                  title="Approve"
                  onClick={() => setConfirmAction({ id: row.id, type: 'approve', row })}
                />
                <Button
                  variant="ghost"
                  size="xs"
                  icon={<Ban className="h-3.5 w-3.5 text-red-600" />}
                  title="Reject"
                  onClick={() => setConfirmAction({ id: row.id, type: 'reject', row })}
                />
              </>
            )}
            {row.status === 'APPROVED' && (
              <Button
                variant="ghost"
                size="xs"
                icon={<Bike className="h-3.5 w-3.5 text-primary" />}
                title="Assign rider"
                onClick={() => { setAssignRow(row); setRiderId(''); }}
              />
            )}
            {row.status === 'ASSIGNED' && (
              <Button
                variant="ghost"
                size="xs"
                icon={<PackageCheck className="h-3.5 w-3.5 text-purple-600" />}
                title="Process"
                onClick={() => { setProcessRow(row); setProcessAction('RESTOCK'); setRefundAmount(''); }}
              />
            )}
          </div>
        );
      },
    }),
  ];

  const items = data?.data ?? [];
  const pending = items.filter((r: any) => r.status === 'PENDING').length;
  const assigned = items.filter((r: any) => r.status === 'ASSIGNED').length;
  const completed = items.filter((r: any) => r.status === 'COMPLETED').length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Returns"
        subtitle="Return requests for parcels held at this hub"
      />

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Total Requests</p>
              <p className="text-2xl font-bold text-foreground">{data?.meta?.total ?? items.length}</p>
            </div>
            <RotateCcw className="h-6 w-6 text-primary" />
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Pending</p>
              <p className="text-2xl font-bold text-amber-600">{pending}</p>
            </div>
            <Timer className="h-6 w-6 text-amber-500" />
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Assigned</p>
              <p className="text-2xl font-bold text-purple-600">{assigned}</p>
            </div>
            <PackageX className="h-6 w-6 text-purple-500" />
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Completed</p>
              <p className="text-2xl font-bold text-green-600">{completed}</p>
            </div>
            <CheckCircle2 className="h-6 w-6 text-green-500" />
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
        searchPlaceholder="Search by tracking number or merchant..."
        onSearch={(q) => { setSearch(q); setPage(1); }}
        toolbar={
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="rounded-lg border border-border bg-card px-3 py-2 text-sm focus:border-primary focus:outline-none"
          >
            <option value="">All Statuses</option>
            <option value="PENDING">Pending</option>
            <option value="APPROVED">Approved</option>
            <option value="ASSIGNED">Assigned</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        }
        emptyMessage="No return requests found"
      />

      {/* Approve / Reject */}
      <ConfirmDialog
        open={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        onConfirm={runConfirm}
        title={confirmAction?.type === 'approve' ? 'Approve Return' : 'Reject Return'}
        message={
          confirmAction?.type === 'approve'
            ? `Approve the return request for ${confirmAction?.row?.parcel?.trackingNumber || 'this parcel'}? The parcel will be returned to the merchant.`
            : `Reject the return request for ${confirmAction?.row?.parcel?.trackingNumber || 'this parcel'}? This cannot be undone.`
        }
        confirmLabel={confirmAction?.type === 'approve' ? 'Approve' : 'Reject'}
        variant={confirmAction?.type === 'reject' ? 'danger' : 'info'}
        isLoading={busy}
      />

      {/* Assign rider */}
      <Modal open={!!assignRow} onClose={() => setAssignRow(null)} title="Assign Rider">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Send a hub rider to collect return of <span className="font-mono">{assignRow?.parcel?.trackingNumber || '—'}</span>.
          </p>
          <Select
            label="Rider"
            value={riderId}
            onChange={(e) => setRiderId(e.target.value)}
            options={[
              { value: '', label: 'Select a rider…' },
              ...riderRows.map((r) => ({ value: r.id, label: r.name ? `${r.name}${r.phone ? ` (${r.phone})` : ''}` : r.id })),
            ]}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setAssignRow(null)}>Cancel</Button>
            <Button variant="primary" isLoading={busy} onClick={runAssign} disabled={!riderId}>Assign</Button>
          </div>
        </div>
      </Modal>

      {/* Process return */}
      <Modal open={!!processRow} onClose={() => setProcessRow(null)} title="Process Return">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            The rider has collected <span className="font-mono">{processRow?.parcel?.trackingNumber || '—'}</span>. What should be done with it?
          </p>
          <Select
            label="Action"
            value={processAction}
            onChange={(e) => setProcessAction(e.target.value as any)}
            options={[
              { value: 'RESTOCK', label: 'Restock parcel at hub' },
              { value: 'REFUND', label: 'Refund COD to merchant' },
              { value: 'DISPOSE', label: 'Dispose parcel (damaged/loss)' },
            ]}
          />
          {processAction === 'REFUND' && (
            <Input
              label="Refund Amount (৳)"
              type="number"
              min={0}
              placeholder="e.g. 450"
              value={refundAmount}
              onChange={(e) => setRefundAmount(e.target.value)}
            />
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setProcessRow(null)}>Cancel</Button>
            <Button
              variant="primary"
              isLoading={busy}
              onClick={runProcess}
              disabled={processAction === 'REFUND' && !refundAmount}
            >
              Complete
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
