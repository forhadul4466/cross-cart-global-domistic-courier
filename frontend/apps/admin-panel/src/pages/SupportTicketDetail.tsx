import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { supportApi } from '@crosscart/api-client';
import { Card, CardContent, PageHeader, Badge, StatusBadge, Spinner, EmptyState, Button, Input, Modal, Select, ConfirmDialog, toast } from '@crosscart/ui';
import { format } from 'date-fns';
import { LifeBuoy, ArrowLeft, User, Package, MessageSquare, Paperclip, Star, MapPin, Home, UserCheck, CheckCircle, RotateCcw } from 'lucide-react';

export default function SupportTicketDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [messageText, setMessageText] = useState('');
  const [isInternalNote, setIsInternalNote] = useState(false);
  const [showAssign, setShowAssign] = useState(false);
  const [assignAgentId, setAssignAgentId] = useState('');
  const [resolution, setResolution] = useState('');
  const [showResolve, setShowResolve] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);

  const { data: ticket, isLoading, isError } = useQuery({
    queryKey: ['tickets', id],
    queryFn: () => supportApi.getTicket(id!),
    enabled: !!id,
  });

  const { data: agentsData } = useQuery({
    queryKey: ['support-agents'],
    queryFn: () => supportApi.listAgents(),
  });
  const agentsRaw: any = agentsData;
  const agents: any[] = Array.isArray(agentsRaw) ? agentsRaw : (agentsRaw?.agents ?? []);

  const invalidate = () => qc.invalidateQueries({ queryKey: ['tickets', id] });

  // `POST /support/:id/messages` requires `message`; optional `isInternal`
  // marks the reply as an internal staff note instead of a public reply.
  const addMessage = useMutation({
    mutationFn: () => supportApi.addMessage(id!, { message: messageText, ...(isInternalNote ? { isInternal: true } : {}) }),
    onSuccess: () => { toast({ title: isInternalNote ? 'Internal note added' : 'Message sent', type: 'success' }); setMessageText(''); invalidate(); },
    onError: (err: any) => toast({ title: err?.response?.data?.message || err?.message || 'Failed to send message', type: 'error' }),
  });

  // Ticket status/priority live on dedicated endpoints: resolve / close /
  // reopen change status; escalate bumps priority. Assignment uses
  // `assignedToId`. There is no free-form status/priority edit endpoint.
  const assign = useMutation({
    mutationFn: () => supportApi.assignTicket(id!, { assignedToId: assignAgentId }),
    onSuccess: () => { toast({ title: 'Ticket assigned', type: 'success' }); setShowAssign(false); setAssignAgentId(''); invalidate(); },
    onError: (err: any) => toast({ title: err?.response?.data?.message || err?.message || 'Failed to assign ticket', type: 'error' }),
  });

  const resolve = useMutation({
    mutationFn: () => supportApi.resolveTicket(id!, { resolution }),
    onSuccess: () => { toast({ title: 'Ticket resolved', type: 'success' }); setShowResolve(false); setResolution(''); invalidate(); },
    onError: (err: any) => toast({ title: err?.response?.data?.message || err?.message || 'Failed to resolve ticket', type: 'error' }),
  });

  const escalate = useMutation({
    mutationFn: () => supportApi.escalateTicket(id!),
    onSuccess: () => { toast({ title: 'Ticket escalated', type: 'success' }); invalidate(); },
    onError: (err: any) => toast({ title: err?.response?.data?.message || err?.message || 'Failed to escalate ticket', type: 'error' }),
  });

  const close = useMutation({
    mutationFn: () => supportApi.closeTicket(id!),
    onSuccess: () => { toast({ title: 'Ticket closed', type: 'success' }); invalidate(); },
    onError: (err: any) => toast({ title: err?.response?.data?.message || err?.message || 'Failed to close ticket', type: 'error' }),
  });

  const reopen = useMutation({
    mutationFn: () => supportApi.reopenTicket(id!),
    onSuccess: () => { toast({ title: 'Ticket reopened', type: 'success' }); invalidate(); },
    onError: (err: any) => toast({ title: err?.response?.data?.message || err?.message || 'Failed to reopen ticket', type: 'error' }),
  });

  if (isLoading) return <div className="flex items-center justify-center h-96"><Spinner size="lg" /></div>;
  if (isError || !ticket) return <EmptyState title="Ticket not found" description="This support ticket does not exist." action={<Button variant="primary" onClick={() => navigate('/support')}>Back to Support</Button>} />;

  const status = ticket.status || '';
  const priorityVariant = ticket.priority === 'HIGH' || ticket.priority === 'URGENT' ? 'red' : ticket.priority === 'MEDIUM' ? 'amber' : 'blue';
  const isActionable = status !== 'CLOSED';

  return (
    <div className="space-y-6">
      <PageHeader
        title={ticket.ticketNumber || `Ticket ${id?.slice(0, 8)}`}
        subtitle={ticket.subject}
        onBack={() => navigate('/support')}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <div className="text-center">
            <div className="w-16 h-16 rounded-full bg-soft-green flex items-center justify-center mx-auto">
              <LifeBuoy className="h-8 w-8 text-primary" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-foreground">{ticket.ticketNumber || 'Ticket'}</h2>
            <div className="mt-3 flex justify-center gap-2">
              <StatusBadge status={ticket.status} />
              <Badge variant={priorityVariant}>{ticket.priority || 'MEDIUM'}</Badge>
            </div>
          </div>
          <div className="mt-6 space-y-3 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Created</span><span className="text-foreground">{ticket.createdAt ? format(new Date(ticket.createdAt), 'MMM d, yyyy HH:mm') : '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Updated</span><span className="text-foreground">{ticket.updatedAt ? format(new Date(ticket.updatedAt), 'MMM d, yyyy HH:mm') : '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Messages</span><span className="text-foreground">{ticket.messages?.length ?? 0}</span></div>
          </div>

          {isActionable && (
            <div className="mt-6 flex flex-col gap-2">
              <Button
                variant="primary"
                size="sm"
                icon={<UserCheck className="h-4 w-4" />}
                onClick={() => setShowAssign(true)}
                isLoading={assign.isPending}
              >
                {ticket.assignedTo?.fullName ? 'Reassign' : 'Assign Agent'}
              </Button>
              {['OPEN', 'IN_PROGRESS'].includes(status) && (
                <Button variant="success" size="sm" icon={<CheckCircle className="h-4 w-4" />} onClick={() => setShowResolve(true)} isLoading={resolve.isPending}>
                  Mark Resolved
                </Button>
              )}
              {status !== 'RESOLVED' && (
                <Button variant="outline" size="sm" onClick={() => escalate.mutate()} isLoading={escalate.isPending}>
                  Escalate Priority
                </Button>
              )}
              {status === 'RESOLVED' ? (
                <Button variant="outline" size="sm" icon={<RotateCcw className="h-4 w-4" />} onClick={() => reopen.mutate()} isLoading={reopen.isPending}>
                  Reopen Ticket
                </Button>
              ) : (
                <Button variant="danger" size="sm" onClick={() => setConfirmClose(true)} isLoading={close.isPending}>
                  Close Ticket
                </Button>
              )}
            </div>
          )}
        </Card>

        <div className="lg:col-span-2 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card>
              <CardContent>
                <div className="flex items-center gap-2 mb-3">
                  <User className="h-4 w-4 text-primary" />
                  <h3 className="font-semibold text-foreground">Customer</h3>
                </div>
                <p className="font-medium text-foreground text-sm">{ticket.createdBy?.fullName || ticket.customerName || ticket.userName || ticket.contactName || '—'}</p>
                <p className="text-xs text-muted-foreground">{ticket.createdBy?.phone || ticket.customerPhone || ticket.phone || ''}</p>
                <p className="text-xs text-muted-foreground">{ticket.createdBy?.email || ticket.customerEmail || ticket.email || ''}</p>
                <p className="text-xs text-muted-foreground">{ticket.createdBy?.role || ''}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <div className="flex items-center gap-2 mb-3">
                  <User className="h-4 w-4 text-primary" />
                  <h3 className="font-semibold text-foreground">Assigned Agent</h3>
                </div>
                <p className="font-medium text-foreground text-sm">{ticket.assignedTo?.fullName || ticket.assignedToName || 'Unassigned'}</p>
                <p className="text-xs text-muted-foreground">{ticket.assignedTo?.phone || ''}</p>
              </CardContent>
            </Card>
          </div>

          {(ticket.address || ticket.customerAddress || ticket.city || ticket.division || ticket.district || ticket.thana || ticket.area || ticket.createdBy?.address) && (
            <Card>
              <CardContent>
                <div className="flex items-center gap-2 mb-3">
                  <Home className="h-4 w-4 text-primary" />
                  <h3 className="font-semibold text-foreground">Customer Address</h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div className="sm:col-span-2">
                    <p className="text-xs text-muted-foreground">Full Address</p>
                    <p className="font-medium text-foreground">{ticket.address || ticket.customerAddress || ticket.createdBy?.address || '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">City / Upazila</p>
                    <p className="text-foreground">{ticket.city || ticket.upazila || ticket.thana || ticket.area || '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">District</p>
                    <p className="text-foreground">{ticket.district || '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Division</p>
                    <p className="text-foreground">{ticket.division || '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Area / Thana</p>
                    <p className="text-foreground">{ticket.area || ticket.thana || '—'}</p>
                  </div>
                  {(ticket.postalCode || ticket.zipCode) && (
                    <div>
                      <p className="text-xs text-muted-foreground">Postal Code</p>
                      <p className="text-foreground">{ticket.postalCode || ticket.zipCode}</p>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {ticket.parcel && (
            <Card>
              <CardContent>
                <div className="flex items-center gap-2 mb-3">
                  <Package className="h-4 w-4 text-primary" />
                  <h3 className="font-semibold text-foreground">Related Parcel</h3>
                </div>
                <p className="font-mono text-primary text-sm">{ticket.parcel.trackingNumber || ticket.parcel.id?.slice(0, 8)}</p>
                <p className="text-xs text-muted-foreground">{ticket.parcel.recipientName || ''} {ticket.parcel.recipientPhone ? `· ${ticket.parcel.recipientPhone}` : ''}</p>
                <div className="mt-2 flex gap-2">
                  <StatusBadge status={ticket.parcel.status} />
                  {ticket.parcel.codAmount ? <span className="text-xs text-muted-foreground">COD ৳{ticket.parcel.codAmount}</span> : null}
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardContent>
              <h3 className="font-semibold text-foreground mb-2">Description</h3>
              <div className="p-3 bg-muted rounded-lg text-sm text-foreground">{ticket.description || 'No description'}</div>
            </CardContent>
          </Card>

          <Card>
            <CardContent>
              <div className="flex items-center gap-2 mb-3">
                <MessageSquare className="h-4 w-4 text-primary" />
                <h3 className="font-semibold text-foreground">Conversation</h3>
              </div>
              <div className="space-y-3">
                {(ticket.messages?.length ?? 0) === 0 ? (
                  <p className="text-sm text-muted-foreground">No messages yet.</p>
                ) : ticket.messages.map((msg: any, i: number) => (
                  <div key={msg.id || i} className={`p-3 rounded-lg text-sm ${msg.isInternal ? 'bg-warning/10 ml-6' : msg.sender?.role || msg.isStaff ? 'bg-soft-green ml-6' : 'bg-muted mr-6'}`}>
                    <p className="font-medium text-xs text-muted-foreground">
                      {msg.sender?.fullName || msg.senderName || 'Unknown'}
                      {msg.isInternal ? ' · internal note' : ''} — {msg.createdAt ? format(new Date(msg.createdAt), 'MMM d, yyyy HH:mm') : ''}
                    </p>
                    <p className="mt-1">{msg.message || msg.content}</p>
                  </div>
                ))}
              </div>
              <div className="flex gap-2 mt-4">
                <Input aria-label={isInternalNote ? 'Internal note' : 'Message'} value={messageText} onChange={(e) => setMessageText(e.target.value)} placeholder={isInternalNote ? 'Write an internal note...' : 'Type a message...'} className="flex-1" />
                <Button variant="primary" icon={<MessageSquare className="h-4 w-4" />} onClick={() => messageText && addMessage.mutate()} isLoading={addMessage.isPending}>
                  {isInternalNote ? 'Add Note' : 'Send'}
                </Button>
              </div>
              <label className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
                <input
                  type="checkbox"
                  checked={isInternalNote}
                  onChange={(e) => setIsInternalNote(e.target.checked)}
                  className="rounded border-border text-primary focus:ring-primary"
                />
                Internal note (agents only, hidden from the customer)
              </label>
            </CardContent>
          </Card>

          {(ticket.attachments?.length ?? 0) > 0 && (
            <Card>
              <CardContent>
                <div className="flex items-center gap-2 mb-3">
                  <Paperclip className="h-4 w-4 text-primary" />
                  <h3 className="font-semibold text-foreground">Attachments ({ticket.attachments.length})</h3>
                </div>
                <div className="flex flex-wrap gap-2">
                  {ticket.attachments.map((a: any) => (
                    <a key={a.id} href={a.url} target="_blank" rel="noreferrer" className="text-xs text-primary underline">{a.filename || a.url || 'attachment'}</a>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {ticket.rating && (
            <Card>
              <CardContent className="flex items-center gap-3">
                <Star className="h-5 w-5 text-warning fill-warning" />
                <div>
                  <p className="text-sm font-medium text-foreground">{ticket.rating.score || ticket.rating.rating} / 5</p>
                  {ticket.rating.comment && <p className="text-xs text-muted-foreground">{ticket.rating.comment}</p>}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <Modal open={showAssign} onClose={() => setShowAssign(false)} title="Assign Ticket to Agent" size="md">
        <div className="space-y-4">
          <Select
            label="Agent"
            placeholder="Select a support agent"
            options={agents.map((a: any) => ({ value: a.id, label: `${a.fullName}${a.openTickets ? ` · ${a.openTickets} open` : ''}` }))}
            value={assignAgentId}
            onChange={(e) => setAssignAgentId(e.target.value)}
          />
          {agents.length === 0 && <p className="text-xs text-muted-foreground">No active support agents available.</p>}
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowAssign(false)}>Cancel</Button>
            <Button variant="primary" icon={<UserCheck className="h-4 w-4" />} onClick={() => assign.mutate()} isLoading={assign.isPending} isDisabled={!assignAgentId} title={agents.find((a: any) => a.id === assignAgentId)?.fullName}>
              Assign
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={showResolve} onClose={() => setShowResolve(false)} title="Resolve Ticket" size="sm">
        <div className="space-y-4">
          <Input label="Resolution Note" value={resolution} onChange={(e) => setResolution(e.target.value)} placeholder="Describe how this was resolved" />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowResolve(false)}>Cancel</Button>
            <Button variant="primary" icon={<CheckCircle className="h-4 w-4" />} onClick={() => resolve.mutate()} isLoading={resolve.isPending} isDisabled={!resolution.trim()}>
              Resolve
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmClose}
        onClose={() => setConfirmClose(false)}
        onConfirm={() => close.mutate(undefined, { onSettled: () => setConfirmClose(false) })}
        title="Close ticket"
        message={`Close ticket ${ticket?.ticketNumber || ticket?.subject ? `"${ticket?.subject}"` : ''} without resolving it? The customer will be notified that the ticket was closed.`}
        variant="danger"
        confirmLabel="Close Ticket"
        isLoading={close.isPending}
      />
    </div>
  );
}
