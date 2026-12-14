import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useSupportStats, useSupportSla, useRefreshSla } from '@crosscart/hooks';
import { useAuth } from '@crosscart/auth';
import { StatCard, Card, CardHeader, CardContent, PageHeader, Spinner, Button, toast } from '@crosscart/ui';
import { AreaChart, PieChart } from '@crosscart/ui';
import { TicketCheck, Clock, TrendingUp, Smile, AlertTriangle, Inbox, RefreshCw, ShieldAlert, Timer } from 'lucide-react';
import { format } from 'date-fns';

const CHART_COLORS = ['#3b82f6', '#8b5cf6', '#f59e0b', '#6b7280'];

const priorityColors: Record<string, string> = {
  URGENT: 'text-red-700 bg-red-100',
  HIGH: 'text-orange-700 bg-orange-100',
  MEDIUM: 'text-primary bg-muted',
  LOW: 'text-foreground bg-muted',
};

const statusColors: Record<string, string> = {
  OPEN: 'text-green-700 bg-green-100',
  IN_PROGRESS: 'text-yellow-700 bg-yellow-100',
  RESOLVED: 'text-primary bg-muted',
  CLOSED: 'text-foreground bg-muted',
};

export default function Dashboard() {
  const navigate = useNavigate();
  const user = useAuth((s) => s.user);
  const { data: stats, isLoading, isError, refetch } = useSupportStats();
  const { data: sla } = useSupportSla();
  const refreshSla = useRefreshSla();
  const canRefreshSla = user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN' || user?.role === 'SUPPORT_MANAGER';

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    );
  }

  if (isError || !stats) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Support Dashboard"
          subtitle={`Overview for ${format(new Date(), 'MMMM d, yyyy')}`}
        />
        <Card>
          <CardContent>
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <p className="text-sm font-medium text-foreground">Support metrics could not be loaded</p>
              <p className="text-xs text-muted-foreground">The support service did not respond. Please retry.</p>
              <Button variant="outline" size="sm" icon={<RefreshCw className="h-4 w-4" />} onClick={() => refetch()}>
                Retry
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const priorityData = (stats?.byPriority || []).map((p: any, i: number) => ({
    name: p.name,
    value: p.value,
    color: CHART_COLORS[i % CHART_COLORS.length],
  }));
  const recentTickets = stats?.recent || [];
  const resolutionRate = stats?.total
    ? Math.round(((stats.resolved + stats.closed) / stats.total) * 100)
    : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Support Dashboard"
        subtitle={`Overview for ${format(new Date(), 'MMMM d, yyyy')}`}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Open Tickets" value={stats?.open ?? 0} icon={<TicketCheck className="h-5 w-5" />} trend="up" trendValue={`+${stats?.todayNew ?? 0} today`} />
        <StatCard label="In Progress" value={stats?.inProgress ?? 0} icon={<Clock className="h-5 w-5" />} />
        <StatCard label="Resolution Rate" value={`${resolutionRate}%`} icon={<TrendingUp className="h-5 w-5" />} />
        <StatCard label="CSAT" value={`${stats?.csat ?? 0}/5`} icon={<Smile className="h-5 w-5" />} trend={stats?.csatCount ? 'up' : undefined} trendValue={`${stats?.csatCount ?? 0} rated`} />
        <StatCard label="Escalated" value={stats?.escalated ?? 0} icon={<AlertTriangle className="h-5 w-5" />} />
      </div>

      <Card>
        <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-5">
            <div className="flex items-center gap-2">
              <ShieldAlert className={`h-5 w-5 ${(sla?.breached ?? 0) > 0 ? 'text-red-500' : 'text-green-600'}`} />
              <div>
                <p className="text-xs text-muted-foreground">SLA breached</p>
                <p className="text-lg font-semibold text-foreground">{sla?.breached ?? stats?.slaBreached ?? 0}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Timer className="h-5 w-5 text-amber-500" />
              <div>
                <p className="text-xs text-muted-foreground">At risk (2h)</p>
                <p className="text-lg font-semibold text-foreground">{sla?.atRisk ?? stats?.slaAtRisk ?? 0}</p>
              </div>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">SLA compliance</p>
              <p className="text-lg font-semibold text-foreground">{sla?.complianceRate ?? 100}%</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Awaiting first reply</p>
              <p className="text-lg font-semibold text-foreground">{sla?.awaitingFirstResponse ?? 0}</p>
            </div>
          </div>
          {canRefreshSla && (
            <Button
              variant="outline"
              size="sm"
              icon={<RefreshCw className="h-4 w-4" />}
              loading={refreshSla.isPending}
              onClick={async () => {
                try {
                  const result = await refreshSla.mutateAsync();
                  toast.success('SLA refreshed', `${result?.updated ?? 0} ticket(s) marked breached`);
                } catch (err: any) {
                  toast.error(err?.response?.data?.message || 'Failed to refresh SLA');
                }
              }}
            >
              Refresh SLA
            </Button>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <h3 className="text-lg font-semibold text-foreground">Ticket Volume (Last 7 Days)</h3>
          </CardHeader>
          <CardContent>
            {stats?.volume?.length ? (
              <AreaChart data={stats.volume} areas={[{ dataKey: 'value', color: '#3b82f6', name: 'Tickets' }]} />
            ) : (
              <p className="text-muted-foreground text-center py-12">No data available</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h3 className="text-lg font-semibold text-foreground">Priority Breakdown</h3>
          </CardHeader>
          <CardContent>
            {priorityData.length ? (
              <PieChart data={priorityData} />
            ) : (
              <p className="text-muted-foreground text-center py-12">No data available</p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <CardHeader>
            <h3 className="text-lg font-semibold text-foreground">Unassigned Tickets</h3>
          </CardHeader>
          <CardContent>
            <div className="text-center py-6">
              <Inbox className="h-10 w-10 text-primary mx-auto mb-3" />
              <p className="text-4xl font-bold text-foreground">{stats?.unassigned ?? 0}</p>
              <p className="text-sm text-muted-foreground mt-1">Need assignment</p>
              <ButtonOutline onClick={() => navigate('/tickets')} />
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <h3 className="text-lg font-semibold text-foreground">Recent Tickets</h3>
          </CardHeader>
          <CardContent>
            {recentTickets.length ? (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-border">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">Ticket</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">Subject</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">Customer</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">Priority</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">Status</th>
                    </tr>
                  </thead>
                  <tbody className="bg-card divide-y divide-border">
                    {recentTickets.map((ticket: any) => (
                      <tr
                        key={ticket.id}
                        className="hover:bg-accent/50 transition-colors cursor-pointer"
                        onClick={() => navigate(`/tickets/${ticket.id}`)}
                      >
                        <td className="px-4 py-3 text-sm font-medium text-primary">{ticket.ticketNumber}</td>
                        <td className="px-4 py-3 text-sm text-foreground max-w-xs truncate">{ticket.subject}</td>
                        <td className="px-4 py-3 text-sm text-foreground">{ticket.createdBy?.fullName || '-'}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${priorityColors[ticket.priority] || ''}`}>
                            {ticket.priority}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${statusColors[ticket.status] || ''}`}>
                            {ticket.status.replace(/_/g, ' ')}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-muted-foreground text-center py-12">No tickets yet</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function ButtonOutline({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} className="mt-4 text-sm text-primary hover:underline font-medium">
      View all tickets →
    </button>
  );
}
