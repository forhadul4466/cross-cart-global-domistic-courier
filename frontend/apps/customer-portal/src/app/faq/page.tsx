import { HelpCircle } from 'lucide-react';
import { publicApi } from '@/lib/api';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'FAQ',
  description: 'Frequently asked questions about Cross Cart deliveries, COD and returns.',
};

// Answers are knowledge-base articles (category FAQ) managed from the admin panel.
export default async function FAQPage() {
  const faqs = await publicApi.getFaqs().catch(() => []);

  return (
    <div className="container-page py-12">
      <div className="max-w-3xl mx-auto">
        <div className="text-center mb-10">
          <div className="w-14 h-14 rounded-2xl bg-pn-50 flex items-center justify-center mx-auto mb-4">
            <HelpCircle className="h-7 w-7 text-pn-600" />
          </div>
          <h1 className="text-3xl font-bold text-warm-900 tracking-tight">Frequently Asked Questions</h1>
          <p className="text-warm-400 mt-2">Find answers to common questions about our services.</p>
        </div>

        {faqs.length === 0 ? (
          <div className="pn-card p-10 text-center text-warm-400">
            No FAQ entries published yet. Please check back soon.
          </div>
        ) : (
          <div className="space-y-3">
            {faqs.map((faq) => (
              <details key={faq.id} className="pn-card overflow-hidden group">
                <summary className="flex items-center justify-between px-6 py-5 cursor-pointer list-none hover:bg-warm-50 transition-colors">
                  <span className="text-sm font-medium text-warm-900 tracking-pn">{faq.title}</span>
                  <span className="text-warm-400 shrink-0 text-lg leading-none select-none group-open:rotate-180 transition-transform">⌄</span>
                </summary>
                <div className="px-6 pb-5">
                  <p className="text-sm text-warm-600 leading-relaxed whitespace-pre-line">{faq.content}</p>
                </div>
              </details>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
