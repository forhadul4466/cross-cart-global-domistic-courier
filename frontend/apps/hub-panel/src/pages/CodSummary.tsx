import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useMutation } from '@tanstack/react-query';
import { codApi } from '@crosscart/api-client';
import { useCurrentUser, useHubCodSummary } from '@crosscart/hooks';
import { useActiveHubId } from '../hooks/useActiveHub';
import { PageHeader, Card, Badge, Button, ConfirmDialog, toast } from '@crosscart/ui';
import { Wallet, Banknote, TrendingUp, Hourglass, Users, PackageCheck, CheckCircle } from 'lucide-react';
import { format } from 'date-fns';

const depositStatusVariant: Record<string, any> = {
  PENDING: 'amber',
  COLLECTED: 'blue',
  SUBMITTED: 'amber',
  VERIFIED: 'blue',
  APPROVED: 'green',
  REJECTED: 'red',
};

function taka(n: number) {
  return `৳${(n ?? 0).toLocaleString('en-BD')}`;
}

export default function CodSummary() {
  const hubId = useActiveHubId();
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  const [verifyTarget, setVerifyTarget] = useState<any>(null);
  const { data, isLoading } = useHubCodSummary(hubId);

  // Mirrors the backend /cod/verify role list: HUB_OPERATOR cannot verify
  // (they would get a 403 on every click).
  const canVerify = ['SUPER_ADMIN', 'ADMIN', 'HUB_MANAGER', 'FINANCE_MANAGER', 'FINANCE_AGENT']
    .includes(String(user?.role || ''));

  // Hub staff count the cash: SUBMITTED → VERIFIED. Finance approves after.
  const verifyMutation = useMutation({
    mutationFn: (depositId: string) => codApi.verify(depositId),
    onSuccess: () => {
      toast.success('Deposit verified');
      setVerifyTarget(null);
      queryClient.invalidateQueries({ queryKey: ['hubs'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Failed to verify deposit'),
  });

  const stats = [
    { label: 'COD Collected', value: taka(data?.totalCodCollected), icon: <Wallet className="h-6 w-6 text-green-500" /> },
    { label: 'Deposited to Hub', value: taka(data?.totalDeposited), icon: <Banknote className="h-6 w-6 text-primary" /> },
    { label: 'In Handover', value: taka(data?.inHandover), sub: 'submitted, awaiting verification', icon: <PackageCheck className="h-6 w-6 text-blue-500" /> },
    { label: 'Outstanding', value: taka(data?.outstanding), sub: 'cash still with riders', icon: <TrendingUp className="h-6 w-6 text-red-500" /> },
    { label: 'Pending at Hub', value: taka(data?.pendingAtHub), sub: `${data?.pendingAtHubCount ?? 0} parcels`, icon: <Hourglass className="h-6 w-6 text-amber-500" /> },
    { label: 'Active Riders', value: data?.riderCount ?? 0, icon: <Users className="h-6 w-6 text-purple-500" /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="COD / Finance Summary"
        subtitle={data ? `${data.hub.name} (${data.hub.code})` : 'Cash on delivery overview for your hub'}
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {stats.map((s) => (
          <Card key={s.label} className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">{s.label}</p>
                <p className="text-2xl font-bold text-foreground">{s.value}</p>
                {s.sub && <p className="text-xs text-muted-foreground mt-0.5">{s.sub}</p>}
              </div>
              {s.icon}
            </div>
          </Card>
        ))}
      </div>

      <Card padding={false}>
        <div className="px-4 py-3 border-b">
          <h3 className="font-semibold text-foreground">Recent Rider Deposits</h3>
        </div>
        {isLoading ? (
          <div className="py-12 text-center text-sm text-muted-foreground">Loading deposits...</div>
        ) : (data?.recentDeposits ?? []).length === 0 ? (
          <div className="py-12 text-center text-sm text-muted-foreground">No deposits recorded yet</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted-foreground border-b">
                  <th className="px-4 py-2 font-medium">Deposit #</th>
                  <th className="px-4 py-2 font-medium">Amount</th>
                  <th className="px-4 py-2 font-medium">Method</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 font-medium">Date</th>
                  <th className="px-4 py-2 font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(data?.recentDeposits ?? []).map((d: any) => (
                  <tr key={d.id}>
                    <td className="px-4 py-2.5 font-mono text-xs text-primary">{d.depositNumber || d.id}</td>
                    <td className="px-4 py-2.5 font-semibold text-foreground">{taka(d.amount)}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">{d.method || '—'}</td>
                    <td className="px-4 py-2.5"><Badge variant={depositStatusVariant[d.status] || 'gray'}>{d.status || '—'}</Badge></td>
                    <td className="px-4 py-2.5 text-muted-foreground">{format(new Date(d.createdAt), 'MMM d, hh:mm a')}</td>
                    <td className="px-4 py-2.5">
                      {d.status === 'SUBMITTED' && canVerify ? (
                        <Button
                          size="sm"
                          variant="success"
                          icon={<CheckCircle className="h-4 w-4" />}
                          onClick={() => setVerifyTarget(d)}
                        >
                          Verify Cash
                        </Button>
                      ) : d.status === 'SUBMITTED' ? (
                        <span className="text-xs text-muted-foreground" title="Only hub managers and finance roles can verify cash">
                          Awaiting manager verification
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={!!verifyTarget}
        onClose={() => setVerifyTarget(null)}
        onConfirm={() => verifyTarget && verifyMutation.mutate(String(verifyTarget.id))}
        title="Verify cash handover"
        message={`Confirm you counted and received ৳${Number(verifyTarget?.amount ?? 0).toLocaleString()} in COD and delivery-charge cash for deposit ${verifyTarget?.depositNumber || ''}? The parcels move to DEPOSITED after verification.`}
        variant="info"
        confirmLabel="Verify Cash"
        isLoading={verifyMutation.isPending}
      />
    </div>
  );
}
