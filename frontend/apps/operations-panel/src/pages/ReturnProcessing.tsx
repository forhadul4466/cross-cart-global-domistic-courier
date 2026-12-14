import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useReturns, usePagination, useDebounce, useCurrentUser } from '@crosscart/hooks';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { returnsApi } from '@crosscart/api-client';
import { DataTable, Button, PageHeader, Card, Badge, Modal, toast } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { RotateCcw, CheckCircle, RefreshCw, DollarSign, Archive } from 'lucide-react';
import { UserRole } from '@crosscart/types';

const columnHelper = createColumnHelper<any>();

const columns = [
  columnHelper.accessor('parcel.trackingNumber', { header: 'Tracking', cell: (info) => (
    <span className="font-mono text-sm font-medium text-primary">{info.getValue() || '—'}</span>
  )}),
  columnHelper.accessor('parcel.recipientName', { header: 'Recipient' }),
  columnHelper.accessor('merchant.companyName', { header: 'Merchant', cell: (info) => info.getValue() || '—' }),
  columnHelper.accessor('parcel.codAmount', { header: 'COD', cell: (info) => `৳${(info.getValue() ?? 0).toLocaleString()}` }),
  columnHelper.accessor('reason', { header: 'Reason', cell: (info) => (
    <span className="text-sm text-muted-foreground truncate max-w-[150px] block">{info.getValue() || '—'}</span>
  )}),
  columnHelper.accessor('status', { header: 'Status', cell: (info) => <Badge variant={info.getValue() === 'COMPLETED' ? 'green' : info.getValue() === 'ASSIGNED' ? 'purple' : 'amber'}>{info.getValue()}</Badge> }),
];

export default function ReturnProcessing() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { page, setPage, queryParams } = usePagination();
  const [statusFilter, setStatusFilter] = useState('APPROVED');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search);
  const user = useCurrentUser();
  // Processing a return is restricted to admin + hub manager on the API.
  const canProcess = user?.role !== UserRole.HUB_OPERATOR;
  const { data, isLoading } = useReturns({
    ...queryParams,
    status: statusFilter,
    search: debouncedSearch || undefined,
  });

  const [processModal, setProcessModal] = useState<{ open: boolean; item: any }>({ open: false, item: null });
  const [refundAmount, setRefundAmount] = useState('');
  const [restockNotes, setRestockNotes] = useState('');
  const [action, setAction] = useState<'restock' | 'refund' | 'dispose'>('restock');

  const processReturn = useMutation({
    mutationFn: (data: { returnId: string; action: string; refundAmount?: number; notes?: string }) =>
      returnsApi.process(data.returnId, {
        action: data.action.toUpperCase(),
        refundAmount: data.refundAmount,
        notes: data.notes,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['returns'] });
      queryClient.invalidateQueries({ queryKey: ['parcels'] });
      toast.success('Return processed successfully');
      setProcessModal({ open: false, item: null });
      setRefundAmount('');
      setRestockNotes('');
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Failed to process return'),
  });

  const handleProcess = () => {
    if (!processModal.item) return;
    if (action === 'refund') {
      const amount = Number(refundAmount);
      if (!Number.isFinite(amount) || amount <= 0) {
        toast.error('Enter a refund amount greater than zero');
        return;
      }
    }
    processReturn.mutate({
      returnId: processModal.item.id,
      action,
      refundAmount: action === 'refund' ? Number(refundAmount) : undefined,
      notes: restockNotes || undefined,
    });
  };

  const rows = data?.data ?? [];
  const filterTotal = data?.meta?.total ?? rows.length;
  const completedCount = rows.filter((r: any) => r.status === 'COMPLETED').length;
  const totalCod = rows.reduce((sum: number, r: any) => sum + (r.parcel?.codAmount || 0), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Return Processing"
        subtitle="Inspect returned parcels, process refunds, and restock inventory"
        onBack={() => navigate('/returns')}
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <div className="p-4 flex items-center gap-4">
            <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center">
              <RotateCcw className="h-5 w-5 text-red-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-foreground">{filterTotal}</p>
              <p className="text-sm text-muted-foreground">In current filter</p>
            </div>
          </div>
        </Card>
        <Card>
          <div className="p-4 flex items-center gap-4">
            <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center">
              <DollarSign className="h-5 w-5 text-amber-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-foreground">৳{totalCod.toLocaleString()}</p>
              <p className="text-sm text-muted-foreground">COD value (page)</p>
            </div>
          </div>
        </Card>
        <Card>
          <div className="p-4 flex items-center gap-4">
            <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
              <Archive className="h-5 w-5 text-primary" />
            </div>
            <div>
              <p className="text-2xl font-bold text-foreground">{completedCount}</p>
              <p className="text-sm text-muted-foreground">Processed (page)</p>
            </div>
          </div>
        </Card>
      </div>

      <div className="flex items-center justify-between">
        <div className="w-full sm:w-56">
          <label className="block text-sm font-medium text-foreground mb-1">Filter by status</label>
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="APPROVED">Approved</option>
            <option value="ASSIGNED">Assigned</option>
            <option value="COMPLETED">Completed</option>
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
              header: 'Process',
              cell: (info) => (
                <Button
                  variant="primary"
                  size="sm"
                  icon={<CheckCircle className="h-4 w-4" />}
                  onClick={(e) => { e.stopPropagation(); setProcessModal({ open: true, item: info.row.original }); }}
                  disabled={!canProcess || info.row.original.status === 'COMPLETED'}
                >
                  {info.row.original.status === 'COMPLETED' ? 'Processed' : 'Process'}
                </Button>
              ),
            }),
          ]}
          data={rows}
          isLoading={isLoading}
          total={data?.meta?.total}
          page={page}
          onPageChange={setPage}
          searchable
          searchPlaceholder="Search by tracking number..."
          onSearch={(q) => { setSearch(q); setPage(1); }}
          emptyMessage="No returns to process"
          onRowClick={(row) => { if (canProcess && row.status !== 'COMPLETED') setProcessModal({ open: true, item: row }); }}
        />
      </Card>

      <Modal open={processModal.open} onClose={() => setProcessModal({ open: false, item: null })} size="md">
        <div className="space-y-6">
          <h3 className="text-lg font-semibold text-foreground">Process Return</h3>

          {processModal.item && (
            <div className="bg-muted/50 rounded-lg p-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Tracking:</span>
                <span className="font-mono font-medium">{processModal.item.parcel?.trackingNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">COD:</span>
                <span>৳{(processModal.item.parcel?.codAmount ?? 0).toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Merchant:</span>
                <span>{processModal.item.merchant?.companyName || '—'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Recipient:</span>
                <span>{processModal.item.parcel?.recipientName || '—'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Reason:</span>
                <span>{processModal.item.reason || '—'}</span>
              </div>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-foreground mb-2">Action</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => setAction('restock')}
                className={`p-3 rounded-lg border text-center text-sm transition-colors ${
                  action === 'restock' ? 'border-primary bg-muted text-primary' : 'border-border hover:bg-accent/50'
                }`}
              >
                <Archive className="h-5 w-5 mx-auto mb-1" />
                Restock
              </button>
              <button
                type="button"
                onClick={() => setAction('refund')}
                className={`p-3 rounded-lg border text-center text-sm transition-colors ${
                  action === 'refund' ? 'border-primary bg-muted text-primary' : 'border-border hover:bg-accent/50'
                }`}
              >
                <DollarSign className="h-5 w-5 mx-auto mb-1" />
                Refund
              </button>
              <button
                type="button"
                onClick={() => setAction('dispose')}
                className={`p-3 rounded-lg border text-center text-sm transition-colors ${
                  action === 'dispose' ? 'border-primary bg-muted text-primary' : 'border-border hover:bg-accent/50'
                }`}
              >
                <RotateCcw className="h-5 w-5 mx-auto mb-1" />
                Dispose
              </button>
            </div>
          </div>

          {action === 'refund' && (
            <div>
              <label className="block text-sm font-medium text-foreground mb-1">Refund Amount (৳)</label>
              <input
                type="number"
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
                placeholder="Enter refund amount"
                className="block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
              />
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-foreground mb-1">Notes</label>
            <textarea
              value={restockNotes}
              onChange={(e) => setRestockNotes(e.target.value)}
              placeholder="Add processing notes..."
              rows={3}
              className="block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t">
            <Button variant="outline" onClick={() => setProcessModal({ open: false, item: null })}>
              Cancel
            </Button>
            <Button
              variant="success"
              onClick={handleProcess}
              loading={processReturn.isPending}
              icon={<CheckCircle className="h-4 w-4" />}
            >
              Process Return
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
