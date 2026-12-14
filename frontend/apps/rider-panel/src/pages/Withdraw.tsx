import React, { useState } from 'react';
import { PageHeader, Card, CardHeader, CardContent, Button, Input, StatCard, Badge, toast } from '@crosscart/ui';
import { useRiderWallet, useRiderWithdraw, useRiderWithdrawals } from '@crosscart/hooks';
import { Wallet, DollarSign, Building2, Smartphone, Clock } from 'lucide-react';

const withdrawalMethods = [
  { id: 'BKASH', name: 'bKash', icon: Smartphone },
  { id: 'NAGAD', name: 'Nagad', icon: Smartphone },
  { id: 'BANK', name: 'Bank Transfer', icon: Building2 },
];

const withdrawalStatusColor: Record<string, string> = {
  PENDING: 'yellow',
  APPROVED: 'blue',
  REJECTED: 'red',
  PROCESSED: 'green',
};

export default function Withdraw() {
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('BKASH');
  const [account, setAccount] = useState('');
  const [loading, setLoading] = useState(false);

  const { data: wallet } = useRiderWallet();
  const withdrawMutation = useRiderWithdraw();
  const { data: withdrawalsData } = useRiderWithdrawals();

  const available = Number(wallet?.balance ?? 0);
  const pending = (withdrawalsData?.data ?? [])
    .filter((w: any) => w.status === 'PENDING')
    .reduce((sum: number, w: any) => sum + (Number(w.amount) || 0), 0);
  const availableToWithdraw = Math.max(0, available - pending);
  const withdrawals = withdrawalsData?.data ?? [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = Number(amount);
    if (!value || !account) {
      toast.error('Please fill all fields');
      return;
    }
    if (value < 50) {
      toast.error('Minimum withdrawal amount is ৳50');
      return;
    }
    if (value > availableToWithdraw) {
      toast.error(`Insufficient available balance. Max: ৳${availableToWithdraw.toLocaleString()}`);
      return;
    }
    setLoading(true);
    try {
      await withdrawMutation.mutateAsync({ amount: value, method, account });
      toast.success('Withdrawal request submitted');
      setAmount('');
      setAccount('');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to submit withdrawal');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Withdraw" subtitle="Request withdrawal of your earnings" />

      <div className="grid grid-cols-2 gap-3">
        <StatCard label="Available Balance" value={`৳${available.toLocaleString()}`} icon={<Wallet className="h-5 w-5" />} />
        <StatCard label="Pending" value={`৳${pending.toLocaleString()}`} icon={<DollarSign className="h-5 w-5" />} />
      </div>

      <Card>
        <CardHeader>
          <h3 className="text-lg font-semibold text-foreground">New Withdrawal Request</h3>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-foreground mb-2">Withdrawal Method</label>
              <div className="grid grid-cols-3 gap-2">
                {withdrawalMethods.map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMethod(m.id)}
                      className={`flex flex-col items-center gap-1 p-3 rounded-lg border-2 transition-colors ${
                        method === m.id
                          ? 'border-primary bg-muted text-primary'
                          : 'border-border text-muted-foreground hover:border-border'
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                      <span className="text-xs font-medium">{m.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <Input
              label="Account Number"
              placeholder={
                method === 'BANK' ? 'Enter bank account number' : 'Enter mobile wallet number'
              }
              value={account}
              onChange={(e) => setAccount(e.target.value)}
              required
            />

            <Input
              label="Amount (৳)"
              type="number"
              placeholder={`Max ৳${availableToWithdraw.toLocaleString()}`}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              min="50"
            />
            <p className="text-xs text-muted-foreground">
              Available to withdraw: <span className="font-medium text-foreground">৳{availableToWithdraw.toLocaleString()}</span>
              {pending > 0 && ` · ৳${pending.toLocaleString()} pending approval`}
            </p>
            {availableToWithdraw < 50 && (
              <p className="text-xs text-amber-600">
                Minimum withdrawal is ৳50. Your available balance is below the minimum.
              </p>
            )}

            <Button
              type="submit"
              className="w-full"
              loading={loading || withdrawMutation.isPending}
              disabled={availableToWithdraw < 50}
              icon={<Wallet className="h-4 w-4" />}
            >
              Submit Withdrawal Request
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h3 className="text-lg font-semibold text-foreground">Withdrawal History</h3>
        </CardHeader>
        <CardContent>
          {withdrawals.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">No withdrawal requests yet</p>
          ) : (
            <div className="divide-y divide-border">
              {withdrawals.map((w: any) => (
                <div key={w.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">৳{Number(w.amount ?? 0).toLocaleString()} via {String(w.method || '').replace(/_/g, ' ')}</p>
                    <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                      <Clock className="h-3 w-3 flex-shrink-0" />
                      <span className="truncate">
                        {w.createdAt ? new Date(w.createdAt).toLocaleDateString() : '—'} · {w.account}
                      </span>
                    </p>
                  </div>
                  <Badge variant={(withdrawalStatusColor[w.status] || 'gray') as any}>{w.status?.replace(/_/g, ' ') || 'Pending'}</Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
