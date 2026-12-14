import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useCurrentUser, useTickets, usePagination } from '@crosscart/hooks';
import { DataTable, PageHeader, Card, Badge } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { format } from 'date-fns';
import type { SupportTicket } from '@crosscart/types';

const columnHelper = createColumnHelper<SupportTicket>();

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
  columnHelper.accessor('ticketNumber', { header: 'Ticket', cell: (info) => <span className="font-medium text-primary">{info.getValue()}</span> }),
  columnHelper.accessor('subject', { header: 'Subject', cell: (info) => <span className="text-foreground max-w-xs truncate block">{info.getValue()}</span> }),
  columnHelper.accessor('priority', { header: 'Priority', cell: (info) => <Badge variant={priorityVariants[info.getValue()] || 'gray'}>{info.getValue()}</Badge> }),
  columnHelper.accessor('status', { header: 'Status', cell: (info) => <Badge variant={statusVariants[info.getValue()] || 'gray'}>{info.getValue().replace(/_/g, ' ')}</Badge> }),
  columnHelper.accessor('createdBy', { header: 'Customer', cell: (info) => <span className="text-foreground">{info.getValue()?.fullName || '-'}</span> }),
  columnHelper.accessor('createdAt', { header: 'Created', cell: (info) => <span className="text-muted-foreground">{format(new Date(info.getValue()), 'MMM d, yyyy')}</span> }),
];

export default function MyTickets() {
  const navigate = useNavigate();
  const user = useCurrentUser();
  const { page, setPage, queryParams } = usePagination();
  const { data, isLoading } = useTickets({ ...queryParams, assignedToId: user?.id ?? '__none__' });

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Tickets"
        subtitle="Tickets assigned to you"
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
          emptyMessage="No tickets assigned to you"
        />
      </Card>
    </div>
  );
}
