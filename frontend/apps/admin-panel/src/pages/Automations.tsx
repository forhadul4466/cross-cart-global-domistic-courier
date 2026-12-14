import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { automationsApi } from '@crosscart/api-client';
import {
  PageHeader, Card, CardContent, Button, Badge, Input, Select, Tabs, TabList, Tab, TabPanel,
  EmptyState, Spinner, Pagination, toast, DataTable,
} from '@crosscart/ui';
import { Activity, Play, RotateCcw, Save, Settings2 } from 'lucide-react';
import { format } from 'date-fns';
import { createColumnHelper } from '@tanstack/react-table';

const runColumnHelper = createColumnHelper<any>();

function buildRunColumns(labelByKey: Map<string, string>, formatDate: (value: any) => string) {
  return [
    runColumnHelper.accessor('automation', {
      header: 'Automation',
      cell: ({ row }) => (
        <>
          <div className="font-medium text-foreground">{row.original.label || labelByKey.get(row.original.automation) || row.original.automation}</div>
          <div className="font-mono text-xs text-muted-foreground">{row.original.automation}</div>
        </>
      ),
    }),
    runColumnHelper.accessor('status', {
      header: 'Status',
      cell: ({ getValue }) => <Badge variant={RUN_STATUS_VARIANTS[getValue()] || 'gray'}>{getValue()}</Badge>,
    }),
    runColumnHelper.accessor('triggeredBy', {
      header: 'Triggered by',
      cell: ({ getValue }) => <span className="text-muted-foreground">{getValue() || 'scheduler'}</span>,
    }),
    runColumnHelper.accessor('startedAt', {
      header: 'Started',
      cell: ({ getValue }) => <span className="whitespace-nowrap text-muted-foreground">{formatDate(getValue())}</span>,
    }),
    runColumnHelper.accessor('durationMs', {
      header: 'Duration',
      cell: ({ getValue }) => (
        <span className="whitespace-nowrap text-muted-foreground">{typeof getValue() === 'number' ? `${getValue()} ms` : '-'}</span>
      ),
    }),
    runColumnHelper.accessor('error', {
      header: 'Error',
      cell: ({ getValue }) => (
        <span className="line-clamp-2 max-w-[240px] text-destructive" title={getValue() || ''}>{getValue() || '-'}</span>
      ),
    }),
  ];
}

const RUN_STATUS_VARIANTS: Record<string, 'green' | 'red' | 'blue' | 'amber' | 'gray'> = {
  SUCCESS: 'green',
  FAILED: 'red',
  RUNNING: 'blue',
  SKIPPED: 'amber',
};

const RUN_STATUS_OPTIONS = [
  { value: 'SUCCESS', label: 'Success' },
  { value: 'FAILED', label: 'Failed' },
  { value: 'RUNNING', label: 'Running' },
  { value: 'SKIPPED', label: 'Skipped' },
];

const SETTLEMENT_CYCLE_OPTIONS = [
  { value: 'DAILY', label: 'Daily' },
  { value: 'WEEKLY', label: 'Weekly' },
  { value: 'MONTHLY', label: 'Monthly' },
];

function errorMessage(error: any, fallback: string): string {
  return error?.response?.data?.message || error?.message || fallback;
}

function settingLabel(key: string): string {
  return key
    .replace(/^automation\./, '')
    .replace(/^sla\./, 'SLA ')
    .replace(/\./g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^\w/, (c) => c.toUpperCase());
}

function formatDate(value?: string | Date | null): string {
  if (!value) return '—';
  try {
    return format(new Date(value), 'dd MMM yyyy, HH:mm');
  } catch {
    return '—';
  }
}

interface AutomationCardProps {
  item: any;
  saving: boolean;
  running: boolean;
  onToggle: (item: any) => void;
  onSave: (key: string, settings: Record<string, any>) => void;
  onRun: (key: string) => void;
}

function AutomationCard({ item, saving, running, onToggle, onSave, onRun }: AutomationCardProps) {
  const [draft, setDraft] = useState<Record<string, any>>({ ...(item.settings || {}) });
  const [dirty, setDirty] = useState(false);

  const settings = Object.keys(item.settings || {});
  const lastRun = item.lastRun;

  const updateSetting = (key: string, value: any) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };

  return (
    <Card>
      <CardContent className="space-y-4 p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-foreground">{item.label}</h3>
              <Badge variant={item.enabled ? 'green' : 'gray'}>{item.enabled ? 'Enabled' : 'Disabled'}</Badge>
              {item.runnable && <Badge variant="outline">Runnable</Badge>}
            </div>
            <p className="text-sm text-muted-foreground">{item.description}</p>
            <p className="font-mono text-xs text-muted-foreground">{item.key}</p>
          </div>

          <div className="flex flex-shrink-0 items-center gap-2">
            {item.runnable && (
              <Button
                size="sm"
                variant="outline"
                icon={<Play className="h-3.5 w-3.5" />}
                isLoading={running}
                onClick={() => onRun(item.key)}
              >
                Run now
              </Button>
            )}
            <Button
              size="sm"
              variant={item.enabled ? 'outline' : 'primary'}
              isLoading={saving}
              onClick={() => onToggle(item)}
            >
              {item.enabled ? 'Disable' : 'Enable'}
            </Button>
          </div>
        </div>

        {settings.length > 0 && (
          <div className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-2">
            {settings.map((key) => {
              const value = draft[key];
              if (key === 'automation.settlementCycle') {
                return (
                  <Select
                    key={key}
                    label={settingLabel(key)}
                    value={String(value ?? '')}
                    options={SETTLEMENT_CYCLE_OPTIONS}
                    onChange={(e) => updateSetting(key, e.target.value)}
                  />
                );
              }
              return (
                <Input
                  key={key}
                  label={settingLabel(key)}
                  type={typeof item.settings[key] === 'number' ? 'number' : 'text'}
                  min={typeof item.settings[key] === 'number' ? 0 : undefined}
                  value={String(value ?? '')}
                  onChange={(e) => updateSetting(key, e.target.value)}
                />
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Activity className="h-3.5 w-3.5" />
            {lastRun ? (
              <>
                <span>Last run</span>
                <Badge variant={RUN_STATUS_VARIANTS[lastRun.status] || 'gray'}>{lastRun.status}</Badge>
                <span>{formatDate(lastRun.startedAt)}</span>
                {lastRun.error && <span className="max-w-[280px] truncate text-destructive" title={lastRun.error}>{lastRun.error}</span>}
              </>
            ) : (
              <span>No executions recorded yet</span>
            )}
          </div>

          {settings.length > 0 && (
            <Button
              size="sm"
              variant={dirty ? 'primary' : 'ghost'}
              icon={<Save className="h-3.5 w-3.5" />}
              disabled={!dirty}
              isLoading={saving}
              onClick={() => {
                onSave(item.key, draft);
                setDirty(false);
              }}
            >
              Save settings
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export default function Automations() {
  const queryClient = useQueryClient();
  const [runPage, setRunPage] = useState(1);
  const [runAutomation, setRunAutomation] = useState('');
  const [runStatus, setRunStatus] = useState('');
  const [busyKey, setBusyKey] = useState('');
  const [runningKey, setRunningKey] = useState('');
  const [retryingId, setRetryingId] = useState('');

  const {
    data: automations = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['automations'],
    queryFn: () => automationsApi.list(),
  });

  const {
    data: runsPayload,
    isLoading: runsLoading,
    isError: runsError,
    error: runsErrorDetail,
    refetch: refetchRuns,
  } = useQuery({
    queryKey: ['automation-runs', runPage, runAutomation, runStatus],
    queryFn: () => automationsApi.runs({
      page: runPage,
      limit: 20,
      automation: runAutomation || undefined,
      status: runStatus || undefined,
    }),
    // A failing runs endpoint is usually an old API build; retrying three
    // times only floods the console with 500s.
    retry: false,
  });

  const runs = runsPayload?.data ?? [];
  const runsTotal = runsPayload?.meta?.total ?? 0;
  const lastRunRows = automations
    .filter((a: any) => a.lastRun?.startedAt)
    .map((a: any) => ({
      ...a.lastRun,
      id: a.lastRun.id || a.lastRun._id,
      automation: a.lastRun.automation || a.key,
      label: a.label,
      automationKey: a.key,
    }))
    .sort((a: any, b: any) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());
  const runsErrorStatus = (runsErrorDetail as any)?.response?.status;
  const runsErrorDescription = runsErrorStatus === 404
    ? 'This API build does not expose automation execution history. Deploy the latest backend to enable it.'
    : runsErrorStatus && runsErrorStatus >= 500
      ? 'The deployed API failed while loading execution history. Deploy the latest backend build; this page will recover automatically.'
      : 'Automation runs could not be loaded. Please try again.';

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['automations'] });
    queryClient.invalidateQueries({ queryKey: ['automation-runs'] });
  };

  const updateMutation = useMutation({
    mutationFn: (payload: { key: string; data: { enabled?: boolean; settings?: Record<string, any> } }) =>
      automationsApi.update(payload.key, payload.data),
    onSuccess: () => {
      toast({ title: 'Automation updated', type: 'success' });
      invalidateAll();
    },
    onError: (error: any) => toast({ title: errorMessage(error, 'Failed to update automation'), type: 'error' }),
    onSettled: () => setBusyKey(''),
  });

  const runMutation = useMutation({
    mutationFn: (key: string) => automationsApi.runNow(key),
    onSuccess: () => {
      toast({ title: 'Automation started', type: 'success' });
      invalidateAll();
    },
    onError: (error: any) => toast({ title: errorMessage(error, 'Automation failed to start'), type: 'error' }),
    onSettled: () => setRunningKey(''),
  });

  const retryMutation = useMutation({
    mutationFn: (id: string) => automationsApi.retryRun(id),
    onSuccess: () => {
      toast({ title: 'Retry started', type: 'success' });
      invalidateAll();
    },
    onError: (error: any) => toast({ title: errorMessage(error, 'Retry failed'), type: 'error' }),
    onSettled: () => setRetryingId(''),
  });

  const automationOptions = automations.map((a: any) => ({ value: a.key, label: a.label }));
  // Run rows carry the RUNNER key ('sla.monitor'), while list items use the
  // registry key — map both to the human label.
  const labelByKey = new Map<string, string>(automations.map((a: any) => [a.key, a.label]));
  for (const a of automations) {
    if (a.runnerKey) labelByKey.set(a.runnerKey, a.label);
  }

  const enabledCount = automations.filter((a: any) => a.enabled).length;
  const runnableCount = automations.filter((a: any) => a.runnable).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Automations"
        subtitle="Control operational automation, tune business rules and audit every execution"
      />

      <Tabs defaultValue="automations">
        <TabList>
          <Tab value="automations">Automations ({automations.length})</Tab>
          <Tab value="runs">Execution history</Tab>
        </TabList>

        <TabPanel value="automations">
          {isLoading ? (
            <div className="flex justify-center py-16"><Spinner size="lg" /></div>
          ) : isError ? (
            <EmptyState
              title="Failed to load automations"
              description="The automation registry could not be loaded. Please try again."
              action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>}
            />
          ) : automations.length === 0 ? (
            <EmptyState title="No automations registered" description="Automation definitions will appear here once configured." />
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <Settings2 className="h-4 w-4" /> {enabledCount} of {automations.length} enabled
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Play className="h-4 w-4" /> {runnableCount} manually runnable
                </span>
              </div>

              <div className="grid gap-4 xl:grid-cols-2">
                {automations.map((item: any) => (
                  <AutomationCard
                    key={item.key}
                    item={item}
                    saving={busyKey === item.key && updateMutation.isPending}
                    running={runningKey === item.key && runMutation.isPending}
                    onToggle={(a) => {
                      setBusyKey(a.key);
                      updateMutation.mutate({ key: a.key, data: { enabled: !a.enabled } });
                    }}
                    onSave={(key, settings) => {
                      setBusyKey(key);
                      updateMutation.mutate({ key, data: { settings } });
                    }}
                    onRun={(key) => {
                      setRunningKey(key);
                      runMutation.mutate(key);
                    }}
                  />
                ))}
              </div>
            </div>
          )}
        </TabPanel>

        <TabPanel value="runs">
          <Card>
            <CardContent className="space-y-4 p-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <Select
                  label="Automation"
                  value={runAutomation}
                  placeholder="All automations"
                  options={automationOptions}
                  onChange={(e) => { setRunAutomation(e.target.value); setRunPage(1); }}
                />
                <Select
                  label="Status"
                  value={runStatus}
                  placeholder="All statuses"
                  options={RUN_STATUS_OPTIONS}
                  onChange={(e) => { setRunStatus(e.target.value); setRunPage(1); }}
                />
              </div>

              {runsLoading ? (
                <div className="flex justify-center py-12"><Spinner size="lg" /></div>
              ) : runsError && lastRunRows.length > 0 ? (
                <>
                  <div className="rounded-xl border border-border bg-secondary p-3 text-sm text-warning">
                    The execution-history endpoint failed on this API build. Showing the latest recorded run per automation from the registry instead.
                  </div>
                  <DataTable
                    columns={buildRunColumns(labelByKey, formatDate)}
                    data={lastRunRows}
                    pageSize={10}
                    itemLabel="runs"
                  />
                </>
              ) : runsError ? (
                <EmptyState
                  title="Failed to load execution history"
                  description={runsErrorDescription}
                  action={<Button variant="outline" onClick={() => refetchRuns()}>Retry</Button>}
                />
              ) : runs.length === 0 ? (
                <EmptyState
                  title="No automation runs"
                  description="No executions match the current filters. Scheduled and manual runs are recorded here."
                />
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-border">
                      <thead className="bg-muted">
                        <tr>
                          <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-muted-foreground">Automation</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-muted-foreground">Status</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-muted-foreground">Triggered by</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-muted-foreground">Started</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-muted-foreground">Duration</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-muted-foreground">Error</th>
                          <th className="px-4 py-3 text-right text-xs font-semibold uppercase text-muted-foreground">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border bg-card">
                        {runs.map((run: any) => (
                          <tr key={run.id || run._id} className="transition-colors hover:bg-accent">
                            <td className="px-4 py-3 text-sm">
                              <div className="font-medium text-foreground">{labelByKey.get(run.automation) || run.automation}</div>
                              <div className="font-mono text-xs text-muted-foreground">{run.automation}</div>
                            </td>
                            <td className="px-4 py-3">
                              <Badge variant={RUN_STATUS_VARIANTS[run.status] || 'gray'}>{run.status}</Badge>
                            </td>
                            <td className="px-4 py-3 text-sm text-muted-foreground">{run.triggeredBy || 'scheduler'}</td>
                            <td className="px-4 py-3 whitespace-nowrap text-sm text-muted-foreground">{formatDate(run.startedAt)}</td>
                            <td className="px-4 py-3 whitespace-nowrap text-sm text-muted-foreground">
                              {typeof run.durationMs === 'number' ? `${run.durationMs} ms` : '—'}
                            </td>
                            <td className="max-w-[240px] px-4 py-3 text-sm text-destructive">
                              <span className="line-clamp-2" title={run.error || ''}>{run.error || '—'}</span>
                            </td>
                            <td className="px-4 py-3 text-right">
                              {run.status === 'FAILED' && (
                                <Button
                                  size="xs"
                                  variant="outline"
                                  icon={<RotateCcw className="h-3 w-3" />}
                                  isLoading={retryingId === (run.id || run._id)}
                                  onClick={() => {
                                    setRetryingId(run.id || run._id);
                                    retryMutation.mutate(run.id || run._id);
                                  }}
                                >
                                  Retry
                                </Button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <Pagination
                    page={runPage}
                    totalPages={Math.max(1, Math.ceil(runsTotal / 20))}
                    onPageChange={setRunPage}
                  />
                </>
              )}
            </CardContent>
          </Card>
        </TabPanel>
      </Tabs>
    </div>
  );
}
