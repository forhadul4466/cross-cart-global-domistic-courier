import React, { useState } from 'react';
import { useAuditLogs, usePagination } from '@crosscart/hooks';
import { PageHeader, DataTable, Card, CardContent, Input } from '@crosscart/ui';import { ColumnDef } from '@tanstack/react-table';
import { safeDate } from '../lib/format';

interface AuditRow {
  id: string;
  action: string;
  actorId?: string;
  actorRole?: string;
  resourceType?: string;
  resourceId?: string;
  ipAddress?: string;
  createdAt: string;
  details?: Record<string, any>;
}

export default function AuditLog() {
  const { page, setPage, limit } = usePagination(1, 20);
  const [action, setAction] = useState('');
  const [resourceType, setResourceType] = useState('');
  const [actorId, setActorId] = useState('');

  const { data, isLoading, isError, refetch } = useAuditLogs({
    page,
    limit,
    ...(action ? { action } : {}),
    ...(resourceType ? { resourceType } : {}),
    ...(actorId ? { actorId } : {}),
  });

  const rows: AuditRow[] = data?.data ?? [];

  const columns: ColumnDef<AuditRow>[] = [
    { header: 'When', accessorKey: 'createdAt', cell: ({ row }) => safeDate(row.original.createdAt, 'MMM d, yyyy HH:mm:ss') },
    { header: 'Action', accessorKey: 'action', cell: ({ row }) => <span className="font-mono text-xs">{row.original.action}</span> },
    {
      header: 'Actor',
      accessorKey: 'actorId',
      cell: ({ row }) => (
        <div>
          <p className="text-sm">{row.original.actorId || 'system'}</p>
          <p className="text-xs text-muted-foreground">{row.original.actorRole || '—'}</p>
        </div>
      ),
    },
    {
      header: 'Resource',
      id: 'resource',
      cell: ({ row }) => (
        <div>
          <p className="text-sm">{row.original.resourceType || '—'}</p>
          <p className="font-mono text-[11px] text-muted-foreground">{row.original.resourceId || '—'}</p>
        </div>
      ),
    },
    { header: 'IP', accessorKey: 'ipAddress', cell: ({ row }) => row.original.ipAddress || '—' },
    {
      header: 'Details',
      id: 'details',
      cell: ({ row }) => (
        <span className="line-clamp-2 max-w-[320px] text-xs text-muted-foreground" title={row.original.details ? JSON.stringify(row.original.details) : ''}>
          {row.original.details ? JSON.stringify(row.original.details) : '—'}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Finance Audit Log" subtitle="Every approval, payout, adjustment, refund and reconciliation action" />

      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={rows}
            isLoading={isLoading}
            isError={isError}
            onRetry={refetch}
            total={data?.meta?.total}
            page={page}
            onPageChange={setPage}
            pageSize={limit}
            emptyMessage="No audit entries found"
            toolbar={
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input placeholder="Resource type (settlement, refund…)" value={resourceType} onChange={(event) => { setResourceType(event.target.value); setPage(1); }} className="w-full sm:w-56" />
                <Input placeholder="Action" value={action} onChange={(event) => { setAction(event.target.value); setPage(1); }} className="w-full sm:w-48" />
                <Input placeholder="Actor user ID" value={actorId} onChange={(event) => { setActorId(event.target.value); setPage(1); }} className="w-full sm:w-56" />
              </div>
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}
