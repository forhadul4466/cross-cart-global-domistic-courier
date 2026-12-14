import React, { useMemo, useState } from 'react';
import { useMerchantLookup, usePagination, useWalletTransactions } from '@crosscart/hooks';
import { PageHeader, Card, CardContent, DataTable, Badge, Select, Input } from '@crosscart/ui';
import { ColumnDef } from '@tanstack/react-table';
import { BookOpen, TrendingDown, TrendingUp } from 'lucide-react';
import { money, safeDate } from '../lib/format';

interface WalletTxn {
  id: string;
  type: string;
  amount: number;
  balanceAfter: number;
  reference?: string;
  description?: string;
  status?: string;
  createdAt: string;
  merchant?: { id: string; companyName?: string } | null;
}

const TYPE_OPTIONS = [
  'SETTLEMENT',
  'SETTLEMENT_CREDIT',
  'REFUND',
  'REFUND_DEBIT',
  'TOPUP',
  'WALLET_TOPUP',
  'ADJUSTMENT',
  'WITHDRAWAL',
  'COMMISSION',
];

export default function WalletLedger() {
  const { page, setPage, limit } = usePagination(1, 20);
  const [merchantId, setMerchantId] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const { data: merchantsData } = useMerchantLookup({ limit: 100 });
  const { data, isLoading, isError, refetch } = useWalletTransactions({
    page,
    limit,
    ...(merchantId ? { merchantId } : {}),
    ...(type ? { type } : {}),
    ...(status ? { status } : {}),
    ...(fromDate ? { fromDate } : {}),
    ...(toDate ? { toDate } : {}),
  });

  const transactions: WalletTxn[] = data?.data ?? [];

  const totals = useMemo(() => {
    return transactions.reduce(
      (acc, txn) => {
        const amount = Number(txn.amount || 0);
        if (amount >= 0) acc.credit += amount;
        else acc.debit += Math.abs(amount);
        return acc;
      },
      { credit: 0, debit: 0 },
    );
  }, [transactions]);

  const columns: ColumnDef<WalletTxn>[] = [
    {
      header: 'Merchant',
      id: 'merchant',
      cell: ({ row }) => row.original.merchant?.companyName || '—',
    },
    {
      header: 'Type',
      accessorKey: 'type',
      cell: ({ row }) => <Badge variant="gray">{String(row.original.type || '—').replace(/_/g, ' ')}</Badge>,
    },
    {
      header: 'Amount',
      accessorKey: 'amount',
      cell: ({ row }) => {
        const amount = Number(row.original.amount || 0);
        return (
          <span className={amount < 0 ? 'font-semibold text-red-600' : 'font-semibold text-green-700'}>
            {amount < 0 ? '−' : '+'}{money(Math.abs(amount))}
          </span>
        );
      },
    },
    {
      header: 'Balance After',
      accessorKey: 'balanceAfter',
      cell: ({ row }) => money(row.original.balanceAfter),
    },
    {
      header: 'Reference / Description',
      id: 'reference',
      cell: ({ row }) => (
        <div className="max-w-[260px]">
          <p className="truncate text-sm text-foreground">{row.original.description || row.original.reference || '—'}</p>
          {row.original.reference && row.original.description ? (
            <p className="truncate font-mono text-[11px] text-muted-foreground">{row.original.reference}</p>
          ) : null}
        </div>
      ),
    },
    {
      header: 'Status',
      accessorKey: 'status',
      cell: ({ row }) => <Badge variant={row.original.status === 'COMPLETED' ? 'green' : row.original.status === 'FAILED' ? 'red' : 'yellow'}>{row.original.status || '—'}</Badge>,
    },
    { header: 'Date', accessorKey: 'createdAt', cell: ({ row }) => safeDate(row.original.createdAt, 'MMM d, yyyy HH:mm') },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Merchant Wallet Ledger" subtitle="Every settlement credit, refund debit, top-up and adjustment" />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="flex items-center gap-3">
            <TrendingUp className="h-8 w-8 text-green-600" />
            <div>
              <p className="text-xs text-muted-foreground">Credits on this page</p>
              <p className="text-lg font-semibold text-green-700">{money(totals.credit)}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3">
            <TrendingDown className="h-8 w-8 text-red-600" />
            <div>
              <p className="text-xs text-muted-foreground">Debits on this page</p>
              <p className="text-lg font-semibold text-red-700">{money(totals.debit)}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3">
            <BookOpen className="h-8 w-8 text-primary" />
            <div>
              <p className="text-xs text-muted-foreground">Transactions</p>
              <p className="text-lg font-semibold">{data?.meta?.total ?? 0}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={transactions}
            isLoading={isLoading}
            isError={isError}
            onRetry={refetch}
            total={data?.meta?.total}
            page={page}
            onPageChange={setPage}
            pageSize={limit}
            emptyMessage="No wallet transactions found"
            toolbar={
              <div className="flex w-full flex-col gap-2 xl:flex-row xl:items-center">
                <Select value={merchantId} onChange={(event) => { setMerchantId(event.target.value); setPage(1); }} className="w-full xl:w-52">
                  <option value="">All merchants</option>
                  {(merchantsData?.data ?? []).map((merchant: any) => (
                    <option key={merchant.id} value={merchant.id}>{merchant.companyName || merchant.phone}</option>
                  ))}
                </Select>
                <Select value={type} onChange={(event) => { setType(event.target.value); setPage(1); }} className="w-full xl:w-44">
                  <option value="">All types</option>
                  {TYPE_OPTIONS.map((option) => (
                    <option key={option} value={option}>{option.replace(/_/g, ' ')}</option>
                  ))}
                </Select>
                <Select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className="w-full xl:w-40">
                  <option value="">All statuses</option>
                  <option value="COMPLETED">Completed</option>
                  <option value="PENDING">Pending</option>
                  <option value="FAILED">Failed</option>
                </Select>
                <Input type="date" value={fromDate} onChange={(event) => { setFromDate(event.target.value); setPage(1); }} className="w-full xl:w-40" />
                <Input type="date" value={toDate} onChange={(event) => { setToDate(event.target.value); setPage(1); }} className="w-full xl:w-40" />
              </div>
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}
