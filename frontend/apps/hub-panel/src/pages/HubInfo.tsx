import React from 'react';
import { useCurrentUser, useHub, useHubStats } from '@crosscart/hooks';
import { PageHeader, Card, CardHeader, CardContent, Badge, Spinner } from '@crosscart/ui';
import { MapPin, Building2, Users, Phone, Database, UserCog } from 'lucide-react';
import { useActiveHubId } from '../hooks/useActiveHub';
import HubScopeRequired from '../components/HubScopeRequired';

const TYPE_LABELS: Record<string, string> = {
  NATIONAL_HUB: 'National Hub',
  REGIONAL_HUB: 'Regional Hub',
  DELIVERY_STATION: 'Delivery Station',
};

export default function HubInfo() {
  const user = useCurrentUser();
  const hubId = useActiveHubId();
  const { data: hub, isLoading } = useHub(hubId);
  const { data: stats } = useHubStats(hubId);

  if (!hubId) return <HubScopeRequired />;

  if (isLoading || !hub) {
    return (
      <div className="flex items-center justify-center py-24">
        <Spinner size="lg" />
      </div>
    );
  }

  const riders = hub.riders ?? [];
  const capacity = Number(hub.capacity) || 0;
  const utilization = capacity > 0 ? Math.min(100, Math.round(((stats?.currentOnHand ?? 0) / capacity) * 100)) : 0;

  const infoItems = [
    { label: 'Hub Code', value: hub.code },
    { label: 'Type', value: TYPE_LABELS[hub.type] || hub.type },
    { label: 'City', value: hub.city || '—' },
    { label: 'District', value: hub.district || '—' },
    { label: 'Division', value: hub.division || '—' },
    { label: 'Status', value: hub.isActive ? 'Active' : 'Inactive' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={hub.name}
        subtitle={hub.address || 'Hub details'}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <CardHeader>
            <h3 className="text-lg font-semibold text-foreground flex items-center gap-2">
              <Building2 className="h-5 w-5 text-primary" /> Hub Information
            </h3>
          </CardHeader>
          <CardContent className="space-y-3">
            {infoItems.map((item) => (
              <div key={item.label} className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">{item.label}</span>
                <span className="text-sm font-medium text-foreground">{item.value}</span>
              </div>
            ))}
            <div className="flex flex-wrap items-start justify-between gap-x-4">
              <span className="text-sm text-muted-foreground flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" /> Address
              </span>
              <span className="text-sm font-medium text-foreground text-right max-w-full sm:max-w-[200px]">{hub.address || '—'}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h3 className="text-lg font-semibold text-foreground flex items-center gap-2">
              <Database className="h-5 w-5 text-green-600" /> Capacity
            </h3>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm text-muted-foreground">Utilization</span>
                <span className="text-sm font-semibold text-foreground">{utilization}%</span>
              </div>
              <div className="w-full h-3 bg-muted rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${utilization > 90 ? 'bg-red-500' : utilization > 70 ? 'bg-amber-500' : 'bg-green-500'}`}
                  style={{ width: `${utilization}%` }}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 bg-muted/50 rounded-lg">
                <p className="text-xs text-muted-foreground">Parcels On Hand</p>
                <p className="text-xl font-bold text-foreground">{stats?.currentOnHand ?? 0}</p>
              </div>
              <div className="p-3 bg-muted/50 rounded-lg">
                <p className="text-xs text-muted-foreground">Capacity</p>
                <p className="text-xl font-bold text-foreground">{capacity || '∞'}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h3 className="text-lg font-semibold text-foreground flex items-center gap-2">
              <UserCog className="h-5 w-5 text-purple-600" /> Summary
            </h3>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-primary" />
                <span className="text-sm font-medium text-foreground">Assigned Riders</span>
              </div>
              <Badge variant="blue">{riders.length}</Badge>
            </div>
            <div className="flex items-center justify-between p-3 bg-green-50 rounded-lg">
              <div className="flex items-center gap-2">
                <Phone className="h-5 w-5 text-green-600" />
                <span className="text-sm font-medium text-foreground">Today Scans</span>
              </div>
              <Badge variant="green">{stats?.today?.scans ?? 0}</Badge>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <h3 className="text-lg font-semibold text-foreground flex items-center gap-2">
            <Users className="h-5 w-5 text-muted-foreground" /> Hub Staff / Riders
          </h3>
        </CardHeader>
        <CardContent>
          {riders.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">No riders assigned to this hub yet</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-border">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">Name</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">Phone</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">Status</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">Deliveries</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">Rating</th>
                  </tr>
                </thead>
                <tbody className="bg-card divide-y divide-border">
                  {riders.map((r: any) => (
                    <tr key={r.id} className="hover:bg-accent/50 transition-colors">
                      <td className="px-4 py-3 text-sm font-medium text-foreground">{r.userId?.fullName || '—'}</td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">{r.phone || '—'}</td>
                      <td className="px-4 py-3">
                        <Badge variant={r.status === 'OFFLINE' ? 'gray' : 'green'}>{r.status || '—'}</Badge>
                      </td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">{r.totalDeliveries ?? 0}</td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">{r.rating ? Number(r.rating).toFixed(1) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
