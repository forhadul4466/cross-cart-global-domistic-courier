import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { smsApi } from '@crosscart/api-client';
import {
  PageHeader, Card, CardContent, DataTable, Badge, Button, Input, Select, StatCard, Tabs, TabList, Tab, TabPanel, toast,
} from '@crosscart/ui';
import { ColumnDef } from '@tanstack/react-table';
import { format } from 'date-fns';
import { CheckCircle2, MessageSquare, Send, XCircle, Zap } from 'lucide-react';

interface SmsLogRow {
  id: string;
  userId?: string;
  phone?: string;
  message?: string;
  template?: string;
  channel?: string;
  provider?: string;
  status?: string;
  providerId?: string;
  error?: string;
  sentAt?: string;
}

const statusVariant = (status?: string) => {
  if (status === 'SENT') return 'green';
  if (status === 'FAILED') return 'red';
  return 'gray';
};

export default function SmsOperations() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState('logs');
  const [page, setPage] = useState(1);
  const [phoneFilter, setPhoneFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('');
  const [sendForm, setSendForm] = useState({ target: '', phone: '', userId: '', message: '' });
  const [testForm, setTestForm] = useState({ phone: '', message: 'Cross Cart test SMS' });

  const { data: stats } = useQuery({
    queryKey: ['sms', 'stats'],
    queryFn: () => smsApi.stats(),
  });

  const { data: templateData } = useQuery({
    queryKey: ['sms', 'templates'],
    queryFn: () => smsApi.listTemplates(),
  });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['sms', 'logs', page, phoneFilter, statusFilter, channelFilter],
    queryFn: () => smsApi.listLogs({
      page,
      limit: 20,
      ...(phoneFilter ? { phone: phoneFilter } : {}),
      ...(statusFilter ? { status: statusFilter } : {}),
      ...(channelFilter ? { channel: channelFilter } : {}),
    }),
  });

  const send = useMutation({
    mutationFn: () => smsApi.send({
      ...(sendForm.target === 'userId' ? { userId: sendForm.userId.trim() } : { phone: sendForm.phone.trim() }),
      message: sendForm.message.trim(),
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sms'] });
      toast.success('SMS queued');
      setSendForm({ target: '', phone: '', userId: '', message: '' });
    },
    onError: (error: any) => toast.error(error?.response?.data?.message || 'Failed to send SMS'),
  });

  const sendTest = useMutation({
    mutationFn: () => smsApi.sendTest({ phone: testForm.phone.trim(), message: testForm.message.trim() }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sms'] });
      toast.success('Test SMS processed');
    },
    onError: (error: any) => toast.error(error?.response?.data?.message || 'Test SMS failed'),
  });

  const logs: SmsLogRow[] = data?.data ?? [];
  const templates: any[] = templateData?.templates ?? [];
  const today = (stats as any)?.today ?? {};
  const week = (stats as any)?.week ?? {};
  const month = (stats as any)?.month ?? {};

  const totals = useMemo(
    () => ({
      todaySent: Number(today.SENT || 0),
      todayFailed: Number(today.FAILED || 0),
      weekTotal: Number(week.TOTAL || 0),
      monthTotal: Number(month.TOTAL || 0),
    }),
    [today, week, month],
  );

  const handleSend = () => {
    if (sendForm.target === 'userId' && !sendForm.userId.trim()) {
      toast.error('User ID is required');
      return;
    }
    if (sendForm.target !== 'userId' && !sendForm.phone.trim()) {
      toast.error('Phone number is required');
      return;
    }
    if (!sendForm.message.trim()) {
      toast.error('Message is required');
      return;
    }
    send.mutate();
  };

  const handleTest = () => {
    if (!testForm.phone.trim() || !testForm.message.trim()) {
      toast.error('Phone and message are required');
      return;
    }
    sendTest.mutate();
  };

  const columns: ColumnDef<SmsLogRow>[] = [
    {
      header: 'Recipient',
      id: 'recipient',
      cell: ({ row }) => (
        <div>
          <p className="text-sm font-medium text-foreground">{row.original.phone || '—'}</p>
          <p className="font-mono text-xs text-muted-foreground">{row.original.userId || 'no user'}</p>
        </div>
      ),
    },
    {
      header: 'Channel',
      accessorKey: 'channel',
      cell: ({ row }) => <Badge variant={row.original.channel === 'PUSH' ? 'blue' : 'gray'}>{row.original.channel || 'SMS'}</Badge>,
    },
    {
      header: 'Message',
      id: 'message',
      cell: ({ row }) => <p className="max-w-md truncate text-sm text-muted-foreground">{row.original.message || '—'}</p>,
    },
    {
      header: 'Status',
      accessorKey: 'status',
      cell: ({ row }) => (
        <div>
          <Badge variant={statusVariant(row.original.status) as any}>{row.original.status || 'UNKNOWN'}</Badge>
          {row.original.error ? <p className="mt-1 max-w-[200px] truncate text-xs text-red-600">{row.original.error}</p> : null}
        </div>
      ),
    },
    {
      header: 'Provider',
      accessorKey: 'provider',
      cell: ({ row }) => <span className="text-sm text-muted-foreground">{row.original.provider || '—'}</span>,
    },
    {
      header: 'Sent',
      id: 'sentAt',
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground">
          {row.original.sentAt ? format(new Date(row.original.sentAt), 'MMM d, yyyy HH:mm') : '—'}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="SMS Operations"
        subtitle="Delivery logs, manual sends, provider tests and template reference"
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <StatCard label="Sent today" value={totals.todaySent.toLocaleString()} icon={<CheckCircle2 className="h-5 w-5" />} />
        <StatCard label="Failed today" value={totals.todayFailed.toLocaleString()} icon={<XCircle className="h-5 w-5 text-destructive" />} />
        <StatCard label="Last 7 days" value={totals.weekTotal.toLocaleString()} icon={<MessageSquare className="h-5 w-5" />} />
        <StatCard label="Last 30 days" value={totals.monthTotal.toLocaleString()} icon={<Zap className="h-5 w-5" />} />
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabList>
          <Tab value="logs">Delivery Logs</Tab>
          <Tab value="send">Send SMS</Tab>
          <Tab value="templates">Templates</Tab>
        </TabList>

        <TabPanel value="logs">
          <Card>
            <CardContent>
              <DataTable
                columns={columns}
                data={logs}
                isLoading={isLoading}
                isError={isError}
                onRetry={refetch}
                total={data?.meta?.total}
                page={page}
                onPageChange={setPage}
                pageSize={20}
                emptyMessage="No SMS logs yet"
                toolbar={
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      placeholder="Filter by phone"
                      value={phoneFilter}
                      onChange={(event) => { setPhoneFilter(event.target.value); setPage(1); }}
                      className="w-full sm:w-48"
                    />
                    <Select
                      value={statusFilter}
                      onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}
                      className="w-full sm:w-40"
                    >
                      <option value="">All statuses</option>
                      <option value="SENT">Sent</option>
                      <option value="FAILED">Failed</option>
                      <option value="SKIPPED">Skipped</option>
                    </Select>
                    <Select
                      value={channelFilter}
                      onChange={(event) => { setChannelFilter(event.target.value); setPage(1); }}
                      className="w-full sm:w-36"
                    >
                      <option value="">All channels</option>
                      <option value="SMS">SMS</option>
                      <option value="PUSH">Push</option>
                    </Select>
                  </div>
                }
              />
            </CardContent>
          </Card>
        </TabPanel>

        <TabPanel value="send">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardContent className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">Send a message</h3>
                  <p className="text-xs text-muted-foreground">Deliver to a phone number or a platform user.</p>
                </div>
                <Select
                  label="Recipient type"
                  value={sendForm.target}
                  onChange={(event) => setSendForm({ ...sendForm, target: event.target.value })}
                >
                  <option value="">Phone number</option>
                  <option value="userId">Platform user</option>
                </Select>
                {sendForm.target === 'userId' ? (
                  <Input
                    label="User ID *"
                    value={sendForm.userId}
                    onChange={(event) => setSendForm({ ...sendForm, userId: event.target.value })}
                    placeholder="Platform user ID"
                  />
                ) : (
                  <Input
                    label="Phone *"
                    value={sendForm.phone}
                    onChange={(event) => setSendForm({ ...sendForm, phone: event.target.value })}
                    placeholder="017XXXXXXXX"
                  />
                )}
                <div>
                  <label className="mb-1 block text-sm font-medium">Message *</label>
                  <textarea
                    value={sendForm.message}
                    onChange={(event) => setSendForm({ ...sendForm, message: event.target.value })}
                    rows={4}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                    placeholder="Message body"
                  />
                </div>
                <Button icon={<Send className="h-4 w-4" />} isLoading={send.isPending} onClick={handleSend}>
                  Send SMS
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">Provider test</h3>
                  <p className="text-xs text-muted-foreground">Raw send through the configured provider; no user resolution or opt-out filtering.</p>
                </div>
                <Input
                  label="Phone *"
                  value={testForm.phone}
                  onChange={(event) => setTestForm({ ...testForm, phone: event.target.value })}
                  placeholder="017XXXXXXXX"
                />
                <Input
                  label="Message *"
                  value={testForm.message}
                  onChange={(event) => setTestForm({ ...testForm, message: event.target.value })}
                />
                <Button variant="outline" icon={<Zap className="h-4 w-4" />} isLoading={sendTest.isPending} onClick={handleTest}>
                  Send Test
                </Button>
              </CardContent>
            </Card>
          </div>
        </TabPanel>

        <TabPanel value="templates">
          <Card>
            <CardContent>
              {templates.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">No templates available.</p>
              ) : (
                <div className="space-y-3">
                  {templates.map((template) => (
                    <div key={template.key} className="rounded-lg border border-border p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-mono text-sm font-semibold text-foreground">{template.key}</p>
                        <Badge variant="blue">{(template.languages || []).join(' / ') || 'en'}</Badge>
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">{template.description || '—'}</p>
                      <p className="mt-2 text-xs text-muted-foreground">
                        Variables: {(template.variables || []).length ? template.variables.join(', ') : 'none'}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabPanel>
      </Tabs>
    </div>
  );
}
