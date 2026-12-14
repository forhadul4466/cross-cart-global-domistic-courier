'use client';

import { useState, useEffect } from 'react';
import { cn } from '@crosscart/utils';
import { AlertTriangle, ChevronLeft, ChevronRight, X, Megaphone, Sparkles } from 'lucide-react';
import { fetchSiteNews } from '@/lib/api';

type Notice = { label: string; text: string; type: 'info' | 'warn' | 'offer' };

export default function NewsBanner() {
  // Announcements come exclusively from the API (Admin → Site Content → News).
  const [notices, setNotices] = useState<Notice[]>([]);
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetchSiteNews().then((items) => {
      if (cancelled) return;
      if (items.length > 0) {
        setNotices(items.map((n) => ({ label: n.title || 'Announcement', text: n.body, type: 'info' as const })));
        setIndex(0);
      }
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setIndex((i) => (i + 1) % notices.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [notices.length]);

  if (!visible || notices.length === 0) return null;

  const notice = notices[index];
  const Icon = notice.type === 'warn' ? AlertTriangle : notice.type === 'offer' ? Sparkles : Megaphone;

  return (
    <div className={cn('border-b bg-primary-50 border-primary-100')}>
      <div className="container-custom">
        <div className="flex items-center justify-center gap-2 sm:gap-3 py-2.5 text-sm">
          <button
            onClick={() => setIndex((i) => (i - 1 + notices.length) % notices.length)}
            aria-label="Previous announcement"
            className="p-1 rounded-md text-navy-500 hover:text-navy-900 hover:bg-primary-100 transition-colors shrink-0"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <span
            className={cn(
              'hidden sm:inline-flex shrink-0 items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold',
              notice.type === 'warn' ? 'bg-red-100 text-red-700' : notice.type === 'offer' ? 'bg-primary-200 text-navy-800' : 'bg-primary-100 text-primary-700'
            )}
          >
            <Icon className="w-3 h-3" />
            {notice.label}
          </span>

          <p key={index} className="text-navy-800 font-medium animate-fade-in text-center">{notice.text}</p>

          <button
            onClick={() => setIndex((i) => (i + 1) % notices.length)}
            aria-label="Next announcement"
            className="p-1 rounded-md text-navy-500 hover:text-navy-900 hover:bg-primary-100 transition-colors shrink-0"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <button
            onClick={() => setVisible(false)}
            aria-label="Close announcements"
            className="absolute right-4 top-1/2 -translate-y-1/2 p-1 rounded-md text-navy-400 hover:text-navy-900 hover:bg-primary-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
