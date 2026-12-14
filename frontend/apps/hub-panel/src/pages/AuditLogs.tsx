import React, { useState } from 'react';
import { useAuditLogs, useCurrentUser, usePagination } from '@crosscart/hooks';
import { DataTable, PageHeader, Card, Badge } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { ShieldCheck } from 'lucide-react';
import { format } from 'date-fns';
import { useActiveHubId } from '../hooks/useActiveHub';

const columnHelper = createColumnHelper<any>();

const ACTION_LABELS: Record<string, string> = {
  LOGIN: 'Login',
  LOGOUT: 'Logout',
  PARCEL_CREATED: 'Parcel Created',
  PARCEL_UPDATED: 'Parcel Updated',
  PARCEL_DELIVERED: 'Parcel Delivered',
  DELIVERY_ASSIGNED: 'Delivery Assigned',
  PICKUP_ASSIGNED: 'Pickup Assigned',
  HUB_SCAN_INBOUND: 'Hub Inbound Scan',
  HUB_SCAN_OUTBOUND: 'Hub Outbound Scan',
  HUB_SORT_PARCELS: 'Hub Sort',
  MANIFEST_CREATED: 'Manifest Created',
  MANIFEST_DISPATCHED: 'Manifest Dispatched',
  MANIFEST_RECEIVED: 'Manifest Received',
  MANIFEST_VERIFIED: 'Manifest Verified',
  RETURN_CREATED: 'Return Requested',
};

const columns = [
  columnHelper.accessor('action', { header: 'Action', cell: (info) => (
    <Badge variant="blue">{ACTION_LABELS[info.getValue()] || info.getValue()}</Badge>
  )}),
  columnHelper.accessor('resourceType', { header: 'Resource', cell: (info) => info.getValue() || '—' }),
  columnHelper.accessor('resourceId', { header: 'Resource ID', cell: (info) => (
    <span className="font-mono text-xs text-muted-foreground">{info.getValue() ? String(info.getValue()).slice(0, 18) : '—'}</span>
  )}),
  columnHelper.accessor('actorRole', { header: 'Actor Role', cell: (info) => info.getValue() || '—' }),
  columnHelper.accessor('details', { header: 'Details', cell: (info) => {
    const d = info.getValue();
    if (!d) return '—';
    const str = typeof d === 'string' ? d : JSON.stringify(d);
    return <span className="text-xs text-muted-foreground truncate inline-block max-w-[220px]">{str}</span>;
  }}),
  columnHelper.accessor('createdAt', { header: 'Time', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, hh:mm a') : '—' }),
];

export default function AuditLogs() {
  const user = useCurrentUser();
  // Honour the admin hub picker (hub staff are pinned to their own hub).
  const hubId = useActiveHubId();
  const { page, setPage, queryParams } = usePagination();
  const [resourceFilter, setResourceFilter] = useState('');
  const { data, isLoading } = useAuditLogs({
    ...queryParams,
    // Backend now supports a hubId filter that matches hub-scoped entries
    // (resourceId == hubId OR details.hubId == hubId). Required for admins.
    ...(hubId ? { hubId } : {}),
    ...(resourceFilter ? { resourceType: resourceFilter } : {}),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Log"
        subtitle="Activity trail for hub operations your staff performed"
        actions={
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <ShieldCheck className="h-4 w-4 text-green-600" />
            Only your hub's operations are shown
          </div>
        }
      />

      <DataTable
        columns={columns}
        data={data?.data ?? []}
        isLoading={isLoading}
        total={data?.meta?.total}
        page={page}
        onPageChange={setPage}
        toolbar={
          <select
            value={resourceFilter}
            onChange={(e) => { setResourceFilter(e.target.value); setPage(1); }}
            className="rounded-lg border border-border bg-card px-3 py-2 text-sm focus:border-primary focus:outline-none"
          >
            <option value="">All Resources</option>
            <option value="hub">Hub</option>
            <option value="manifest">Manifest</option>
            <option value="parcel">Parcel</option>
            <option value="delivery">Delivery</option>
          </select>
        }
        emptyMessage="No audit entries found"
      />
    </div>
  );
}
