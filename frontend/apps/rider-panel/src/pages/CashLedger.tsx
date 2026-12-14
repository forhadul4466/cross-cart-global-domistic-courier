import React from 'react';
import { useRiderMe, useRiderCashLedger } from '@crosscart/hooks';
import { Badge, Card, CardContent, CardHeader, EmptyState, PageHeader, Spinner, StatCard } from '@crosscart/ui';
import { Banknote, CheckCircle2, Clock, Wallet } from 'lucide-react';
import { formatCurrency, formatDate } from '@crosscart/utils';

export default function CashLedger() {
  const { data: rider } = useRiderMe();
  const { data, isLoading, isError, refetch } = useRiderCashLedger(rider?.id ?? '');

  if (isLoading) {
    return <div className="flex h-96 items-center justify-center"><Spinner size="lg" /></div>;
  }

  if (isError || !data) {
    return (
      <div className="space-y-4">
        <PageHeader title="Cash Ledger" subtitle="COD collected, handed over and deposited" />
        <EmptyState title="Could not load cash ledger" description="Please retry in a moment." action={<button className="text-sm font-semibold text-primary" onClick={() => refetch()}>Retry</button>} />
      </div>
    );
  }

  const summary = data.summary ?? {};
  const wallet = data.wallet ?? {};

  return (
    <div className="space-y-4">
      <PageHeader title="Cash Ledger" subtitle="COD collected, handed over and deposited" />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="In your hands" value={formatCurrency(summary.collectedOutstanding ?? 0)} icon={<Banknote className="h-5 w-5" />} />
        <StatCard label="Deposited" value={formatCurrency(summary.depositedTotal ?? 0)} icon={<CheckCircle2 className="h-5 w-5" />} />
        <StatCard label="Pending handovers" value={summary.pendingHandovers ?? 0} icon={<Clock className="h-5 w-5" />} />
        <StatCard label="Wallet balance" value={formatCurrency(wallet.balance ?? 0)} icon={<Wallet className="h-5 w-5" />} />
      </div>

      <Card>
        <CardHeader className="border-b border-border p-4">
          <h3 className="font-semibold">COD parcels</h3>
          <p className="text-xs text-muted-foreground">Collected and awaiting handover, or already deposited</p>
        </CardHeader>
        <CardContent className="divide-y divide-border p-0">
          {(data.parcels ?? []).length === 0 ? (
            <p className="p-5 text-sm text-muted-foreground">No COD parcels yet.</p>
          ) : data.parcels.map((p: any) => (
            <div key={p.id} className="flex items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <p className="font-mono text-sm font-medium">{p.trackingNumber}</p>
                <p className="text-xs text-muted-foreground">{p.recipientName || 'Recipient'} · collected {p.collectedAt ? formatDate(p.collectedAt) : '—'}</p>
              </div>
              <Badge variant={p.codStatus === 'COLLECTED' || p.codStatus === 'DEPOSIT_PENDING' ? 'yellow' : 'green'}>{p.codStatus}</Badge>
              <span className="w-24 text-right text-sm font-semibold">{formatCurrency(p.collectedAmount || p.codAmount)}</span>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b border-border p-4">
          <h3 className="font-semibold">Handovers</h3>
          <p className="text-xs text-muted-foreground">Submitted to the hub and verified by finance</p>
        </CardHeader>
        <CardContent className="divide-y divide-border p-0">
          {(data.deposits ?? []).length === 0 ? (
            <p className="p-5 text-sm text-muted-foreground">No handovers yet.</p>
          ) : data.deposits.map((d: any) => (
            <div key={d.id} className="flex items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <p className="font-mono text-sm font-medium">{d.depositNumber}</p>
                <p className="text-xs text-muted-foreground">{d.parcelCount} parcel(s) · {d.createdAt ? formatDate(d.createdAt) : '—'}</p>
              </div>
              <Badge variant={d.status === 'VERIFIED' || d.status === 'APPROVED' ? 'green' : d.status === 'REJECTED' ? 'red' : 'yellow'}>{d.status}</Badge>
              <span className="w-24 text-right text-sm font-semibold">{formatCurrency(d.amount)}</span>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b border-border p-4">
          <h3 className="font-semibold">Wallet transactions</h3>
        </CardHeader>
        <CardContent className="divide-y divide-border p-0">
          {(data.transactions ?? []).length === 0 ? (
            <p className="p-5 text-sm text-muted-foreground">No transactions yet.</p>
          ) : data.transactions.map((t: any) => (
            <div key={t.id} className="flex items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{t.description || t.type}</p>
                <p className="text-xs text-muted-foreground">{t.createdAt ? formatDate(t.createdAt) : '—'}</p>
              </div>
              <span className="text-sm font-semibold">{formatCurrency(t.amount)}</span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
