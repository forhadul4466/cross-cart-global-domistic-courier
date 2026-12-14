import { StatCard } from '@crosscart/ui';
import { Users, UserCheck, UserX, ShieldCheck } from 'lucide-react';
import { useUserStats } from '@crosscart/hooks';

export function UserStatsCards() {
  const { data, isLoading, isError, refetch } = useUserStats();

  if (isError) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-xl border border-border bg-card p-4 shadow-card sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">Could not load user statistics.</p>
        <button
          type="button"
          onClick={() => refetch()}
          className="rounded-xl border border-border px-3 py-1.5 text-sm font-medium text-foreground hover:bg-accent"
        >
          Retry
        </button>
      </div>
    );
  }

  const value = (n?: number) => (isLoading || n === undefined ? '—' : n.toLocaleString());

  return (
    <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
      <StatCard
        label="Total Users"
        value={value(data?.totalUsers)}
        trend={data && data.newLast30Days > 0 ? 'up' : undefined}
        trendValue={data ? `+${data.newLast30Days} in 30 days` : undefined}
        icon={<Users className="h-5 w-5 text-primary" />}
      />
      <StatCard
        label="Active Users"
        value={value(data?.activeUsers)}
        trendValue={data && data.totalUsers ? `${Math.round((data.activeUsers / data.totalUsers) * 100)}% of total` : undefined}
        icon={<UserCheck className="h-5 w-5 text-primary" />}
      />
      <StatCard
        label="Inactive Users"
        value={value(data?.inactiveUsers)}
        trendValue="Deactivated or suspended"
        icon={<UserX className="h-5 w-5 text-muted-foreground" />}
      />
      <StatCard
        label="Verified Users"
        value={value(data?.verifiedUsers)}
        trendValue={data ? `${data.unverifiedUsers.toLocaleString()} awaiting verification` : undefined}
        icon={<ShieldCheck className="h-5 w-5 text-primary" />}
      />
    </div>
  );
}
