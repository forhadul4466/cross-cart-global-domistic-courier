'use client';

import Link from 'next/link';
import { MessageSquare, Headphones, Phone, Mail, ArrowRight } from 'lucide-react';

export default function ChatSupport() {
  return (
    <section className="py-16 lg:py-20 bg-white">
      <div className="container-custom">
        <div className="max-w-3xl mx-auto rounded-2xl border border-slate-200 bg-slate-50 p-8 lg:p-12 text-center">
          <div className="mx-auto mb-6 flex w-14 h-14 items-center justify-center rounded-2xl bg-primary-100 text-primary-700">
            <MessageSquare className="w-7 h-7" />
          </div>

          <h2 className="section-heading text-2xl lg:text-3xl">Chat with customer service</h2>
          <p className="mt-4 text-slate-600 max-w-xl mx-auto">
            You can now contact our customer service via chat. The chat function is available
            in the Cross Cart app — fast answers from real people, 7 days a week.
          </p>

          <div className="mt-8">
            <Link href="/contact" className="btn-primary">
              <Headphones className="w-4 h-4" />
              Find all our customer service channels
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-200 flex flex-wrap justify-center gap-x-8 gap-y-3 text-sm">
            <a href="tel:09600000000" className="flex items-center gap-2 text-slate-600 hover:text-primary-600 transition-colors">
              <Phone className="w-4 h-4 text-primary-600" /> 09600-000000
            </a>
            <a href="mailto:support@crosscart.com.bd" className="flex items-center gap-2 text-slate-600 hover:text-primary-600 transition-colors">
              <Mail className="w-4 h-4 text-primary-600" /> support@crosscart.com.bd
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
