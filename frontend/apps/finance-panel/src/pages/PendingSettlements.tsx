import React, { useState } from 'react';
import { useSettlements, useApproveSettlement, usePagination } from '@crosscart/hooks';
import { PageHeader, DataTable, Card, CardContent, Button, ConfirmDialog, toast } from '@crosscart/ui';
import { ColumnDef } from '@tanstack/react-table';
import { CheckCircle } from 'lucide-react';
import { merchantLabel, money, safeDate, settlementAmount, settlementCod, settlementParcels } from '../lib/format';

interface PendingSettlement {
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
  createdAt: string;
}

export default function PendingSettlements() {
  const { page, setPage, limit } = usePagination(1, 20);
  const [approveTarget, setApproveTarget] = useState<PendingSettlement | null>(null);
  const { data, isLoading, isError, refetch } = useSettlements({ status: 'PENDING', page, limit });
  const approveMutation = useApproveSettlement();

  const settlements: PendingSettlement[] = data?.data ?? [];

  const handleApprove = async () => {
    if (!approveTarget) return;
    try {
      await approveMutation.mutateAsync(approveTarget.id);
      toast.success('Settlement approved successfully');
      setApproveTarget(null);
      refetch();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to approve settlement');
    }
  };

  const columns: ColumnDef<PendingSettlement>[] = [
    { header: 'Settlement #', accessorKey: 'settlementNumber' },
    {
      header: 'Merchant',
      accessorKey: 'merchant.companyName',
      cell: ({ row }) => merchantLabel(row.original),
    },
    { header: 'Parcels', accessorKey: 'totalParcels', cell: ({ row }) => settlementParcels(row.original) },
    {
      header: 'COD Amount',
      accessorKey: 'totalCodAmount',
      cell: ({ row }) => money(settlementCod(row.original)),
    },
    {
      header: 'Net Amount',
      accessorKey: 'netAmount',
      cell: ({ row }) => money(settlementAmount(row.original)),
    },
    {
      header: 'Period',
      accessorKey: 'periodStart',
      cell: ({ row }) => `${safeDate(row.original.periodStart, 'MMM d')} - ${safeDate(row.original.periodEnd, 'MMM d, yyyy')}`,
    },
    {
      header: 'Created',
      accessorKey: 'createdAt',
      cell: ({ row }) => safeDate(row.original.createdAt),
    },
    {
      header: 'Actions',
      id: 'actions',
      cell: ({ row }) => (
        <Button
          size="sm"
          variant="success"
          icon={<CheckCircle className="h-4 w-4" />}
          onClick={() => setApproveTarget(row.original)}
          loading={approveMutation.isPending}
        >
          Approve
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pending Settlements"
        subtitle="Review and approve pending merchant settlements"
      />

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
          />
        </CardContent>
      </Card>

      <ConfirmDialog
        open={!!approveTarget}
        onClose={() => setApproveTarget(null)}
        onConfirm={handleApprove}
        title="Approve settlement"
        message={`Approve ${approveTarget?.settlementNumber ?? ''} for ${money(approveTarget ? settlementAmount(approveTarget) : 0)}? This allows the finance team to pay it out.`}
        confirmLabel="Approve Settlement"
        isLoading={approveMutation.isPending}
      />
    </div>
  );
}
