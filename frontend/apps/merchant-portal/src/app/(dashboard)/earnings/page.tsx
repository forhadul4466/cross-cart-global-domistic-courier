'use client';

import { useMemo } from 'react';
import { StatCard, DataTable, Tabs, TabList, Tab, TabPanel, Skeleton, EmptyState, toast, Button } from '@crosscart/ui';
import { formatCurrency, formatDate } from '@crosscart/utils';
import { useAuth } from '@crosscart/auth';
import { useMerchantEarnings, useMerchantSettlements, usePagination, useMerchantWallet } from '@crosscart/hooks';
import { supportApi } from '@crosscart/api-client';
import { TrendingUp, DollarSign, Wallet, PieChart } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';

const STATUS_STYLES: Record<string, string> = {
  PENDING: 'bg-amber-50 text-amber-700 border border-amber-200',
  APPROVED: 'bg-muted text-primary border border-border',
  PROCESSING: 'bg-orange-50 text-orange-700 border border-orange-200',
  COMPLETED: 'bg-green-50 text-green-700 border border-green-200',
  FAILED: 'bg-red-50 text-red-700 border border-red-200',
};

export default function EarningsPage() {
  const user = useAuth((s) => s.user);
  const merchantId = user?.merchantId || '';
  const { queryParams, setPage } = usePagination();

  const { data: earnings, isLoading: earningsLoading } = useMerchantEarnings(merchantId);
  const { data: wallet } = useMerchantWallet(merchantId);
  const { data: settlements, isLoading: settlementsLoading, isError: settlementsError, refetch } = useMerchantSettlements(merchantId, queryParams);

  const raiseDispute = async (settlement: any) => {
    try {
      const ticket: any = await supportApi.createTicket({
        subject: `Settlement dispute: ${settlement.settlementNumber}`,
        description: `Merchant disputed settlement ${settlement.settlementNumber} for ${formatCurrency(settlement.netAmount)}. Please review the parcel-level reconciliation.`,
        category: 'PAYMENT',
        priority: 'HIGH',
      });
      toast.success('Dispute opened', `Ticket ${ticket?.ticketNumber || ''} created for support review.`);
    } catch (error: any) {
      toast.error('Could not open dispute', error?.response?.data?.message || 'Please try again');
    }
  };

  const exportSettlements = () => {
    const rows = settlements?.data ?? [];
    if (rows.length === 0) {
      toast.info('No settlements to export');
      return;
    }
    const headers = ['Settlement #', 'Period Start', 'Period End', 'Parcels', 'COD Amount', 'Net Amount', 'Status', 'Created'];
    const lines = [headers.join(',')].concat(
      rows.map((settlement: any) => [
        settlement.settlementNumber,
        settlement.periodStart ? formatDate(settlement.periodStart) : '',
        settlement.periodEnd ? formatDate(settlement.periodEnd) : '',
        settlement.totalParcels ?? 0,
        settlement.totalCodAmount ?? 0,
        settlement.netAmount ?? 0,
        settlement.status,
        settlement.createdAt ? formatDate(settlement.createdAt) : '',
      ].map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',')),
    );
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `settlements-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const columns: ColumnDef<any>[] = useMemo(() => [
    {
      header: 'Settlement #',
      accessorKey: 'settlementNumber',
      cell: ({ row }) => <span className="font-mono text-sm font-medium text-brand-600">{row.original.settlementNumber}</span>,
    },
    {
      header: 'Period',
      accessorKey: 'periodStart',
      cell: ({ row }) => (
        <span className="text-sm text-ink-600">
          {formatDate(row.original.periodStart)} - {formatDate(row.original.periodEnd)}
        </span>
      ),
    },
    {
      header: 'Parcels',
      accessorKey: 'totalParcels',
      cell: ({ row }) => <span className="text-sm font-medium text-ink-900">{row.original.totalParcels}</span>,
    },
    {
      header: 'COD Amount',
      accessorKey: 'totalCodAmount',
      cell: ({ row }) => <span className="text-sm text-ink-600">{formatCurrency(row.original.totalCodAmount)}</span>,
    },
    {
      header: 'Net Amount',
      accessorKey: 'netAmount',
      cell: ({ row }) => <span className="text-sm font-semibold text-ink-900">{formatCurrency(row.original.netAmount)}</span>,
    },
    {
      header: 'Status',
      accessorKey: 'status',
      cell: ({ row }) => (
        <span className={`mp-badge ${STATUS_STYLES[row.original.status] || 'bg-ink-100 text-ink-600'}`}>{row.original.status}</span>
      ),
    },
    {
      header: 'Date',
      accessorKey: 'createdAt',
      cell: ({ row }) => <span className="text-sm text-ink-500">{formatDate(row.original.createdAt)}</span>,
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => (
        <Button size="xs" variant="outline" onClick={() => void raiseDispute(row.original)}>
          Dispute
        </Button>
      ),
    },
  ], []);

  const summary = earnings?.summary || {};
  const breakdown = earnings?.breakdown || {};
  const monthly = earnings?.monthly || [];

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-brand-600">Earnings</p>
        <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink-900">Earnings</h1>
        <p className="mt-1 text-sm text-ink-500">Track your revenue and settlements.</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Earnings"
          value={earningsLoading ? '-' : formatCurrency(summary.totalEarnings)}
          icon={<DollarSign className="h-5 w-5" />}
          trend="up"
          trendValue={`${summary.deliveredParcels ?? 0} delivered`}
        />
        <StatCard
          label="Wallet Balance"
          value={earningsLoading ? '-' : formatCurrency(wallet?.balance ?? earnings?.wallet?.balance ?? 0)}
          icon={<Wallet className="h-5 w-5" />}
          trendValue={`${formatCurrency(wallet?.pendingBalance ?? 0)} pending`}
        />
        <StatCard
          label="Pending Settlement"
          value={earningsLoading ? '-' : formatCurrency(summary.pendingSettlement ?? earnings?.wallet?.pendingBalance ?? 0)}
          icon={<TrendingUp className="h-5 w-5" />}
        />
        <StatCard
          label="Total Settled"
          value={earningsLoading ? '-' : formatCurrency(summary.totalSettled)}
          icon={<PieChart className="h-5 w-5" />}
          trendValue={`${summary.settledCount ?? 0} settlements`}
        />
      </div>

      <Tabs defaultValue="settlements">
        <TabList>
          <Tab value="settlements">Settlements</Tab>
          <Tab value="breakdown">Breakdown</Tab>
          <Tab value="monthly">Monthly Trend</Tab>
        </TabList>

        <TabPanel value="settlements">
          <div className="mp-card overflow-hidden">
            <div className="border-b border-ink-100 p-5">
              <h3 className="text-base font-semibold text-ink-900">Settlement History</h3>
            </div>
            <DataTable
              columns={columns}
              data={settlements?.data || []}
              isLoading={settlementsLoading}
              isError={settlementsError}
              onRetry={refetch}
              total={settlements?.meta?.total}
              page={settlements?.meta?.page || 1}
              onPageChange={setPage}
              pageSize={20}
              onExport={exportSettlements}
              emptyMessage="No settlements yet."
            />
          </div>
        </TabPanel>

        <TabPanel value="breakdown">
          <div className="mp-card p-6">
            <h3 className="mb-5 text-base font-semibold text-ink-900">Earnings Breakdown</h3>
            {earningsLoading ? (
              <div className="space-y-3"><Skeleton className="h-10 w-full rounded-xl" /><Skeleton className="h-10 w-full rounded-xl" /><Skeleton className="h-10 w-full rounded-xl" /></div>
            ) : (
              <div className="space-y-4">
                <div className="flex justify-between rounded-lg bg-ink-50 px-4 py-3">
                  <span className="text-sm text-ink-600">Delivery Charges Collected</span>
                  <span className="text-sm font-medium text-ink-900">{formatCurrency(breakdown.deliveryCharge)}</span>
                </div>
                <div className="flex justify-between px-4 py-1">
                  <span className="text-sm text-ink-600">COD Fees</span>
                  <span className="text-sm font-medium text-red-600">-{formatCurrency(breakdown.codFee)}</span>
                </div>
                <div className="flex justify-between px-4 py-1">
                  <span className="text-sm text-ink-600">VAT</span>
                  <span className="text-sm font-medium text-red-600">-{formatCurrency(breakdown.vatAmount)}</span>
                </div>
                <div className="flex justify-between px-4 py-1">
                  <span className="text-sm text-ink-600">COD Collected</span>
                  <span className="text-sm font-medium text-ink-900">{formatCurrency(breakdown.codCollected)}</span>
                </div>
                <div className="mt-2 flex justify-between rounded-xl border border-brand-200 bg-brand-50 px-4 py-4">
                  <span className="text-sm font-semibold text-ink-900">Net Earnings</span>
                  <span className="text-base font-bold text-brand-700">{formatCurrency(breakdown.netAfterCharges)}</span>
                </div>
              </div>
            )}
          </div>
        </TabPanel>

        <TabPanel value="monthly">
          <div className="mp-card p-6">
            <h3 className="mb-5 text-base font-semibold text-ink-900">Monthly Earnings</h3>
            {earningsLoading ? (
              <div className="space-y-3"><Skeleton className="h-10 w-full rounded-xl" /><Skeleton className="h-10 w-full rounded-xl" /></div>
            ) : monthly.length ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {monthly.map((m: any, i: number) => (
                  <div key={i} className="flex items-center justify-between rounded-xl border border-ink-200 p-4">
                    <span className="text-sm font-medium text-ink-600">{m.label}</span>
                    <span className="text-sm font-bold text-ink-900">{formatCurrency(m.total)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState title="No earnings yet" description="Your monthly earnings will show here once you start shipping." />
            )}
          </div>
        </TabPanel>
      </Tabs>
    </div>
  );
}
