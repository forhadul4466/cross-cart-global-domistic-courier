'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  auditApi,
  auditExtApi,
  backupApi,
  jobsApi,
  securityApi,
  systemOpsApi,
} from '@crosscart/api-client';
import { PageHeader } from '../components/page-header';
import { Tabs, TabList, Tab, TabPanel } from '../primitives/tabs';
import { Card } from '../primitives/card';
import { Button } from '../primitives/button';
import { Input } from '../primitives/input';
import { Select } from '../primitives/select';
import { Modal } from '../primitives/modal';
import { toast } from '../feedback/toast';
import { errMsg, fmtDateTime, FormRow, Kpi, SimpleTable, StatusPill } from './helpers';

function QueuesErrorsTab() {
  const qc = useQueryClient();
  const [statusCode, setStatusCode] = useState('');
  const queuesQuery = useQuery({ queryKey: ['enterprise', 'system-queues'], queryFn: () => systemOpsApi.queues() });
  const errorsQuery = useQuery({ queryKey: ['enterprise', 'system-errors', statusCode], queryFn: () => systemOpsApi.errors({ limit: 100, statusCode: statusCode || undefined }) });
  const q = queuesQuery.data || {};
  const queueRows = Object.entries(q.queues || {}).map(([queue, counts]: any) => ({ id: queue, queue, ...counts }));
  const resolve = async (e: any) => { try { await systemOpsApi.resolveError(e.id); toast.success('Error marked resolved'); await qc.invalidateQueries({ queryKey: ['enterprise', 'system-errors'] }); } catch (err) { toast.error(errMsg(err)); } };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi label="Redis queue" value={<StatusPill status={q.redisQueueReady ? 'ACTIVE' : 'INACTIVE'} />} hint={q.note} />
        <Kpi label="Queued jobs" value={q.totals?.QUEUED ?? 0} />
        <Kpi label="Failed jobs" value={q.totals?.FAILED ?? 0} />
        <Kpi label="Unresolved errors" value={errorsQuery.data?.summary?.unresolved ?? 0} />
      </div>
      <Card padding={false} className="p-2 sm:p-4">
        <h3 className="mb-2 px-2 text-sm font-semibold sm:px-0">Queues</h3>
        <SimpleTable
          rows={queueRows}
          isLoading={queuesQuery.isLoading}
          emptyTitle="No background job activity"
          columns={[
            { key: 'queue', label: 'Queue' },
            { key: 'QUEUED', label: 'Queued', render: (r) => r.QUEUED ?? 0 },
            { key: 'RUNNING', label: 'Running', render: (r) => r.RUNNING ?? 0 },
            { key: 'COMPLETED', label: 'Completed', render: (r) => r.COMPLETED ?? 0 },
            { key: 'FAILED', label: 'Failed', render: (r) => <span className={r.FAILED ? 'font-semibold text-destructive' : ''}>{r.FAILED ?? 0}</span> },
          ]}
        />
      </Card>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <Select label="Status code filter" value={statusCode} onChange={(e) => setStatusCode(e.target.value)} placeholder="All errors" options={['500', '502', '503', '504'].map((c) => ({ value: c, label: c }))} />
        <Button variant="outline" onClick={() => errorsQuery.refetch()}>Refresh errors</Button>
      </div>
      <Card padding={false} className="p-2 sm:p-4">
        <SimpleTable
          rows={errorsQuery.data?.data || []}
          isLoading={errorsQuery.isLoading}
          emptyTitle="No system errors logged"
          columns={[
            { key: 'createdAt', label: 'Time', render: (e) => fmtDateTime(e.createdAt) },
            { key: 'route', label: 'Request', render: (e) => <div><p className="font-mono text-xs">{e.method} {e.url}</p><p className="font-mono text-[11px] text-muted-foreground">{e.requestId}</p></div> },
            { key: 'statusCode', label: 'Status', render: (e) => <StatusPill status={String(e.statusCode)} /> },
            { key: 'message', label: 'Error', render: (e) => <span className="text-xs text-destructive">{e.message}</span> },
            { key: 'resolved', label: 'Resolved', render: (e) => <StatusPill status={e.resolved ? 'RESOLVED' : 'OPEN'} /> },
          ]}
          actions={(e) => !e.resolved ? <Button size="xs" variant="outline" onClick={() => resolve(e)}>Mark resolved</Button> : null}
        />
      </Card>
    </div>
  );
}

function SecurityTab() {
  const qc = useQueryClient();
  const [tab, setTab] = useState('events');
  const eventsQuery = useQuery({ queryKey: ['enterprise', 'security-events'], queryFn: () => securityApi.events({ limit: 100 }), enabled: tab === 'events' });
  const loginsQuery = useQuery({ queryKey: ['enterprise', 'login-attempts'], queryFn: () => securityApi.loginAttempts({ limit: 100 }), enabled: tab === 'logins' });
  const revoke = async () => {
    try { const res = await securityApi.revokeAll(); toast.success(`Revoked ${res.sessionsRevoked ?? 0} session(s)`); await qc.invalidateQueries({ queryKey: ['enterprise', 'security-events'] }); } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <Button size="sm" variant={tab === 'events' ? 'primary' : 'outline'} onClick={() => setTab('events')}>Security Events</Button>
          <Button size="sm" variant={tab === 'logins' ? 'primary' : 'outline'} onClick={() => setTab('logins')}>Login Attempts</Button>
        </div>
        <Button size="sm" variant="danger" onClick={revoke}>Revoke my sessions</Button>
      </div>
      {tab === 'events' ? (
        <Card padding={false} className="p-2 sm:p-4">
          <SimpleTable
            rows={eventsQuery.data?.data || []}
            isLoading={eventsQuery.isLoading}
            emptyTitle="No security events"
            columns={[
              { key: 'createdAt', label: 'Time', render: (e) => fmtDateTime(e.createdAt) },
              { key: 'type', label: 'Type', render: (e) => <StatusPill status={e.type} /> },
              { key: 'severity', label: 'Severity', render: (e) => <StatusPill status={e.severity} /> },
              { key: 'description', label: 'Description', render: (e) => <div><p>{e.description}</p><p className="font-mono text-[11px] text-muted-foreground">{e.ipAddress || ''}</p></div> },
              { key: 'actorRole', label: 'Actor', render: (e) => `${e.actorRole || ''} ${String(e.actorId || '').slice(0, 8)}` },
            ]}
          />
        </Card>
      ) : (
        <Card padding={false} className="p-2 sm:p-4">
          <SimpleTable
            rows={loginsQuery.data?.data || []}
            isLoading={loginsQuery.isLoading}
            emptyTitle="No login attempts"
            columns={[
              { key: 'loginAt', label: 'Time', render: (l) => fmtDateTime(l.loginAt) },
              { key: 'status', label: 'Status', render: (l) => <StatusPill status={l.status} /> },
              { key: 'userId', label: 'User', render: (l) => <span className="font-mono text-xs">{l.userId}</span> },
              { key: 'ipAddress', label: 'IP / device', render: (l) => <div className="text-xs"><p className="font-mono">{l.ipAddress || '—'}</p><p className="text-muted-foreground">{l.deviceInfo || l.userAgent || ''}</p></div> },
              { key: 'failReason', label: 'Failure reason', render: (l) => l.failReason || '—' },
            ]}
          />
        </Card>
      )}
    </div>
  );
}

function BackupsTab() {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ type: 'FULL', note: '' });
  const query = useQuery({ queryKey: ['enterprise', 'backups'], queryFn: () => backupApi.list({ limit: 100 }) });
  const create = async () => {
    try { await backupApi.create({ type: form.type, note: form.note || undefined }); toast.success('Backup requested'); setShowForm(false); setForm({ type: 'FULL', note: '' }); await qc.invalidateQueries({ queryKey: ['enterprise', 'backups'] }); } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><Button onClick={() => setShowForm(true)}>Request Backup</Button></div>
      <Card padding={false} className="p-2 sm:p-4">
        <SimpleTable
          rows={query.data?.data || []}
          isLoading={query.isLoading}
          emptyTitle="No backups requested yet"
          columns={[
            { key: 'backupNumber', label: 'Backup', render: (b) => <div><p className="font-mono text-xs">{b.backupNumber}</p><p className="text-[11px] text-muted-foreground">{fmtDateTime(b.createdAt)}</p></div> },
            { key: 'type', label: 'Type' },
            { key: 'status', label: 'Status', render: (b) => <StatusPill status={b.status} /> },
            { key: 'requestedBy', label: 'Requested by', render: (b) => <span className="font-mono text-xs">{b.requestedBy || '—'}</span> },
            { key: 'note', label: 'Note', render: (b) => b.note || '—' },
          ]}
        />
      </Card>
      <Modal open={showForm} onClose={() => setShowForm(false)} title="Request Backup" footer={<><Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button><Button onClick={create}>Request</Button></>}>
        <div className="space-y-3">
          <Select label="Backup type" value={form.type} options={['FULL', 'INCREMENTAL', 'DATABASE', 'UPLOADS'].map((t) => ({ value: t, label: t }))} onChange={(e) => setForm({ ...form, type: e.target.value })} />
          <Input label="Note" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          <p className="text-xs text-muted-foreground">This queues a backup request record. The deployment's backup worker/cron is responsible for executing the dump and updating status.</p>
        </div>
      </Modal>
    </div>
  );
}

function JobsTab() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('');
  const query = useQuery({ queryKey: ['enterprise', 'jobs', status], queryFn: () => jobsApi.list({ limit: 100, status: status || undefined }) });
  const retry = async (j: any) => { try { await jobsApi.retry(j.id); toast.success('Job queued for retry'); await qc.invalidateQueries({ queryKey: ['enterprise', 'jobs'] }); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <Select label="Job status" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="All statuses" options={['QUEUED', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED'].map((s) => ({ value: s, label: s }))} />
        <Button variant="outline" onClick={() => query.refetch()}>Refresh jobs</Button>
      </div>
      <Card padding={false} className="p-2 sm:p-4">
        <SimpleTable
          rows={query.data?.data || []}
          isLoading={query.isLoading}
          emptyTitle="No background jobs recorded"
          columns={[
            { key: 'jobName', label: 'Job', render: (j) => <div><p className="font-medium">{j.jobName}</p><p className="font-mono text-[11px] text-muted-foreground">{j.id}</p></div> },
            { key: 'queue', label: 'Queue' },
            { key: 'status', label: 'Status', render: (j) => <StatusPill status={j.status} /> },
            { key: 'attempts', label: 'Attempts', render: (j) => `${j.attempts}/${j.maxAttempts}` },
            { key: 'lastError', label: 'Last error', render: (j) => <span className="text-xs text-destructive">{j.lastError || '—'}</span> },
            { key: 'createdAt', label: 'Created', render: (j) => fmtDateTime(j.createdAt) },
          ]}
          actions={(j) => ['FAILED', 'CANCELLED'].includes(j.status) ? <Button size="xs" onClick={() => retry(j)}>Retry</Button> : null}
        />
      </Card>
    </div>
  );
}

function AuditTab() {
  const [search, setSearch] = useState('');
  const [action, setAction] = useState('');
  const query = useQuery({ queryKey: ['enterprise', 'audit-logs', action, search], queryFn: () => auditApi.list({ limit: 100, action: action || undefined, resourceType: search || undefined }) });
  const [detail, setDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const loadDetail = async (row: any) => {
    setDetailLoading(true);
    try { setDetail(await auditExtApi.getById(row.id)); } catch (e) { toast.error(errMsg(e)); } finally { setDetailLoading(false); }
  };
  const exportCsv = async () => {
    try {
      const blob = await auditExtApi.exportCsv({ action: action || undefined, resourceType: search || undefined });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `audit-export-${Date.now()}.csv`; a.click(); URL.revokeObjectURL(url);
      toast.success('Audit CSV downloaded');
    } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex flex-wrap items-end gap-2">
          <Input label="Resource type" placeholder="parcel, user, auth…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Input label="Action" placeholder="LOGIN, PARCEL_CREATED…" value={action} onChange={(e) => setAction(e.target.value.toUpperCase())} />
        </div>
        <Button variant="outline" onClick={exportCsv}>Export CSV</Button>
      </div>
      <Card padding={false} className="p-2 sm:p-4">
        <SimpleTable
          rows={query.data?.data || []}
          isLoading={query.isLoading}
          onRowClick={loadDetail}
          emptyTitle="No audit entries"
          columns={[
            { key: 'createdAt', label: 'Time', render: (l) => fmtDateTime(l.createdAt) },
            { key: 'action', label: 'Action', render: (l) => <StatusPill status={l.action} /> },
            { key: 'actor', label: 'Actor', render: (l) => <div className="text-xs"><p>{l.actorRole || '—'}</p><p className="font-mono text-muted-foreground">{String(l.actorId || '').slice(0, 8)}</p></div> },
            { key: 'resource', label: 'Resource', render: (l) => <div className="text-xs"><p>{l.resourceType}</p><p className="font-mono text-muted-foreground">{String(l.resourceId || '').slice(0, 16)}</p></div> },
            { key: 'ipAddress', label: 'IP', render: (l) => <span className="font-mono text-xs">{l.ipAddress || '—'}</span> },
          ]}
        />
      </Card>
      <Modal open={Boolean(detail) || detailLoading} onClose={() => setDetail(null)} title="Audit Log Detail" size="lg">
        {detailLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : detail && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div><p className="text-xs text-muted-foreground">Action</p><p className="font-medium">{detail.action}</p></div>
              <div><p className="text-xs text-muted-foreground">Time</p><p>{fmtDateTime(detail.createdAt)}</p></div>
              <div><p className="text-xs text-muted-foreground">Actor</p><p className="font-mono text-xs">{detail.actorId} ({detail.actorRole})</p></div>
              <div><p className="text-xs text-muted-foreground">Resource</p><p className="font-mono text-xs">{detail.resourceType}:{detail.resourceId}</p></div>
              <div><p className="text-xs text-muted-foreground">IP</p><p className="font-mono text-xs">{detail.ipAddress || '—'}</p></div>
              <div><p className="text-xs text-muted-foreground">Request</p><p className="font-mono text-xs">{detail.requestId || '—'}</p></div>
            </div>
            <div><p className="mb-1 text-xs text-muted-foreground">Details (sensitive keys redacted)</p><pre className="max-h-72 overflow-auto rounded-xl bg-muted p-3 text-xs">{JSON.stringify(detail.details, null, 2)}</pre></div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function SystemOpsPage({ initialTab = 'queues' }: { initialTab?: 'queues' | 'security' | 'backups' | 'jobs' | 'audit' }) {
  const [tab, setTab] = useState(initialTab);
  return (
    <div>
      <PageHeader title="System Operations" subtitle="Queues, errors, security events, backups, jobs and audit trail" />
      <Tabs selectedKey={tab} onSelectionChange={(k) => setTab(k as typeof tab)}>
        <TabList>
          <Tab value="queues">Queues & Errors</Tab>
          <Tab value="security">Security</Tab>
          <Tab value="backups">Backups</Tab>
          <Tab value="jobs">Jobs</Tab>
          <Tab value="audit">Audit</Tab>
        </TabList>
        <TabPanel value="queues"><QueuesErrorsTab /></TabPanel>
        <TabPanel value="security"><SecurityTab /></TabPanel>
        <TabPanel value="backups"><BackupsTab /></TabPanel>
        <TabPanel value="jobs"><JobsTab /></TabPanel>
        <TabPanel value="audit"><AuditTab /></TabPanel>
      </Tabs>
    </div>
  );
}
