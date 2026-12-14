import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useTickets, usePagination } from '@crosscart/hooks';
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

const columns = [
  columnHelper.accessor('ticketNumber', { header: 'Ticket', cell: (info) => <span className="font-medium text-primary">{info.getValue()}</span> }),
  columnHelper.accessor('subject', { header: 'Subject', cell: (info) => <span className="text-foreground max-w-xs truncate block">{info.getValue()}</span> }),
  columnHelper.accessor('category', { header: 'Category', cell: (info) => <Badge variant="gray">{info.getValue()}</Badge> }),
  columnHelper.accessor('priority', { header: 'Priority', cell: (info) => <Badge variant={priorityVariants[info.getValue()] || 'gray'}>{info.getValue()}</Badge> }),
  columnHelper.accessor('createdBy', { header: 'Customer', cell: (info) => <span className="text-foreground">{info.getValue()?.fullName || '-'}</span> }),
  columnHelper.accessor('createdAt', { header: 'Created', cell: (info) => <span className="text-muted-foreground">{format(new Date(info.getValue()), 'MMM d, yyyy HH:mm')}</span> }),
];

export default function OpenTickets() {
  const navigate = useNavigate();
  const { page, setPage, queryParams } = usePagination();
  const { data, isLoading } = useTickets({ ...queryParams, status: 'OPEN' });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Open Tickets"
        subtitle="Tickets awaiting assignment or action"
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
          emptyMessage="No open tickets"
        />
      </Card>
    </div>
  );
}
