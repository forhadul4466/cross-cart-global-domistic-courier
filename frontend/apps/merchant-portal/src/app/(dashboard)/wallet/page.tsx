'use client';

import { useMemo, useState } from 'react';
import { StatCard, DataTable, Tabs, TabList, Tab, TabPanel, Modal, Input, toast } from '@crosscart/ui';
import { formatDate, formatCurrency } from '@crosscart/utils';
import { useAuth } from '@crosscart/auth';
import { useMerchantWallet, useMerchantSettlements, useMerchantInvoices, usePagination, useCreateTicket } from '@crosscart/hooks';
import { Wallet, RefreshCw, Plus, PiggyBank, Landmark, Loader2 } from 'lucide-react';
import { ManualTopUpDialog } from '@/components/ManualTopUpDialog';
import type { ColumnDef } from '@tanstack/react-table';

const STATUS_STYLES: Record<string, string> = {
  PENDING: 'bg-amber-50 text-amber-700 border border-amber-200',
  APPROVED: 'bg-muted text-primary border border-border',
  PROCESSING: 'bg-orange-50 text-orange-700 border border-orange-200',
  COMPLETED: 'bg-green-50 text-green-700 border border-green-200',
  FAILED: 'bg-red-50 text-red-700 border border-red-200',
};

export default function WalletPage() {
  const user = useAuth((s) => s.user);
  const merchantId = user?.merchantId || '';
  const { data: wallet, isLoading, isError: walletError } = useMerchantWallet(merchantId);
  const [showWithdraw, setShowWithdraw] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [showTopUp, setShowTopUp] = useState(false);

  const { queryParams: settlementParams, setPage: setSettlementPage } = usePagination(1, 10);
  const { queryParams: invoiceParams, setPage: setInvoicePage } = usePagination(1, 10);

  const { data: settlements, isLoading: settlementsLoading, isError: settlementsError } = useMerchantSettlements(merchantId, settlementParams);
  const { data: invoices, isLoading: invoicesLoading, isError: invoicesError } = useMerchantInvoices(merchantId, invoiceParams);
  const createPayoutRequest = useCreateTicket();

  const settlementColumns: ColumnDef<any>[] = useMemo(() => [
    {
      header: 'Settlement #',
      accessorKey: 'settlementNumber',
      cell: ({ row }) => <span className="font-mono text-sm font-medium text-brand-600">{row.original.settlementNumber}</span>,
    },
    {
      header: 'Period',
      accessorKey: 'periodStart',
      cell: ({ row }) => (
        <span className="text-sm text-ink-600">{formatDate(row.original.periodStart)} - {formatDate(row.original.periodEnd)}</span>
      ),
    },
    {
      header: 'COD',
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
  ], []);

  const invoiceColumns: ColumnDef<any>[] = useMemo(() => [
    {
      header: 'Invoice #',
      accessorKey: 'invoiceNumber',
      cell: ({ row }) => <span className="font-mono text-sm font-medium text-brand-600">{row.original.invoiceNumber}</span>,
    },
    {
      header: 'Period',
      accessorKey: 'periodStart',
      cell: ({ row }) => (
        <span className="text-sm text-ink-600">{formatDate(row.original.periodStart)} - {formatDate(row.original.periodEnd)}</span>
      ),
    },
    {
      header: 'Total',
      accessorKey: 'totalAmount',
      cell: ({ row }) => <span className="text-sm font-semibold text-ink-900">{formatCurrency(row.original.totalAmount)}</span>,
    },
    {
      header: 'Status',
      accessorKey: 'status',
      cell: ({ row }) => (
        <span className={`mp-badge ${STATUS_STYLES[row.original.status] || 'bg-ink-100 text-ink-600'}`}>{row.original.status || 'ISSUED'}</span>
      ),
    },
    {
      header: 'Date',
      accessorKey: 'createdAt',
      cell: ({ row }) => <span className="text-sm text-ink-500">{formatDate(row.original.createdAt)}</span>,
    },
  ], []);

  const handleWithdraw = async () => {
    const amount = Number(withdrawAmount);
    const available = Number(wallet?.balance ?? 0);
    if (isNaN(amount) || amount <= 0) { toast.error('Enter a valid amount'); return; }
    if (amount > available) {
      toast.error('Amount exceeds balance', `You can request up to ${formatCurrency(available)}.`);
      return;
    }
    try {
      // Merchant payouts are processed by the finance team; the merchant-facing
      // API has no self-service settlement endpoint, so file a tracked request.
      await createPayoutRequest.mutateAsync({
        subject: `Payout request — ${formatCurrency(amount)}`,
        description: [
          `Merchant requested a payout of ${formatCurrency(amount)}.`,
          `Available wallet balance: ${formatCurrency(available)}.`,
          merchantId ? `Merchant ID: ${merchantId}` : '',
        ].filter(Boolean).join('\n'),
        category: 'PAYMENT',
        priority: 'HIGH',
      });
      toast.success('Payout request submitted', 'Our finance team will process it and update you here.');
      setShowWithdraw(false);
      setWithdrawAmount('');
    } catch (err: any) {
      toast.error('Payout request failed', err?.response?.data?.message || 'Please try again');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-brand-600">Wallet</p>
        <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink-900">Wallet</h1>
        <p className="mt-1 text-sm text-ink-500">Manage your balance, settlements and invoices.</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Current Balance"
          value={isLoading ? '-' : formatCurrency(wallet?.balance || 0)}
          icon={<Wallet className="h-5 w-5" />}
        />
        <StatCard
          label="Pending Balance"
          value={isLoading ? '-' : formatCurrency(wallet?.pendingBalance || 0)}
          icon={<RefreshCw className="h-5 w-5" />}
        />
        <StatCard
          label="Total COD Collected"
          value={isLoading ? '-' : formatCurrency(wallet?.totalCodCollected || 0)}
          icon={<PiggyBank className="h-5 w-5" />}
        />
        <StatCard
          label="Total Settled"
          value={isLoading ? '-' : formatCurrency(wallet?.totalSettled || 0)}
          icon={<Landmark className="h-5 w-5" />}
        />
      </div>

      <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-end">
        <p className="text-xs text-ink-500 sm:mr-2">
          Payouts are reviewed and processed by our finance team.
        </p>
        <button onClick={() => setShowTopUp(true)} className="mp-btn-secondary">
          <Plus className="h-4 w-4" /> Add Money
        </button>
        <button onClick={() => setShowWithdraw(true)} className="mp-btn-primary">
          <Plus className="h-4 w-4" /> Request Payout
        </button>
      </div>

      <Tabs defaultValue="settlements">
        <TabList>
          <Tab value="settlements">Settlements</Tab>
          <Tab value="invoices">Invoices</Tab>
        </TabList>

        <TabPanel value="settlements">
          <div className="mp-card overflow-hidden">
            <div className="border-b border-ink-100 p-5">
              <h3 className="text-base font-semibold text-ink-900">Settlement History</h3>
            </div>
            <DataTable
              columns={settlementColumns}
              data={settlements?.data || []}
              isLoading={settlementsLoading}
              isError={settlementsError}
              errorMessage="Could not load settlements."
              total={settlements?.meta?.total}
              page={settlements?.meta?.page || 1}
              onPageChange={setSettlementPage}
              pageSize={10}
              emptyMessage={walletError ? 'Wallet data is unavailable right now.' : 'No settlements yet. Request a withdrawal to get started.'}
            />
          </div>
        </TabPanel>

        <TabPanel value="invoices">
          <div className="mp-card overflow-hidden">
            <div className="border-b border-ink-100 p-5">
              <h3 className="text-base font-semibold text-ink-900">Invoices</h3>
            </div>
            <DataTable
              columns={invoiceColumns}
              data={invoices?.data || []}
              isLoading={invoicesLoading}
              isError={invoicesError}
              errorMessage="Could not load invoices."
              total={invoices?.meta?.total}
              page={invoices?.meta?.page || 1}
              onPageChange={setInvoicePage}
              pageSize={10}
              emptyMessage="No invoices yet."
            />
          </div>
        </TabPanel>
      </Tabs>

      <ManualTopUpDialog open={showTopUp} merchantId={merchantId} onClose={() => setShowTopUp(false)} />

      <Modal
        open={showWithdraw}
        onClose={() => setShowWithdraw(false)}
        title="Request Payout"
        description="Enter the amount you want paid out. Our finance team will contact you to confirm the bank details."
        footer={
          <div className="flex justify-end gap-3">
            <button onClick={() => setShowWithdraw(false)} className="mp-btn-secondary">Cancel</button>
            <button onClick={handleWithdraw} disabled={createPayoutRequest.isPending} className="mp-btn-primary">
              {createPayoutRequest.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {createPayoutRequest.isPending ? 'Submitting...' : 'Submit Request'}
            </button>
          </div>
        }
      >
        <Input
          label="Amount (৳)"
          type="number"
          placeholder="Enter amount"
          value={withdrawAmount}
          onChange={(e) => setWithdrawAmount(e.target.value)}
        />
        <p className="mt-2 text-sm text-ink-500">
          Available balance: {formatCurrency(wallet?.balance || 0)}
        </p>
      </Modal>
    </div>
  );
}
