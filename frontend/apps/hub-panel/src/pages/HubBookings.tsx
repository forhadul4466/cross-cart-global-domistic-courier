import React, { useMemo, useState } from 'react';
import { useCompleteHubBooking, useHubBookings, usePagination } from '@crosscart/hooks';
import {
  PageHeader, Card, CardContent, DataTable, Badge, Button, Select, StatCard, ConfirmDialog, toast,
} from '@crosscart/ui';
import { ColumnDef } from '@tanstack/react-table';
import { CalendarCheck2, CheckCircle2, Clock, Warehouse } from 'lucide-react';
import { format } from 'date-fns';
import { useActiveHubId } from '../hooks/useActiveHub';

const money = (value: unknown) => `৳${Number(value ?? 0).toLocaleString('en-BD')}`;
const safeDate = (value: unknown, pattern = 'MMM d, yyyy') => {
  if (!value) return '—';
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return '—';
  return format(date, pattern);
};

interface BookingRow {
  id: string;
  bookingNumber?: string;
  userId?: string;
  hubId?: string;
  slotDate?: string;
  slotTime?: string;
  lockerSize?: string;
  parcelCount?: number;
  totalCharge?: number;
  bookingFee?: number;
  paymentMethod?: string;
  paidViaWallet?: boolean;
  status: string;
  createdAt?: string;
}

const STATUS_VARIANT: Record<string, string> = {
  PENDING: 'yellow',
  CONFIRMED: 'blue',
  COMPLETED: 'green',
  CANCELLED: 'gray',
};

export default function HubBookings() {
  const hubId = useActiveHubId();
  const { page, setPage, limit } = usePagination(1, 20);
  const [status, setStatus] = useState('');
  const [completeTarget, setCompleteTarget] = useState<BookingRow | null>(null);

  const { data, isLoading, isError, refetch } = useHubBookings({
    page,
    limit,
    ...(hubId ? { hubId } : {}),
    ...(status ? { status } : {}),
  });
  const completeBooking = useCompleteHubBooking();

  const bookings: BookingRow[] = data?.data ?? [];
  const counts = useMemo(
    () =>
      bookings.reduce(
        (acc, booking) => {
          if (booking.status === 'PENDING') acc.pending += 1;
          if (booking.status === 'CONFIRMED') acc.confirmed += 1;
          if (booking.status === 'COMPLETED') acc.completed += 1;
          return acc;
        },
        { pending: 0, confirmed: 0, completed: 0 },
      ),
    [bookings],
  );

  const handleComplete = async () => {
    if (!completeTarget) return;
    try {
      await completeBooking.mutateAsync(completeTarget.id);
      toast.success('Booking marked as completed');
      setCompleteTarget(null);
      refetch();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to complete booking');
    }
  };

  const columns: ColumnDef<BookingRow>[] = [
    {
      header: 'Booking',
      id: 'booking',
      cell: ({ row }) => (
        <div>
          <p className="font-mono text-sm text-primary">{row.original.bookingNumber || row.original.id.slice(0, 8)}</p>
          <p className="text-xs text-muted-foreground">{row.original.userId ? `Customer ${row.original.userId.slice(0, 8)}` : 'Customer'}</p>
        </div>
      ),
    },
    {
      header: 'Slot',
      id: 'slot',
      cell: ({ row }) => (
        <div>
          <p className="text-sm text-foreground">{safeDate(row.original.slotDate, 'MMM d, yyyy')}</p>
          <p className="text-xs text-muted-foreground">{row.original.slotTime || '—'}</p>
        </div>
      ),
    },
    {
      header: 'Locker / parcels',
      id: 'locker',
      cell: ({ row }) => (
        <div>
          <Badge variant="gray">{row.original.lockerSize || 'MEDIUM'}</Badge>
          <p className="mt-1 text-xs text-muted-foreground">{row.original.parcelCount || 1} parcel(s)</p>
        </div>
      ),
    },
    {
      header: 'Charge',
      accessorKey: 'totalCharge',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold">{money(row.original.totalCharge)}</p>
          <p className="text-xs text-muted-foreground">
            {row.original.paymentMethod || 'WALLET'}
            {row.original.paidViaWallet ? ' · paid' : ''}
          </p>
        </div>
      ),
    },
    {
      header: 'Status',
      accessorKey: 'status',
      cell: ({ row }) => <Badge variant={(STATUS_VARIANT[row.original.status] || 'gray') as any}>{row.original.status}</Badge>,
    },
    {
      header: 'Actions',
      id: 'actions',
      cell: ({ row }) => {
        if (row.original.status !== 'PENDING' && row.original.status !== 'CONFIRMED') {
          return <span className="text-xs text-muted-foreground">—</span>;
        }
        return (
          <Button size="sm" variant="success" icon={<CheckCircle2 className="h-4 w-4" />} onClick={() => setCompleteTarget(row.original)}>
            Complete
          </Button>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hub Bookings"
        subtitle="Customer drop-off slots and locker reservations for this hub"
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <StatCard label="Bookings on page" value={bookings.length} icon={<Warehouse className="h-5 w-5" />} />
        <StatCard label="Pending" value={counts.pending} icon={<Clock className="h-5 w-5" />} />
        <StatCard label="Confirmed" value={counts.confirmed} icon={<CalendarCheck2 className="h-5 w-5" />} />
        <StatCard label="Completed" value={counts.completed} icon={<CheckCircle2 className="h-5 w-5" />} />
      </div>

      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={bookings}
            isLoading={isLoading}
            isError={isError}
            onRetry={refetch}
            total={data?.meta?.total}
            page={page}
            onPageChange={setPage}
            pageSize={limit}
            emptyMessage="No hub bookings found"
            toolbar={
              <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center">
                <Select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className="w-full sm:w-48">
                  <option value="">All statuses</option>
                  <option value="PENDING">Pending</option>
                  <option value="CONFIRMED">Confirmed</option>
                  <option value="COMPLETED">Completed</option>
                  <option value="CANCELLED">Cancelled</option>
                </Select>
              </div>
            }
          />
        </CardContent>
      </Card>

      <ConfirmDialog
        open={!!completeTarget}
        onClose={() => setCompleteTarget(null)}
        onConfirm={handleComplete}
        title="Complete Booking"
        message={
          completeTarget
            ? `Mark ${completeTarget.bookingNumber || completeTarget.id} as completed? Confirm the customer has arrived and dropped off the parcel(s).`
            : ''
        }
        confirmLabel="Complete Booking"
        variant="info"
        isLoading={completeBooking.isPending}
      />
    </div>
  );
}
