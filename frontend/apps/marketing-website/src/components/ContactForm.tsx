'use client';

import { useState } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { submitContact } from '@/lib/api';

export default function ContactForm() {
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [ticketNumber, setTicketNumber] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status === 'sending') return;

    const form = e.currentTarget;
    const formData = new FormData(form);

    setStatus('sending');
    const result = await submitContact({
      name: String(formData.get('name') ?? ''),
      email: String(formData.get('email') ?? ''),
      phone: String(formData.get('phone') ?? ''),
      subject: String(formData.get('subject') ?? 'General Inquiry'),
      message: String(formData.get('message') ?? ''),
    });

    if (result) {
      setTicketNumber(result.ticketNumber ?? null);
      setStatus('sent');
      form.reset();
    } else {
      setStatus('error');
    }
  }

  if (status === 'sent') {
    return (
      <div className="bg-gray-50 rounded-2xl border border-gray-100 p-8 lg:p-10">
        <div className="flex flex-col items-center text-center py-10">
          <CheckCircle2 className="w-14 h-14 text-green-500 mb-4" />
          <h3 className="text-xl font-bold text-gray-900 mb-2">Message sent!</h3>
          <p className="text-gray-600 mb-1">Thank you for reaching out. Our team will reply soon.</p>
          {ticketNumber && (
            <p className="text-sm font-semibold text-primary-600 mt-2">Ticket: {ticketNumber}</p>
          )}
          <button
            type="button"
            onClick={() => setStatus('idle')}
            className="mt-6 text-sm font-semibold text-primary-600 hover:text-primary-700 transition-colors"
          >
            Send another message
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-gray-50 rounded-2xl border border-gray-100 p-8 lg:p-10">
      <h3 className="text-xl font-bold text-gray-900 mb-6">Send Us a Message</h3>
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid sm:grid-cols-2 gap-5">
          <div>
            <label htmlFor="name" className="block text-sm font-medium text-gray-700 mb-1.5">Full Name</label>
            <input id="name" name="name" type="text" required className="w-full px-4 py-3 bg-white border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent" placeholder="Your name" />
          </div>
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1.5">Email Address</label>
            <input id="email" name="email" type="email" required className="w-full px-4 py-3 bg-white border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent" placeholder="you@example.com" />
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-5">
          <div>
            <label htmlFor="phone" className="block text-sm font-medium text-gray-700 mb-1.5">Phone Number</label>
            <input id="phone" name="phone" type="tel" className="w-full px-4 py-3 bg-white border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent" placeholder="01XXXXXXXXX" />
          </div>
          <div>
            <label htmlFor="subject" className="block text-sm font-medium text-gray-700 mb-1.5">Subject</label>
            <select id="subject" name="subject" className="w-full px-4 py-3 bg-white border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent">
              <option>General Inquiry</option>
              <option>Become a Merchant</option>
              <option>Support Request</option>
              <option>Partnership</option>
              <option>Other</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="message" className="block text-sm font-medium text-gray-700 mb-1.5">Message</label>
          <textarea id="message" name="message" rows={5} required className="w-full px-4 py-3 bg-white border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent resize-y" placeholder="How can we help you?" />
        </div>

        {status === 'error' && (
          <p className="text-sm font-medium text-red-600">Something went wrong. Please try again or email us directly.</p>
        )}

        <button type="submit" disabled={status === 'sending'} className="w-full px-6 py-3.5 bg-primary-600 hover:bg-primary-700 disabled:opacity-60 text-white font-semibold rounded-xl transition-colors shadow-lg shadow-primary-200 flex items-center justify-center gap-2">
          {status === 'sending' ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Sending...
            </>
          ) : (
            'Send Message'
          )}
        </button>
      </form>
    </div>
  );
}
