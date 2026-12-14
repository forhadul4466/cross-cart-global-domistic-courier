'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Mail, Phone, MapPin, Clock, Send, CheckCircle2 } from 'lucide-react';
import { publicContactApi, publicSiteConfigApi } from '@crosscart/api-client';

export default function ContactPage() {
  // Contact details are admin-managed (Settings → Website); never hardcode
  // a hotline that may no longer belong to the business.
  const { data: siteConfig } = useQuery({
    queryKey: ['public-site-config'],
    queryFn: () => publicSiteConfigApi.get(),
    staleTime: 5 * 60 * 1000,
  });

  const [form, setForm] = useState({ name: '', email: '', phone: '', subject: 'General Inquiry', message: '' });
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.subject.trim() || !form.message.trim()) {
      setError('Subject and message are required.');
      return;
    }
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
      setSent(true);
      setForm({ name: '', email: '', phone: '', subject: 'General Inquiry', message: '' });
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to send your message. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="container-custom py-16 max-w-4xl mx-auto">
      <h1 className="text-3xl font-bold text-navy-900 mb-4">Contact Us</h1>
      <p className="text-lg text-slate-600 mb-12">Our support team is available 7 days a week.</p>

      <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4 mb-12">
        {[
          { icon: Phone, title: 'Hotline', value: siteConfig?.supportPhone || '09612-123456' },
          { icon: Mail, title: 'Email', value: siteConfig?.supportEmail || 'support@crosscart.com.bd' },
          { icon: MapPin, title: 'HQ', value: siteConfig?.address || 'Dhaka, Bangladesh' },
          { icon: Clock, title: 'Hours', value: '24/7 Support' },
        ].map((c) => (
          <div key={c.title} className="card p-6 text-center">
            <c.icon className="w-8 h-8 text-primary-600 mx-auto mb-2" />
            <h3 className="font-semibold text-navy-900">{c.title}</h3>
            <p className="text-sm text-slate-600 mt-1">{c.value}</p>
          </div>
        ))}
      </div>

      <div className="card p-8 mb-8">
        <h2 className="text-xl font-bold text-navy-900 mb-4">Send us a message</h2>
        {sent ? (
          <div className="rounded-lg bg-green-50 border border-green-200 p-6 text-center">
            <CheckCircle2 className="w-10 h-10 text-green-600 mx-auto mb-2" />
            <p className="font-semibold text-green-800">Message sent!</p>
            <p className="text-sm text-green-700 mt-1">
              A support ticket has been created — our team will get back to you shortly.
            </p>
            <button type="button" className="btn-primary mt-4" onClick={() => setSent(false)}>
              Send another message
            </button>
          </div>
        ) : (
          <form className="space-y-4" onSubmit={handleSubmit}>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Name</label>
              <input
                type="text"
                className="w-full border border-slate-300 rounded-lg px-4 py-2.5 text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none"
                placeholder="Your name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                className="w-full border border-slate-300 rounded-lg px-4 py-2.5 text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none"
                placeholder="your@email.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Subject</label>
              <select
                className="w-full border border-slate-300 rounded-lg px-4 py-2.5 text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none"
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
              >
                <option>General Inquiry</option>
                <option>Tracking Issue</option>
                <option>Merchant Support</option>
                <option>Rider Support</option>
                <option>Other</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Message *</label>
              <textarea
                className="w-full border border-slate-300 rounded-lg px-4 py-2.5 text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none"
                rows={4}
                placeholder="Your message..."
                value={form.message}
                onChange={(e) => setForm({ ...form, message: e.target.value })}
              />
            </div>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button type="submit" className="btn-primary" disabled={sending}>
              <Send className="w-4 h-4 inline mr-2" /> {sending ? 'Sending...' : 'Send Message'}
            </button>
          </form>
        )}
      </div>

      <div className="text-center">
        <Link href="/" className="btn-primary">Back to Home</Link>
      </div>
    </div>
  );
}
