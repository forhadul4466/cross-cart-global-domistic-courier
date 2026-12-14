'use client';

import { useState } from 'react';
import { Modal, Select, Input, Skeleton, EmptyState, toast } from '@crosscart/ui';
import { formatDate, formatDateTime, cn } from '@crosscart/utils';
import { useTickets, useCreateTicket, useTicket, useAddTicketMessage, useResolveTicket } from '@crosscart/hooks';
import { LifeBuoy, Plus, CheckCircle2, ArrowUpRight, Send, Loader2 } from 'lucide-react';

const STATUS_STYLES: Record<string, string> = {
  OPEN: 'bg-muted text-primary border border-border',
  IN_PROGRESS: 'bg-amber-50 text-amber-700 border border-amber-200',
  RESOLVED: 'bg-green-50 text-green-700 border border-green-200',
  CLOSED: 'bg-ink-100 text-ink-600',
};

const PRIORITY_STYLES: Record<string, string> = {
  LOW: 'bg-ink-100 text-ink-600',
  MEDIUM: 'bg-muted text-primary border border-border',
  HIGH: 'bg-amber-50 text-amber-700 border border-amber-200',
  URGENT: 'bg-red-50 text-red-700 border border-red-200',
};

const CATEGORIES = [
  { value: 'DELIVERY', label: 'Delivery' },
  { value: 'BILLING', label: 'Billing' },
  { value: 'PAYMENT', label: 'Payment' },
  { value: 'TECHNICAL', label: 'Technical' },
  { value: 'RETURN', label: 'Returns' },
  { value: 'OTHER', label: 'Other' },
];

const PRIORITIES = [
  { value: 'LOW', label: 'Low' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'HIGH', label: 'High' },
  { value: 'URGENT', label: 'Urgent' },
];

export default function SupportPage() {
  const [createOpen, setCreateOpen] = useState(false);
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('DELIVERY');
  const [priority, setPriority] = useState('MEDIUM');
  const [description, setDescription] = useState('');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reply, setReply] = useState('');

  const { data, isLoading } = useTickets({ limit: 20 });
  const createTicket = useCreateTicket();
  const { data: ticket, isLoading: ticketLoading } = useTicket(selectedId || '');
  const addMessage = useAddTicketMessage();
  const resolveTicket = useResolveTicket();

  const tickets = data?.data || [];

  const handleCreate = async () => {
    if (!subject.trim() || !description.trim()) {
      toast.error('Please fill in subject and description');
      return;
    }
    try {
      await createTicket.mutateAsync({ subject, description, category, priority });
      toast.success('Ticket created', 'Our support team will get back to you soon.');
      setCreateOpen(false);
      setSubject('');
      setDescription('');
      setPriority('MEDIUM');
    } catch (err: any) {
      toast.error('Could not create ticket', err?.response?.data?.message);
    }
  };

  const handleSendReply = async () => {
    if (!reply.trim()) return;
    try {
      await addMessage.mutateAsync({ id: selectedId!, message: reply });
      setReply('');
    } catch (err: any) {
      toast.error('Could not send message', err?.response?.data?.message);
    }
  };

  const handleResolve = async () => {
    try {
      await resolveTicket.mutateAsync(selectedId!);
      toast.success('Ticket resolved');
    } catch (err: any) {
      toast.error('Could not resolve ticket', err?.response?.data?.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium text-brand-600">Support</p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink-900">Help & Support</h1>
          <p className="mt-1 text-sm text-ink-500">Need help with a parcel or payment? Open a ticket and we'll get back to you.</p>
        </div>
        <button onClick={() => setCreateOpen(true)} className="mp-btn-primary">
          <Plus className="h-4 w-4" /> New Ticket
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="mp-card overflow-hidden lg:col-span-2">
          <div className="border-b border-ink-100 p-5">
            <h3 className="text-base font-semibold text-ink-900">Your Tickets</h3>
          </div>
          {isLoading ? (
            <div className="space-y-3 p-5">
              <Skeleton className="h-20 w-full rounded-xl" />
              <Skeleton className="h-20 w-full rounded-xl" />
              <Skeleton className="h-20 w-full rounded-xl" />
            </div>
          ) : tickets.length === 0 ? (
            <div className="p-5">
              <EmptyState
                title="No tickets yet"
                description="If you run into any issues, create a ticket and our team will help."
              />
            </div>
          ) : (
            <div className="divide-y divide-ink-100">
              {tickets.map((t: any) => (
                <button
                  key={t.id}
                  onClick={() => setSelectedId(t.id)}
                  className="flex w-full items-start justify-between gap-3 p-5 text-left transition-colors hover:bg-ink-50"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-brand-600">{t.ticketNumber}</span>
                      <span className={`mp-badge ${STATUS_STYLES[t.status] || 'bg-ink-100 text-ink-600'}`}>{t.status}</span>
                      <span className={`mp-badge ${PRIORITY_STYLES[t.priority] || 'bg-ink-100 text-ink-600'}`}>{t.priority}</span>
                      <span className="mp-badge bg-ink-100 text-ink-600">{t.category || 'OTHER'}</span>
                    </div>
                    <p className="mt-2 text-sm font-semibold text-ink-900">{t.subject}</p>
                    <p className="mt-0.5 line-clamp-2 text-sm text-ink-500">{t.description}</p>
                    <p className="mt-2 text-xs text-ink-400">Opened {formatDate(t.createdAt)}</p>
                  </div>
                  <ArrowUpRight className="mt-1 h-4 w-4 shrink-0 text-ink-300" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="mp-card h-fit p-6">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-50">
            <LifeBuoy className="h-5 w-5 text-brand-600" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-ink-900">Talk to us</h3>
          <p className="mt-1 text-sm text-ink-500">
            Our support team is available Monday–Saturday, 9am–9pm. Average response time is under 2 hours.
          </p>
          <div className="mt-4 space-y-1 text-sm text-ink-600">
            <p>support@crosscart.com</p>
            <p>Hotline: 09666-000000</p>
          </div>
        </div>
      </div>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Open a Support Ticket"
        description="Tell us what went wrong and we'll take it from there."
        footer={
          <div className="flex justify-end gap-3">
            <button onClick={() => setCreateOpen(false)} className="mp-btn-secondary">Cancel</button>
            <button onClick={handleCreate} className="mp-btn-primary" disabled={createTicket.isPending}>
              {createTicket.isPending ? 'Creating...' : 'Submit Ticket'}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <Input label="Subject" placeholder="Brief summary of your issue" value={subject} onChange={(e) => setSubject(e.target.value)} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value)} options={CATEGORIES} />
            <Select label="Priority" value={priority} onChange={(e) => setPriority(e.target.value)} options={PRIORITIES} />
          </div>
          <div>
            <label className="mp-label">Description</label>
            <textarea
              rows={5}
              placeholder="Describe the issue in detail..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full resize-none rounded-xl border border-ink-200 bg-white px-3.5 py-2.5 text-sm text-ink-900 outline-none transition-colors placeholder:text-ink-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={!!selectedId}
        onClose={() => setSelectedId(null)}
        size="lg"
        title="Ticket Detail"
        description={ticketLoading ? 'Loading...' : undefined}
        footer={
          ticket && ticket.status !== 'RESOLVED' && ticket.status !== 'CLOSED' ? (
            <div className="flex justify-end gap-3">
              <button onClick={handleResolve} disabled={resolveTicket.isPending} className="mp-btn-success">
                {resolveTicket.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                Mark Resolved
              </button>
            </div>
          ) : undefined
        }
      >
        {ticketLoading || !ticket ? (
          <div className="space-y-3">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-40 w-full rounded-xl" />
          </div>
        ) : (
          <div className="space-y-5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold text-brand-600">{ticket.ticketNumber}</span>
                <span className={`mp-badge ${STATUS_STYLES[ticket.status] || 'bg-ink-100 text-ink-600'}`}>{ticket.status}</span>
                <span className={`mp-badge ${PRIORITY_STYLES[ticket.priority] || 'bg-ink-100 text-ink-600'}`}>{ticket.priority}</span>
              </div>
              <h4 className="mt-2 text-base font-semibold text-ink-900">{ticket.subject}</h4>
              <p className="mt-1 text-sm text-ink-600">{ticket.description}</p>
              <p className="mt-2 text-xs text-ink-400">Opened {formatDateTime(ticket.createdAt)}</p>
            </div>

            {ticket.resolution && (
              <div className="rounded-xl border border-green-200 bg-green-50 p-4">
                <p className="text-xs font-semibold text-green-700">RESOLUTION</p>
                <p className="mt-1 text-sm text-green-800">{ticket.resolution}</p>
              </div>
            )}

            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-400">Thread</p>
              {ticket.messages && ticket.messages.length > 0 ? (
                ticket.messages.map((m: any) => (
                  <div key={m.id} className={cn('rounded-xl border p-3', m.isInternal ? 'border-ink-200 bg-ink-50' : 'border-brand-100 bg-brand-50')}>
                    <p className="text-sm text-ink-800">{m.message}</p>
                    <p className="mt-1 text-[11px] text-ink-400">{formatDateTime(m.createdAt)}{m.isInternal ? ' · internal note' : ''}</p>
                  </div>
                ))
              ) : (
                <p className="text-sm text-ink-500">No replies yet. Our team will respond shortly.</p>
              )}
            </div>

            {ticket.status !== 'RESOLVED' && ticket.status !== 'CLOSED' && (
              <div className="flex items-start gap-2">
                <textarea
                  rows={2}
                  placeholder="Type your reply..."
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  className="flex-1 resize-none rounded-xl border border-ink-200 bg-white px-3.5 py-2.5 text-sm text-ink-900 outline-none transition-colors placeholder:text-ink-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
                />
                <button onClick={handleSendReply} disabled={addMessage.isPending || !reply.trim()} className="mp-btn-primary !px-3">
                  {addMessage.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
