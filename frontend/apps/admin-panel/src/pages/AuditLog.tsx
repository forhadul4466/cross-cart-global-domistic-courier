import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { auditApi } from '@crosscart/api-client';
import { PageHeader, FilterBar, Badge, DataTable } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { format } from 'date-fns';
import { Shield, User, Package, Settings, Truck, CreditCard, HelpCircle, LogIn, LogOut, Lock, Unlock } from 'lucide-react';

const actionLabels: Record<string, string> = {
  LOGIN: 'Login', LOGOUT: 'Logout',
  PARCEL_CREATED: 'Parcel Created', PARCEL_UPDATED: 'Parcel Updated', PARCEL_DELIVERED: 'Parcel Delivered',
  SETTLEMENT_CREATED: 'Settlement Created', SETTLEMENT_APPROVED: 'Settlement Approved',
  USER_CREATED: 'User Created', ROLE_CHANGED: 'Role Changed',
  PICKUP_ASSIGNED: 'Pickup Assigned', DELIVERY_ASSIGNED: 'Delivery Assigned',
  PAYMENT_PROCESSED: 'Payment Processed',
  MERCHANT_VERIFIED: 'Merchant Verified', MERCHANT_REJECTED: 'Merchant Rejected', MERCHANT_UPDATED: 'Merchant Updated', RIDER_VERIFIED: 'Rider Verified', RIDER_REJECTED: 'Rider Rejected',
  PERMISSION_ASSIGNED: 'Permission Assigned', PERMISSION_REMOVED: 'Permission Removed',
  SETTINGS_UPDATED: 'Settings Updated',
};

const actionColors: Record<string, 'blue' | 'green' | 'purple' | 'amber' | 'red' | 'gray'> = {
  LOGIN: 'blue', LOGOUT: 'gray',
  PARCEL_CREATED: 'green', PARCEL_UPDATED: 'blue', PARCEL_DELIVERED: 'green',
  SETTLEMENT_CREATED: 'purple', SETTLEMENT_APPROVED: 'green',
  USER_CREATED: 'blue', ROLE_CHANGED: 'amber',
  PICKUP_ASSIGNED: 'blue', DELIVERY_ASSIGNED: 'blue',
  PAYMENT_PROCESSED: 'green',
  MERCHANT_VERIFIED: 'green', MERCHANT_REJECTED: 'red', MERCHANT_UPDATED: 'blue', RIDER_VERIFIED: 'green', RIDER_REJECTED: 'red',
  PERMISSION_ASSIGNED: 'purple', PERMISSION_REMOVED: 'red',
  SETTINGS_UPDATED: 'purple',
};

const actionIcons: Record<string, React.ReactNode> = {
  LOGIN: <LogIn className="h-4 w-4" />, LOGOUT: <LogOut className="h-4 w-4" />,
  PARCEL_CREATED: <Package className="h-4 w-4" />, PARCEL_UPDATED: <Package className="h-4 w-4" />, PARCEL_DELIVERED: <Package className="h-4 w-4" />,
  USER_CREATED: <User className="h-4 w-4" />, ROLE_CHANGED: <Shield className="h-4 w-4" />,
  SETTINGS_UPDATED: <Settings className="h-4 w-4" />,
  MERCHANT_VERIFIED: <Shield className="h-4 w-4" />, MERCHANT_REJECTED: <Lock className="h-4 w-4" />, MERCHANT_UPDATED: <Settings className="h-4 w-4" />,
  PICKUP_ASSIGNED: <Truck className="h-4 w-4" />, DELIVERY_ASSIGNED: <Truck className="h-4 w-4" />,
  PAYMENT_PROCESSED: <CreditCard className="h-4 w-4" />,
  PERMISSION_ASSIGNED: <Unlock className="h-4 w-4" />, PERMISSION_REMOVED: <Lock className="h-4 w-4" />,
};

const actionOptions = Object.entries(actionLabels).map(([value, label]) => ({ value, label }));

export default function AuditLog() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['audit-logs', page, search, actionFilter],
    queryFn: () => auditApi.list({
      page, limit: 20,
      // The audit backend filters by exact actor ID / action / resource type —
      // it does not support free-text name search; `search` is an actor ID.
      actorId: search.trim() || undefined,
      action: actionFilter || undefined,
    }),
  });

  const auditData = data?.data ?? [];
  const total = data?.meta?.total ?? 0;

  const formatDetails = (entry: any): string => {
    try {
      const d = typeof entry.details === 'string' ? JSON.parse(entry.details) : entry.details;
      return d ? Object.entries(d).map(([k, v]) => `${k}: ${v}`).join(', ') : '';
    } catch { return entry.details || ''; }
  };

  const columnHelper = createColumnHelper<any>();
  const columns = [
    columnHelper.display({
      id: 'type',
      header: () => <span className="sr-only">Type</span>,
      cell: ({ row }) => (
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-muted-foreground">
          {actionIcons[row.original.action] || <HelpCircle className="h-4 w-4" />}
        </div>
      ),
    }),
    columnHelper.accessor('action', {
      header: 'Action',
      cell: ({ row }) => (
        <Badge variant={actionColors[row.original.action] || 'gray'}>
          {actionLabels[row.original.action] || row.original.action?.replace(/_/g, ' ') || '—'}
        </Badge>
      ),
    }),
    columnHelper.display({
      id: 'actor',
      header: 'Actor',
      cell: ({ row }) => {
        const entry = row.original;
        return entry.actor?.fullName || entry.actorName ? (
          <span className="font-medium text-foreground">{entry.actor?.fullName || entry.actorName}</span>
        ) : (
          <span className="font-mono text-xs text-muted-foreground" title={entry.actorId}>
            {entry.actorId ? `${String(entry.actorId).slice(0, 12)}…` : '—'}
          </span>
        );
      },
    }),
    columnHelper.accessor('actorRole', {
      header: 'Role',
      cell: ({ getValue }) => (
        <span className="rounded-full bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
          {getValue()?.replace(/_/g, ' ') || '—'}
        </span>
      ),
    }),
    columnHelper.accessor('resourceType', {
      header: 'Resource',
      cell: ({ getValue }) => getValue() || '—',
    }),
    columnHelper.accessor('resourceId', {
      header: 'Target ID',
      cell: ({ getValue }) => (
        <span className="block max-w-[120px] truncate font-mono text-xs text-muted-foreground" title={getValue()}>
          {getValue() || '—'}
        </span>
      ),
      meta: { className: 'hidden xl:table-cell' },
    }),
    columnHelper.accessor((row: any) => formatDetails(row), {
      id: 'details',
      header: 'Details',
      cell: ({ getValue }) => (
        <span className="block max-w-[200px] truncate text-muted-foreground" title={getValue()}>
          {getValue() || '—'}
        </span>
      ),
      meta: { className: 'hidden lg:table-cell' },
    }),
    columnHelper.accessor('ipAddress', {
      header: 'IP',
      cell: ({ getValue }) => <span className="font-mono text-xs text-muted-foreground">{getValue() || '—'}</span>,
      meta: { className: 'hidden lg:table-cell' },
    }),
    columnHelper.accessor('createdAt', {
      header: 'Time',
      cell: ({ getValue }) => (
        <span className="whitespace-nowrap text-muted-foreground">
          {getValue() ? format(new Date(getValue()), 'MMM d, yyyy HH:mm:ss') : '—'}
        </span>
      ),
    }),
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Audit Log" subtitle="Complete system activity trail — track who did what and when" />

      <FilterBar
        searchValue={search}
        onSearchChange={(v) => { setSearch(v); setPage(1); }}
        searchPlaceholder="Search by actor user ID..."
        filters={[
          { key: 'action', label: 'Action Type', type: 'select', options: actionOptions, value: actionFilter, onChange: (v) => { setActionFilter(v || ''); setPage(1); } },
        ]}
        onClearFilters={() => { setSearch(''); setActionFilter(''); setPage(1); }}
        activeFilterCount={(search ? 1 : 0) + (actionFilter ? 1 : 0)}
      />

      <DataTable
        columns={columns}
        data={auditData}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => refetch()}
        errorTitle="Failed to load audit log"
        errorMessage="Activity entries could not be loaded. Please try again."
        emptyMessage="No audit entries"
        emptyDescription="No activity matches your current filters. System events will appear here once they occur."
        total={total}
        page={page}
        onPageChange={setPage}
        pageSize={20}
        itemLabel="entries"
      />
    </div>
  );
}