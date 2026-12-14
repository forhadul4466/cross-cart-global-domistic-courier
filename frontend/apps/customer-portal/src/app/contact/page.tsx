'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { HeadphonesIcon, Phone, Mail, MapPin, MessageSquare, Send, Loader2 } from 'lucide-react';
import { publicContactApi, publicSiteConfigApi } from '@crosscart/api-client';

export default function ContactPage() {
  // Support details are admin-managed (Settings → Website).
  const { data: siteConfig } = useQuery({
    queryKey: ['public-site-config'],
    queryFn: () => publicSiteConfigApi.get(),
    staleTime: 5 * 60 * 1000,
  });

  const [form, setForm] = useState({ name: '', email: '', phone: '', subject: '', message: '' });
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError('');
    try {
      // Creates a real support ticket via the public contact endpoint.
      await publicContactApi.submit({
        name: form.name || undefined,
        email: form.email || undefined,
        phone: form.phone || undefined,
        subject: form.subject,
        message: form.message,
      });
      setSubmitted(true);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to send your message. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="container-page py-12">
      <div className="max-w-4xl mx-auto">
        <div className="text-center mb-10">
          <div className="w-14 h-14 rounded-2xl bg-pn-50 flex items-center justify-center mx-auto mb-4">
            <HeadphonesIcon className="h-7 w-7 text-pn-600" />
          </div>
          <h1 className="text-3xl font-bold text-warm-900 tracking-tight">Contact Us</h1>
          <p className="text-warm-400 mt-2">We are here to help. Reach out to us anytime.</p>
        </div>

        <div className="grid md:grid-cols-3 gap-8">
          <div className="md:col-span-2">
            {submitted ? (
              <div className="pn-card p-8 text-center">
                <div className="w-14 h-14 rounded-2xl bg-green-50 flex items-center justify-center mx-auto mb-4">
                  <MessageSquare className="h-7 w-7 text-green-600" />
                </div>
                <h2 className="text-xl font-semibold text-warm-900 mb-2 tracking-pn">Message Sent!</h2>
                <p className="text-warm-400">Thank you for contacting us. We will get back to you within 24 hours.</p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="pn-card p-6 sm:p-8 space-y-5">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="pn-label">Name</label>
                    <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required className="pn-input" />
                  </div>
                  <div>
                    <label className="pn-label">Email</label>
                    <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required className="pn-input" />
                  </div>
                  <div>
                    <label className="pn-label">Phone</label>
                    <input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="pn-input" />
                  </div>
                  <div>
                    <label className="pn-label">Subject</label>
                    <input type="text" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} required className="pn-input" />
                  </div>
                </div>
                <div>
                  <label className="pn-label">Message</label>
                  <textarea value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} required rows={5} className="pn-input" />
                </div>
                {error && <p className="text-sm text-red-600">{error}</p>}
                <button type="submit" className="pn-btn-primary w-full" disabled={sending}>
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send Message
                </button>
              </form>
            )}
          </div>

          <div className="space-y-4">
            <div className="pn-card p-5">
              <Phone className="h-5 w-5 text-pn-600 mb-2" />
              <p className="text-sm font-medium text-warm-900 tracking-pn">Phone</p>
              <p className="text-sm text-warm-400">{siteConfig?.supportPhone || '09612-123456'}</p>
            </div>
            <div className="pn-card p-5">
              <Mail className="h-5 w-5 text-pn-600 mb-2" />
              <p className="text-sm font-medium text-warm-900 tracking-pn">Email</p>
              <p className="text-sm text-warm-400 break-all">{siteConfig?.supportEmail || 'support@crosscart.com.bd'}</p>
            </div>
            <div className="pn-card p-5">
              <MapPin className="h-5 w-5 text-pn-600 mb-2" />
              <p className="text-sm font-medium text-warm-900 tracking-pn">Office</p>
              <p className="text-sm text-warm-400">{siteConfig?.address || 'Dhaka, Bangladesh'}</p>
            </div>
            <div className="pn-card p-5">
              <p className="text-sm font-medium text-warm-900 tracking-pn">Hours</p>
              <p className="text-sm text-warm-400">Sun - Thu: 9 AM - 6 PM</p>
              <p className="text-sm text-warm-400">Fri - Sat: 10 AM - 4 PM</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
