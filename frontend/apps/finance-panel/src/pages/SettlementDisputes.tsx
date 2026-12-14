import React, { useMemo, useState } from 'react';
import { useCurrentUser, usePagination, useResolveSettlementDispute, useSettlementDisputes } from '@crosscart/hooks';
import {
  PageHeader, Card, CardContent, DataTable, Badge, Button, Input, Modal, Select, StatCard, toast,
} from '@crosscart/ui';
import { ColumnDef } from '@tanstack/react-table';
import { AlertTriangle, CheckCircle2, Clock, XCircle } from 'lucide-react';
import { UserRole } from '@crosscart/types';
import { money, safeDate } from '../lib/format';

interface DisputeRow {
  id: string;
  disputeNumber: string;
  settlementId: string;
  merchantId: string;
  amount: number;
  reason: string;
  description?: string;
  status: 'OPEN' | 'UNDER_REVIEW' | 'RESOLVED' | 'REJECTED';
  resolutionNote?: string;
  createdAt?: string;
  resolvedAt?: string;
  settlement?: { settlementNumber?: string; netAmount?: number; merchantId?: string } | null;
}

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'OPEN', label: 'Open' },
  { value: 'UNDER_REVIEW', label: 'Under review' },
  { value: 'RESOLVED', label: 'Resolved' },
  { value: 'REJECTED', label: 'Rejected' },
];

const statusVariant = (status?: string) => {
  if (status === 'RESOLVED') return 'green';
  if (status === 'REJECTED') return 'red';
  if (status === 'UNDER_REVIEW') return 'blue';
  return 'amber';
};

export default function SettlementDisputes() {
  const user = useCurrentUser();
  const canResolve =
    user?.role === UserRole.SUPER_ADMIN ||
    user?.role === UserRole.ADMIN ||
    user?.role === UserRole.FINANCE_MANAGER;

  const { page, setPage, limit } = usePagination(1, 20);
  const [status, setStatus] = useState('');
  const [settlementId, setSettlementId] = useState('');
  const [active, setActive] = useState<DisputeRow | null>(null);
  const [resolveForm, setResolveForm] = useState<{ status: 'UNDER_REVIEW' | 'RESOLVED' | 'REJECTED'; resolutionNote: string }>({
    status: 'RESOLVED',
    resolutionNote: '',
  });

  const { data, isLoading, isError, refetch } = useSettlementDisputes({
    page,
    limit,
    ...(status ? { status } : {}),
    ...(settlementId ? { settlementId } : {}),
  });
  const resolve = useResolveSettlementDispute();

  const rows: DisputeRow[] = data?.data ?? [];

  const counts = useMemo(
    () =>
      rows.reduce(
        (acc, row) => {
          if (row.status === 'OPEN') acc.open += 1;
          if (row.status === 'UNDER_REVIEW') acc.review += 1;
          if (row.status === 'RESOLVED') acc.resolved += 1;
          if (row.status === 'REJECTED') acc.rejected += 1;
          return acc;
        },
        { open: 0, review: 0, resolved: 0, rejected: 0 },
      ),
    [rows],
  );

  const openResolve = (row: DisputeRow) => {
    setActive(row);
    setResolveForm({ status: row.status === 'OPEN' ? 'UNDER_REVIEW' : 'RESOLVED', resolutionNote: row.resolutionNote || '' });
  };

  const handleResolve = async () => {
    if (!active) return;
    if (resolveForm.resolutionNote.trim().length < 3) {
      toast.error('A resolution note of at least 3 characters is required');
      return;
    }
    try {
      await resolve.mutateAsync({
        id: active.id,
        data: { status: resolveForm.status, resolutionNote: resolveForm.resolutionNote.trim() },
      });
      toast.success('Settlement dispute updated');
      setActive(null);
      refetch();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to update dispute');
    }
  };

  const columns: ColumnDef<DisputeRow>[] = [
    {
      header: 'Dispute',
      id: 'dispute',
      cell: ({ row }) => (
        <div>
          <p className="font-mono text-xs font-medium text-foreground">{row.original.disputeNumber || row.original.id}</p>
          <p className="text-xs text-muted-foreground">{row.original.reason}</p>
        </div>
      ),
    },
    {
      header: 'Settlement',
      id: 'settlement',
      cell: ({ row }) => (
        <div>
          <p className="font-mono text-xs text-foreground">{row.original.settlement?.settlementNumber || row.original.settlementId}</p>
          <p className="text-xs text-muted-foreground">{row.original.settlement?.netAmount != null ? money(row.original.settlement.netAmount) : ''}</p>
        </div>
      ),
    },
    {
      header: 'Amount',
      accessorKey: 'amount',
      cell: ({ row }) => <span className="font-medium text-foreground">{money(row.original.amount)}</span>,
    },
    {
      header: 'Status',
      accessorKey: 'status',
      cell: ({ row }) => <Badge variant={statusVariant(row.original.status) as any}>{row.original.status.replace(/_/g, ' ')}</Badge>,
    },
    {
      header: 'Raised',
      id: 'createdAt',
      cell: ({ row }) => <span className="text-sm text-muted-foreground">{safeDate(row.original.createdAt, 'MMM d, yyyy HH:mm')}</span>,
    },
    {
      header: 'Actions',
      id: 'actions',
      cell: ({ row }) => {
        if (!canResolve) return <span className="text-xs text-muted-foreground">View only</span>;
        if (row.original.status === 'RESOLVED' || row.original.status === 'REJECTED') {
          return <span className="text-xs text-muted-foreground">{safeDate(row.original.resolvedAt)}</span>;
        }
        return (
          <Button size="sm" variant="outline" onClick={() => openResolve(row.original)}>
            Review
          </Button>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settlement Disputes"
        subtitle="Cross-settlement queue for merchant disputes, payout holds and resolution notes"
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <StatCard label="Open (page)" value={counts.open} icon={<AlertTriangle className="h-5 w-5" />} />
        <StatCard label="Under review (page)" value={counts.review} icon={<Clock className="h-5 w-5" />} />
        <StatCard label="Resolved (page)" value={counts.resolved} icon={<CheckCircle2 className="h-5 w-5" />} />
        <StatCard label="Rejected (page)" value={counts.rejected} icon={<XCircle className="h-5 w-5" />} />
      </div>

      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={rows}
            isLoading={isLoading}
            isError={isError}
            onRetry={refetch}
            total={data?.meta?.total}
            page={page}
            onPageChange={setPage}
            pageSize={limit}
            emptyMessage="No settlement disputes found"
            toolbar={
              <div className="flex flex-col gap-2 sm:flex-row">
                <Select
                  value={status}
                  onChange={(event) => { setStatus(event.target.value); setPage(1); }}
                  className="w-full sm:w-44"
                  options={STATUS_OPTIONS}
                />
                <Input
                  placeholder="Filter by settlement ID"
                  value={settlementId}
                  onChange={(event) => { setSettlementId(event.target.value); setPage(1); }}
                  className="w-full sm:w-72"
                />
              </div>
            }
          />
        </CardContent>
      </Card>

      <Modal
        open={!!active}
        onClose={() => setActive(null)}
        title="Review Settlement Dispute"
        description={active ? `${active.disputeNumber} · ${money(active.amount)}` : ''}
        footer={
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setActive(null)}>Cancel</Button>
            <Button variant="primary" isLoading={resolve.isPending} onClick={handleResolve}>
              Save Decision
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <p className="text-sm font-medium text-foreground">{active?.reason}</p>
            {active?.description ? <p className="mt-1 text-sm text-muted-foreground">{active.description}</p> : null}
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Decision</label>
            <Select
              value={resolveForm.status}
              onChange={(event) => setResolveForm({ ...resolveForm, status: event.target.value as any })}
            >
              <option value="UNDER_REVIEW">Mark under review</option>
              <option value="RESOLVED">Resolve dispute</option>
              <option value="REJECTED">Reject dispute</option>
            </Select>
          </div>
          <Input
            label="Resolution note *"
            value={resolveForm.resolutionNote}
            onChange={(event) => setResolveForm({ ...resolveForm, resolutionNote: event.target.value })}
            placeholder="Explain the decision for the audit trail"
          />
        </div>
      </Modal>
    </div>
  );
}
