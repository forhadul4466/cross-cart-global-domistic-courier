import Link from 'next/link';
import { Search, HelpCircle } from 'lucide-react';
import { getPublicFaqs } from '@/lib/tracking';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  return {
    title: 'FAQ — Cross Cart',
    description: 'Frequently asked questions about tracking, COD, shipments, and more.',
  };
}

// Answers are knowledge-base articles (category FAQ) managed from the admin panel.
export default async function FAQPage() {
  const faqs = await getPublicFaqs();

  return (
    <div className="container-custom py-16 max-w-4xl mx-auto">
      <h1 className="text-3xl font-bold text-navy-900 mb-4">FAQ</h1>
      <p className="text-lg text-slate-600 mb-12">Find answers to common questions about Cross Cart.</p>
      {faqs.length === 0 ? (
        <div className="card p-10 text-center">
          <HelpCircle className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-slate-500">No FAQ entries published yet. Please check back soon.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {faqs.map((f) => (
            <details key={f.id} className="card p-6">
              <summary className="cursor-pointer font-semibold text-navy-900 flex items-center gap-2">
                {f.title}
              </summary>
              <p className="mt-3 text-sm text-slate-600 whitespace-pre-line">{f.content}</p>
            </details>
          ))}
        </div>
      )}
      <div className="mt-8 text-center">
        <Link href="/contact" className="btn-primary">Still have questions? Contact Us</Link>
      </div>
    </div>
  );
}
