import React, { useEffect, useMemo, useState } from 'react';
import { createColumnHelper } from '@tanstack/react-table';
import { format, startOfMonth } from 'date-fns';
import { UserRole } from '@crosscart/types';
import { useAttendanceOverview, useDebounce } from '@crosscart/hooks';
import { Badge, DataTable, FilterBar } from '@crosscart/ui';
import { formatRole } from '../users/user-utils';

const columnHelper = createColumnHelper<any>();

const STATUS_VARIANT: Record<string, 'green' | 'red' | 'yellow' | 'blue' | 'gray'> = {
  PRESENT: 'green',
  ABSENT: 'red',
  LEAVE: 'yellow',
  HALF_DAY: 'blue',
};

const OVERVIEW_ROLES = [
  UserRole.RIDER,
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.HUB_MANAGER,
  UserRole.HUB_OPERATOR,
  UserRole.FINANCE_MANAGER,
  UserRole.FINANCE_AGENT,
  UserRole.SUPPORT_MANAGER,
  UserRole.SUPPORT_AGENT,
];

const ROLE_OPTIONS = [
  { value: '', label: 'All staff & riders' },
  ...OVERVIEW_ROLES.map((role) => ({ value: role, label: formatRole(role) })),
];

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'PRESENT', label: 'Present' },
  { value: 'ABSENT', label: 'Absent' },
  { value: 'LEAVE', label: 'Leave' },
  { value: 'HALF_DAY', label: 'Half day' },
];

const columns = [
  columnHelper.accessor('date', {
    header: 'Date',
    cell: (info) => (info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy') : '—'),
  }),
  columnHelper.accessor('fullName', {
    header: 'Person',
    cell: (info) => (
      <div className="min-w-0">
        <p className="truncate font-medium text-foreground">{info.getValue() || 'Unknown'}</p>
        <p className="truncate text-xs text-muted-foreground">{info.row.original.phone || '—'}</p>
      </div>
    ),
  }),
  columnHelper.accessor('role', {
    header: 'Role',
    cell: (info) => <Badge variant="blue">{formatRole(info.getValue())}</Badge>,
  }),
  columnHelper.accessor('checkIn', {
    header: 'Check In',
    cell: (info) => (info.getValue() ? format(new Date(info.getValue()), 'h:mm a') : '—'),
  }),
  columnHelper.accessor('checkOut', {
    header: 'Check Out',
    cell: (info) => (info.getValue() ? format(new Date(info.getValue()), 'h:mm a') : '—'),
  }),
  columnHelper.accessor('workedMinutes', {
    header: 'Hours',
    cell: (info) => {
      const minutes = Number(info.getValue() || 0);
      return minutes > 0 ? `${Math.round((minutes / 60) * 10) / 10}h` : '—';
    },
  }),
  columnHelper.accessor('status', {
    header: 'Status',
    cell: (info) => (
      <Badge variant={STATUS_VARIANT[info.getValue()] || 'gray'}>
        {String(info.getValue() || 'PRESENT').replace(/_/g, ' ')}
      </Badge>
    ),
  }),
];

const monthStart = () => format(startOfMonth(new Date()), 'yyyy-MM-dd');
const today = () => format(new Date(), 'yyyy-MM-dd');

/**
 * Admin oversight of every attendance surface. Staff and riders are included;
 * customers, merchants and merchant staff never are.
 */
export default function TeamAttendance() {
  const [searchText, setSearchText] = useState('');
  const search = useDebounce(searchText);
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [fromDate, setFromDate] = useState(monthStart);
  const [toDate, setToDate] = useState(today);
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [search, role, status, fromDate, toDate]);

  const params = useMemo(
    () => ({
      page,
      limit: 20,
      ...(search.trim() ? { search: search.trim() } : {}),
      ...(role ? { role } : {}),
      ...(status ? { status } : {}),
      ...(fromDate ? { fromDate } : {}),
      ...(toDate ? { toDate } : {}),
    }),
    [page, search, role, status, fromDate, toDate],
  );

  const { data, isLoading, isError, refetch } = useAttendanceOverview(params);

  const defaultFrom = monthStart();
  const defaultTo = today();
  const activeFilterCount = [
    searchText.trim() !== '',
    role !== '',
    status !== '',
    fromDate !== defaultFrom,
    toDate !== defaultTo,
  ].filter(Boolean).length;

  const clearFilters = () => {
    setSearchText('');
    setRole('');
    setStatus('');
    setFromDate(defaultFrom);
    setToDate(defaultTo);
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-heading text-lg font-semibold text-foreground">Team attendance</h3>
        <p className="text-sm text-muted-foreground">
          All staff and riders. Customers and merchants are excluded.
        </p>
      </div>

      <FilterBar
        searchPlaceholder="Search by name, phone, or email"
        searchValue={searchText}
        onSearchChange={setSearchText}
        filters={[
          {
            key: 'role',
            label: 'All staff & riders',
            type: 'select',
            value: role,
            options: ROLE_OPTIONS,
            onChange: setRole,
          },
          {
            key: 'status',
            label: 'All statuses',
            type: 'select',
            value: status,
            options: STATUS_OPTIONS,
            onChange: setStatus,
          },
          {
            key: 'fromDate',
            label: 'From date',
            type: 'date',
            value: fromDate,
            onChange: setFromDate,
          },
          {
            key: 'toDate',
            label: 'To date',
            type: 'date',
            value: toDate,
            onChange: setToDate,
          },
        ]}
        onClearFilters={clearFilters}
        activeFilterCount={activeFilterCount}
      />

      <DataTable
        columns={columns}
        data={data?.data ?? []}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => refetch()}
        total={data?.meta?.total}
        page={page}
        onPageChange={setPage}
        itemLabel="attendance records"
        emptyMessage="No attendance records for these filters"
        emptyDescription="Customers and merchants are not included in attendance."
      />
    </div>
  );
}
