import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useReturns, usePagination, useDebounce, useCurrentUser } from '@crosscart/hooks';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { returnsApi } from '@crosscart/api-client';
import { DataTable, Button, PageHeader, Card, Badge, Modal, ConfirmDialog, toast } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { CheckCircle, XCircle, RotateCcw, RefreshCw } from 'lucide-react';
import { format } from 'date-fns';
import { UserRole } from '@crosscart/types';

const columnHelper = createColumnHelper<any>();

const columns = [
  columnHelper.accessor('parcel.trackingNumber', { header: 'Tracking', cell: (info) => (
    <span className="font-mono text-sm font-medium text-primary">{info.getValue() || '—'}</span>
  )}),
  columnHelper.accessor('parcel.recipientName', { header: 'Recipient', cell: (info) => {
    const row = info.row.original;
    return (
      <div>
        <p className="font-medium text-foreground">{info.getValue() || '—'}</p>
        <p className="text-xs text-muted-foreground">{row.parcel?.recipientPhone}</p>
      </div>
    );
  }}),
  columnHelper.accessor('merchant.companyName', { header: 'Merchant', cell: (info) => (
    info.getValue() || '—'
  )}),
  columnHelper.accessor('parcel.codAmount', { header: 'COD', cell: (info) => `৳${(info.getValue() ?? 0).toLocaleString()}` }),
  columnHelper.accessor('reason', { header: 'Reason', cell: (info) => (
    <span className="text-sm text-muted-foreground truncate max-w-[150px] block">{info.getValue() || '—'}</span>
  )}),
  columnHelper.accessor('status', { header: 'Status', cell: (info) => <Badge variant={info.getValue() === 'PENDING' ? 'amber' : info.getValue() === 'APPROVED' ? 'blue' : 'red'}>{info.getValue()}</Badge> }),
  columnHelper.accessor('createdAt', { header: 'Date', cell: (info) => format(new Date(info.getValue()), 'MMM d, yyyy') }),
];

export default function Returns() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { page, setPage, queryParams } = usePagination();
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search);
  const user = useCurrentUser();
  // Approve/reject are restricted to admin + hub manager on the API.
  const canReview = user?.role !== UserRole.HUB_OPERATOR;
  const { data, isLoading } = useReturns({
    ...queryParams,
    status: statusFilter,
    search: debouncedSearch || undefined,
  });

  const [selectedReturn, setSelectedReturn] = useState<any>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{ open: boolean; action: 'approve' | 'reject'; item: any }>({
    open: false, action: 'approve', item: null,
  });

  const approveReturn = useMutation({
    mutationFn: (id: string) => returnsApi.approve(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['returns'] });
      queryClient.invalidateQueries({ queryKey: ['parcels'] });
      toast.success('Return approved');
      setConfirmAction({ open: false, action: 'approve', item: null });
      setDetailOpen(false);
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Failed to approve return'),
  });

  const rejectReturn = useMutation({
    mutationFn: (id: string) => returnsApi.reject(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['returns'] });
      queryClient.invalidateQueries({ queryKey: ['parcels'] });
      toast.success('Return rejected');
      setConfirmAction({ open: false, action: 'reject', item: null });
      setDetailOpen(false);
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Failed to reject return'),
  });

  const handleView = (row: any) => {
    setSelectedReturn(row);
    setDetailOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Return Requests"
        subtitle="Review and approve or reject return requests"
        actions={
          <Button
            variant="outline"
            size="sm"
            icon={<RotateCcw className="h-4 w-4" />}
            onClick={() => navigate('/returns/processing')}
          >
            Return Processing
          </Button>
        }
      />

      <div className="flex items-center justify-between">
        <div className="w-full sm:w-56">
          <label className="block text-sm font-medium text-foreground mb-1">Filter by status</label>
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="PENDING">Pending</option>
            <option value="APPROVED">Approved</option>
            <option value="ASSIGNED">Assigned</option>
            <option value="COMPLETED">Completed</option>
            <option value="REJECTED">Rejected</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>
        <Button variant="ghost" size="sm" icon={<RefreshCw className="h-4 w-4" />} onClick={() => queryClient.invalidateQueries({ queryKey: ['returns'] })}>
          Refresh
        </Button>
      </div>

      <Card padding={false}>
        <DataTable
          columns={[
            ...columns,
            columnHelper.display({
              id: 'actions',
              header: 'Actions',
              cell: (info) => {
                const row = info.row.original;
                if (row.status === 'PENDING' && canReview) {
                  return (
                    <div className="flex items-center gap-2">
                      <Button
                        variant="success"
                        size="sm"
                        icon={<CheckCircle className="h-4 w-4 text-green-600" />}
                        onClick={(e) => { e.stopPropagation(); setConfirmAction({ open: true, action: 'approve', item: row }); }}
                      >
                        Approve
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        icon={<XCircle className="h-4 w-4 text-red-500" />}
                        onClick={(e) => { e.stopPropagation(); setConfirmAction({ open: true, action: 'reject', item: row }); }}
                      >
                        Reject
                      </Button>
                    </div>
                  );
                }
                return null;
              },
            }),
          ]}
          data={data?.data ?? []}
          isLoading={isLoading}
          total={data?.meta?.total}
          page={page}
          onPageChange={setPage}
          searchable
          searchPlaceholder="Search by tracking number..."
          onSearch={(q) => { setSearch(q); setPage(1); }}
          emptyMessage="No return requests"
          onRowClick={(row) => handleView(row)}
        />
      </Card>

      <Modal open={detailOpen} onClose={() => setDetailOpen(false)} size="md">
        {selectedReturn && (
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-foreground">Return Details</h3>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div><span className="text-muted-foreground">Tracking:</span> <span className="font-mono font-medium">{selectedReturn.parcel?.trackingNumber || '—'}</span></div>
              <div><span className="text-muted-foreground">Status:</span> <Badge variant={selectedReturn.status === 'PENDING' ? 'amber' : selectedReturn.status === 'APPROVED' ? 'blue' : 'red'}>{selectedReturn.status}</Badge></div>
              <div><span className="text-muted-foreground">Merchant:</span> <span>{selectedReturn.merchant?.companyName || selectedReturn.merchantId}</span></div>
              <div><span className="text-muted-foreground">COD:</span> <span>৳{(selectedReturn.parcel?.codAmount ?? 0).toLocaleString()}</span></div>
              <div className="col-span-2"><span className="text-muted-foreground">Reason:</span> <span>{selectedReturn.reason || 'Not specified'}</span></div>
              {selectedReturn.description && (
                <div className="col-span-2"><span className="text-muted-foreground">Description:</span> <span>{selectedReturn.description}</span></div>
              )}
              <div className="col-span-2"><span className="text-muted-foreground">Recipient:</span> <span>{selectedReturn.parcel?.recipientName} ({selectedReturn.parcel?.recipientPhone})</span></div>
              <div className="col-span-2"><span className="text-muted-foreground">Requested:</span> <span>{format(new Date(selectedReturn.createdAt), 'MMM d, yyyy HH:mm')}</span></div>
            </div>
            {selectedReturn.status === 'PENDING' && canReview && (
              <div className="flex justify-end gap-3 pt-4 border-t">
                <Button
                  variant="danger"
                  icon={<XCircle className="h-4 w-4" />}
                  onClick={() => { setConfirmAction({ open: true, action: 'reject', item: selectedReturn }); setDetailOpen(false); }}
                >
                  Reject
                </Button>
                <Button
                  variant="primary"
                  icon={<CheckCircle className="h-4 w-4" />}
                  onClick={() => { setConfirmAction({ open: true, action: 'approve', item: selectedReturn }); setDetailOpen(false); }}
                >
                  Approve Return
                </Button>
              </div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={confirmAction.open}
        onClose={() => setConfirmAction({ open: false, action: 'approve', item: null })}
        onConfirm={() => {
          if (confirmAction.action === 'approve') {
            approveReturn.mutate(confirmAction.item.id);
          } else {
            rejectReturn.mutate(confirmAction.item.id);
          }
        }}
        title={confirmAction.action === 'approve' ? 'Approve Return' : 'Reject Return'}
        message={`Are you sure you want to ${confirmAction.action} the return for parcel ${confirmAction.item?.parcel?.trackingNumber}?`}
        variant={confirmAction.action === 'approve' ? 'warning' : 'danger'}
        confirmLabel={confirmAction.action === 'approve' ? 'Approve' : 'Reject'}
        isLoading={approveReturn.isPending || rejectReturn.isPending}
      />
    </div>
  );
}
