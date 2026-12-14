import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { exceptionsApi } from '@crosscart/api-client';
import { useAuth } from '@crosscart/auth';
import { DataTable, Button, PageHeader, StatCard, Select, Modal, Input, ConfirmDialog, Badge, toast } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { AlertTriangle, CheckCircle, XCircle, UserCog } from 'lucide-react';
import { format } from 'date-fns';

const columnHelper = createColumnHelper<any>();

const severityVariant: Record<string, 'red' | 'amber' | 'blue' | 'gray'> = {
  CRITICAL: 'red',
  HIGH: 'red',
  MEDIUM: 'amber',
  LOW: 'blue',
};

const statusVariant: Record<string, 'green' | 'amber' | 'blue' | 'gray'> = {
  RESOLVED: 'green',
  OPEN: 'amber',
  ASSIGNED: 'blue',
  DISMISSED: 'gray',
};

const typeOptions = [
  { value: '', label: 'All Types' },
  { value: 'MISSING_PARCEL', label: 'Missing Parcel' },
  { value: 'DUPLICATE_SCAN', label: 'Duplicate Scan' },
  { value: 'WRONG_HUB_SCAN', label: 'Wrong Hub Scan' },
  { value: 'DELAYED_SHIPMENT', label: 'Delayed Shipment' },
  { value: 'MANIFEST_MISMATCH', label: 'Manifest Mismatch' },
  { value: 'FAILED_TRANSFER', label: 'Failed Transfer' },
  { value: 'COD_MISMATCH', label: 'COD Mismatch' },
  { value: 'SORTING_ERROR', label: 'Sorting Error' },
  { value: 'NEGATIVE_FEEDBACK', label: 'Negative Feedback' },
  { value: 'OTHER', label: 'Other' },
];

const statusOptions = [
  { value: '', label: 'All Statuses' },
  { value: 'OPEN', label: 'Open' },
  { value: 'ASSIGNED', label: 'Assigned' },
  { value: 'RESOLVED', label: 'Resolved' },
  { value: 'DISMISSED', label: 'Dismissed' },
];

export default function Exceptions() {
  const queryClient = useQueryClient();
  const currentUser = useAuth((s) => s.user);
  const canManage = currentUser?.role !== 'SUPPORT_AGENT';
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [severity, setSeverity] = useState('');
  const [resolveRow, setResolveRow] = useState<any>(null);
  const [resolutionNote, setResolutionNote] = useState('');
  const [dismissRow, setDismissRow] = useState<any>(null);
  const [dismissReason, setDismissReason] = useState('');
  const [assignRow, setAssignRow] = useState<any>(null);

  const { data: stats } = useQuery({
    queryKey: ['exceptions', 'stats'],
    queryFn: () => exceptionsApi.stats(),
  });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['exceptions', 'list', page, status, type, severity],
    queryFn: () => exceptionsApi.list({
      page,
      limit: 20,
      status: status || undefined,
      type: type || undefined,
      severity: severity || undefined,
    }),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['exceptions'] });

  const resolveMutation = useMutation({
    mutationFn: (id: string) => exceptionsApi.resolve(id, { resolutionNote: resolutionNote.trim() }),
    onSuccess: () => {
      toast({ title: 'Exception resolved', type: 'success' });
      setResolveRow(null); setResolutionNote('');
      invalidate();
    },
    onError: (err: any) => toast({ title: err?.response?.data?.message || 'Failed to resolve exception', type: 'error' }),
  });

  const dismissMutation = useMutation({
    mutationFn: (id: string) => exceptionsApi.dismiss(id, { reason: dismissReason.trim() }),
    onSuccess: () => {
      toast({ title: 'Exception dismissed', type: 'success' });
      setDismissRow(null); setDismissReason('');
      invalidate();
    },
    onError: (err: any) => toast({ title: err?.response?.data?.message || 'Failed to dismiss exception', type: 'error' }),
  });

  const assignMutation = useMutation({
    mutationFn: (payload: { id: string; userId: string }) => exceptionsApi.assign(payload.id, { userId: payload.userId }),
    onSuccess: () => {
      toast({ title: 'Exception assigned', type: 'success' });
      setAssignRow(null);
      invalidate();
    },
    onError: (err: any) => toast({ title: err?.response?.data?.message || 'Failed to assign exception', type: 'error' }),
  });

  const rows = data?.data ?? [];
  const byStatus = (stats as any)?.byStatus ?? {};
  const openCount = Number(byStatus.OPEN || 0);
  const assignedCount = Number(byStatus.ASSIGNED || 0);
  const openCritical = Number((stats as any)?.openCritical || 0);

  const columns = useMemo(() => [
    columnHelper.accessor('type', {
      header: 'Type',
      cell: (info) => <span className="font-medium">{String(info.getValue() || 'OTHER').replace(/_/g, ' ')}</span>,
    }),
    columnHelper.accessor('severity', {
      header: 'Severity',
      cell: (info) => {
        const value = String(info.getValue() || 'MEDIUM').toUpperCase();
        return <Badge variant={severityVariant[value] ?? 'gray'}>{value}</Badge>;
      },
    }),
    columnHelper.accessor('description', {
      header: 'Description',
      cell: (info) => (
        <span className="line-clamp-2 max-w-md text-muted-foreground">{info.getValue() || '—'}</span>
      ),
    }),
    columnHelper.accessor('status', {
      header: 'Status',
      cell: (info) => {
        const value = String(info.getValue() || 'OPEN').toUpperCase();
        return <Badge variant={statusVariant[value] ?? 'gray'}>{value}</Badge>;
      },
    }),
    columnHelper.accessor('createdAt', {
      header: 'Detected',
      cell: (info) => (info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy HH:mm') : '—'),
    }),
    columnHelper.display({
      id: 'actions',
      header: 'Actions',
      cell: (info) => {
        const row = info.row.original;
        const rowStatus = String(row.status || 'OPEN').toUpperCase();
        if (!['OPEN', 'ASSIGNED'].includes(rowStatus)) return <span className="text-xs text-muted-foreground">—</span>;
        if (!canManage) return <span className="text-xs text-muted-foreground">View only</span>;
        return (
          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            <Button
              variant="ghost" size="xs" icon={<CheckCircle className="h-4 w-4 text-success" />}
              title="Resolve"
              onClick={() => { setResolveRow(row); setResolutionNote(''); }}
            />
            <Button
              variant="ghost" size="xs" icon={<XCircle className="h-4 w-4 text-muted-foreground" />}
              title="Dismiss"
              onClick={() => { setDismissRow(row); setDismissReason(''); }}
            />
            <Button
              variant="ghost" size="xs" icon={<UserCog className="h-4 w-4 text-primary" />}
              title="Assign to me"
              onClick={() => setAssignRow(row)}
            />
          </div>
        );
      },
    }),
  ], [canManage]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Support Exceptions"
        subtitle="Review wrong-hub scans, duplicate scans, missing parcels, COD mismatches and negative feedback"
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Open" value={openCount.toLocaleString()} icon={<AlertTriangle className="h-5 w-5" />} />
        <StatCard label="Assigned" value={assignedCount.toLocaleString()} icon={<UserCog className="h-5 w-5" />} />
        <StatCard label="Open Critical/High" value={openCritical.toLocaleString()} icon={<AlertTriangle className="h-5 w-5 text-destructive" />} />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="w-full sm:w-48">
          <Select aria-label="Filter by status" options={statusOptions} value={status}
            onChange={(e) => { setStatus(e.target.value); setPage(1); }} />
        </div>
        <div className="w-full sm:w-56">
          <Select aria-label="Filter by type" options={typeOptions} value={type}
            onChange={(e) => { setType(e.target.value); setPage(1); }} />
        </div>
        <div className="w-full sm:w-40">
          <Select
            aria-label="Filter by severity"
            options={[
              { value: '', label: 'All Severities' },
              { value: 'CRITICAL', label: 'Critical' },
              { value: 'HIGH', label: 'High' },
              { value: 'MEDIUM', label: 'Medium' },
              { value: 'LOW', label: 'Low' },
            ]}
            value={severity}
            onChange={(e) => { setSeverity(e.target.value); setPage(1); }}
          />
        </div>
      </div>

      <DataTable
        columns={columns}
        data={rows}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => refetch()}
        total={data?.meta?.total}
        page={page}
        onPageChange={setPage}
        emptyMessage="No exceptions found"
      />

      <Modal open={!!resolveRow} onClose={() => setResolveRow(null)} title="Resolve Exception" size="sm">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {resolveRow ? `${String(resolveRow.type).replace(/_/g, ' ')} — ${resolveRow.description || ''}` : ''}
          </p>
          <Input
            label="Resolution note *"
            value={resolutionNote}
            onChange={(e) => setResolutionNote(e.target.value)}
            placeholder="How was this resolved?"
          />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setResolveRow(null)}>Cancel</Button>
            <Button
              variant="primary"
              icon={<CheckCircle className="h-4 w-4" />}
              isLoading={resolveMutation.isPending}
              isDisabled={!resolutionNote.trim()}
              onClick={() => resolveRow && resolveMutation.mutate(resolveRow.id)}
            >
              Resolve
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!dismissRow} onClose={() => setDismissRow(null)} title="Dismiss Exception" size="sm">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {dismissRow ? `${String(dismissRow.type).replace(/_/g, ' ')} — ${dismissRow.description || ''}` : ''}
          </p>
          <Input
            label="Dismiss reason *"
            value={dismissReason}
            onChange={(e) => setDismissReason(e.target.value)}
            placeholder="Why is this not actionable?"
          />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setDismissRow(null)}>Cancel</Button>
            <Button
              variant="danger"
              icon={<XCircle className="h-4 w-4" />}
              isLoading={dismissMutation.isPending}
              isDisabled={!dismissReason.trim()}
              onClick={() => dismissRow && dismissMutation.mutate(dismissRow.id)}
            >
              Dismiss
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!assignRow}
        onClose={() => setAssignRow(null)}
        onConfirm={() => {
          if (!assignRow || !currentUser?.id) return;
          assignMutation.mutate(
            { id: assignRow.id, userId: String(currentUser.id) },
            { onSettled: () => setAssignRow(null) },
          );
        }}
        title="Assign exception"
        message="Assign this exception to yourself for follow-up?"
        variant="info"
        confirmLabel="Assign to me"
        isLoading={assignMutation.isPending}
      />
    </div>
  );
}
