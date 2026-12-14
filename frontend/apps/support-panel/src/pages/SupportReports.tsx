import React, { useState } from 'react';
import { PageHeader, Card, CardHeader, CardContent, StatCard, Tabs, TabList, Tab, TabPanel, Select, LineChart, BarChart, Spinner, DataTable, Button } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { TicketCheck, TrendingUp, Clock, Star, Download } from 'lucide-react';
import { useSupportReports, useExportSupportTickets } from '@crosscart/hooks';
import { toast } from '@crosscart/ui';

const columnHelper = createColumnHelper<any>();

const agentColumns = [
  columnHelper.accessor('name', { header: 'Agent' }),
  columnHelper.accessor('assigned', { header: 'Assigned' }),
  columnHelper.accessor('resolved', { header: 'Resolved' }),
  columnHelper.accessor('rate', { header: 'Rate', cell: (info) => `${info.getValue()}%` }),
];

export default function SupportReports() {
  const [months, setMonths] = useState('6');
  const [tab, setTab] = useState('volume');
  const { data: report, isLoading } = useSupportReports({ months });
  const exportTickets = useExportSupportTickets();

  const handleExport = async () => {
    try {
      const blob = await exportTickets.mutateAsync({});
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `support-tickets-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success('Export started', 'Tickets CSV downloaded');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Export failed');
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Support Reports"
        subtitle="Support team performance metrics and analytics"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" icon={<Download className="h-4 w-4" />} loading={exportTickets.isPending} onClick={handleExport}>
              Export CSV
            </Button>
            <Select
              options={[
                { value: '3', label: 'Last 3 months' },
                { value: '6', label: 'Last 6 months' },
                { value: '12', label: 'Last 12 months' },
              ]}
              value={months}
              onChange={(e) => e.target.value && setMonths(e.target.value)}
              className="w-44"
            />
          </div>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Tickets" value={report?.total ?? 0} icon={<TicketCheck className="h-5 w-5" />} />
        <StatCard label="Resolution Rate" value={`${report?.resolutionRate ?? 0}%`} icon={<TrendingUp className="h-5 w-5" />} />
        <StatCard label="Avg Resolution" value={`${report?.avgResolutionHours ?? 0} hrs`} icon={<Clock className="h-5 w-5" />} />
        <StatCard label="CSAT" value={`${report?.csat ?? 0}/5`} icon={<Star className="h-5 w-5" />} />
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabList>
          <Tab value="volume">Ticket Volume</Tab>
          <Tab value="categories">Categories</Tab>
          <Tab value="agents">Agent Performance</Tab>
        </TabList>

        <TabPanel value="volume">
          <Card>
            <CardHeader>
              <h3 className="text-lg font-semibold">Ticket Volume Trend</h3>
            </CardHeader>
            <CardContent>
              {report?.volume?.length ? (
                <LineChart
                  data={report.volume}
                  lines={[
                    { dataKey: 'opened', color: '#3b82f6', name: 'Opened' },
                    { dataKey: 'resolved', color: '#22c55e', name: 'Resolved' },
                  ]}
                />
              ) : (
                <p className="text-muted-foreground text-center py-12">No data available</p>
              )}
            </CardContent>
          </Card>
        </TabPanel>

        <TabPanel value="categories">
          <Card>
            <CardHeader>
              <h3 className="text-lg font-semibold">Tickets by Category</h3>
            </CardHeader>
            <CardContent>
              {report?.category?.length ? (
                <BarChart
                  data={report.category.map((c: any) => ({ ...c, tickets: c.tickets ?? c.value }))}
                  bars={[{ dataKey: 'tickets', color: '#10b981', name: 'Tickets' }]}
                />
              ) : (
                <p className="text-muted-foreground text-center py-12">No data available</p>
              )}
            </CardContent>
          </Card>
        </TabPanel>

        <TabPanel value="agents">
          <Card padding={false}>
            <DataTable
              columns={agentColumns}
              data={report?.agents ?? []}
              isLoading={false}
              emptyMessage="No agent performance data"
            />
          </Card>
        </TabPanel>
      </Tabs>
    </div>
  );
}
