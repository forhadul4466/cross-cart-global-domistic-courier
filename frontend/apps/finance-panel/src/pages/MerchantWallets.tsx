import React, { useState } from 'react';
import {
  useAdjustMerchantWallet, useCurrentUser, useMerchantWallets, usePagination, useTopUpMerchantWallet,
} from '@crosscart/hooks';
import {
  PageHeader, Card, CardContent, DataTable, Badge, Button, Input, Modal, Select, StatCard, toast,
} from '@crosscart/ui';
import { ColumnDef } from '@tanstack/react-table';
import { ArrowDownCircle, ArrowUpCircle, PlusCircle, Wallet } from 'lucide-react';
import { UserRole } from '@crosscart/types';
import { money, safeDate } from '../lib/format';

interface MerchantWalletRow {
  id: string;
  merchantId: string;
  balance: number;
  pendingBalance?: number;
  totalCharges?: number;
  totalSettled?: number;
  totalCodCollected?: number;
  lastTransactionAt?: string;
  updatedAt?: string;
  merchant?: { id?: string; companyName?: string; tradeName?: string; phone?: string; email?: string } | null;
}

const TOPUP_METHODS = ['BKASH', 'NAGAD', 'BANK', 'CASH', 'MANUAL'];

export default function MerchantWallets() {
  const user = useCurrentUser();
  const canWrite =
    user?.role === UserRole.SUPER_ADMIN ||
    user?.role === UserRole.ADMIN ||
    user?.role === UserRole.FINANCE_MANAGER;

  const { page, setPage, limit } = usePagination(1, 20);
  const [search, setSearch] = useState('');
  const [minBalance, setMinBalance] = useState('');
  const [maxBalance, setMaxBalance] = useState('');
  const [active, setActive] = useState<MerchantWalletRow | null>(null);
  const [mode, setMode] = useState<'topup' | 'adjust' | null>(null);
  const [topupForm, setTopupForm] = useState({ amount: '', method: 'BKASH', reference: '', note: '' });
  const [adjustForm, setAdjustForm] = useState({ amount: '', type: 'ADMIN_ADJUST', reason: '' });

  const { data, isLoading, isError, refetch } = useMerchantWallets({
    page,
    limit,
    ...(search ? { search } : {}),
    ...(minBalance ? { minBalance } : {}),
    ...(maxBalance ? { maxBalance } : {}),
  });
  const topUp = useTopUpMerchantWallet();
  const adjust = useAdjustMerchantWallet();

  const wallets: MerchantWalletRow[] = data?.data ?? [];

  const openTopup = (wallet: MerchantWalletRow) => {
    setActive(wallet);
    setMode('topup');
    setTopupForm({ amount: '', method: 'BKASH', reference: '', note: '' });
  };

  const openAdjust = (wallet: MerchantWalletRow) => {
    setActive(wallet);
    setMode('adjust');
    setAdjustForm({ amount: '', type: 'ADMIN_ADJUST', reason: '' });
  };

  const handleTopup = async () => {
    if (!active) return;
    const amount = Number(topupForm.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Enter a valid top-up amount');
      return;
    }
    try {
      await topUp.mutateAsync({
        merchantId: active.merchantId,
        data: {
          amount,
          method: topupForm.method,
          ...(topupForm.reference ? { reference: topupForm.reference } : {}),
          ...(topupForm.note ? { note: topupForm.note } : {}),
        },
      });
      toast.success('Merchant wallet topped up');
      setMode(null);
      setActive(null);
      refetch();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to top up wallet');
    }
  };

  const handleAdjust = async () => {
    if (!active) return;
    const amount = Number(adjustForm.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Enter a valid adjustment amount');
      return;
    }
    if (adjustForm.reason.trim().length < 3) {
      toast.error('A reason of at least 3 characters is required');
      return;
    }
    try {
      await adjust.mutateAsync({
        merchantId: active.merchantId,
        data: {
          amount,
          type: adjustForm.type as 'ADMIN_ADJUST' | 'ADMIN_DEDUCT',
          reason: adjustForm.reason.trim(),
        },
      });
      toast.success('Merchant wallet adjusted');
      setMode(null);
      setActive(null);
      refetch();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to adjust wallet');
    }
  };

  const columns: ColumnDef<MerchantWalletRow>[] = [
    {
      header: 'Merchant',
      id: 'merchant',
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-foreground">
            {row.original.merchant?.companyName || row.original.merchant?.tradeName || 'Unknown merchant'}
          </p>
          <p className="text-xs text-muted-foreground">
            {row.original.merchant?.phone || row.original.merchant?.email || row.original.merchantId}
          </p>
        </div>
      ),
    },
    {
      header: 'Balance',
      accessorKey: 'balance',
      cell: ({ row }) => (
        <span className="font-semibold text-foreground">{money(row.original.balance)}</span>
      ),
    },
    {
      header: 'Pending',
      accessorKey: 'pendingBalance',
      cell: ({ row }) => money(row.original.pendingBalance),
    },
    {
      header: 'Lifetime charges',
      accessorKey: 'totalCharges',
      cell: ({ row }) => money(row.original.totalCharges),
    },
    {
      header: 'Last activity',
      accessorKey: 'lastTransactionAt',
      cell: ({ row }) => safeDate(row.original.lastTransactionAt || row.original.updatedAt, 'MMM d, yyyy HH:mm'),
    },
    {
      header: 'Actions',
      id: 'actions',
      cell: ({ row }) => {
        if (!canWrite) return <span className="text-xs text-muted-foreground">View only</span>;
        return (
          <div className="flex items-center gap-1">
            <Button size="sm" variant="success" icon={<PlusCircle className="h-4 w-4" />} onClick={() => openTopup(row.original)}>
              Top up
            </Button>
            <Button size="sm" variant="outline" icon={<ArrowUpCircle className="h-4 w-4" />} onClick={() => openAdjust(row.original)}>
              Adjust
            </Button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Merchant Wallets"
        subtitle="Prepaid balances, offline top-ups and audited manual corrections"
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Wallets on this page" value={wallets.length} icon={<Wallet className="h-5 w-5" />} />
        <StatCard
          label="Total balance (page)"
          value={money(wallets.reduce((sum, wallet) => sum + Number(wallet.balance || 0), 0))}
          icon={<ArrowDownCircle className="h-5 w-5" />}
        />
        <StatCard
          label="Pending balance (page)"
          value={money(wallets.reduce((sum, wallet) => sum + Number(wallet.pendingBalance || 0), 0))}
          icon={<ArrowUpCircle className="h-5 w-5" />}
        />
      </div>

      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={wallets}
            isLoading={isLoading}
            isError={isError}
            onRetry={refetch}
            total={data?.meta?.total}
            page={page}
            onPageChange={setPage}
            pageSize={limit}
            emptyMessage="No merchant wallets found"
            toolbar={
              <div className="flex w-full flex-col gap-2 xl:flex-row xl:items-center">
                <Input
                  placeholder="Search company, phone or email"
                  value={search}
                  onChange={(event) => { setSearch(event.target.value); setPage(1); }}
                  className="w-full xl:w-64"
                />
                <Input
                  type="number"
                  min={0}
                  placeholder="Min balance"
                  value={minBalance}
                  onChange={(event) => { setMinBalance(event.target.value); setPage(1); }}
                  className="w-full xl:w-40"
                />
                <Input
                  type="number"
                  min={0}
                  placeholder="Max balance"
                  value={maxBalance}
                  onChange={(event) => { setMaxBalance(event.target.value); setPage(1); }}
                  className="w-full xl:w-40"
                />
              </div>
            }
          />
        </CardContent>
      </Card>

      <Modal
        open={mode === 'topup' && !!active}
        onClose={() => { setMode(null); setActive(null); }}
        title="Top Up Merchant Wallet"
        description={active ? `${active.merchant?.companyName || active.merchantId} — current balance ${money(active.balance)}` : ''}
        footer={
          <>
            <Button variant="outline" onClick={() => { setMode(null); setActive(null); }}>Cancel</Button>
            <Button variant="success" isLoading={topUp.isPending} icon={<PlusCircle className="h-4 w-4" />} onClick={handleTopup}>
              Credit Wallet
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Amount *"
              type="number"
              min={0}
              step="0.01"
              value={topupForm.amount}
              onChange={(event) => setTopupForm({ ...topupForm, amount: event.target.value })}
            />
            <div>
              <label className="mb-1 block text-sm font-medium">Payment method</label>
              <Select value={topupForm.method} onChange={(event) => setTopupForm({ ...topupForm, method: event.target.value })}>
                {TOPUP_METHODS.map((method) => <option key={method} value={method}>{method}</option>)}
              </Select>
            </div>
          </div>
          <Input
            label="Payment reference"
            value={topupForm.reference}
            onChange={(event) => setTopupForm({ ...topupForm, reference: event.target.value })}
            placeholder="bKash TrxID / bank slip number"
          />
          <Input
            label="Note"
            value={topupForm.note}
            onChange={(event) => setTopupForm({ ...topupForm, note: event.target.value })}
            placeholder="Optional internal note"
          />
        </div>
      </Modal>

      <Modal
        open={mode === 'adjust' && !!active}
        onClose={() => { setMode(null); setActive(null); }}
        title="Adjust Merchant Wallet"
        description={active ? `${active.merchant?.companyName || active.merchantId} — current balance ${money(active.balance)}` : ''}
        footer={
          <>
            <Button variant="outline" onClick={() => { setMode(null); setActive(null); }}>Cancel</Button>
            <Button
              variant={adjustForm.type === 'ADMIN_DEDUCT' ? 'danger' : 'primary'}
              isLoading={adjust.isPending}
              onClick={handleAdjust}
            >
              {adjustForm.type === 'ADMIN_DEDUCT' ? 'Debit Wallet' : 'Credit Wallet'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Amount *"
              type="number"
              min={0}
              step="0.01"
              value={adjustForm.amount}
              onChange={(event) => setAdjustForm({ ...adjustForm, amount: event.target.value })}
            />
            <div>
              <label className="mb-1 block text-sm font-medium">Direction *</label>
              <Select value={adjustForm.type} onChange={(event) => setAdjustForm({ ...adjustForm, type: event.target.value })}>
                <option value="ADMIN_ADJUST">Credit (ADMIN ADJUST)</option>
                <option value="ADMIN_DEDUCT">Debit (ADMIN DEDUCT)</option>
              </Select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Reason *</label>
            <textarea
              value={adjustForm.reason}
              onChange={(event) => setAdjustForm({ ...adjustForm, reason: event.target.value })}
              rows={3}
              className="w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none"
              placeholder="Explain why this manual correction is needed (audited)"
            />
          </div>
          <Badge variant="yellow">Every adjustment is written to the audit log and wallet ledger.</Badge>
        </div>
      </Modal>
    </div>
  );
}
