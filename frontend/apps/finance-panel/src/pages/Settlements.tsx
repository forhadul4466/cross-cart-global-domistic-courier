import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useSettlements, usePagination, useMerchantLookup } from '@crosscart/hooks';
import { PageHeader, DataTable, Badge, Card, CardContent, Select } from '@crosscart/ui';
import { ColumnDef } from '@tanstack/react-table';
import { merchantLabel, money, safeDate, settlementAmount, settlementCod, settlementParcels } from '../lib/format';

interface SettlementRow {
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

const statusColors: Record<string, string> = {
  PENDING: 'bg-yellow-100 text-yellow-800',
  APPROVED: 'bg-muted text-foreground',
  PROCESSING: 'bg-purple-100 text-purple-800',
  PARTIALLY_PAID: 'bg-amber-100 text-amber-800',
  COMPLETED: 'bg-green-100 text-green-800',
  FAILED: 'bg-red-100 text-red-800',
};

export default function Settlements() {
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = React.useState<string>('');
  const [merchantFilter, setMerchantFilter] = React.useState<string>('');
  const { page, setPage, limit } = usePagination(1, 20);

  const { data, isLoading, isError, refetch } = useSettlements({
    page,
    limit,
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(merchantFilter ? { merchantId: merchantFilter } : {}),
  });
  const settlements: SettlementRow[] = data?.data ?? [];
  const { data: merchantsData } = useMerchantLookup({ limit: 100 });

  const columns: ColumnDef<SettlementRow>[] = [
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
      header: 'Period',
      accessorKey: 'periodStart',
      cell: ({ row }) => `${safeDate(row.original.periodStart, 'MMM d')} - ${safeDate(row.original.periodEnd, 'MMM d, yyyy')}`,
    },
    {
      header: 'Created',
      accessorKey: 'createdAt',
      cell: ({ row }) => safeDate(row.original.createdAt),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="All Settlements" subtitle="View and manage all merchant settlements" />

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
            toolbar={
              <div className="flex flex-col gap-2 sm:flex-row">
                <Select
                  value={statusFilter}
                  onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                  className="w-full sm:w-40"
                >
                  <option value="">All Statuses</option>
                  <option value="PENDING">Pending</option>
                  <option value="APPROVED">Approved</option>
                  <option value="PROCESSING">Processing</option>
                  <option value="PARTIALLY_PAID">Partially paid</option>
                  <option value="COMPLETED">Completed</option>
                  <option value="FAILED">Failed</option>
                </Select>
                <Select
                  value={merchantFilter}
                  onChange={(e) => { setMerchantFilter(e.target.value); setPage(1); }}
                  className="w-full sm:w-56"
                >
                  <option value="">All Merchants</option>
                  {(merchantsData?.data ?? []).map((m: any) => (
                    <option key={m.id} value={m.id}>{m.companyName || m.tradeName || m.phone}</option>
                  ))}
                </Select>
              </div>
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}
