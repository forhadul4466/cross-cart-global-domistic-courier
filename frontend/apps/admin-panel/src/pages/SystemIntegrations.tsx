import { useQuery } from '@tanstack/react-query';
import { systemApi } from '@crosscart/api-client';
import type { IntegrationMode, IntegrationStatus } from '@crosscart/types';
import { PageHeader, Card, CardContent, DataTable, Badge, Button, StatCard } from '@crosscart/ui';
import { ColumnDef } from '@tanstack/react-table';
import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';

const MODE_VARIANT: Record<IntegrationMode, 'green' | 'amber' | 'blue' | 'purple' | 'gray'> = {
  LIVE: 'green',
  SANDBOX: 'amber',
  LOCAL: 'blue',
  PUBLIC: 'blue',
  MANUAL: 'purple',
  DISABLED: 'gray',
};

export default function SystemIntegrations() {
  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ['system', 'integrations'],
    queryFn: () => systemApi.integrations(),
  });

  const integrations: IntegrationStatus[] = data?.integrations ?? [];
  const liveCount = integrations.filter((item) => item.mode === 'LIVE').length;
  const sandboxCount = integrations.filter((item) => item.mode === 'SANDBOX').length;
  const missingEnvCount = integrations.filter((item) => (item.missingEnv ?? []).length > 0).length;

  const columns: ColumnDef<IntegrationStatus>[] = [
    {
      header: 'Integration',
      accessorKey: 'label',
      cell: ({ row }) => (
        <div>
          <p className="text-sm font-medium text-foreground">{row.original.label}</p>
          <p className="font-mono text-xs text-muted-foreground">{row.original.key}</p>
        </div>
      ),
    },
    {
      header: 'Category',
      accessorKey: 'category',
      cell: ({ row }) => <span className="text-sm capitalize text-muted-foreground">{row.original.category}</span>,
    },
    {
      header: 'Mode',
      accessorKey: 'mode',
      cell: ({ row }) => <Badge variant={MODE_VARIANT[row.original.mode] ?? 'gray'}>{row.original.mode}</Badge>,
    },
    {
      header: 'Configured',
      accessorKey: 'configured',
      cell: ({ row }) =>
        row.original.configured ? (
          <span className="inline-flex items-center gap-1 text-sm text-success"><CheckCircle2 className="h-4 w-4" /> Yes</span>
        ) : (
          <span className="text-sm text-muted-foreground">No</span>
        ),
    },
    {
      header: 'Missing env',
      id: 'missingEnv',
      cell: ({ row }) => {
        const missing = row.original.missingEnv ?? [];
        if (missing.length === 0) return <span className="text-sm text-muted-foreground">None</span>;
        return (
          <div className="flex flex-wrap gap-1">
            {missing.map((name) => (
              <code key={name} className="rounded bg-muted px-1.5 py-0.5 text-xs">{name}</code>
            ))}
          </div>
        );
      },
    },
    {
      header: 'Notes',
      accessorKey: 'notes',
      cell: ({ row }) => <p className="max-w-md text-xs text-muted-foreground">{row.original.notes || '—'}</p>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Integrations"
        subtitle="Each mode comes from its environment variables. Sandbox and manual modes are labelled, never silent."
        actions={
          <Button variant="outline" icon={<RefreshCw className="h-4 w-4" />} isLoading={isFetching} onClick={() => refetch()}>
            Refresh
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Live" value={liveCount} icon={<CheckCircle2 className="h-5 w-5" />} />
        <StatCard label="Sandbox" value={sandboxCount} icon={<AlertTriangle className="h-5 w-5 text-warning" />} />
        <StatCard label="Missing env vars" value={missingEnvCount} icon={<AlertTriangle className="h-5 w-5 text-destructive" />} />
      </div>

      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={integrations}
            isLoading={isLoading}
            isError={isError}
            onRetry={() => refetch()}
            emptyMessage="No integrations reported"
          />
        </CardContent>
      </Card>
    </div>
  );
}
