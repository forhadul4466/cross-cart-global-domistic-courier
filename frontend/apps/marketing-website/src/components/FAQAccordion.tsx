'use client';

import { useState } from 'react';
import { cn } from '@crosscart/utils';
import { ChevronDown, Search } from 'lucide-react';

type FAQItem = { q: string; a: string };
type FAQCategory = { category: string; questions: FAQItem[] };

export default function FAQAccordion({ categories }: { categories: FAQCategory[] }) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  const [search, setSearch] = useState('');

  const allQuestions = categories.flatMap((c) => c.questions.map((q) => ({ ...q, category: c.category })));
  const filtered = search.trim()
    ? allQuestions.filter((q) => q.q.toLowerCase().includes(search.toLowerCase()) || q.a.toLowerCase().includes(search.toLowerCase()))
    : null;

  return (
    <section className="py-16 lg:py-20 bg-slate-50">
      <div className="container-custom max-w-3xl">
        <div className="text-center mb-12">
          <p className="eyebrow">FAQ</p>
          <h2 className="section-heading mt-3">Frequently Asked Questions</h2>
          <p className="section-sub">Everything you need to know about Cross Cart Bangladesh.</p>
        </div>

        <div className="relative mb-10">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
          <input
            type="text"
            placeholder="Search questions..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setOpenIndex(null); }}
            className="input-base !py-3.5 pl-12"
          />
        </div>

        {filtered ? (
          <div className="space-y-3">
            {filtered.length === 0 ? (
              <p className="text-center text-slate-500 py-12">No questions found. Try a different search term.</p>
            ) : (
              filtered.map((item, i) => (
                <AccordionItem key={i} item={item} isOpen={openIndex === i} onToggle={() => setOpenIndex(openIndex === i ? null : i)} />
              ))
            )}
          </div>
        ) : (
          categories.map((cat) => (
            <div key={cat.category} className="mb-8">
              <h3 className="text-lg font-bold text-navy-900 mb-4">{cat.category}</h3>
              <div className="space-y-3">
                {cat.questions.map((item, i) => {
                  const globalIndex = categories.flatMap((c) => c.questions).indexOf(item);
                  return (
                    <AccordionItem key={i} item={item} isOpen={openIndex === globalIndex} onToggle={() => setOpenIndex(openIndex === globalIndex ? null : globalIndex)} />
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

function AccordionItem({ item, isOpen, onToggle }: { item: FAQItem; isOpen: boolean; onToggle: () => void }) {
  return (
    <div className={cn('card overflow-hidden transition-all', isOpen && 'border-primary-400 shadow-card-hover')}>
      <button onClick={onToggle} className="w-full flex items-center justify-between gap-4 p-5 text-left">
        <span className="font-semibold text-navy-900 text-sm">{item.q}</span>
        <span className={cn('shrink-0 w-7 h-7 rounded-lg flex items-center justify-center transition-colors', isOpen ? 'bg-primary-100 text-primary-700' : 'bg-slate-100 text-slate-500')}>
          <ChevronDown className={cn('w-4 h-4 transition-transform duration-300', isOpen && 'rotate-180')} />
        </span>
      </button>
      <div className={cn('grid transition-all duration-300', isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}>
        <div className="overflow-hidden">
          <p className="px-5 pb-5 text-sm text-slate-600 leading-relaxed">{item.a}</p>
        </div>
      </div>
    </div>
  );
}
