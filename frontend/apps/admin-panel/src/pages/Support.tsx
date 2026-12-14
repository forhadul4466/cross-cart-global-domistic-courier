import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTickets, useAssignTicket, useAddTicketMessage, useResolveTicket, useEscalateTicket } from '@crosscart/hooks';
import { DataTable, Button, PageHeader, Card, CardHeader, CardContent, StatusBadge, Badge, Modal, Input, Select, toast, ConfirmDialog, StatCard, Spinner } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { useQueryClient } from '@tanstack/react-query';
import { LifeBuoy, UserCheck, MessageSquare, CheckCircle, ArrowUpCircle, Inbox, Clock, CheckCheck, AlertTriangle, Users, Star } from 'lucide-react';
import { supportApi } from '@crosscart/api-client';
import { format } from 'date-fns';

export default function Support() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const { data, isLoading, isError, refetch } = useTickets({ page, limit: 20, search: search || undefined });
  const { data: stats } = useQuery({
    queryKey: ['support-stats'],
    queryFn: () => supportApi.getStats(),
  });
  const { data: agentsData } = useQuery({
    queryKey: ['support-agents'],
    queryFn: () => supportApi.listAgents(),
  });
  const agentsRaw: any = agentsData;
  const agents: any[] = Array.isArray(agentsRaw) ? agentsRaw : (agentsRaw?.agents ?? []);
  const agentOptions = agents.map((a: any) => ({ value: a.id, label: `${a.fullName}${a.phone ? ` (${a.phone})` : ''}${a.openTickets ? ` · ${a.openTickets} open` : ''}` }));
  const assignTicket = useAssignTicket();
  const resolveTicket = useResolveTicket();
  const escalateTicket = useEscalateTicket();
  const addMessage = useAddTicketMessage();

  const [selectedTicket, setSelectedTicket] = useState<any>(null);
  // The ticket list does not include the message thread — fetch the full
  // ticket when the reply modal opens.
  const { data: fullTicket } = useQuery({
    queryKey: ['tickets', selectedTicket?.id],
    queryFn: () => supportApi.getTicket(`${selectedTicket.id}`),
    enabled: !!selectedTicket?.id,
  });
  const openTicket = fullTicket || selectedTicket;
  const [assignId, setAssignId] = useState<string | null>(null);
  const [assignAgentId, setAssignAgentId] = useState('');
  const [messageText, setMessageText] = useState('');
  const [resolveId, setResolveId] = useState<string | null>(null);
  const [resolveNote, setResolveNote] = useState('');
  const [escalateId, setEscalateId] = useState<string | null>(null);

  const columnHelper = createColumnHelper<any>();
  const columns = useMemo(() => [
    columnHelper.accessor('ticketNumber', { header: 'Ticket', cell: (info) => <span className="font-mono text-sm text-primary">{info.getValue() || `#${info.row.original.id?.slice(0, 8)}`}</span> }),
    columnHelper.accessor('subject', { header: 'Subject', cell: (info) => <span className="font-medium text-foreground">{info.getValue()}</span> }),
    columnHelper.accessor('createdBy', { header: 'Customer', cell: (info) => info.row.original.createdBy?.fullName || '—' }),
    columnHelper.accessor('priority', { header: 'Priority', cell: (info) => <Badge variant={info.getValue() === 'HIGH' || info.getValue() === 'URGENT' ? 'red' : info.getValue() === 'MEDIUM' ? 'amber' : 'blue'}>{info.getValue() || 'MEDIUM'}</Badge> }),
    columnHelper.accessor('status', { header: 'Status', cell: (info) => <StatusBadge status={info.getValue()} /> }),
    columnHelper.accessor('assignedTo', { header: 'Assigned To', cell: (info) => info.row.original.assignedTo?.fullName || 'Unassigned' }),
    columnHelper.accessor('createdAt', { header: 'Created', cell: (info) => format(new Date(info.getValue()), 'MMM d, yyyy HH:mm') }),
    columnHelper.display({ id: 'actions', header: '', cell: (info) => {
      const row = info.row.original;
      // Backend ticket statuses are OPEN / IN_PROGRESS / RESOLVED / CLOSED.
      return <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
        <Button size="sm" variant="outline" title="View conversation" aria-label="View conversation" icon={<MessageSquare className="h-3 w-3" />} onClick={() => setSelectedTicket(row)} />
        {row.status === 'OPEN' && <Button size="sm" variant="primary" title="Assign ticket" aria-label="Assign ticket" icon={<UserCheck className="h-3 w-3" />} onClick={() => { setAssignId(row.id); }} />}
        {row.status === 'OPEN' && <Button size="sm" variant="outline" title="Escalate ticket" aria-label="Escalate ticket" icon={<ArrowUpCircle className="h-3 w-3" />} onClick={() => setEscalateId(row.id)} />}
        {['OPEN', 'IN_PROGRESS'].includes(row.status) && <Button size="sm" variant="success" title="Resolve ticket" aria-label="Resolve ticket" icon={<CheckCircle className="h-3 w-3" />} onClick={() => setResolveId(row.id)} />}
      </div>;
    }}),
  ], []);

  const handleAssign = async () => {
    if (!assignId || !assignAgentId) return;
    // Backend expects `assignedToId` (POST /support/:id/assign).
    try { await assignTicket.mutateAsync({ id: assignId, assignedToId: assignAgentId }); toast({ title: 'Ticket assigned', type: 'success' }); setAssignId(null); setAssignAgentId(''); qc.invalidateQueries({ queryKey: ['tickets'] }); }
    catch (err: any) { toast({ title: err?.response?.data?.message || err?.message || 'Failed to assign', type: 'error' }); }
  };

  const handleResolve = async () => {
    if (!resolveId || !resolveNote.trim()) return;
    // Backend rejects an empty resolution note.
    // Backend expects `resolution` (POST /support/:id/resolve).
    try { await resolveTicket.mutateAsync({ id: resolveId, resolution: resolveNote }); toast({ title: 'Ticket resolved', type: 'success' }); setResolveId(null); setResolveNote(''); qc.invalidateQueries({ queryKey: ['tickets'] }); }
    catch (err: any) { toast({ title: err?.response?.data?.message || err?.message || 'Failed to resolve', type: 'error' }); }
  };

  const handleEscalate = async () => {
    if (!escalateId) return;
    try { await escalateTicket.mutateAsync(escalateId); toast({ title: 'Ticket escalated', type: 'success' }); setEscalateId(null); qc.invalidateQueries({ queryKey: ['tickets'] }); }
    catch (err: any) { toast({ title: err?.response?.data?.message || err?.message || 'Failed to escalate', type: 'error' }); }
  };

  const handleSendMessage = async () => {
    if (!selectedTicket || !messageText.trim()) return;
    // Backend expects `message` (POST /support/:id/messages).
    try { await addMessage.mutateAsync({ id: selectedTicket.id, message: messageText }); toast({ title: 'Message sent', type: 'success' }); setMessageText(''); qc.invalidateQueries({ queryKey: ['tickets'] }); }
    catch (err: any) { toast({ title: err?.response?.data?.message || err?.message || 'Failed to send', type: 'error' }); }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Support Tickets" subtitle="Manage customer support requests" />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Total Tickets" value={(stats?.total ?? 0).toLocaleString()} icon={<Inbox className="h-5 w-5" />} />
        <StatCard label="Open" value={(stats?.open ?? 0).toLocaleString()} icon={<AlertTriangle className="h-5 w-5" />} />
        <StatCard label="In Progress" value={(stats?.inProgress ?? 0).toLocaleString()} icon={<Clock className="h-5 w-5" />} />
        <StatCard label="Resolved" value={(stats?.resolved ?? 0).toLocaleString()} icon={<CheckCheck className="h-5 w-5" />} />
        <StatCard label="Escalated" value={(stats?.escalated ?? 0).toLocaleString()} icon={<ArrowUpCircle className="h-5 w-5" />} />
        <StatCard label="Unassigned" value={(stats?.unassigned ?? 0).toLocaleString()} icon={<Users className="h-5 w-5" />} />
        <StatCard label="New Today" value={(stats?.todayNew ?? 0).toLocaleString()} icon={<LifeBuoy className="h-5 w-5" />} />
        <StatCard label="CSAT" value={stats?.csat != null ? `${stats.csat} / 5` : '—'} icon={<Star className="h-5 w-5" />} />
      </div>

      <DataTable columns={columns} data={data?.data ?? []} isLoading={isLoading}
          isError={isError}
          onRetry={() => refetch()} total={data?.meta?.total} page={page} onPageChange={setPage}
        searchable searchPlaceholder="Search tickets..." onSearch={(q) => { setSearch(q); setPage(1); }} emptyMessage="No tickets found"
        onRowClick={(row) => navigate(`/support/${row.id}`)} />

      <Modal open={!!selectedTicket} onClose={() => setSelectedTicket(null)} title={`Ticket: ${selectedTicket?.subject || ''}`} size="lg">
        {selectedTicket && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div><span className="text-muted-foreground">Status:</span> <StatusBadge status={selectedTicket.status} /></div>
              <div><span className="text-muted-foreground">Priority:</span> <Badge variant={selectedTicket.priority === 'HIGH' || selectedTicket.priority === 'URGENT' ? 'red' : selectedTicket.priority === 'MEDIUM' ? 'amber' : 'blue'}>{selectedTicket.priority || 'MEDIUM'}</Badge></div>
              <div><span className="text-muted-foreground">Customer:</span> <span className="font-medium">{selectedTicket.createdBy?.fullName || '—'}</span></div>
              <div><span className="text-muted-foreground">Assigned:</span> <span className="font-medium">{selectedTicket.assignedTo?.fullName || 'Unassigned'}</span></div>
            </div>
            <div className="p-3 bg-muted rounded-lg text-sm">{openTicket?.description || selectedTicket.description || 'No description'}</div>
            {(openTicket?.messages ?? []).map((msg: any, i: number) => (
              <div key={msg.id || i} className={`p-3 rounded-lg text-sm ${msg.isInternal ? 'bg-warning/10 ml-6' : msg.sender?.role ? 'bg-soft-green ml-6' : 'bg-muted mr-6'}`}>
                <p className="font-medium text-xs text-muted-foreground">
                  {msg.sender?.fullName || 'Unknown'}{msg.isInternal ? ' · internal note' : ''} — {msg.createdAt ? format(new Date(msg.createdAt), 'MMM d, yyyy HH:mm') : ''}
                </p>
                <p className="mt-1">{msg.message || msg.content}</p>
              </div>
            ))}
            <div className="flex gap-2">
              <Input aria-label="Message" value={messageText} onChange={(e) => setMessageText(e.target.value)} placeholder="Type a message..." className="flex-1" />
              <Button variant="primary" icon={<MessageSquare className="h-4 w-4" />} onClick={handleSendMessage} isLoading={addMessage.isPending} isDisabled={!messageText.trim()}>Send</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!assignId} onClose={() => setAssignId(null)} title="Assign Ticket" size="md">
        <div className="space-y-4">
          <Select label="Agent" placeholder="Select a support agent" options={agentOptions} value={assignAgentId} onChange={(e) => setAssignAgentId(e.target.value)} />
          {agents.length === 0 && <p className="text-xs text-muted-foreground">No active support agents available.</p>}
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setAssignId(null)}>Cancel</Button>
            <Button variant="primary" icon={<UserCheck className="h-4 w-4" />} onClick={handleAssign} isLoading={assignTicket.isPending} isDisabled={!assignAgentId}>Assign</Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!resolveId} onClose={() => setResolveId(null)} title="Resolve Ticket" size="sm">
        <div className="space-y-4">
          <Input label="Resolution Note *" required value={resolveNote} onChange={(e) => setResolveNote(e.target.value)} placeholder="Describe how this was resolved" />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setResolveId(null)}>Cancel</Button>
            <Button variant="primary" icon={<CheckCircle className="h-4 w-4" />} onClick={handleResolve} isLoading={resolveTicket.isPending} isDisabled={!resolveNote.trim()}>Resolve</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog open={!!escalateId} onClose={() => setEscalateId(null)} onConfirm={handleEscalate} title="Escalate Ticket" message="Escalate this ticket to a higher level?" variant="warning" confirmLabel="Escalate" />
    </div>
  );
}