import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useParcels, usePagination, useDebounce } from '@crosscart/hooks';
import { DataTable, PageHeader, Card, Badge, StatusBadge } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { format } from 'date-fns';

const columnHelper = createColumnHelper<any>();

const columns = [
  columnHelper.accessor('trackingNumber', { header: 'Tracking #', cell: (info) => (
    <span className="font-mono text-sm font-medium text-primary">{info.getValue()}</span>
  )}),
  columnHelper.accessor('recipientName', { header: 'Recipient', cell: (info) => (
    <div>
      <p className="font-medium text-foreground">{info.getValue()}</p>
      <p className="text-xs text-muted-foreground">{info.row.original.recipientPhone}</p>
    </div>
  )}),
  columnHelper.accessor('recipientCity', { header: 'City' }),
  columnHelper.accessor('weight', { header: 'Weight', cell: (info) => `${info.getValue()} kg` }),
  columnHelper.accessor('codAmount', { header: 'COD', cell: (info) => `৳${(info.getValue() ?? 0).toLocaleString()}` }),
  columnHelper.accessor('status', { header: 'Status', cell: (info) => (
    <StatusBadge status={info.getValue()} />
  )}),
  columnHelper.accessor('priority', { header: 'Priority', cell: (info) => (
    <Badge variant={info.getValue() === 'EXPRESS' ? 'red' : info.getValue() === 'SAME_DAY' ? 'amber' : 'blue'}>
      {info.getValue()}
    </Badge>
  )}),
  columnHelper.accessor('createdAt', { header: 'Created', cell: (info) => format(new Date(info.getValue()), 'MMM d, HH:mm') }),
];

export default function Parcels() {
  const navigate = useNavigate();
  const { page, setPage, queryParams } = usePagination();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search);
  const { data, isLoading } = useParcels({ ...queryParams, search: debouncedSearch || undefined });

  return (
    <div className="space-y-6">
      <PageHeader
        title="All Parcels"
        subtitle="View and manage all parcels in the system"
      />

      <Card padding={false}>
        <DataTable
          columns={columns}
          data={data?.data ?? []}
          isLoading={isLoading}
          total={data?.meta?.total}
          page={page}
          onPageChange={setPage}
          searchable
          searchPlaceholder="Search by tracking ID, recipient name, or phone..."
          onSearch={(q) => { setSearch(q); setPage(1); }}
          onRowClick={(row) => navigate(`/parcels/${row.id}`)}
          emptyMessage="No parcels found"
        />
      </Card>
    </div>
  );
}
