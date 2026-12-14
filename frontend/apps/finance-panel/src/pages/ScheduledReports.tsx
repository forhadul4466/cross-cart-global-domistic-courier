import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { reportingApi } from '@crosscart/api-client';
import { PageHeader, DataTable, Badge, Card, CardContent, Button, Modal, Input, Select, toast } from '@crosscart/ui';
import { ColumnDef } from '@tanstack/react-table';
import { CalendarClock, Play, PlusCircle, Power } from 'lucide-react';
import { safeDate } from '../lib/format';

interface ScheduledReport {
  id: string;
  name: string;
  type: string;
  frequency?: string;
  schedule?: string;
  recipients?: string[];
  status?: string;
  nextRunAt?: string;
  lastRunAt?: string;
  lastStatus?: string;
}

const TYPES = ['FINANCE', 'PARCEL', 'RIDER', 'MERCHANT', 'HUB', 'FAILED_DELIVERY', 'RETURN', 'COD_DAILY'];
const FREQUENCIES = ['HOURLY', 'DAILY', 'WEEKLY', 'MONTHLY'];

export default function ScheduledReports() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: 'Finance daily summary', type: 'FINANCE', frequency: 'DAILY', recipients: '' });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['reports', 'scheduled'],
    queryFn: () => reportingApi.listScheduledReports({ limit: 50 }),
  });
  const schedules: ScheduledReport[] = data?.data ?? [];

  const createMutation = useMutation({
    mutationFn: () => reportingApi.createScheduledReport({
      name: form.name.trim(),
      type: form.type,
      frequency: form.frequency,
      recipients: form.recipients.split(',').map((value) => value.trim()).filter(Boolean),
    }),
    onSuccess: () => {
      toast.success('Scheduled report created');
      setOpen(false);
      qc.invalidateQueries({ queryKey: ['reports', 'scheduled'] });
    },
    onError: (error: any) => toast.error(error?.response?.data?.message || 'Failed to create schedule'),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => reportingApi.updateScheduledReport(id, { active }),
    onSuccess: () => {
      toast.success('Schedule updated');
      qc.invalidateQueries({ queryKey: ['reports', 'scheduled'] });
    },
    onError: (error: any) => toast.error(error?.response?.data?.message || 'Failed to update schedule'),
  });

  const runMutation = useMutation({
    mutationFn: (id: string) => reportingApi.runScheduledReport(id),
    onSuccess: () => {
      toast.success('Report generated and emailed to recipients');
      qc.invalidateQueries({ queryKey: ['reports', 'scheduled'] });
    },
    onError: (error: any) => toast.error(error?.response?.data?.message || 'Failed to run report'),
  });

  const columns: ColumnDef<ScheduledReport>[] = [
    { header: 'Name', accessorKey: 'name' },
    { header: 'Type', accessorKey: 'type', cell: ({ row }) => <Badge variant="gray">{row.original.type.replace(/_/g, ' ')}</Badge> },
    { header: 'Frequency', accessorKey: 'frequency', cell: ({ row }) => row.original.frequency || row.original.schedule || '—' },
    { header: 'Recipients', id: 'recipients', cell: ({ row }) => (row.original.recipients ?? []).join(', ') || '—' },
    {
      header: 'Status',
      accessorKey: 'status',
      cell: ({ row }) => <Badge variant={row.original.status === 'PAUSED' ? 'gray' : 'green'}>{row.original.status || 'SCHEDULED'}</Badge>,
    },
    { header: 'Next run', accessorKey: 'nextRunAt', cell: ({ row }) => safeDate(row.original.nextRunAt, 'MMM d, yyyy HH:mm') },
    { header: 'Last run', accessorKey: 'lastRunAt', cell: ({ row }) => safeDate(row.original.lastRunAt, 'MMM d, yyyy HH:mm') },
    {
      header: 'Actions',
      id: 'actions',
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          <Button size="sm" variant="primary" icon={<Play className="h-4 w-4" />} isLoading={runMutation.isPending && runMutation.variables === row.original.id} onClick={() => runMutation.mutate(row.original.id)}>
            Run now
          </Button>
          <Button
            size="sm"
            variant={row.original.status === 'PAUSED' ? 'success' : 'outline'}
            icon={<Power className="h-4 w-4" />}
            onClick={() => toggleMutation.mutate({ id: row.original.id, active: row.original.status === 'PAUSED' })}
          >
            {row.original.status === 'PAUSED' ? 'Resume' : 'Pause'}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Scheduled Reports"
        subtitle="Recurring finance reports emailed to stakeholders"
        actions={<Button icon={<PlusCircle className="h-4 w-4" />} onClick={() => setOpen(true)}>New Schedule</Button>}
      />

      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={schedules}
            isLoading={isLoading}
            isError={isError}
            onRetry={refetch}
            pageSize={20}
            emptyMessage="No scheduled reports yet"
          />
        </CardContent>
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="New Scheduled Report"
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" icon={<CalendarClock className="h-4 w-4" />} isLoading={createMutation.isPending} onClick={() => createMutation.mutate()}>
              Create Schedule
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input label="Name *" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium">Report type</label>
              <Select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}>
                {TYPES.map((type) => <option key={type} value={type}>{type.replace(/_/g, ' ')}</option>)}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Frequency</label>
              <Select value={form.frequency} onChange={(event) => setForm({ ...form, frequency: event.target.value })}>
                {FREQUENCIES.map((frequency) => <option key={frequency} value={frequency}>{frequency}</option>)}
              </Select>
            </div>
          </div>
          <Input
            label="Recipients (comma separated emails)"
            value={form.recipients}
            onChange={(event) => setForm({ ...form, recipients: event.target.value })}
            placeholder="finance@company.com, owner@company.com"
          />
        </div>
      </Modal>
    </div>
  );
}
