import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useTickets, usePagination } from '@crosscart/hooks';
import { DataTable, PageHeader, Card, Badge } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { format } from 'date-fns';

const columnHelper = createColumnHelper<any>();

const priorityVariants: Record<string, 'red' | 'orange' | 'blue' | 'gray'> = {
  URGENT: 'red',
  HIGH: 'orange',
  MEDIUM: 'blue',
  LOW: 'gray',
};

const statusVariants: Record<string, 'green' | 'yellow' | 'blue' | 'gray'> = {
  OPEN: 'green',
  IN_PROGRESS: 'yellow',
  RESOLVED: 'blue',
  CLOSED: 'gray',
};

const columns = [
  columnHelper.accessor('ticketNumber', { header: 'Case ID', cell: (info) => <span className="font-medium text-primary">{info.getValue()}</span> }),
  columnHelper.accessor('subject', { header: 'Dispute', cell: (info) => <span className="text-foreground max-w-xs truncate block">{info.getValue()}</span> }),
  columnHelper.accessor('createdBy', { header: 'Customer', cell: (info) => <span className="text-foreground">{info.getValue()?.fullName || '-'}</span> }),
  columnHelper.accessor('priority', { header: 'Priority', cell: (info) => <Badge variant={priorityVariants[info.getValue()] || 'gray'}>{info.getValue()}</Badge> }),
  columnHelper.accessor('status', { header: 'Status', cell: (info) => <Badge variant={statusVariants[info.getValue()] || 'gray'}>{info.getValue().replace(/_/g, ' ')}</Badge> }),
  columnHelper.accessor('assignedTo', { header: 'Assigned', cell: (info) => <span className="text-foreground">{info.getValue()?.fullName || '-'}</span> }),
  columnHelper.accessor('createdAt', { header: 'Opened', cell: (info) => format(new Date(info.getValue()), 'MMM d, yyyy') }),
];

export default function Disputes() {
  const navigate = useNavigate();
  const { page, setPage, queryParams } = usePagination();
  const { data, isLoading } = useTickets({ ...queryParams, category: 'COMPLAINT' });

  return (
    <div className="space-y-6">
      <PageHeader
        title="All Disputes"
        subtitle="Manage customer dispute cases"
      />

      <Card padding={false}>
        <DataTable
          columns={columns}
          data={data?.data ?? []}
          isLoading={isLoading}
          total={data?.meta?.total}
          page={page}
          onPageChange={setPage}
          onRowClick={(row) => navigate(`/tickets/${row.id}`)}
          emptyMessage="No disputes found"
        />
      </Card>
    </div>
  );
}
