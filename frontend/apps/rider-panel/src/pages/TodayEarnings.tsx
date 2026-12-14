import React from 'react';
import { useRiderEarnings, useRiderMe } from '@crosscart/hooks';
import { PageHeader, Card, CardHeader, CardContent, StatCard, Spinner } from '@crosscart/ui';
import { DollarSign, TrendingUp, Package, Clock } from 'lucide-react';
import { format, isToday } from 'date-fns';

export default function TodayEarnings() {
  const { data: rider } = useRiderMe();
  const { data, isLoading } = useRiderEarnings(rider?.id ?? '', { limit: 100 });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    );
  }

  const earnings = data?.data ?? [];
  const todayEarnings = earnings.filter((e: any) => e.createdAt && isToday(new Date(e.createdAt)));

  const totalEarnings = todayEarnings.reduce((sum: number, e: any) => sum + (Number(e.amount) || 0), 0);
  const deliveryCount = todayEarnings.length;
  const avgPerTrip = deliveryCount > 0 ? Math.round(totalEarnings / deliveryCount) : 0;

  const trips = todayEarnings;
  const latestTrip = todayEarnings[0];

  return (
    <div className="space-y-4">
      <PageHeader title="Today's Earnings" subtitle="Real-time earnings breakdown" />

      <div className="grid grid-cols-2 gap-3">
        <StatCard label="Total Earnings" value={`৳${totalEarnings.toLocaleString()}`} icon={<DollarSign className="h-5 w-5" />} />
        <StatCard label="Deliveries" value={deliveryCount} icon={<Package className="h-5 w-5" />} />
        <StatCard label="Avg per Trip" value={`৳${avgPerTrip.toLocaleString()}`} icon={<TrendingUp className="h-5 w-5" />} />
        <StatCard
          label="Latest Trip"
          value={latestTrip?.createdAt ? format(new Date(latestTrip.createdAt), 'hh:mm a') : '—'}
          icon={<Clock className="h-5 w-5" />}
        />
      </div>

      <Card>
        <CardHeader>
          <h3 className="text-lg font-semibold text-foreground">Today's Trips</h3>
        </CardHeader>
        <CardContent>
          {trips.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">No earnings recorded yet</p>
          ) : (
            <div className="divide-y divide-border">
              {trips.map((earning: any) => {
                const amount = Number(earning.amount ?? 0);
                const label = earning.trip?.recipientName || earning.description || earning.type || 'Trip';
                const time = earning.createdAt
                  ? new Date(earning.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                  : '—';
                return (
                  <div key={earning.id} className="flex items-center justify-between py-3">
                    <div>
                      <p className="text-sm font-medium text-foreground">{label}</p>
                      <p className="text-xs text-muted-foreground">{time}</p>
                    </div>
                    <div className="text-right">
                      <p className={`text-sm font-semibold ${amount > 0 ? 'text-green-600' : 'text-red-500'}`}>
                        {amount > 0 ? `৳${amount.toLocaleString()}` : (earning.status === 'FAILED' || earning.status === 'FAILED_DELIVERY' ? 'Failed' : '৳0')}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
