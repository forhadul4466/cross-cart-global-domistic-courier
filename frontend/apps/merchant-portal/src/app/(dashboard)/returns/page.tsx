'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { returnsApi } from '@crosscart/api-client';
import { usePagination, useParcels, useReturns } from '@crosscart/hooks';
import { StatCard, DataTable, Modal, Input, Select, EmptyState, RecipientAddressInput, toast, type RecipientAddressSelection } from '@crosscart/ui';
import { formatDate } from '@crosscart/utils';
import { CheckCircle2, Clock, PackageCheck, RotateCcw, Undo2 } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';

const STATUS_STYLES: Record<string, string> = {
  PENDING: 'bg-amber-50 text-amber-700 border border-amber-200',
  APPROVED: 'bg-blue-50 text-blue-700 border border-blue-200',
  ASSIGNED: 'bg-purple-50 text-purple-700 border border-purple-200',
  COMPLETED: 'bg-green-50 text-green-700 border border-green-200',
  CANCELLED: 'bg-ink-100 text-ink-600',
  REJECTED: 'bg-red-50 text-red-700 border border-red-200',
};

const FILTERS = ['ALL', 'PENDING', 'APPROVED', 'ASSIGNED', 'COMPLETED', 'REJECTED'] as const;

const RETURN_REASONS = [
  'Customer refused delivery',
  'Customer not reachable',
  'Wrong address',
  'Damaged parcel',
  'Cash on delivery not paid',
  'Other',
];

export default function ReturnsPage() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('ALL');
  const [createOpen, setCreateOpen] = useState(false);
  const [returnSelection, setReturnSelection] = useState<RecipientAddressSelection | null>(null);
  const [form, setForm] = useState({
    parcelId: '',
    reason: RETURN_REASONS[0],
    description: '',
    returnAddress: '',
    returnCity: '',
    returnDistrict: '',
  });

  const { queryParams, setPage, setFilters } = usePagination(1, 20);
  const { data, isLoading, isError, refetch } = useReturns(queryParams);
  const { data: parcelsData } = useParcels({ limit: 100, statuses: 'DELIVERED,FAILED_DELIVERY' });

  const createReturn = useMutation({
    mutationFn: (payload: any) => returnsApi.create(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['returns'] });
      queryClient.invalidateQueries({ queryKey: ['parcels'] });
    },
  });

  const rows = data?.data ?? [];
  const eligibleParcels = parcelsData?.data ?? [];

  const counts = useMemo(
    () =>
      rows.reduce(
        (acc, row: any) => {
          if (row.status === 'PENDING') acc.pending += 1;
          if (row.status === 'ASSIGNED') acc.assigned += 1;
          if (row.status === 'COMPLETED') acc.completed += 1;
          return acc;
        },
        { pending: 0, assigned: 0, completed: 0 },
      ),
    [rows],
  );

  const handleFilter = (value: (typeof FILTERS)[number]) => {
    setFilter(value);
    setPage(1);
    setFilters(value === 'ALL' ? {} : { status: value });
  };

  const openCreate = () => {
    setForm({
      parcelId: '',
      reason: RETURN_REASONS[0],
      description: '',
      returnAddress: '',
      returnCity: '',
      returnDistrict: '',
    });
    setCreateOpen(true);
  };

  const handleCreate = async () => {
    if (!form.parcelId) {
      toast.error('Select the parcel to return');
      return;
    }
    if (!form.reason.trim()) {
      toast.error('A return reason is required');
      return;
    }
    try {
      await createReturn.mutateAsync({
        parcelId: form.parcelId,
        reason: form.reason,
        ...(form.description ? { description: form.description } : {}),
        ...(form.returnAddress ? { returnAddress: form.returnAddress } : {}),
        ...(form.returnCity ? { returnCity: form.returnCity } : {}),
        ...(form.returnDistrict ? { returnDistrict: form.returnDistrict } : {}),
      });
      toast.success('Return request submitted', 'The hub will review and assign a rider for collection.');
      setCreateOpen(false);
      refetch();
    } catch (error: any) {
      toast.error('Could not create return', error?.response?.data?.message || 'Please try again');
    }
  };

  const columns: ColumnDef<any>[] = useMemo(
    () => [
      {
        header: 'Return / Parcel',
        id: 'parcel',
        cell: ({ row }) => (
          <div>
            <p className="font-mono text-sm font-medium text-brand-600">
              {row.original.parcel?.trackingNumber || row.original.parcelId?.slice(0, 8)}
            </p>
            <p className="text-xs text-ink-500">{row.original.parcel?.recipientName || 'Recipient'}</p>
          </div>
        ),
      },
      {
        header: 'Reason',
        accessorKey: 'reason',
        cell: ({ row }) => (
          <div className="max-w-[220px]">
            <p className="text-sm text-ink-900">{row.original.reason || '—'}</p>
            {row.original.description ? (
              <p className="truncate text-xs text-ink-500">{row.original.description}</p>
            ) : null}
          </div>
        ),
      },
      {
        header: 'Return address',
        id: 'address',
        cell: ({ row }) => (
          <span className="text-sm text-ink-600">
            {[row.original.returnAddress, row.original.returnCity, row.original.returnDistrict]
              .filter(Boolean)
              .join(', ') || '—'}
          </span>
        ),
      },
      {
        header: 'Status',
        accessorKey: 'status',
        cell: ({ row }) => (
          <span className={`mp-badge ${STATUS_STYLES[row.original.status] || 'bg-ink-100 text-ink-600'}`}>
            {row.original.status}
          </span>
        ),
      },
      {
        header: 'Requested',
        accessorKey: 'createdAt',
        cell: ({ row }) => <span className="text-sm text-ink-500">{formatDate(row.original.createdAt)}</span>,
      },
      {
        header: 'Completed',
        accessorKey: 'returnedAt',
        cell: ({ row }) => (
          <span className="text-sm text-ink-500">{row.original.returnedAt ? formatDate(row.original.returnedAt) : '—'}</span>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-brand-600">Operations</p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink-900">Returns</h1>
          <p className="mt-1 text-sm text-ink-500">
            Request parcel returns, track hub approval and rider collection in one place.
          </p>
        </div>
        <button onClick={openCreate} className="mp-btn-primary">
          <Undo2 className="h-4 w-4" /> Request Return
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Returns (this page)" value={isLoading ? '-' : String(rows.length)} icon={<RotateCcw className="h-5 w-5" />} />
        <StatCard label="Pending approval" value={isLoading ? '-' : String(counts.pending)} icon={<Clock className="h-5 w-5" />} />
        <StatCard label="Assigned to rider" value={isLoading ? '-' : String(counts.assigned)} icon={<PackageCheck className="h-5 w-5" />} />
        <StatCard label="Completed" value={isLoading ? '-' : String(counts.completed)} icon={<CheckCircle2 className="h-5 w-5" />} />
      </div>

      <div className="mp-card overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-ink-100 p-5 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-base font-semibold text-ink-900">Return Requests</h3>
          <div className="flex flex-wrap items-center gap-2">
            {FILTERS.map((value) => (
              <button
                key={value}
                onClick={() => handleFilter(value)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  filter === value ? 'bg-brand-600 text-white shadow-sm shadow-brand-600/30' : 'bg-ink-100 text-ink-600 hover:bg-ink-200'
                }`}
              >
                {value}
              </button>
            ))}
          </div>
        </div>
        <DataTable
          columns={columns}
          data={rows}
          isLoading={isLoading}
          isError={isError}
          onRetry={() => refetch()}
          total={data?.meta?.total}
          page={data?.meta?.page || 1}
          onPageChange={setPage}
          pageSize={20}
          emptyMessage="No return requests yet"
        />
      </div>

      {!isLoading && rows.length === 0 && (
        <EmptyState
          title="No returns"
          description="Request a return when a delivered parcel needs to come back to you."
        />
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        size="lg"
        title="Request a Return"
        description="Only delivered or failed-delivery parcels can be returned."
        footer={
          <div className="flex justify-end gap-3">
            <button onClick={() => setCreateOpen(false)} className="mp-btn-secondary">Cancel</button>
            <button onClick={handleCreate} disabled={createReturn.isPending} className="mp-btn-primary">
              {createReturn.isPending ? 'Submitting...' : 'Submit Return'}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-ink-700">Parcel *</label>
            <Select value={form.parcelId} onChange={(event) => setForm({ ...form, parcelId: event.target.value })}>
              <option value="">Select a delivered parcel</option>
              {eligibleParcels.map((parcel: any) => (
                <option key={parcel.id} value={parcel.id}>
                  {parcel.trackingNumber} — {parcel.recipientName || 'Recipient'} ({parcel.status})
                </option>
              ))}
            </Select>
            {eligibleParcels.length === 0 && (
              <p className="mt-1 text-xs text-ink-500">No delivered or failed-delivery parcels are available to return.</p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-ink-700">Reason *</label>
            <Select value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })}>
              {RETURN_REASONS.map((reason) => <option key={reason} value={reason}>{reason}</option>)}
            </Select>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-ink-700">Description</label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
              className="w-full rounded-lg border border-ink-200 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
              placeholder="Any detail the hub or rider should know"
            />
          </div>

          <RecipientAddressInput
            label="Return address"
            value={form.returnAddress}
            onValueChange={(value) => setForm((current) => ({ ...current, returnAddress: value }))}
            selection={returnSelection}
            onSelectionChange={(selection) => {
              setReturnSelection(selection);
              if (!selection) return;
              setForm((current) => ({
                ...current,
                returnCity: selection.thanaName ?? selection.upazilaName ?? selection.areaName ?? current.returnCity,
                returnDistrict: selection.districtName ?? current.returnDistrict,
              }));
            }}
            helperText="Type the full return address. We will detect the city, thana, area and postal code."
          />
          <p className="text-xs text-ink-500">
            Adding an accurate return address helps the rider collect the parcel without delays.
          </p>
        </div>
      </Modal>
    </div>
  );
}
