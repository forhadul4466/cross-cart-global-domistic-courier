import { useAuth } from '@crosscart/auth';
import { useNavigate } from 'react-router-dom';
import { useRiderPerformance, useRiderEarnings, useMyDeliveries, useMyPickups, useRiderMe, useUpdateRiderStatus } from '@crosscart/hooks';
import { StatCard, Card, CardHeader, CardContent, PageHeader, Spinner, Badge, toast } from '@crosscart/ui';
import { Package, DollarSign, Star, TrendingUp, Clock, MapPin } from 'lucide-react';
import { format, isToday } from 'date-fns';
import { RiderStatus } from '@crosscart/types';
import { parcelsApi } from '@crosscart/api-client';
import CodeScanner, { extractTrackingNumber } from '../components/ScanInput';

const ACTIVE_DELIVERY_STATUSES = ['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY'];
const ACTIVE_PICKUP_STATUSES = ['ASSIGNED', 'IN_PROGRESS', 'PICKED_UP'];

export default function Dashboard() {
  const user = useAuth((s) => s.user);
  const navigate = useNavigate();
  const { data: rider } = useRiderMe();
  const updateStatus = useUpdateRiderStatus();
  const { data: performance } = useRiderPerformance(rider?.id ?? '');
  const { data: earningsData } = useRiderEarnings(rider?.id ?? '', { limit: 100 });
  const { data: deliveriesData } = useMyDeliveries({ limit: 100 });
  const { data: pickupsData } = useMyPickups({ limit: 100 });

  if (!user) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    );
  }

  const isOnline = !!rider?.status && rider.status !== RiderStatus.OFFLINE;

  const deliveries = deliveriesData?.data ?? [];
  const pickups = pickupsData?.data ?? [];
  const earnings = earningsData?.data ?? [];

  const todaysDeliveries = deliveries.filter(
    (d: any) => isToday(new Date(d.createdAt)) || isToday(new Date(d.scheduledAt)),
  ).length;
  const todaysEarnings = earnings
    .filter((e: any) => isToday(new Date(e.createdAt)))
    .reduce((sum: number, e: any) => sum + (Number(e.amount) || 0), 0);
  const completedDeliveries = deliveries.filter((d: any) => d.status === 'DELIVERED').length;
  const successRate = performance?.successRate ?? (completedDeliveries && deliveries.length
    ? Math.round((completedDeliveries / deliveries.length) * 100)
    : 0);

  const pendingActions = [
    ...deliveries
      .filter((d: any) => ACTIVE_DELIVERY_STATUSES.includes(d.status))
      .map((d: any) => ({
        id: d.id,
        type: 'Delivery',
        address: d.recipientAddress || d.parcel?.recipientAddress || 'No address',
        time: d.scheduledAt ? format(new Date(d.scheduledAt), 'hh:mm a') : 'Pending',
        priority: d.parcel?.priority || 'STANDARD',
      })),
    ...pickups
      .filter((p: any) => ACTIVE_PICKUP_STATUSES.includes(p.status))
      .map((p: any) => ({
        id: p.id,
        type: 'Pickup',
        address: p.address || p.merchant?.address || 'No address',
        time: p.pickupTimeSlot || (p.pickupDate ? format(new Date(p.pickupDate), 'hh:mm a') : 'Pending'),
        priority: 'STANDARD',
      })),
  ];

  const actions = pendingActions;

  const riderRating = performance?.rating != null ? Number(performance.rating).toFixed(1) : '—';

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Hello, ${user.fullName.split(' ')[0]}`}
        subtitle={`Today - ${format(new Date(), 'MMMM d, yyyy')}`}
        actions={
          <button
            onClick={() => updateStatus.mutate(isOnline ? RiderStatus.OFFLINE : RiderStatus.ONLINE)}
            disabled={updateStatus.isPending}
            className={`px-4 py-2 rounded-full text-sm font-semibold transition-colors disabled:opacity-50 ${
              isOnline ? 'bg-green-100 text-green-800' : 'bg-muted text-muted-foreground'
            }`}
          >
            {updateStatus.isPending ? 'Updating...' : isOnline ? '● Online' : '○ Offline'}
          </button>
        }
      />

      <Card>
        <CardContent className="p-4">
          <CodeScanner
            modes={['manual', 'barcode']}
            onScan={async (raw) => {
              const trackingNumber = extractTrackingNumber(raw);
              if (!trackingNumber) return;
              try {
                const parcel: any = await parcelsApi.track(trackingNumber);
                const parcelId = parcel?.id || parcel?._id;
                if (parcelId) navigate(`/deliveries/${parcelId}`);
                else toast.error('Parcel not found');
              } catch (err: any) {
                toast.error(err?.response?.data?.message || 'Parcel not found');
              }
            }}
            hint="Scan or type a parcel AWB to open the delivery task."
          />
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <StatCard
          label="Today's Deliveries"
          value={todaysDeliveries}
          icon={<Package className="h-5 w-5" />}
        />
        <StatCard
          label="Today's Earnings"
          value={`৳${todaysEarnings.toLocaleString()}`}
          icon={<DollarSign className="h-5 w-5" />}
        />
        <StatCard
          label="Rating"
          value={riderRating}
          icon={<Star className="h-5 w-5" />}
        />
        <StatCard
          label="Completed"
          value={`${completedDeliveries}${deliveries.length ? `/${deliveries.length}` : ''}`}
          icon={<TrendingUp className="h-5 w-5" />}
        />
        <StatCard
          label="Success Rate"
          value={`${successRate}%`}
          icon={<TrendingUp className="h-5 w-5" />}
        />
      </div>

      <Card>
        <CardHeader>
          <h3 className="text-lg font-semibold text-foreground">Pending Actions</h3>
        </CardHeader>
        <CardContent className="space-y-3">
          {actions.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">No pending pickups or deliveries.</p>
          ) : (
            actions.map((action) => (
              <button
                key={action.id}
                type="button"
                onClick={() => navigate(action.type === 'Delivery' ? `/deliveries/${action.id}` : `/pickups/${action.id}`)}
                className="flex w-full items-start gap-3 rounded-lg bg-muted/50 p-3 text-left transition-colors hover:bg-accent"
              >
                <div className="flex-shrink-0 rounded-lg bg-muted p-2">
                  {action.type === 'Delivery' ? (
                    <Package className="h-4 w-4 text-primary" />
                  ) : (
                    <MapPin className="h-4 w-4 text-primary" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground">{action.type}</p>
                  <p className="truncate text-xs text-muted-foreground">{action.address}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <Clock className="h-3 w-3 text-muted-foreground" />
                    <span className="text-xs text-muted-foreground">{action.time}</span>
                    <Badge variant={action.priority?.toUpperCase() === 'EXPRESS' ? 'red' : 'blue'}>
                      {action.priority?.replace(/_/g, ' ')}
                    </Badge>
                  </div>
                </div>
                <span className="flex-shrink-0 rounded-lg border border-primary px-3 py-1.5 text-xs font-medium text-primary">Start</span>
              </button>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
