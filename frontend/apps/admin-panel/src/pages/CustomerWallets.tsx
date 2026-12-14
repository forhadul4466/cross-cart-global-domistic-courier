import React, { useState } from 'react';
import { useQuery, useQueries, useMutation, useQueryClient } from '@tanstack/react-query';
import { customerWalletApi, usersApi } from '@crosscart/api-client';
import { useDebounce } from '@crosscart/hooks';
import {
  PageHeader, Button, Badge, Modal, DataTable, Input, Select, Spinner, toast,
} from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import {
  Plus, Search, Phone, Mail, Calendar, ShieldCheck, Copy,
  ArrowUpRight, Clock, CheckCircle2,
} from 'lucide-react';
import { formatCurrency, formatDateTime, formatDate } from '@crosscart/utils';

/** How long a fetched user profile stays cached (avoids refetching per visit). */
const USER_CACHE_MS = 5 * 60 * 1000;

const txnLabels: Record<string, string> = {
  TOPUP: 'Top-up',
  PAYMENT_DEDUCT: 'Payment',
  REFUND: 'Refund',
  BONUS: 'Bonus',
  ADMIN_ADJUST: 'Adjustment',
  ADMIN_DEDUCT: 'Deduction',
};

/** Avatar with initials (falls back to a letter when no image). */
function Avatar({ user, size = 'md' }: { user: any; size?: 'sm' | 'md' | 'lg' }) {
  const sizes = { sm: 'w-8 h-8 text-xs', md: 'w-10 h-10 text-sm', lg: 'w-16 h-16 text-xl' };
  const initials = String(user?.fullName || '?')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w: string) => w[0])
    .join('')
    .toUpperCase();

  if (user?.avatarUrl) {
    return <img src={user.avatarUrl} alt="" className={`${sizes[size]} rounded-full object-cover`} />;
  }
  return (
    <div className={`${sizes[size]} rounded-full bg-muted text-primary font-semibold flex items-center justify-center shrink-0`}>
      {initials}
    </div>
  );
}

/** Compact customer cell: avatar + name + phone (never a raw id). */
function CustomerCell({ user, userId }: { user?: any; userId: string }) {
  if (!user) {
    return (
      <div className="flex items-center gap-2.5 min-w-0">
        <Avatar user={{ fullName: '?' }} size="sm" />
        <span className="font-mono text-xs text-muted-foreground/70 truncate" title={userId}>
          {userId}
        </span>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <Avatar user={user} size="sm" />
      <div className="min-w-0">
        <p className="font-medium text-foreground truncate">{user.fullName || '—'}</p>
        <p className="text-xs text-muted-foreground/70 truncate">{user.phone || user.email || ''}</p>
      </div>
    </div>
  );
}

export default function CustomerWallets() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [tab, setTab] = useState<'wallets' | 'transactions'>('wallets');
  const [userId, setUserId] = useState('');
  const [search, setSearch] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null); // ← popup
  const [showAdjust, setShowAdjust] = useState(false);
  const [adjustForm, setAdjustForm] = useState({ amount: '', type: 'BONUS', reason: '' });
  const [customerSearch, setCustomerSearch] = useState('');
  const debouncedCustomerSearch = useDebounce(customerSearch);

  const walletsQuery = useQuery({
    queryKey: ['customer-wallets', page, search],
    queryFn: () => customerWalletApi.listWallets({ page, limit: 20, search: search || undefined }),
    enabled: tab === 'wallets',
    placeholderData: (prev) => prev,
  });

  const txnsQuery = useQuery({
    queryKey: ['customer-wallet-txns', page, search],
    queryFn: () => customerWalletApi.listTransactions({ page, limit: 20, userId: search || undefined }),
    enabled: tab === 'transactions',
    placeholderData: (prev) => prev,
  });

  // Full customer + wallet detail for the popup.
  const detailQuery = useQuery({
    queryKey: ['customer-wallet-detail', detailId],
    queryFn: () => customerWalletApi.getWallet(detailId!),
    enabled: !!detailId,
  });

  // ---- Client-side enrichment fallback ----
  // Older backend builds don't return `user` alongside wallet/transaction rows,
  // so fetch those profiles here (deduped + cached by react-query). When the
  // backend already includes `user`, this loop is a no-op and makes no requests.
  const currentRows = tab === 'wallets'
    ? (walletsQuery.data?.data ?? [])
    : (txnsQuery.data?.data ?? []);
  // `user === undefined` → old backend that omits the field (fetch it);
  // `user === null` → backend explicitly says the account is gone (don't fetch).
  const missingUserIds = [...new Set(
    currentRows.map((r: any) => (r?.user === undefined ? r?.userId : null)).filter(Boolean),
  )] as string[];

  const enrichedRows = useQueries({
    queries: missingUserIds.map((id) => ({
      queryKey: ['admin-user-profile', id],
      queryFn: () => usersApi.getById(id),
      staleTime: USER_CACHE_MS,
      retry: 1,
    })),
  });

  const userProfileMap: Record<string, any> = {};
  missingUserIds.forEach((id, i) => {
    const data = enrichedRows[i]?.data;
    if (data) userProfileMap[id] = data;
  });

  // Same fallback for the popup when its detail response omits `user` entirely.
  const needsPopupUser = !!detailQuery.data && detailQuery.data.user === undefined;
  const popupFallbackQuery = useQuery({
    queryKey: ['admin-user-profile', detailId],
    queryFn: () => usersApi.getById(detailId!),
    enabled: needsPopupUser,
    retry: 1,
  });

  /** Resolve a row's customer: backend-provided, else fetched profile. */
  const resolveUser = (row: any) => row?.user || userProfileMap[row?.userId] || null;

  // Customer picker for the adjust modal — search by name/phone/email instead
  // of asking an admin to paste a raw UUID.
  const customerSearchQuery = useQuery({
    queryKey: ['admin-user-search', debouncedCustomerSearch],
    queryFn: () => usersApi.list({ page: 1, limit: 8, search: debouncedCustomerSearch }),
    enabled: showAdjust && !userId && debouncedCustomerSearch.trim().length >= 2,
    staleTime: USER_CACHE_MS,
  });
  const customerCandidates = customerSearchQuery.data?.data ?? [];

  const selectedUserQuery = useQuery({
    queryKey: ['admin-user-profile', userId],
    queryFn: () => usersApi.getById(userId),
    enabled: showAdjust && !!userId,
    staleTime: USER_CACHE_MS,
    retry: 1,
  });
  const selectedUser = selectedUserQuery.data || userProfileMap[userId] || null;

  const adjustMutation = useMutation({
    mutationFn: (data: { userId: string; amount: number; type: string; reason: string }) =>
      customerWalletApi.adjust(data.userId, { amount: data.amount, type: data.type as any, reason: data.reason }),
    onSuccess: () => {
      toast({ title: 'Wallet adjusted', type: 'success' });
      setShowAdjust(false);
      setUserId('');
      setCustomerSearch('');
      setAdjustForm({ amount: '', type: 'BONUS', reason: '' });
      queryClient.invalidateQueries({ queryKey: ['customer-wallets'] });
      queryClient.invalidateQueries({ queryKey: ['customer-wallet-txns'] });
      queryClient.invalidateQueries({ queryKey: ['customer-wallet-detail'] });
    },
    onError: (e: any) => toast({ title: e?.message || 'Adjustment failed', type: 'error' }),
  });

  const openAdjust = (id: string) => {
    setDetailId(null);
    setUserId(id);
    setCustomerSearch('');
    setAdjustForm({ amount: '', type: 'BONUS', reason: '' });
    setShowAdjust(true);
  };

  const closeAdjust = () => {
    setShowAdjust(false);
    setUserId('');
    setCustomerSearch('');
    setAdjustForm({ amount: '', type: 'BONUS', reason: '' });
  };

  const copy = (text: string, label: string) => {
    navigator.clipboard?.writeText(text);
    toast({ title: `${label} copied`, type: 'success' });
  };

  const walletColumns = createColumnHelper<any>();
  const walletCols = [
    walletColumns.accessor('user', {
      id: 'customer',
      header: 'Customer',
      cell: (info) => <CustomerCell user={info.getValue()} userId={info.row.original.userId} />,
    }),
    walletColumns.accessor('balance', { header: 'Balance', cell: (info) => <span className="font-semibold text-foreground">{formatCurrency(info.getValue() ?? 0)}</span> }),
    walletColumns.accessor('bonusBalance', { header: 'Bonus', cell: (info) => formatCurrency(info.getValue() ?? 0) }),
    walletColumns.accessor('totalTopUp', { header: 'Total Top-up', cell: (info) => formatCurrency(info.getValue() ?? 0) }),
    walletColumns.accessor('totalSpent', { header: 'Total Spent', cell: (info) => formatCurrency(info.getValue() ?? 0) }),
    walletColumns.accessor('status', { header: 'Status', cell: (info) => <Badge variant={info.getValue() === 'ACTIVE' ? 'green' : 'red'}>{info.getValue()}</Badge> }),
    walletColumns.display({
      id: 'actions',
      header: 'Actions',
      cell: ({ row }: any) => (
        <div className="flex gap-1">
          <Button variant="ghost" size="xs" onClick={(e: any) => { e.stopPropagation(); setDetailId(row.original.userId); }}>
            View
          </Button>
          <Button variant="ghost" size="xs" onClick={(e: any) => { e.stopPropagation(); setUserId(row.original.userId); setShowAdjust(true); }}>
            Adjust
          </Button>
        </div>
      ),
    }),
  ];

  const txnColumns = createColumnHelper<any>();
  const txnCols = [
    txnColumns.accessor('user', {
      id: 'customer',
      header: 'Customer',
      cell: (info) => <CustomerCell user={info.getValue()} userId={info.row.original.userId} />,
    }),
    txnColumns.accessor('type', { header: 'Type', cell: (info) => <Badge variant={info.getValue() === 'TOPUP' ? 'green' : info.getValue() === 'PAYMENT_DEDUCT' ? 'amber' : 'blue'}>{txnLabels[info.getValue()] || info.getValue()}</Badge> }),
    txnColumns.accessor('amount', {
      header: 'Amount',
      cell: (info) => (
        <span className={info.getValue() > 0 ? 'text-success font-medium' : 'text-destructive font-medium'}>
          {info.getValue() > 0 ? '+' : ''}{formatCurrency(Math.abs(info.getValue()))}
        </span>
      ),
    }),
    txnColumns.accessor('balanceAfter', { header: 'Balance After', cell: (info) => formatCurrency(info.getValue() ?? 0) }),
    txnColumns.accessor('description', { header: 'Description', cell: (info) => <span className="text-sm text-muted-foreground">{info.getValue() || '—'}</span> }),
    txnColumns.accessor('createdAt', { header: 'Date', cell: (info) => <span className="text-sm text-muted-foreground/70">{formatDateTime(info.getValue())}</span> }),
  ];

  const wallets = (walletsQuery.data?.data ?? []).map((r: any) => ({ ...r, user: resolveUser(r) }));
  const txns = (txnsQuery.data?.data ?? []).map((r: any) => ({ ...r, user: resolveUser(r) }));
  const detail = detailQuery.data;
  const detailUser = detail?.user || popupFallbackQuery.data || null;

  const openFromRow = (row: any) => setDetailId(row.userId);

  const goToTransactions = (id: string) => {
    setDetailId(null);
    setSearch(id);
    setTab('transactions');
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customer Wallets"
        subtitle="View and adjust customer wallet balances and transactions"
        actions={
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => openAdjust('')}>
            Adjust Balance
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-lg border border-border overflow-hidden">
          {(['wallets', 'transactions'] as const).map((t) => (
            <button
              key={t}
              onClick={() => { setTab(t); setPage(1); }}
              className={`px-4 py-2 text-sm font-medium transition-colors ${tab === t ? 'bg-muted text-primary' : 'text-muted-foreground hover:bg-accent'}`}
            >
              {t === 'wallets' ? 'Wallets' : 'Transactions'}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground/70" />
          <input
            value={search}
            aria-label={tab === 'wallets' ? 'Search wallets by name, phone or email' : 'Filter transactions by customer ID'}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder={tab === 'wallets' ? 'Search by name / phone / email' : 'Filter by customer ID'}
            className="pl-9 pr-3 py-2 border border-border rounded-lg text-sm w-72 focus:outline-none focus:ring-2 focus:ring-ring/30"
          />
        </div>
      </div>

      {tab === 'wallets' ? (
        <DataTable
          columns={walletCols}
          data={wallets}
          isLoading={walletsQuery.isLoading}
          isError={walletsQuery.isError}
          onRetry={() => walletsQuery.refetch()}
          total={walletsQuery.data?.meta?.total ?? 0}
          page={page}
          onPageChange={setPage}
          onRowClick={openFromRow}
          emptyMessage={search ? 'No wallets match your search' : 'No customer wallets yet'}
        />
      ) : (
        <DataTable
          columns={txnCols}
          data={txns}
          isLoading={txnsQuery.isLoading}
          isError={txnsQuery.isError}
          onRetry={() => txnsQuery.refetch()}
          total={txnsQuery.data?.meta?.total ?? 0}
          page={page}
          onPageChange={setPage}
          onRowClick={(row: any) => row.userId && setDetailId(row.userId)}
          emptyMessage="No transactions yet"
        />
      )}

      {/* ============ Customer details popup ============ */}
      <Modal
        open={!!detailId}
        onClose={() => setDetailId(null)}
        title="Customer Details"
        size="lg"
        footer={
          detailId ? (
            <div className="flex justify-end gap-3 w-full">
              <Button variant="outline" onClick={() => goToTransactions(detailId)}>
                <ArrowUpRight className="h-4 w-4" /> Transactions
              </Button>
              <Button variant="primary" onClick={() => openAdjust(detailId)}>
                Adjust Balance
              </Button>
            </div>
          ) : null
        }
      >
        {detailQuery.isLoading || (!!detailId && !detailUser && popupFallbackQuery.isFetching) ? (
          <div className="flex items-center justify-center py-12"><Spinner size="lg" /></div>
        ) : !detail ? (
          <div className="py-10 text-center text-sm text-muted-foreground/70">Customer not found.</div>
        ) : (
          <div className="space-y-5">
            {/* Identity header */}
            <div className="flex items-start gap-4">
              <Avatar user={detailUser} size="lg" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-semibold text-foreground">{detailUser?.fullName || 'Unknown customer'}</h3>
                  {detailUser?.role && <Badge variant="blue">{detailUser.role}</Badge>}
                  <Badge variant={detail.status === 'ACTIVE' ? 'green' : 'red'}>Wallet {detail.status}</Badge>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                  {detailUser?.phone && (
                    <span className="inline-flex items-center gap-1.5"><Phone className="h-3.5 w-3.5" />{detailUser.phone}</span>
                  )}
                  {detailUser?.email && (
                    <span className="inline-flex items-center gap-1.5"><Mail className="h-3.5 w-3.5" />{detailUser.email}</span>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Badge variant={detailUser?.isVerified ? 'green' : 'amber'}>
                    {detailUser?.isVerified ? 'Verified' : 'Unverified'}
                  </Badge>
                  <Badge variant={detailUser?.isActive ? 'green' : 'gray'}>
                    {detailUser?.isActive ? 'Active' : 'Inactive'}
                  </Badge>
                  {detailUser?.twoFactorEnabled && (
                    <Badge variant="purple"><ShieldCheck className="h-3 w-3 mr-1 inline" />2FA</Badge>
                  )}
                </div>
              </div>
            </div>

            {/* Account info grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border border-border bg-muted p-3">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground/70 mb-1">User ID</p>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-xs text-foreground break-all">{detail.userId}</span>
                  <button onClick={() => copy(detail.userId, 'User ID')} className="p-1 rounded hover:bg-accent" title="Copy ID">
                    <Copy className="h-3.5 w-3.5 text-muted-foreground/70" />
                  </button>
                </div>
              </div>
              <div className="rounded-xl border border-border bg-muted p-3">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground/70 mb-1">Phone</p>
                <p className="text-sm font-medium text-foreground">{detailUser?.phone || '—'}</p>
              </div>
              <div className="rounded-xl border border-border bg-muted p-3">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground/70 mb-1">Email</p>
                <p className="text-sm font-medium text-foreground break-all">{detailUser?.email || '—'}</p>
              </div>
              <div className="rounded-xl border border-border bg-muted p-3">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground/70 mb-1">Member Since</p>
                <p className="text-sm font-medium text-foreground inline-flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-muted-foreground/70" />
                  {detailUser?.createdAt ? formatDate(detailUser.createdAt) : '—'}
                </p>
              </div>
              <div className="rounded-xl border border-border bg-muted p-3">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground/70 mb-1">Last Login</p>
                <p className="text-sm font-medium text-foreground inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-muted-foreground/70" />
                  {detailUser?.lastLoginAt ? formatDateTime(detailUser.lastLoginAt) : 'Never'}
                </p>
              </div>
              <div className="rounded-xl border border-border bg-muted p-3">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground/70 mb-1">Wallet Status</p>
                <p className="text-sm font-medium text-foreground inline-flex items-center gap-1.5">
                  <CheckCircle2 className={`h-3.5 w-3.5 ${detail.status === 'ACTIVE' ? 'text-success' : 'text-destructive'}`} />
                  {detail.status}
                </p>
              </div>
            </div>

            {/* Wallet summary */}
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground/70 mb-2">Wallet Summary</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: 'Balance', value: detail.balance, accent: true },
                  { label: 'Bonus', value: detail.bonusBalance },
                  { label: 'Total Top-up', value: detail.totalTopUp },
                  { label: 'Total Spent', value: detail.totalSpent },
                ].map((s) => (
                  <div key={s.label} className={`rounded-xl p-3 border ${s.accent ? 'bg-muted border-border' : 'bg-card border-border'}`}>
                    <p className="text-[11px] text-muted-foreground/70">{s.label}</p>
                    <p className={`text-base font-bold ${s.accent ? 'text-primary' : 'text-foreground'}`}>{formatCurrency(s.value ?? 0)}</p>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex flex-wrap gap-4 text-xs text-muted-foreground">
                <span>Lifetime refunds: <b>{formatCurrency(detail.totalRefunded ?? 0)}</b></span>
                {detail.lastTransactionAt && (
                  <span>Last activity: <b>{formatDateTime(detail.lastTransactionAt)}</b></span>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* ============ Adjust modal ============ */}
      <Modal open={showAdjust} onClose={closeAdjust} title="Adjust Customer Wallet" size="md">
        <div className="space-y-4">
          {userId ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted p-3">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar user={selectedUser || { fullName: '?' }} size="sm" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">
                    {selectedUserQuery.isLoading ? 'Loading customer…' : selectedUser?.fullName || 'Customer selected'}
                  </p>
                  <p className="text-xs text-muted-foreground truncate break-all">
                    {selectedUser?.phone || selectedUser?.email || userId}
                  </p>
                </div>
              </div>
              <Button variant="outline" size="xs" onClick={() => { setUserId(''); setCustomerSearch(''); }}>
                Change
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              <Input
                label="Customer *"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Search by name, phone or email"
                icon={<Search className="h-4 w-4" />}
                autoFocus
              />
              {debouncedCustomerSearch.trim().length >= 2 && (
                <div className="max-h-56 overflow-y-auto rounded-xl border border-border divide-y divide-border">
                  {customerSearchQuery.isLoading ? (
                    <div className="flex justify-center py-4"><Spinner /></div>
                  ) : customerCandidates.length === 0 ? (
                    <p className="px-3 py-3 text-sm text-muted-foreground">No customers match “{debouncedCustomerSearch}”.</p>
                  ) : (
                    customerCandidates.map((u: any) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => setUserId(u.id)}
                        className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-accent transition-colors"
                      >
                        <Avatar user={u} size="sm" />
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-foreground truncate">{u.fullName || '—'}</span>
                          <span className="block text-xs text-muted-foreground truncate">{u.phone || u.email || u.id}</span>
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
          <Select
            label="Type"
            options={[
              { value: 'BONUS', label: 'Bonus (credit)' },
              { value: 'ADMIN_ADJUST', label: 'Adjustment (credit)' },
              { value: 'ADMIN_DEDUCT', label: 'Deduction (debit)' },
            ]}
            value={adjustForm.type}
            onChange={(e) => setAdjustForm({ ...adjustForm, type: e.target.value })}
          />
          <Input
            label="Amount (৳) *"
            type="number"
            min={0}
            step="0.01"
            value={adjustForm.amount}
            onChange={(e) => setAdjustForm({ ...adjustForm, amount: e.target.value })}
          />
          <Input
            label="Reason *"
            value={adjustForm.reason}
            onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })}
            placeholder="Why is this adjustment being made? (audited)"
          />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={closeAdjust}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                if (!userId.trim() || !adjustForm.amount || !adjustForm.reason.trim()) {
                  toast({ title: 'Fill in all required fields', type: 'error' });
                  return;
                }
                adjustMutation.mutate({
                  userId: userId.trim(),
                  amount: Number(adjustForm.amount),
                  type: adjustForm.type,
                  reason: adjustForm.reason.trim(),
                });
              }}
              isLoading={adjustMutation.isPending}
            >
              Apply Adjustment
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
