'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { customerApi } from '@/lib/api';
import { HeadphonesIcon, Plus, MessageSquare, Loader2, Clock, CheckCircle2 } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '@crosscart/auth';
import { formatDate, formatRelativeTime } from '@crosscart/utils';

export default function SupportPage() {
  const queryClient = useQueryClient();
  const user = useAuth((s) => s.user);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ subject: '', category: 'GENERAL', description: '' });

  const { data: tickets, isLoading } = useQuery({
    queryKey: ['customer-tickets'],
    queryFn: () => customerApi.getTickets(),
  });

  const mutation = useMutation({
    mutationFn: (data: any) => customerApi.createTicket(data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['customer-tickets'] }); setShowForm(false); setForm({ subject: '', category: 'GENERAL', description: '' }); },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    mutation.mutate(form);
  };

  const statusBadge = (status: string) => {
    const map: Record<string, string> = { OPEN: 'bg-pn-50 text-pn-700', IN_PROGRESS: 'bg-yellow-50 text-yellow-700', RESOLVED: 'bg-green-50 text-green-700', CLOSED: 'bg-warm-100 text-warm-600' };
    return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${map[status] || 'bg-warm-100 text-warm-600'}`}>{status.replace(/_/g, ' ')}</span>;
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-warm-900 tracking-tight">Support</h1>
          <p className="text-sm text-warm-400 mt-1">Contact our support team or view your existing tickets.</p>
        </div>
        <button onClick={() => setShowForm(!showForm)} className="pn-btn-primary">
          <Plus className="h-4 w-4" /> New Ticket
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="pn-card p-6 space-y-4">
          {mutation.error && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-sm text-red-700">
              {(mutation.error as any).message || 'Failed to create ticket'}
            </div>
          )}
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="pn-label">Subject</label>
              <input type="text" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} required className="pn-input" />
            </div>
            <div>
              <label className="pn-label">Category</label>
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="pn-input">
                <option value="GENERAL">General</option>
                <option value="PARCEL_ISSUE">Parcel Issue</option>
                <option value="DELIVERY">Delivery</option>
                <option value="PAYMENT">Payment</option>
                <option value="COMPLAINT">Complaint</option>
              </select>
            </div>
          </div>
          <div>
            <label className="pn-label">Description</label>
            <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} required rows={4} className="pn-input" />
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setShowForm(false)} className="pn-btn-ghost">Cancel</button>
            <button type="submit" disabled={mutation.isPending} className="pn-btn-primary">
              {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Submit Ticket
            </button>
          </div>
        </form>
      )}

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-pn-600" /></div>
      ) : tickets?.length === 0 ? (
        <div className="text-center py-16 pn-card">
          <div className="w-14 h-14 rounded-2xl bg-warm-100 flex items-center justify-center mx-auto mb-4">
            <HeadphonesIcon className="h-7 w-7 text-warm-300" />
          </div>
          <p className="text-warm-400 text-sm">No support tickets yet.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {tickets?.map((t: any) => (
            <div key={t.id} className="pn-card p-5">
              <div className="flex items-start justify-between mb-2">
                <div>
                  <p className="text-sm font-medium text-warm-900 tracking-pn">{t.subject}</p>
                  <p className="text-xs text-warm-400">#{t.ticketNumber} &middot; {formatDate(t.createdAt)}</p>
                </div>
                {statusBadge(t.status)}
              </div>
              {t.lastMessage && <p className="text-sm text-warm-600 mt-2">{t.lastMessage}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
