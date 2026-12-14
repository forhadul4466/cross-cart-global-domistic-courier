import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { systemApi } from '@crosscart/api-client';
import { useAuth } from '@crosscart/auth';
import { UserRole, type SandboxChannel, type SandboxMessage } from '@crosscart/types';
import { PageHeader, Card, CardContent, DataTable, Badge, Button, ConfirmDialog, Select, toast } from '@crosscart/ui';
import { ColumnDef } from '@tanstack/react-table';
import { format } from 'date-fns';
import { Trash2 } from 'lucide-react';

const CHANNEL_OPTIONS: { value: '' | SandboxChannel; label: string }[] = [
  { value: '', label: 'All channels' },
  { value: 'sms', label: 'SMS' },
  { value: 'email', label: 'Email' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'push', label: 'Push' },
];

const CHANNEL_VARIANT: Record<SandboxChannel, 'blue' | 'purple' | 'green' | 'amber'> = {
  sms: 'blue',
  email: 'purple',
  whatsapp: 'green',
  push: 'amber',
};

export default function SandboxOutbox() {
  const queryClient = useQueryClient();
  const actor = useAuth((s) => s.user);
  const isSuperAdmin = actor?.role === UserRole.SUPER_ADMIN;
  const [channel, setChannel] = useState<'' | SandboxChannel>('');
  const [page, setPage] = useState(1);
  const [confirmClear, setConfirmClear] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['system', 'sandbox-outbox', channel, page],
    queryFn: () => systemApi.sandboxOutbox({ channel: channel || undefined, page, limit: 20 }),
  });

  const clearOutbox = useMutation({
    mutationFn: () => systemApi.clearSandboxOutbox(),
    onSuccess: () => {
      toast({ title: 'Sandbox outbox cleared', type: 'success' });
      setConfirmClear(false);
      setPage(1);
      queryClient.invalidateQueries({ queryKey: ['system', 'sandbox-outbox'] });
    },
    onError: (err: any) => toast({ title: err?.response?.data?.message || 'Failed to clear the outbox', type: 'error' }),
  });

  const rows: SandboxMessage[] = data?.data ?? [];

  const columns: ColumnDef<SandboxMessage>[] = [
    {
      header: 'Channel',
      accessorKey: 'channel',
      cell: ({ row }) => <Badge variant={CHANNEL_VARIANT[row.original.channel] ?? 'gray'}>{row.original.channel}</Badge>,
    },
    {
      header: 'To',
      accessorKey: 'to',
      cell: ({ row }) => <span className="font-mono text-sm text-foreground">{row.original.to || '—'}</span>,
    },
    {
      header: 'Subject',
      accessorKey: 'subject',
      cell: ({ row }) => <span className="text-sm text-muted-foreground">{row.original.subject || '—'}</span>,
    },
    {
      header: 'Body',
      accessorKey: 'body',
      cell: ({ row }) => <p className="max-w-md truncate text-sm text-muted-foreground">{row.original.body || '—'}</p>,
    },
    {
      header: 'Captured',
      accessorKey: 'createdAt',
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground">
          {row.original.createdAt ? format(new Date(row.original.createdAt), 'MMM d, yyyy HH:mm') : '—'}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sandbox Outbox"
        subtitle="Messages captured while a channel runs in sandbox mode. None of them reached a recipient."
        actions={
          isSuperAdmin ? (
            <Button variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={() => setConfirmClear(true)}>
              Clear outbox
            </Button>
          ) : undefined
        }
      />

      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={rows}
            isLoading={isLoading}
            isError={isError}
            onRetry={() => refetch()}
            total={data?.meta?.total}
            page={page}
            onPageChange={setPage}
            pageSize={20}
            emptyMessage="No sandbox messages captured"
            toolbar={
              <Select
                value={channel}
                onChange={(e) => { setChannel(e.target.value as '' | SandboxChannel); setPage(1); }}
                options={CHANNEL_OPTIONS}
                size="sm"
                className="sm:w-40"
              />
            }
          />
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        onConfirm={() => clearOutbox.mutate()}
        title="Clear sandbox outbox"
        message="Delete every captured sandbox message? This cannot be undone."
        variant="danger"
        confirmLabel="Clear outbox"
        isLoading={clearOutbox.isPending}
      />
    </div>
  );
}
