import React, { useState, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTicket, useCurrentUser, useAddTicketMessage, useAssignTicket, useResolveTicket, useEscalateTicket, useCloseTicket, useReopenTicket, useSupportAgents, useAddTicketAttachment, useRateTicket } from '@crosscart/hooks';
import { uploadsApi } from '@crosscart/api-client';
import { Button, Card, CardHeader, CardContent, Badge, Spinner, PageHeader, Input, Breadcrumbs, Modal, Select, ConfirmDialog } from '@crosscart/ui';
import { toast } from '@crosscart/ui';
import { ArrowLeft, Send, CheckCircle, ArrowUpCircle, UserPlus, XCircle, RotateCcw, Package, Paperclip, Star } from 'lucide-react';
import { format } from 'date-fns';

const priorityVariants: Record<string, 'red' | 'orange' | 'blue' | 'gray'> = {
  URGENT: 'red',
  HIGH: 'orange',
  MEDIUM: 'blue',
  LOW: 'gray',
};

const statusVariants: Record<string, 'green' | 'yellow' | 'blue' | 'gray'> = {
  OPEN: 'green',
  IN_PROGRESS: 'yellow',
  RESOLVED: 'blue',
  CLOSED: 'gray',
};

const CANNED_REPLIES = [
  'Thanks for reaching out. We are checking this with the hub and will update you shortly.',
  'The parcel is out for delivery today. Please keep the delivery OTP ready.',
  'We have escalated this to the operations team and will follow up within 24 hours.',
  'The return has been received at the hub. The merchant settlement will reflect the return charge.',
  'Your settlement has been processed. The payment reference will be shared once the bank confirms it.',
];

export default function TicketDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const user = useCurrentUser();
  const canManage = ['SUPER_ADMIN', 'ADMIN', 'SUPPORT_MANAGER'].includes(String(user?.role || ''));
  const { data: ticket, isLoading } = useTicket(id!);
  const { data: agents = [] } = useSupportAgents();
  const addMessage = useAddTicketMessage();
  const assignTicket = useAssignTicket();
  const resolveTicket = useResolveTicket();
  const escalateTicket = useEscalateTicket();
  const closeTicket = useCloseTicket();
  const reopenTicket = useReopenTicket();
  const addAttachment = useAddTicketAttachment();
  const rateTicket = useRateTicket();

  const [reply, setReply] = useState('');
  const [internalNote, setInternalNote] = useState(false);
  const [sending, setSending] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignedToId, setAssignedToId] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [resolveOpen, setResolveOpen] = useState(false);
  const [resolution, setResolution] = useState('');
  const [confirmAction, setConfirmAction] = useState<null | 'close' | 'reopen' | 'escalate'>(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [ratingOpen, setRatingOpen] = useState(false);
  const [ratingValue, setRatingValue] = useState(0);
  const [ratingComment, setRatingComment] = useState('');
  const [ratingSubmitting, setRatingSubmitting] = useState(false);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await uploadsApi.upload('ATTACHMENT', file);
      await addAttachment.mutateAsync({
        id: id!,
        data: { fileName: file.name, fileUrl: uploaded.url, fileType: file.type, fileSize: file.size },
      });
      toast.success('Attachment added');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to upload attachment');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmitRating = async () => {
    if (!ratingValue) {
      toast.error('Select a rating');
      return;
    }
    setRatingSubmitting(true);
    try {
      await rateTicket.mutateAsync({ id: id!, data: { rating: ratingValue, comment: ratingComment } });
      toast.success('Rating saved');
      setRatingOpen(false);
      setRatingValue(0);
      setRatingComment('');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to save rating');
    } finally {
      setRatingSubmitting(false);
    }
  };

  const handleSendReply = async () => {
    if (!reply.trim()) return;
    setSending(true);
    try {
      await addMessage.mutateAsync({ id: id!, message: reply, isInternal: internalNote });
      toast.success('Message sent');
      setReply('');
      setInternalNote(false);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const handleAssign = async () => {
    if (!assignedToId) {
      toast.error('Select an agent to assign');
      return;
    }
    setAssigning(true);
    try {
      await assignTicket.mutateAsync({ id: id!, assignedToId });
      toast.success('Ticket assigned');
      setAssignOpen(false);
      setAssignedToId('');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to assign ticket');
    } finally {
      setAssigning(false);
    }
  };

  const handleResolve = async () => {
    if (!resolution.trim()) {
      toast.error('Please add a resolution summary');
      return;
    }
    try {
      await resolveTicket.mutateAsync({ id: id!, resolution });
      toast.success('Ticket resolved');
      setResolveOpen(false);
      setResolution('');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to resolve ticket');
    }
  };

  const runConfirmAction = async () => {
    try {
      if (confirmAction === 'close') {
        await closeTicket.mutateAsync(id!);
        toast.success('Ticket closed');
      } else if (confirmAction === 'reopen') {
        await reopenTicket.mutateAsync(id!);
        toast.success('Ticket reopened');
      } else if (confirmAction === 'escalate') {
        await escalateTicket.mutateAsync(id!);
        toast.success('Ticket escalated');
      }
      setConfirmAction(null);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Action failed');
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    );
  }

  if (!ticket) {
    return (
      <div className="flex items-center justify-center h-96">
        <p className="text-muted-foreground">Ticket not found</p>
      </div>
    );
  }

  // Only the customer who opened the ticket may rate the support they got.
  const isCreator = Boolean(
    user?.id && (ticket.createdById === user.id || ticket.createdBy?.id === user.id),
  );

  return (
    <div className="space-y-6">
      <Breadcrumbs
        items={[
          { label: 'Tickets', to: '/tickets' },
          { label: ticket.ticketNumber || id, to: `/tickets/${id}` },
        ]}
      />

      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-4">
          <Button variant="ghost" onClick={() => navigate('/tickets')}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-xl font-bold text-foreground">{ticket.subject}</h1>
            <p className="text-sm text-muted-foreground">{ticket.ticketNumber} &mdash; Created {format(new Date(ticket.createdAt), 'MMM d, yyyy HH:mm')}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {ticket.escalationLevel > 0 && <Badge variant="orange">L{ticket.escalationLevel + 1}</Badge>}
          <Badge variant={priorityVariants[ticket.priority] || 'gray'}>{ticket.priority}</Badge>
          <Badge variant={statusVariants[ticket.status] || 'gray'}>{ticket.status.replace(/_/g, ' ')}</Badge>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <Card>
            <CardHeader>
              <h3 className="text-lg font-semibold text-foreground">Conversation</h3>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {ticket.messages && ticket.messages.length > 0 ? (
                  ticket.messages.map((msg: any) => {
                    const isAgent = msg.sender && msg.sender.id === user?.id;
                    return (
                      <div key={msg.id} className={`flex ${isAgent ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[75%] rounded-lg p-3 ${isAgent ? 'bg-muted border border-border' : 'bg-muted/50 border border-border'}`}>
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-sm font-medium text-foreground">{msg.sender?.fullName || 'Customer'}</span>
                            <span className="text-xs text-muted-foreground">{msg.isInternal ? 'Internal note' : msg.sender?.role || ''}</span>
                            <span className="text-xs text-muted-foreground">{format(new Date(msg.createdAt), 'MMM d, HH:mm')}</span>
                          </div>
                          <p className="text-sm text-foreground">{msg.message}</p>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <p className="text-sm text-muted-foreground">
                    <span className="font-medium text-foreground">Description:</span> {ticket.description || 'No description'}
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 text-sm text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={internalNote}
                    onChange={(e) => setInternalNote(e.target.checked)}
                    className="h-4 w-4 text-primary"
                  />
                  Internal note (agents only)
                </label>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CANNED_REPLIES.map((text, index) => (
                  <button
                    key={index}
                    type="button"
                    onClick={() => setReply(text)}
                    className="rounded-full border border-border bg-muted/50 px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:border-primary hover:text-primary"
                  >
                    {text.slice(0, 38)}…
                  </button>
                ))}
              </div>
              <div className="flex gap-3">
                <Input
                  placeholder="Type your reply..."
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSendReply(); } }}
                />
                <Button variant="primary" onClick={handleSendReply} loading={sending} icon={<Send className="h-4 w-4" />}>
                  Send
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide">Details</h3>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <p className="text-xs text-muted-foreground">Customer</p>
                <p className="text-sm font-medium text-foreground">{ticket.createdBy?.fullName || '—'}</p>
                {ticket.createdBy?.phone && <p className="text-xs text-muted-foreground">{ticket.createdBy.phone}</p>}
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Assigned To</p>
                <p className="text-sm font-medium text-foreground">{ticket.assignedTo?.fullName || 'Unassigned'}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Category</p>
                <p className="text-sm font-medium text-foreground">{ticket.category}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Created</p>
                <p className="text-sm font-medium text-foreground">{format(new Date(ticket.createdAt), 'MMM d, yyyy')}</p>
              </div>
              {ticket.slaResolutionDueAt ? (
                <div>
                  <p className="text-xs text-muted-foreground">Resolution SLA</p>
                  <p className={`text-sm font-medium ${new Date(ticket.slaResolutionDueAt).getTime() < Date.now() ? 'text-red-600' : 'text-amber-700'}`}>
                    {new Date(ticket.slaResolutionDueAt).getTime() < Date.now() ? 'Overdue · ' : 'Due · '}
                    {format(new Date(ticket.slaResolutionDueAt), 'MMM d, HH:mm')}
                  </p>
                </div>
              ) : null}
              {ticket.resolution && (
                <div>
                  <p className="text-xs text-muted-foreground">Resolution</p>
                  <p className="text-sm text-foreground">{ticket.resolution}</p>
                </div>
              )}
            </CardContent>
          </Card>

          {ticket.parcel && (
            <Card>
              <CardHeader>
                <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide">Linked Parcel</h3>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center gap-2">
                  <Package className="h-4 w-4 text-primary" />
                  <span className="text-sm font-medium text-primary">{ticket.parcel.trackingNumber}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div>
                    <p className="text-xs text-muted-foreground">Status</p>
                    <p className="font-medium text-foreground">{ticket.parcel.status}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Recipient</p>
                    <p className="font-medium text-foreground">{ticket.parcel.recipientName || '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">COD</p>
                    <p className="font-medium text-foreground">৳{ticket.parcel.codAmount ?? '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Delivery Fee</p>
                    <p className="font-medium text-foreground">৳{ticket.parcel.deliveryFee ?? '—'}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide">Attachments</h3>
            </CardHeader>
            <CardContent className="space-y-3">
              {ticket.attachments && ticket.attachments.length > 0 ? (
                <div className="space-y-2">
                  {ticket.attachments.map((att: any) => (
                    <a
                      key={att.id}
                      href={att.fileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2 p-2 rounded-lg border border-border hover:bg-accent/50"
                    >
                      <Paperclip className="h-4 w-4 text-muted-foreground" />
                      <span className="text-sm text-foreground truncate">{att.fileName}</span>
                      <span className="ml-auto text-xs text-muted-foreground">
                        {att.fileSize ? `${(att.fileSize / 1024).toFixed(1)} KB` : ''}
                      </span>
                    </a>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No attachments</p>
              )}
              <div className="flex items-center gap-2">
                <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileSelect} />
                <Button variant="outline" size="sm" icon={<Paperclip className="h-4 w-4" />} loading={uploading} onClick={() => fileInputRef.current?.click()}>
                  {uploading ? 'Uploading...' : 'Upload File'}
                </Button>
                <span className="text-xs text-muted-foreground">JPG, PNG, WEBP, PDF up to ~10MB</span>
              </div>
            </CardContent>
          </Card>

          {ticket.rating && (
            <Card>
              <CardHeader>
                <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide">CSAT Rating</h3>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star key={s} className={`h-5 w-5 ${s <= ticket.rating.rating ? 'text-yellow-400 fill-yellow-400' : 'text-muted-foreground/60'}`} />
                  ))}
                  <span className="ml-2 text-sm font-medium text-foreground">{ticket.rating.rating}/5</span>
                </div>
                {ticket.rating.comment && <p className="text-sm text-muted-foreground">{ticket.rating.comment}</p>}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide">Actions</h3>
            </CardHeader>
            <CardContent className="space-y-2">
              {canManage && (
                <>
                  <Button variant="outline" className="w-full justify-start" icon={<UserPlus className="h-4 w-4" />} onClick={() => setAssignOpen(true)}>
                    Assign
                  </Button>
                  <Button
                    variant="outline"
                    className="w-full justify-start"
                    icon={<UserPlus className="h-4 w-4" />}
                    loading={assigning}
                    onClick={async () => {
                      if (!user?.id) return;
                      setAssigning(true);
                      try {
                        await assignTicket.mutateAsync({ id: id!, assignedToId: user.id });
                        toast.success('Assigned to you');
                      } catch (err: any) {
                        toast.error(err?.response?.data?.message || 'Failed to assign ticket');
                      } finally {
                        setAssigning(false);
                      }
                    }}
                  >
                    Assign to me
                  </Button>
                </>
              )}
              {ticket.status !== 'RESOLVED' && ticket.status !== 'CLOSED' && (
                <Button variant="success" className="w-full justify-start" icon={<CheckCircle className="h-4 w-4" />} onClick={() => setResolveOpen(true)}>
                  Mark Resolved
                </Button>
              )}
              {isCreator && (
                <Button variant="outline" className="w-full justify-start" icon={<Star className="h-4 w-4" />} onClick={() => setRatingOpen(true)}>
                  {ticket.rating ? 'Update Rating' : 'Rate Ticket'}
                </Button>
              )}
              <Button variant="outline" className="w-full justify-start" icon={<ArrowUpCircle className="h-4 w-4" />} onClick={() => setConfirmAction('escalate')}>
                Escalate
              </Button>
              {ticket.status === 'CLOSED' ? (
                <Button variant="outline" className="w-full justify-start" icon={<RotateCcw className="h-4 w-4" />} onClick={() => setConfirmAction('reopen')}>
                  Reopen
                </Button>
              ) : ticket.status !== 'CLOSED' ? (
                <Button variant="danger" className="w-full justify-start" icon={<XCircle className="h-4 w-4" />} onClick={() => setConfirmAction('close')}>
                  Close
                </Button>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>

      <Modal open={assignOpen} onClose={() => setAssignOpen(false)} title="Assign Ticket">
        <div className="space-y-4">
          <Select
            label="Support Agent"
            placeholder="Select an agent..."
            options={agents.map((a: any) => ({ value: a.id, label: `${a.fullName} (${a.role})${a.openTickets ? ` - ${a.openTickets} open` : ''}` }))}
            value={assignedToId}
            onChange={(e) => setAssignedToId(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAssignOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleAssign} loading={assigning}>Assign</Button>
          </div>
        </div>
      </Modal>

      <Modal open={resolveOpen} onClose={() => setResolveOpen(false)} title="Resolve Ticket">
        <div className="space-y-4">
          <Input
            label="Resolution Summary"
            placeholder="Describe how this issue was resolved..."
            value={resolution}
            onChange={(e) => setResolution(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setResolveOpen(false)}>Cancel</Button>
            <Button variant="success" onClick={handleResolve} loading={resolveTicket.isPending}>Resolve</Button>
          </div>
        </div>
      </Modal>

      <Modal open={ratingOpen} onClose={() => setRatingOpen(false)} title={ticket.rating ? 'Update Rating' : 'Rate Ticket'}>
        <div className="space-y-4">
          <div>
            <p className="text-sm text-muted-foreground mb-2">How satisfied are you with the support for this ticket?</p>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((s) => (
                <button key={s} type="button" onClick={() => setRatingValue(s)} className="focus:outline-none">
                  <Star className={`h-8 w-8 ${s <= ratingValue ? 'text-yellow-400 fill-yellow-400' : 'text-muted-foreground/60'} hover:text-yellow-400`} />
                </button>
              ))}
            </div>
          </div>
          <Input
            label="Comment (optional)"
            placeholder="Share your feedback..."
            value={ratingComment}
            onChange={(e) => setRatingComment(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRatingOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleSubmitRating} loading={ratingSubmitting}>Submit Rating</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        onConfirm={runConfirmAction}
        title={confirmAction === 'close' ? 'Close Ticket' : confirmAction === 'reopen' ? 'Reopen Ticket' : 'Escalate Ticket'}
        message={confirmAction === 'close' ? 'Mark this ticket as closed?' : confirmAction === 'reopen' ? 'Reopen this ticket for further work?' : 'Escalate this ticket to a higher priority and level?'}
        variant={confirmAction === 'close' ? 'danger' : 'warning'}
        confirmLabel={confirmAction === 'close' ? 'Close' : confirmAction === 'reopen' ? 'Reopen' : 'Escalate'}
        isLoading={closeTicket.isPending || reopenTicket.isPending || escalateTicket.isPending}
      />
    </div>
  );
}
