'use client';

import { useAuth } from '@crosscart/auth';
import { Card, StatCard, EmptyState } from '@crosscart/ui';
import { BarChart } from '@crosscart/ui';
import { formatCurrency, formatDate } from '@crosscart/utils';
import { Package, TrendingUp, Truck, Wallet, Plus, ArrowRight, Eye, MapPin, Inbox } from 'lucide-react';
import Link from 'next/link';
import { useMerchantDashboard, useParcels, useMyStores } from '@crosscart/hooks';
import { Skeleton } from '@crosscart/ui';
import { useMerchantVerification } from '@/components/useMerchantVerification';
import { PendingApprovalBanner } from '@/components/PendingApprovalBanner';
import { OnboardingChecklist } from '@/components/OnboardingChecklist';
import { MerchantHealthCard } from '@/components/MerchantHealthCard';

export default function DashboardPage() {
  const user = useAuth((s) => s.user);
  const merchantId = user?.merchantId as string | undefined;
  const { data: dash, isLoading: dashLoading } = useMerchantDashboard(merchantId || '');
  const { data: parcelsData, isLoading: parcelsLoading } = useParcels({ limit: 5 });
  const { data: stores } = useMyStores();
  const { isVerified, status } = useMerchantVerification();

  const overview = dash?.overview;
  const trend = (dash?.volumeTrend || []).map((t: any) => ({ name: t.label, parcels: t.count, delivered: t.delivered }));
  const recent = (dash?.recentParcels || parcelsData?.data || []).slice(0, 5);

  const quickActions = isVerified
    ? [
        { href: '/parcels/create', label: 'Create Parcel', icon: Plus, desc: 'Register a new shipment' },
        { href: '/parcels/incoming', label: 'My Delivery', icon: Inbox, desc: 'Parcels coming to you' },
        { href: '/pickups/schedule', label: 'Schedule Pickup', icon: Truck, desc: 'Request a rider' },
        { href: '/wallet', label: 'Check Wallet', icon: Wallet, desc: 'Balance & settlements' },
        { href: '/earnings', label: 'View Earnings', icon: TrendingUp, desc: 'Revenue reports' },
      ]
    : [
        { href: '/parcels', label: 'My Parcels', icon: Package, desc: 'View all shipments' },
        { href: '/parcels/incoming', label: 'My Delivery', icon: Inbox, desc: 'Parcels coming to you' },
        { href: '/rates', label: 'Rate Calculator', icon: TrendingUp, desc: 'Check delivery pricing' },
        { href: '/wallet', label: 'Check Wallet', icon: Wallet, desc: 'Balance & settlements' },
        { href: '/earnings', label: 'View Earnings', icon: TrendingUp, desc: 'Revenue reports' },
      ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium text-brand-600">Dashboard</p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink-900">
            Welcome back, {user?.fullName?.split(' ')[0] || 'Merchant'}
          </h1>
          <p className="mt-1 text-sm text-ink-500">Here&apos;s what&apos;s happening with your shipments today.</p>
        </div>
        <Link href={isVerified ? '/parcels/create' : '/parcels'} className="mp-btn-primary">
          <Plus className="h-4 w-4" /> {isVerified ? 'New Parcel' : 'My Parcels'}
        </Link>
      </div>

      <PendingApprovalBanner status={status} />

      <OnboardingChecklist
        steps={[
          {
            id: 'verify',
            label: 'Verify your merchant account',
            description: 'Upload business documents to unlock COD and payouts.',
            href: '/settings',
            done: isVerified,
          },
          {
            id: 'store',
            label: 'Add your pickup store',
            description: 'We use the store address for rider pickups.',
            href: '/stores',
            done: (stores?.length ?? 0) > 0,
          },
          {
            id: 'booking',
            label: 'Create your first parcel',
            description: 'Book a shipment and track it end to end.',
            href: '/parcels/create',
            done: Number(overview?.totalParcels ?? 0) > 0,
          },
        ]}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Active Parcels"
          value={dashLoading ? '-' : (overview?.activeParcels ?? 0)}
          icon={<Package className="h-5 w-5" />}
          trend="up"
          trendValue={`${overview?.successRate ?? 0}% success`}
        />
        <StatCard
          label="Delivered Today"
          value={dashLoading ? '-' : (overview?.deliveredToday ?? 0)}
          icon={<Truck className="h-5 w-5" />}
          trend="up"
          trendValue={`${overview?.deliveredTotal ?? 0} total`}
        />
        <StatCard
          label="Pending Pickups"
          value={dashLoading ? '-' : (overview?.pendingPickups ?? 0)}
          icon={<Package className="h-5 w-5" />}
          trendValue={`${overview?.failedCount ?? 0} failed`}
        />
        <StatCard
          label="Earnings This Month"
          value={dashLoading ? '-' : formatCurrency(overview?.earningsThisMonth ?? 0)}
          icon={<TrendingUp className="h-5 w-5" />}
          trend="up"
          trendValue={`${formatCurrency(overview?.totalCodAmount ?? 0)} COD`}
        />
      </div>

      {merchantId ? <MerchantHealthCard merchantId={merchantId} /> : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="border-b border-ink-100 p-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-ink-900">Parcel Volume</h3>
                <p className="text-xs text-ink-500">Shipments over the last 7 days</p>
              </div>
              <span className="mp-badge border border-brand-200 bg-brand-50 text-brand-700">Last 7 days</span>
            </div>
          </div>
          <div className="p-5">
            {dashLoading ? (
              <Skeleton className="h-64 w-full rounded-xl" />
            ) : trend.length ? (
              <BarChart
                data={trend}
                bars={[
                  { dataKey: 'parcels', color: '#4f46e5', name: 'Created' },
                  { dataKey: 'delivered', color: '#16a34a', name: 'Delivered' },
                ]}
              />
            ) : (
              <EmptyState title="No volume yet" description="Create parcels to see your 7-day trend." />
            )}
          </div>
        </Card>

        <div className="space-y-4">
          <div className="mp-card p-5">
            <h3 className="text-base font-semibold text-ink-900">Quick Actions</h3>
            <div className="mt-4 grid grid-cols-1 gap-3">
              {quickActions.map((qa) => (
                <Link key={qa.href} href={qa.href} className="group flex items-center gap-3 rounded-xl border border-ink-200 p-3 transition-colors hover:border-brand-300 hover:bg-brand-50/50">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                    <qa.icon className="h-4 w-4" />
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-medium text-ink-900">{qa.label}</p>
                    <p className="text-xs text-ink-500">{qa.desc}</p>
                  </div>
                  <ArrowRight className="h-4 w-4 text-ink-300 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-600" />
                </Link>
              ))}
            </div>
          </div>

          <div className="mp-card p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-ink-900">Recent Parcels</h3>
              <Link href="/parcels" className="inline-flex items-center gap-1 text-sm font-medium text-brand-600 hover:text-brand-700">
                View All <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            <div className="mt-4">
              {parcelsLoading || dashLoading ? (
                <div className="space-y-3">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <Skeleton key={i} className="h-14 w-full rounded-xl" />
                  ))}
                </div>
              ) : recent.length ? (
                <div className="space-y-2">
                  {recent.map((parcel: any) => (
                    <Link
                      key={parcel.id}
                      href={`/parcels/${parcel.id}`}
                      className="flex items-center justify-between rounded-xl p-2.5 transition-colors hover:bg-ink-50"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-ink-100 text-ink-500">
                          <MapPin className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-mono text-xs font-medium text-ink-900">{parcel.trackingNumber}</p>
                          <p className="truncate text-xs text-ink-500">{parcel.recipientName} &middot; {formatDate(parcel.createdAt)}</p>
                        </div>
                      </div>
                      <Eye className="h-4 w-4 shrink-0 text-ink-300" />
                    </Link>
                  ))}
                </div>
              ) : (
                <EmptyState title="No parcels yet" description="Create your first parcel to get started." />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
