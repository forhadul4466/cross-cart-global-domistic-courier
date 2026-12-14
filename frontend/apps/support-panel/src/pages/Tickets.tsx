import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTickets, usePagination, useDebounce } from '@crosscart/hooks';
import { DataTable, Button, PageHeader, Card, Badge } from '@crosscart/ui';import { createColumnHelper } from '@tanstack/react-table';
import { TicketPlus } from 'lucide-react';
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
  columnHelper.accessor('category', { header: 'Category', cell: (info) => <Badge variant="gray">{info.getValue()}</Badge> }),
  columnHelper.accessor('priority', { header: 'Priority', cell: (info) => <Badge variant={priorityVariants[info.getValue()] || 'gray'}>{info.getValue()}</Badge> }),
  columnHelper.accessor('status', { header: 'Status', cell: (info) => <Badge variant={statusVariants[info.getValue()] || 'gray'}>{info.getValue().replace(/_/g, ' ')}</Badge> }),
  columnHelper.accessor('assignedTo', { header: 'Assigned To', cell: (info) => <span className="text-foreground">{info.getValue()?.fullName || '-'}</span> }),
  columnHelper.accessor('createdAt', { header: 'Created', cell: (info) => format(new Date(info.getValue()), 'MMM d, yyyy') }),
];

export default function Tickets() {
  const navigate = useNavigate();
  const { page, setPage, queryParams } = usePagination();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search);
  const { data, isLoading, isError, refetch } = useTickets({ ...queryParams, search: debouncedSearch || undefined });

  const handleSearch = (query: string) => {
    setSearch(query);
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="All Tickets"
        subtitle="View and manage all support tickets"
        actions={
          <Button variant="primary" icon={<TicketPlus className="h-4 w-4" />} onClick={() => navigate('/tickets/create')}>
            Create Ticket
          </Button>
        }
      />

      <Card padding={false}>
        <DataTable
          columns={columns}
          data={data?.data ?? []}
          isLoading={isLoading}
          isError={isError}
          onRetry={refetch}
          total={data?.meta?.total}
          page={page}
          onPageChange={setPage}
          searchable
          searchPlaceholder="Search tickets by subject, number, or customer..."
          onSearch={handleSearch}
          onRowClick={(row) => navigate(`/tickets/${row.id}`)}
          emptyMessage="No tickets found"
        />
      </Card>
    </div>
  );
}
