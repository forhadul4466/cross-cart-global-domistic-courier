import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSettlements, usePagination, useCurrentUser } from '@crosscart/hooks';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { settlementApi } from '@crosscart/api-client';
import { PageHeader, DataTable, Badge, Card, CardContent, Button, ConfirmDialog, toast } from '@crosscart/ui';
import { UserRole } from '@crosscart/types';
import { CheckCircle } from 'lucide-react';
import { ColumnDef } from '@tanstack/react-table';
import { merchantLabel, money, safeDate, settlementAmount, settlementCod, settlementParcels } from '../lib/format';

interface SettlementRecord {
  id: string;
  settlementNumber: string;
  merchantId: string;
  merchant: { id: string; companyName?: string; phone?: string } | null;
  totalParcels: number;
  totalCodAmount: number;
  netAmount: number;
  status: string;
  periodStart: string;
  periodEnd: string;
  processedAt: string;
  createdAt: string;
  paymentMethod?: string;
  paymentReference?: string;
}

const statusColors: Record<string, string> = {
  COMPLETED: 'bg-green-100 text-green-800',
  FAILED: 'bg-red-100 text-red-800',
  PROCESSING: 'bg-purple-100 text-purple-800',
  PARTIALLY_PAID: 'bg-amber-100 text-amber-800',
};

export default function SettlementHistory() {
  const navigate = useNavigate();
  const { page, setPage, limit } = usePagination(1, 20);
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  // Only these roles may call POST /settlement/:id/pay.
  const canComplete =
    user?.role === UserRole.SUPER_ADMIN || user?.role === UserRole.ADMIN || user?.role === UserRole.FINANCE_MANAGER;
  const [payTarget, setPayTarget] = useState<SettlementRecord | null>(null);

  const { data, isLoading, isError, refetch } = useSettlements({
    status: 'COMPLETED,FAILED,PROCESSING,PARTIALLY_PAID',
    page,
    limit,
  });
  const settlements: SettlementRecord[] = data?.data ?? [];

  // Rescues settlements stranded in PROCESSING (claim made, payout never
  // completed): completes the wallet credit exactly once.
  const markPaidMutation = useMutation({
    mutationFn: (id: string) => settlementApi.markPaid(id, {
      ...(payTarget?.paymentMethod ? { paymentMethod: payTarget.paymentMethod } : {}),
      ...(payTarget?.paymentReference ? { paymentReference: payTarget.paymentReference } : {}),
    }),
    onSuccess: () => {
      toast.success('Settlement marked as paid');
      setPayTarget(null);
      queryClient.invalidateQueries({ queryKey: ['settlements'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to mark settlement as paid');
    },
  });

  const columns: ColumnDef<SettlementRecord>[] = [
    { header: 'Settlement #', accessorKey: 'settlementNumber', enableSorting: true },
    {
      header: 'Merchant',
      accessorKey: 'merchant.companyName',
      enableSorting: true,
      cell: ({ row }) => merchantLabel(row.original),
    },
    { header: 'Parcels', accessorKey: 'totalParcels', enableSorting: true, cell: ({ row }) => settlementParcels(row.original) },
    {
      header: 'COD Amount',
      accessorKey: 'totalCodAmount',
      enableSorting: true,
      cell: ({ row }) => money(settlementCod(row.original)),
    },
    {
      header: 'Net Amount',
      accessorKey: 'netAmount',
      enableSorting: true,
      cell: ({ row }) => money(settlementAmount(row.original)),
    },
    {
      header: 'Status',
      accessorKey: 'status',
      cell: ({ row }) => <Badge className={statusColors[row.original.status] ?? ''}>{row.original.status}</Badge>,
    },
    {
      header: 'Payment',
      id: 'payment',
      cell: ({ row }) => row.original.paymentMethod
        ? `${row.original.paymentMethod.replace('_', ' ')}${row.original.paymentReference ? ` · ${row.original.paymentReference}` : ''}`
        : '—',
    },
    {
      header: 'Processed',
      accessorKey: 'processedAt',
      enableSorting: true,
      cell: ({ row }) => safeDate(row.original.processedAt, 'MMM d, yyyy HH:mm'),
    },
    {
      header: 'Created',
      accessorKey: 'createdAt',
      cell: ({ row }) => safeDate(row.original.createdAt),
    },
    {
      header: 'Actions',
      id: 'actions',
      cell: ({ row }) =>
        canComplete && row.original.status === 'PROCESSING' ? (
          <Button
            size="sm"
            variant="success"
            icon={<CheckCircle className="h-4 w-4" />}
            onClick={() => setPayTarget(row.original)}
          >
            Mark as Paid
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Settlement History" subtitle="View completed and past settlements" />

      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={settlements}
            isLoading={isLoading}
            isError={isError}
            onRetry={refetch}
            total={data?.meta?.total}
            page={page}
            onPageChange={setPage}
            pageSize={limit}
            onRowClick={(row) => navigate(`/settlements/${row.id}`)}
          />
        </CardContent>
      </Card>

      <ConfirmDialog
        open={!!payTarget}
        onClose={() => setPayTarget(null)}
        onConfirm={() => payTarget && markPaidMutation.mutate(payTarget.id)}
        title="Mark settlement as paid"
        message={`Release ${money(payTarget ? settlementAmount(payTarget) : 0)} to ${payTarget ? merchantLabel(payTarget) : 'the merchant'}? The wallet is credited once and cannot be reversed.`}
        variant="info"
        confirmLabel="Mark as Paid"
        isLoading={markPaidMutation.isPending}
      />
    </div>
  );
}
