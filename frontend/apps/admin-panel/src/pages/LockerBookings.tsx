import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createColumnHelper } from '@tanstack/react-table';
import { useAdminLockerBookings, useCancelLockerBooking, usePagination, useReleaseExpiredLockerBookings } from '@crosscart/hooks';
import {
  Badge,
  Button,
  ConfirmDialog,
  DataTable,
  PageHeader,
  Select,
  StatusBadge,
  toast,
} from '@crosscart/ui';
import { format } from 'date-fns';
import { MapPin, Package, RefreshCw, Truck, XCircle } from 'lucide-react';

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'RESERVED', label: 'Reserved' },
  { value: 'AWAITING_DROP', label: 'Awaiting drop' },
  { value: 'STORED', label: 'Stored' },
  { value: 'COLLECTED', label: 'Collected' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'EXPIRED', label: 'Expired' },
  { value: 'RETURNED', label: 'Returned' },
];

const DIRECTION_OPTIONS = [
  { value: '', label: 'Both directions' },
  { value: 'ORIGIN_DROP', label: 'Origin drop' },
  { value: 'DESTINATION_PICKUP', label: 'Destination pickup' },
];

const DATE = (value?: string) => (value ? format(new Date(value), 'dd MMM yyyy, hh:mm a') : '—');

export default function LockerBookings() {
  const navigate = useNavigate();
  const { page, setPage, queryParams } = usePagination();
  const [status, setStatus] = useState('');
  const [direction, setDirection] = useState('');
  const [cancelRow, setCancelRow] = useState<any>(null);
  const [confirmExpire, setConfirmExpire] = useState(false);

  const params = {
    ...queryParams,
    ...(status ? { status } : {}),
    ...(direction ? { direction } : {}),
  };
  const { data, isLoading, isError, refetch } = useAdminLockerBookings(params);
  const cancelBooking = useCancelLockerBooking();
  const releaseExpired = useReleaseExpiredLockerBookings();

  const handleCancel = async () => {
    if (!cancelRow) return;
    try {
      await cancelBooking.mutateAsync({ id: cancelRow.id, reason: 'Cancelled by admin' });
      toast({ title: 'Locker booking cancelled', description: 'The compartment reservation was released.', type: 'success' });
      setCancelRow(null);
    } catch (err: any) {
      toast({ title: err?.response?.data?.message || 'Failed to cancel locker booking', type: 'error' });
    }
  };

  const handleExpire = async () => {
    try {
      const result = await releaseExpired.mutateAsync();
      toast({ title: 'Expired reservations released', description: `${result.expired} booking(s) released.`, type: 'success' });
      setConfirmExpire(false);
    } catch (err: any) {
      toast({ title: err?.response?.data?.message || 'Failed to release expired bookings', type: 'error' });
    }
  };

  const columnHelper = createColumnHelper<any>();
  const columns = [
    columnHelper.accessor('bookingNumber', {
      header: 'Booking',
      cell: (info) => {
        const row = info.row.original;
        return (
          <div>
            <p className="font-mono text-sm font-medium text-foreground">{info.getValue()}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{DATE(row.createdAt)}</p>
          </div>
        );
      },
    }),
    columnHelper.accessor('parcel', {
      header: 'Parcel',
      cell: (info) => {
        const parcel = info.getValue();
        if (!parcel) return '—';
        return (
          <button type="button" className="text-left" onClick={() => navigate(`/parcels/${parcel.id || parcel._id}`)}>
            <span className="font-mono text-sm font-medium text-primary hover:underline">{parcel.trackingNumber}</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">{parcel.recipientName || 'Recipient'}</span>
          </button>
        );
      },
    }),
    columnHelper.accessor('locker', {
      header: 'Locker',
      cell: (info) => {
        const locker = info.getValue();
        if (!locker) return '—';
        return (
          <div className="flex items-start gap-2">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <div>
              <p className="text-sm font-medium text-foreground">{locker.name}</p>
              <p className="text-xs text-muted-foreground">{locker.code} · {locker.district}</p>
            </div>
          </div>
        );
      },
    }),
    columnHelper.accessor('direction', {
      header: 'Leg',
      cell: (info) => (
        <Badge variant={info.getValue() === 'ORIGIN_DROP' ? 'blue' : 'purple'}>
          {info.getValue() === 'ORIGIN_DROP' ? 'Origin drop' : 'Destination'}
        </Badge>
      ),
    }),
    columnHelper.accessor('compartmentCode', {
      header: 'Compartment',
      cell: (info) => (
        <div>
          <p className="font-mono text-sm font-medium text-foreground">{info.getValue() || '—'}</p>
          <p className="text-xs text-muted-foreground">{info.row.original.size}</p>
        </div>
      ),
    }),
    columnHelper.accessor('feeAmount', {
      header: 'Locker fee',
      cell: (info) => {
        const row = info.row.original;
        return (
          <div>
            <p className="text-sm font-medium text-foreground">৳{Number(info.getValue() || 0).toLocaleString()}</p>
            <p className="text-xs text-muted-foreground">{row.payer === 'RECEIVER' ? 'Receiver pays' : 'Sender pays'} · {row.paymentStatus}</p>
            {row.paymentStatus === 'PENDING' && row.paymentUrl ? (
              <a
                href={row.paymentUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-block text-xs font-medium text-primary hover:underline"
              >
                Open pay link
              </a>
            ) : null}
          </div>
        );
      },
    }),
    columnHelper.accessor('holdExpiresAt', {
      header: 'Hold / stored',
      cell: (info) => {
        const row = info.row.original;
        return (
          <div>
            <p className="text-xs text-muted-foreground">Hold: {DATE(row.holdExpiresAt)}</p>
            {row.storedAt ? <p className="text-xs text-emerald-600">Stored: {DATE(row.storedAt)}</p> : null}
            {row.pickupDeadlineAt ? <p className="text-xs text-amber-600">Pickup by: {DATE(row.pickupDeadlineAt)}</p> : null}
          </div>
        );
      },
    }),
    columnHelper.accessor('status', {
      header: 'Status',
      cell: (info) => <StatusBadge status={info.getValue()} />,
    }),
    columnHelper.display({
      id: 'actions',
      header: '',
      cell: (info) => {
        const row = info.row.original;
        if (!['RESERVED', 'AWAITING_DROP'].includes(row.status)) return null;
        return (
          <Button
            size="sm"
            variant="outline"
            icon={<XCircle className="h-3.5 w-3.5 text-destructive" />}
            title="Cancel reservation"
            onClick={() => setCancelRow(row)}
          />
        );
      },
    }),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Locker Bookings"
        subtitle="Origin drop and destination pickup reservations"
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" icon={<RefreshCw className="h-4 w-4" />} onClick={() => void refetch()}>
              Refresh
            </Button>
            <Button variant="danger" icon={<XCircle className="h-4 w-4" />} onClick={() => setConfirmExpire(true)}>
              Release expired
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="w-48">
          <Select aria-label="Filter by status" options={STATUS_OPTIONS} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} />
        </div>
        <div className="w-52">
          <Select aria-label="Filter by direction" options={DIRECTION_OPTIONS} value={direction} onChange={(e) => { setDirection(e.target.value); setPage(1); }} />
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
          <Package className="h-3.5 w-3.5" /> {data?.meta?.total ?? 0} bookings
        </span>
      </div>

      <DataTable
        columns={columns}
        data={data?.data ?? []}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        total={data?.meta?.total}
        page={page}
        onPageChange={setPage}
        emptyMessage="No locker bookings yet"
      />

      <div className="rounded-xl border border-border bg-muted/30 p-4 text-sm text-muted-foreground">
        <p className="flex items-center gap-2 font-medium text-foreground"><Truck className="h-4 w-4" /> Booking lifecycle</p>
        <p className="mt-1">
          RESERVED → sender drop → STORED → rider collection → COLLECTED. Destination bookings generate the recipient PIN only when
          the delivery rider stores the parcel. Origin holds expire after 3 days and destination holds after 7 days; use{' '}
          <b>Release expired</b> to free those compartments immediately.
        </p>
      </div>

      <ConfirmDialog
        open={!!cancelRow}
        onClose={() => setCancelRow(null)}
        onConfirm={handleCancel}
        title="Cancel locker reservation"
        message={`Cancel ${cancelRow?.bookingNumber || 'this booking'} and release compartment ${cancelRow?.compartmentCode || ''}? The parcel's locker fee summary will be recalculated.`}
        confirmLabel="Cancel booking"
        variant="warning"
        isLoading={cancelBooking.isPending}
      />

      <ConfirmDialog
        open={confirmExpire}
        onClose={() => setConfirmExpire(false)}
        onConfirm={handleExpire}
        title="Release expired reservations"
        message="Release every reservation older than its hold window (3-day origin / 7-day destination) and free the compartments. Parcels are not cancelled automatically."
        confirmLabel="Release expired"
        variant="warning"
        isLoading={releaseExpired.isPending}
      />
    </div>
  );
}
