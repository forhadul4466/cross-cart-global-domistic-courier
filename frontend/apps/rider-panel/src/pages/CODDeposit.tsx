import React, { useMemo, useState } from 'react';
import { PageHeader, Card, CardHeader, CardContent, Button, Input, StatCard, Badge, toast } from '@crosscart/ui';
import { useRiderMe, useRiderCodSummary, useCreateRiderDeposit, useRiderDeposits } from '@crosscart/hooks';
import { Banknote, HandCoins, Clock, CheckCircle2, AlertCircle } from 'lucide-react';

const depositMethods = [
  { id: 'CASH', name: 'Cash' },
  { id: 'BKASH', name: 'bKash' },
  { id: 'NAGAD', name: 'Nagad' },
];

const depositStatusColor: Record<string, string> = {
  PENDING: 'yellow',
  COLLECTED: 'blue',
  SUBMITTED: 'yellow',
  VERIFIED: 'blue',
  APPROVED: 'green',
  REJECTED: 'red',
};

export default function CODDeposit() {
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [method, setMethod] = useState('CASH');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);

  const { data: me } = useRiderMe();
  const riderId = me?.id;
  const { data: summary, refetch: refetchSummary } = useRiderCodSummary(riderId);
  const { data: depositsData } = useRiderDeposits({ limit: 20 });
  const depositMutation = useCreateRiderDeposit();

  const pendingParcels = summary?.pendingParcels ?? [];
  const deposits = depositsData?.data ?? [];

  const selectedParcels = useMemo(
    () => pendingParcels.filter((p: any) => selected[p.id]),
    [pendingParcels, selected],
  );
  const total = selectedParcels.reduce(
    (s: number, p: any) => s + (Number(p.codCollection ?? p.codAmount) || 0),
    0,
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedParcels.length === 0) {
      toast.error('Select at least one parcel');
      return;
    }
    setLoading(true);
    try {
      await depositMutation.mutateAsync({
        riderId,
        amount: total,
        method,
        note: note || undefined,
        parcelIds: selectedParcels.map((p: any) => p.id),
      });
      toast.success('COD deposit submitted for hub approval');
      setSelected({});
      setNote('');
      refetchSummary();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to submit deposit');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Deposit COD" subtitle="Hand over collected COD to your hub for verification" />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard
          label="Total COD Collected"
          value={`৳${Number(summary?.totalCodCollected ?? 0).toLocaleString()}`}
          icon={<Banknote className="h-5 w-5" />}
        />
        <StatCard
          label="Deposited"
          value={`৳${Number(summary?.totalDeposited ?? 0).toLocaleString()}`}
          icon={<CheckCircle2 className="h-5 w-5" />}
        />
        <StatCard
          label="Outstanding"
          value={`৳${Number(summary?.outstanding ?? 0).toLocaleString()}`}
          icon={<AlertCircle className="h-5 w-5" />}
        />
      </div>

      <Card>
        <CardHeader>
          <h3 className="text-lg font-semibold text-foreground">Deposit COD at Hub</h3>
          <p className="text-sm text-muted-foreground mt-1">
            Select the delivered COD parcels you are handing over at the hub. Amount is auto-calculated.
          </p>
        </CardHeader>
        <CardContent>
          {pendingParcels.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">
              No pending COD to deposit. All your COD is either deposited or awaiting delivery.
            </p>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="divide-y divide-border rounded-lg border border-border">
                {pendingParcels.map((p: any) => (
                  <label
                    key={p.id}
                    className="flex items-center justify-between gap-3 p-3 hover:bg-accent/50 cursor-pointer"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <input
                        type="checkbox"
                        checked={!!selected[p.id]}
                        onChange={(e) =>
                          setSelected((s) => ({ ...s, [p.id]: e.target.checked }))
                        }
                        className="h-4 w-4 flex-shrink-0 rounded border-border text-primary focus:ring-ring"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium font-mono text-foreground">{p.trackingNumber}</p>
                        <p className="text-xs text-muted-foreground">
                          Delivered {p.deliveredAt ? new Date(p.deliveredAt).toLocaleDateString() : '—'}
                        </p>
                      </div>
                    </div>
                    <span className="flex-shrink-0 text-sm font-semibold text-foreground">
                      ৳{Number(p.codCollection ?? p.codAmount ?? 0).toLocaleString()}
                    </span>
                  </label>
                ))}
              </div>

              <div>
                <label className="block text-sm font-medium text-foreground mb-2">Handover Method</label>
                <div className="grid grid-cols-3 gap-2">
                  {depositMethods.map((m) => (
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
                      <HandCoins className="h-5 w-5" />
                      <span className="text-xs font-medium">{m.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              <Input
                label="Note (optional)"
                placeholder="e.g. Handed over at Gulshan hub, 5:00 PM"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />

              <div className="flex items-center justify-between rounded-lg bg-muted/50 p-3">
                <div>
                  <p className="text-xs text-muted-foreground">Selected parcels</p>
                  <p className="text-sm font-medium text-foreground">
                    {selectedParcels.length} parcel{selectedParcels.length > 1 ? 's' : ''}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">Total</p>
                  <p className="text-lg font-bold text-foreground">৳{total.toLocaleString()}</p>
                </div>
              </div>

              <Button
                type="submit"
                className="w-full"
                loading={loading || depositMutation.isPending}
                disabled={selectedParcels.length === 0 || !riderId}
                icon={<HandCoins className="h-4 w-4" />}
              >
                Submit Deposit for Hub Approval
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h3 className="text-lg font-semibold text-foreground">Deposit History</h3>
        </CardHeader>
        <CardContent>
          {deposits.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">No COD deposits yet</p>
          ) : (
            <div className="divide-y divide-border">
              {deposits.map((d: any) => (
                <div key={d.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      ৳{Number(d.amount ?? 0).toLocaleString()} via {d.method || 'CASH'}
                      <span className="ml-2 font-mono text-xs text-muted-foreground">{d.depositNumber}</span>
                    </p>
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Clock className="h-3 w-3 flex-shrink-0" />
                      {d.createdAt ? new Date(d.createdAt).toLocaleDateString() : '—'}
                      {d.parcelCount ? ` · ${d.parcelCount} parcels` : ''}
                    </p>
                    {d.note ? <p className="mt-0.5 truncate text-xs text-muted-foreground">{d.note}</p> : null}
                  </div>
                  <Badge variant={(depositStatusColor[d.status] || 'gray') as any}>
                    {d.status?.replace(/_/g, ' ') || 'Pending'}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
