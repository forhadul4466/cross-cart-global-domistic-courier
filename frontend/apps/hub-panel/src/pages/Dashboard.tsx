import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useCurrentUser, useHubStats, useHubInventory } from '@crosscart/hooks';
import { StatCard, Card, CardHeader, CardContent, PageHeader, Spinner, Button, Badge, StatusBadge } from '@crosscart/ui';
import { BarChart } from '@crosscart/ui';
import { Package, ScanLine, ArrowUpFromLine, ArrowDownToLine, Warehouse, FilePlus, Truck, ListChecks } from 'lucide-react';
import { format } from 'date-fns';
import { useActiveHubId } from '../hooks/useActiveHub';
import HubScopeRequired from '../components/HubScopeRequired';

const SCAN_LABELS: Record<string, string> = {
  INBOUND: 'Parcel scanned inbound',
  OUTBOUND: 'Parcel scanned outbound',
  SORTED: 'Parcel sorted',
  DELIVERY_SCAN: 'Delivery scan',
  PICKUP_SCAN: 'Pickup scan',
  RETURN_SCAN: 'Return scan',
};

const SCAN_COLORS: Record<string, string> = {
  INBOUND: 'bg-purple-100 text-purple-800',
  OUTBOUND: 'bg-teal-100 text-teal-800',
  SORTED: 'bg-muted text-foreground',
  DELIVERY_SCAN: 'bg-green-100 text-green-800',
  PICKUP_SCAN: 'bg-amber-100 text-amber-800',
  RETURN_SCAN: 'bg-red-100 text-red-800',
};

export default function Dashboard() {
  const navigate = useNavigate();
  const user = useCurrentUser();
  const hubId = useActiveHubId();
  const { data: stats, isLoading } = useHubStats(hubId);
  const { data: inventory, isLoading: inventoryLoading } = useHubInventory(hubId);

  const weeklyData = (stats?.weekly ?? []).map((w: any) => ({
    name: format(new Date(w.date), 'EEE'),
    inbound: w.inbound,
    outbound: w.outbound,
  }));

  const capacity = Number(stats?.hub?.capacity) || 0;
  const availableSlots = capacity > 0 ? Math.max(0, capacity - (stats?.currentOnHand ?? 0)) : null;

  if (!hubId) return <HubScopeRequired />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${user?.fullName?.split(' ')[0] || 'Hub User'}`}
        subtitle={`Hub operations overview for ${format(new Date(), 'MMMM d, yyyy')}`}
        actions={
          <div className="flex gap-2">
            <Button variant="outline" icon={<ScanLine className="h-4 w-4" />} onClick={() => navigate('/scan')}>
              Scan Parcel
            </Button>
            <Button variant="primary" icon={<FilePlus className="h-4 w-4" />} onClick={() => navigate('/manifests/create')}>
              Create Manifest
            </Button>
          </div>
        }
      />

      {isLoading ? (
        <div className="flex items-center justify-center py-24">
          <Spinner size="lg" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Parcels in Hub" value={stats?.currentOnHand ?? 0} icon={<Package className="h-5 w-5" />} />
            <StatCard label="Today Scanned" value={stats?.today?.scans ?? 0} icon={<ScanLine className="h-5 w-5" />} />
            <StatCard label="Outgoing Today" value={stats?.today?.outbound ?? 0} icon={<ArrowUpFromLine className="h-5 w-5" />} />
            <StatCard label="Incoming Today" value={stats?.today?.inbound ?? 0} icon={<ArrowDownToLine className="h-5 w-5" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card className="lg:col-span-2">
              <CardHeader>
                <h3 className="text-lg font-semibold text-foreground">Weekly Scan Volume</h3>
              </CardHeader>
              <CardContent>
                <BarChart
                  data={weeklyData}
                  bars={[
                    { dataKey: 'inbound', color: '#8b5cf6', name: 'Inbound' },
                    { dataKey: 'outbound', color: '#3b82f6', name: 'Outbound' },
                  ]}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <h3 className="text-lg font-semibold text-foreground">Quick Stats</h3>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
                  <div className="flex items-center gap-3">
                    <Warehouse className="h-5 w-5 text-primary" />
                    <span className="text-sm font-medium text-foreground">Hub Capacity</span>
                  </div>
                  <span className="text-sm font-semibold text-foreground">
                    {stats?.capacityUtilization != null ? `${stats.capacityUtilization}%` : 'N/A'}
                  </span>
                </div>
                <div className="flex items-center justify-between p-3 bg-green-50 rounded-lg">
                  <div className="flex items-center gap-3">
                    <Package className="h-5 w-5 text-green-600" />
                    <span className="text-sm font-medium text-foreground">Available Slots</span>
                  </div>
                  <span className="text-sm font-semibold text-foreground">{availableSlots != null ? availableSlots : '—'}</span>
                </div>
                <div className="flex items-center justify-between p-3 bg-purple-50 rounded-lg">
                  <div className="flex items-center gap-3">
                    <ArrowUpFromLine className="h-5 w-5 text-purple-600" />
                    <span className="text-sm font-medium text-foreground">Pending Dispatch</span>
                  </div>
                  <span className="text-sm font-semibold text-foreground">{stats?.pendingDispatch ?? 0}</span>
                </div>
                <div className="flex items-center justify-between p-3 bg-amber-50 rounded-lg">
                  <div className="flex items-center gap-3">
                    <Truck className="h-5 w-5 text-amber-600" />
                    <span className="text-sm font-medium text-foreground">Open Manifests</span>
                  </div>
                  <span className="text-sm font-semibold text-foreground">{stats?.pendingManifests ?? 0}</span>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <h3 className="text-lg font-semibold text-foreground">Recent Activity</h3>
              </CardHeader>
              <CardContent>
                {(stats?.recentScans ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground py-6 text-center">No scans yet today. Scan parcels to see activity here.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-border">
                      <thead className="bg-muted/50">
                        <tr>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">Action</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">Tracking #</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">Time</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">Status</th>
                        </tr>
                      </thead>
                      <tbody className="bg-card divide-y divide-border">
                        {(stats?.recentScans ?? []).map((scan: any) => (
                          <tr key={scan.id} className="hover:bg-accent/50 transition-colors">
                            <td className="px-4 py-3 text-sm text-foreground">{SCAN_LABELS[scan.scanType] || scan.scanType}</td>
                            <td className="px-4 py-3 text-sm font-mono text-primary">{scan.parcel?.trackingNumber || '—'}</td>
                            <td className="px-4 py-3 text-sm text-muted-foreground">{format(new Date(scan.createdAt), 'MMM d, hh:mm a')}</td>
                            <td className="px-4 py-3">
                              <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${SCAN_COLORS[scan.scanType] || 'bg-muted text-foreground'}`}>
                                {scan.scanType}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div className="flex items-center gap-2">
                  <ListChecks className="h-5 w-5 text-muted-foreground" />
                  <h3 className="text-lg font-semibold text-foreground">Further Lists - Parcels in Hub</h3>
                </div>
                <Badge variant="blue">{inventory?.parcels?.length || 0}</Badge>
              </CardHeader>
              <CardContent>
                {inventoryLoading ? (
                  <div className="flex items-center justify-center py-10">
                    <Spinner />
                  </div>
                ) : (inventory?.parcels ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground py-6 text-center">No parcels currently held at this hub.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-border">
                      <thead className="bg-muted/50">
                        <tr>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">Tracking #</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">Recipient</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">Destination</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">Status</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">COD</th>
                        </tr>
                      </thead>
                      <tbody className="bg-card divide-y divide-border">
                        {(inventory?.parcels ?? []).slice(0, 15).map((p: any) => (
                          <tr key={p._id || p.id} className="hover:bg-accent/50 transition-colors">
                            <td className="px-4 py-3 text-sm font-mono text-primary">{p.trackingNumber}</td>
                            <td className="px-4 py-3 text-sm text-foreground">{p.recipientName || '—'}</td>
                            <td className="px-4 py-3 text-sm text-muted-foreground">{[p.recipientCity, p.recipientDistrict].filter(Boolean).join(', ') || '—'}</td>
                            <td className="px-4 py-3">
                              <StatusBadge status={p.status} />
                            </td>
                            <td className="px-4 py-3 text-sm text-foreground">৳{p.codAmount?.toLocaleString() || '0'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {(inventory?.parcels?.length || 0) > 15 && (
                      <p className="px-4 py-2 text-xs text-muted-foreground text-center">Showing 15 of {inventory.parcels.length} parcels</p>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
