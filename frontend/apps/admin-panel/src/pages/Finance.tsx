import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSettlements, useApproveSettlement, useProcessSettlement, useCreateSettlement } from '@crosscart/hooks';
import { financeApi, parcelsApi, merchantsApi } from '@crosscart/api-client';
import { DataTable, Button, PageHeader, Card, CardHeader, CardContent, StatusBadge, Badge, Tabs, TabList, Tab, TabPanel, Modal, Input, Select, toast, ConfirmDialog } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { DollarSign, CheckCircle, Send, Plus, RefreshCcw } from 'lucide-react';
import { format } from 'date-fns';

const STATUS_OPTIONS = ['PENDING', 'APPROVED', 'PROCESSING', 'COMPLETED', 'FAILED'];
export default function Finance() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [settlementStatus, setSettlementStatus] = useState('');
  const [refundPage, setRefundPage] = useState(1);
  const [walletPage, setWalletPage] = useState(1);
  const { data: settlements, isLoading, isError: settlementsError, refetch: refetchSettlements } = useSettlements({ page, limit: 20, ...(settlementStatus ? { status: settlementStatus } : {}) });
  const approveSettlement = useApproveSettlement();
  const processSettlement = useProcessSettlement();
  const createSettlement = useCreateSettlement();

  const { data: refunds, isLoading: refundsLoading, isError: refundsError, refetch: refetchRefunds } = useQuery({
    queryKey: ['finance', 'refunds', { page: refundPage }],
    queryFn: () => financeApi.listRefunds({ page: refundPage, limit: 20 }),
  });
  const { data: walletTxns, isLoading: walletLoading, isError: walletError, refetch: refetchWallets } = useQuery({
    queryKey: ['finance', 'wallets', { page: walletPage }],
    queryFn: () => financeApi.listWalletTransactions({ page: walletPage, limit: 20 }),
  });
  const { data: financial } = useQuery({
    queryKey: ['finance', 'report', 'financial'],
    queryFn: () => financeApi.financialReport({}),
  });

  // Fetch parcels for refund dropdown - only delivered parcels with COD > 0
  const refundParcelsQuery = useQuery({
    queryKey: ['finance', 'refund-parcels'],
    queryFn: () => parcelsApi.list({ status: 'DELIVERED', limit: 500 }),
  });
  const refundParcels = Array.isArray(refundParcelsQuery.data?.data) ? refundParcelsQuery.data.data : [];
  const parcelsLoading = refundParcelsQuery.isLoading;

  // Fetch merchants for settlement dropdown - with wallet info
  const settlementMerchantsQuery = useQuery({
    queryKey: ['finance', 'settlement-merchants'],
    queryFn: async () => {
      const res = await merchantsApi.list({ limit: 500 });
      return Array.isArray(res?.data) ? res.data : (res as any) ?? [];
    },
  });
  const settlementMerchants = Array.isArray(settlementMerchantsQuery.data) ? settlementMerchantsQuery.data : [];
  const merchantsLoading = settlementMerchantsQuery.isLoading;

  const [approveId, setApproveId] = useState<string | null>(null);
  const [processId, setProcessId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({ merchantId: '', startDate: '', endDate: '' });
  const [showRefund, setShowRefund] = useState(false);
  const [refundForm, setRefundForm] = useState({ parcelId: '', amount: '', reason: '' });
  const [refundError, setRefundError] = useState<Record<string, string>>({});

  const columnHelper = createColumnHelper<any>();
  const settlementColumns = [
    columnHelper.accessor('settlementNumber', { header: 'Settlement', cell: (info) => <span className="font-mono text-sm text-primary">{info.getValue() || info.row.original.id?.slice(0, 8)}</span> }),
    columnHelper.accessor('merchant.companyName', { header: 'Merchant', cell: (info) => info.getValue() || '—' }),
    columnHelper.accessor('netAmount', { header: 'Net Payable', cell: (info) => <span className="font-semibold">৳{(info.getValue() ?? info.row.original.amount ?? 0).toLocaleString()}</span> }),
    columnHelper.display({ id: 'period', header: 'Period', cell: ({ row }) => {
      const s = row.original;
      return s.periodStart && s.periodEnd ? `${format(new Date(s.periodStart), 'MMM d')} — ${format(new Date(s.periodEnd), 'MMM d, yyyy')}` : '—';
    } }),
    columnHelper.accessor('status', { header: 'Status', cell: (info) => <StatusBadge status={info.getValue()} /> }),
    columnHelper.accessor('approvedAt', { header: 'Approved', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy') : '—' }),
    columnHelper.accessor('createdAt', { header: 'Created', cell: (info) => format(new Date(info.getValue()), 'MMM d, yyyy') }),
    columnHelper.display({ id: 'actions', header: '', cell: (info) => {
      const row = info.row.original;
      const status = String(row.status ?? '').toUpperCase();
      return <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
        {status === 'PENDING' && (
          <Button
            size="sm"
            variant="success"
            icon={<CheckCircle className="h-3 w-3" />}
            onClick={() => setApproveId(row.id)}
            title="Approve settlement"
          >
            Approve
          </Button>
        )}
        {status === 'APPROVED' && (
          <Button
            size="sm"
            variant="primary"
            icon={<Send className="h-3 w-3" />}
            onClick={() => setProcessId(row.id)}
            title="Process settlement payout"
          >
            Process
          </Button>
        )}
      </div>;
    }}),
  ];

  const refundColumns = [
    columnHelper.accessor('parcel.trackingNumber', { header: 'Parcel', cell: (info) => <span className="font-mono text-sm text-primary">{info.getValue() || info.row.original.parcelId?.slice(0, 8)}</span> }),
    columnHelper.accessor('merchant.companyName', { header: 'Merchant', cell: (info) => info.getValue() || '—' }),
    columnHelper.accessor('amount', { header: 'Amount', cell: (info) => <span className="font-semibold">৳{info.getValue()?.toLocaleString()}</span> }),
    columnHelper.accessor('reason', { header: 'Reason' }),
    columnHelper.accessor('status', { header: 'Status', cell: (info) => <StatusBadge status={info.getValue()} /> }),
    columnHelper.accessor('createdAt', { header: 'Created', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy') : '—' }),
  ];

  const walletColumns = [
    columnHelper.accessor('merchant.companyName', { header: 'Merchant', cell: (info) => info.getValue() || info.row.original.walletId?.slice(0, 8) }),
    columnHelper.accessor('type', { header: 'Type', cell: (info) => <Badge variant="blue">{info.getValue()}</Badge> }),
    columnHelper.accessor('amount', { header: 'Amount', cell: (info) => {
      const row = info.row.original;
      const isCredit = ['CREDIT', 'DEPOSIT', 'SETTLEMENT', 'REFUND'].some((t) => String(row.type).toUpperCase().includes(t));
      return <span className={`font-semibold ${isCredit ? 'text-success' : 'text-destructive'}`}>{isCredit ? '+' : '−'}৳{info.getValue()?.toLocaleString()}</span>;
    } }),
    columnHelper.accessor('balanceAfter', { header: 'Balance After', cell: (info) => `৳${info.getValue()?.toLocaleString()}` }),
    columnHelper.accessor('description', { header: 'Description', cell: (info) => info.getValue() || '—' }),
    columnHelper.accessor('status', { header: 'Status', cell: (info) => <StatusBadge status={info.getValue()} /> }),
    columnHelper.accessor('createdAt', { header: 'Date', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy HH:mm') : '—' }),
  ];

  const handleCreate = async () => {
    try {
      // The backend derives every total from the delivered+deposited COD
      // parcels in the period; only the merchant and period are inputs.
      await createSettlement.mutateAsync({
        merchantId: createForm.merchantId,
        // Whole-day window in UTC, matching the finance-panel payout form.
        periodStart: new Date(`${createForm.startDate}T00:00:00.000Z`).toISOString(),
        periodEnd: new Date(`${createForm.endDate}T23:59:59.999Z`).toISOString(),
      });
      toast({ title: 'Settlement created', type: 'success' }); setShowCreate(false); setCreateForm({ merchantId: '', startDate: '', endDate: '' });
      qc.invalidateQueries({ queryKey: ['settlements'] });
    } catch (err: any) {
      toast({ title: err?.response?.data?.message || 'Failed to create settlement', type: 'error' });
    }
  };

  const handleApprove = async () => {
    if (!approveId) return;
    try { await approveSettlement.mutateAsync(approveId); toast({ title: 'Settlement approved', type: 'success' }); setApproveId(null); qc.invalidateQueries({ queryKey: ['settlements'] }); }
    catch { toast({ title: 'Failed to approve', type: 'error' }); }
  };

  const handleProcess = async () => {
    if (!processId) return;
    try { await processSettlement.mutateAsync({ id: processId }); toast({ title: 'Settlement processed', type: 'success' }); setProcessId(null); qc.invalidateQueries({ queryKey: ['settlements'] }); }
    catch { toast({ title: 'Failed to process', type: 'error' }); }
  };

  const handleCreateRefund = async () => {
    const e: Record<string, string> = {};
    if (!refundForm.parcelId) e.parcelId = 'Parcel ID is required';
    if (!refundForm.amount || Number(refundForm.amount) <= 0) e.amount = 'Amount must be greater than 0';
    if (!refundForm.reason || refundForm.reason.length < 3) e.reason = 'Reason is required';
    setRefundError(e);
    if (Object.keys(e).length > 0) return;
    try {
      await financeApi.createRefund({ parcelId: refundForm.parcelId, amount: Number(refundForm.amount), reason: refundForm.reason });
      toast({ title: 'Refund created', type: 'success' }); setShowRefund(false); setRefundForm({ parcelId: '', amount: '', reason: '' });
      qc.invalidateQueries({ queryKey: ['finance', 'refunds'] });
    } catch { toast({ title: 'Failed to create refund', type: 'error' }); }
  };

  const list = settlements?.data ?? [];
  const totalPending = list.filter((s: any) => String(s.status).toUpperCase() === 'PENDING').reduce((a: number, s: any) => a + (s.netAmount ?? s.amount ?? 0), 0);
  const totalApproved = list.filter((s: any) => String(s.status).toUpperCase() === 'APPROVED').reduce((a: number, s: any) => a + (s.netAmount ?? s.amount ?? 0), 0);
  const finSummary = financial?.summary ?? {};

  return (
    <div className="space-y-6">
      <PageHeader title="Finance" subtitle="Manage settlements, refunds, wallet transactions and reports"
        actions={
          <div className="flex gap-2">
            <Button variant="outline" icon={<RefreshCcw className="h-4 w-4" />} onClick={() => setShowRefund(true)}>Create Refund</Button>
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setShowCreate(true)}>Create Settlement</Button>
          </div>
        }
      />

      <Tabs defaultValue="settlements">
        <TabList>
          <Tab value="settlements">Settlements</Tab>
          <Tab value="refunds">Refunds</Tab>
          <Tab value="wallets">Wallet Transactions</Tab>
          <Tab value="reports">Reports</Tab>
        </TabList>

        <TabPanel value="settlements">
          <div className="mb-4 w-full sm:w-52">
            <Select
              aria-label="Filter settlements by status"
              value={settlementStatus}
              onChange={(e) => { setSettlementStatus(e.target.value); setPage(1); }}
            >
              <option value="">All Statuses</option>
              {STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>{s.charAt(0) + s.slice(1).toLowerCase()}</option>
              ))}
            </Select>
          </div>
          <DataTable columns={settlementColumns} data={list} isLoading={isLoading} isError={settlementsError} onRetry={() => refetchSettlements()} total={settlements?.meta?.total} page={page} onPageChange={setPage} emptyMessage="No settlements found" onRowClick={(row) => navigate(`/finance/settlements/${row.id}`)} />
        </TabPanel>

        <TabPanel value="refunds">
          <DataTable columns={refundColumns} data={refunds?.data ?? []} isLoading={refundsLoading} isError={refundsError} onRetry={() => refetchRefunds()} total={refunds?.meta?.total} page={refundPage} onPageChange={setRefundPage} emptyMessage="No refunds found" onRowClick={(row) => navigate(`/finance/refunds/${row.id}`)} />
        </TabPanel>

        <TabPanel value="wallets">
          <DataTable columns={walletColumns} data={walletTxns?.data ?? []} isLoading={walletLoading} isError={walletError} onRetry={() => refetchWallets()} total={walletTxns?.meta?.total} page={walletPage} onPageChange={setWalletPage} emptyMessage="No wallet transactions found" />
        </TabPanel>

        <TabPanel value="reports">
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              <Card><CardContent className="text-center"><p className="text-sm text-muted-foreground">Total Revenue</p><p className="text-2xl font-bold text-primary">৳{finSummary.totalRevenue?.toLocaleString() ?? 0}</p></CardContent></Card>
              <Card><CardContent className="text-center"><p className="text-sm text-muted-foreground">Net Profit</p><p className="text-2xl font-bold text-success">৳{finSummary.netProfit?.toLocaleString() ?? 0}</p></CardContent></Card>
              <Card><CardContent className="text-center"><p className="text-sm text-muted-foreground">Total VAT</p><p className="text-2xl font-bold text-foreground">৳{finSummary.totalVat?.toLocaleString() ?? 0}</p></CardContent></Card>
              <Card><CardContent className="text-center"><p className="text-sm text-muted-foreground">Margin</p><p className="text-2xl font-bold text-warning">{finSummary.margin ?? 0}%</p></CardContent></Card>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <Card><CardContent className="text-center"><p className="text-sm text-muted-foreground">Total Pending</p><p className="text-2xl font-bold text-foreground">৳{totalPending.toLocaleString()}</p></CardContent></Card>
              <Card><CardContent className="text-center"><p className="text-sm text-muted-foreground">Total Approved</p><p className="text-2xl font-bold text-success">৳{totalApproved.toLocaleString()}</p></CardContent></Card>
              <Card><CardContent className="text-center"><p className="text-sm text-muted-foreground">Total Settlements</p><p className="text-2xl font-bold text-primary">{settlements?.meta?.total || 0}</p></CardContent></Card>
            </div>
            {financial?.monthly?.length > 0 && (
              <Card>
                <CardHeader><h3 className="text-lg font-semibold text-foreground">Monthly Revenue</h3></CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    {financial.monthly.map((m: any, i: number) => (
                      <div key={i} className="flex items-center justify-between text-sm border-b border-border pb-2 last:border-0">
                        <span className="text-foreground">{m.name}</span>
                        <span className="font-semibold text-foreground">৳{m.revenue.toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </TabPanel>
      </Tabs>

      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Create Settlement" size="md">
        <div className="space-y-4">
          <Select
            label="Merchant"
            value={createForm.merchantId}
            onChange={(e) => setCreateForm({ ...createForm, merchantId: e.target.value })}
            options={settlementMerchants.map((m: any) => ({
              value: m.id,
              label: `${m.companyName || m.tradeName || 'Unknown'} — ${m.phone || 'No phone'} — ${m.district || m.area || 'No area'} — Unpaid: ৳${(m.wallet?.pendingBalance || 0).toLocaleString()}`
            }))}
            placeholder="Select merchant"
          />
          <Input label="Start Date" type="date" value={createForm.startDate} onChange={(e) => setCreateForm({ ...createForm, startDate: e.target.value })} />
          <Input label="End Date" type="date" value={createForm.endDate} onChange={(e) => setCreateForm({ ...createForm, endDate: e.target.value })} />
          <p className="text-xs text-muted-foreground">
            Totals are calculated automatically from delivered parcels whose COD has been deposited in this period.
          </p>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleCreate} isLoading={createSettlement.isPending}>Create</Button>
          </div>
        </div>
      </Modal>

      <Modal open={showRefund} onClose={() => setShowRefund(false)} title="Create Refund" size="md">
        <div className="space-y-4">
          <Select
            label="Parcel"
            value={refundForm.parcelId}
            onChange={(e) => setRefundForm({ ...refundForm, parcelId: e.target.value })}
            options={refundParcels.map((p: any) => ({
              value: p.id,
              label: `${p.trackingNumber} — ${p.merchant?.companyName || p.merchantName || 'Unknown'} — COD: ৳${p.codAmount || 0} — Fee: ৳${p.deliveryCharge || 0} — ${p.weight || 0}kg — ${p.recipientName || '—'} — ${p.recipientPhone || '—'}`
            }))}
            placeholder="Search and select parcel..."
            disabled={parcelsLoading}
          />
          <Input label="Amount (৳)" type="number" value={refundForm.amount} onChange={(e) => setRefundForm({ ...refundForm, amount: e.target.value })} error={refundError.amount} />
          <Input label="Reason" value={refundForm.reason} onChange={(e) => setRefundForm({ ...refundForm, reason: e.target.value })} error={refundError.reason} />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowRefund(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleCreateRefund}>Create Refund</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog open={!!approveId} onClose={() => setApproveId(null)} onConfirm={handleApprove} title="Approve Settlement" message="Approve this settlement for processing?" variant="info" confirmLabel="Approve" />
      <ConfirmDialog open={!!processId} onClose={() => setProcessId(null)} onConfirm={handleProcess} title="Process Settlement" message="Mark this settlement as processed/payment sent?" variant="info" confirmLabel="Process" />
    </div>
  );
}
