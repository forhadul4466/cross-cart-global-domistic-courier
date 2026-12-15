export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || 'https://cross-cart-local-load-balancer.onrender.com/api/v1';

/**
 * Placeholder tracking number removed. Use real tracking numbers from parcels.
 */
export const DEMO_TRACKING_NUMBER = '';

export type TrackingEvent = {
  id?: string;
  status: string;
  label?: string;
  location?: string;
  note?: string;
  createdAt?: string;
  timestamp?: string;
};

export type TrackingDetail = {
  trackingNumber: string;
  status?: string;
  currentStatus?: string;
  recipientName?: string;
  recipientCity?: string;
  recipientDistrict?: string;
  recipientAddress?: string;
  recipientPhone?: string;
  weight?: number;
  packageType?: string;
  codAmount?: number;
  priority?: string;
  expectedDelivery?: string;
  createdAt?: string;
  lastUpdate?: string;
  merchant?: { companyName?: string } | null;
  senderName?: string;
};

export async function fetchTracking(trackingNumber: string): Promise<TrackingDetail | null> {
  try {
    const res = await fetch(`${API_BASE}/parcels/tracking/${encodeURIComponent(trackingNumber)}`, {
      headers: { 'Content-Type': 'application/json' },
      next: { revalidate: 60 },
    });
    if (!res.ok) return null;
    const body = await res.json();
    return body?.data ?? null;
  } catch {
    return null;
  }
}

export async function fetchTrackingTimeline(trackingNumber: string): Promise<TrackingEvent[]> {
  try {
    const res = await fetch(`${API_BASE}/parcels/tracking/${encodeURIComponent(trackingNumber)}/timeline`, {
      headers: { 'Content-Type': 'application/json' },
      next: { revalidate: 60 },
    });
    if (!res.ok) return [];
    const body = await res.json();
    const data = body?.data;
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export type SiteNewsItem = {
  id: string;
  title: string;
  body: string;
  link?: string;
  sortOrder?: number;
  createdAt?: string;
};

export type SiteConfig = {
  supportPhone: string;
  supportEmail: string;
  contactEmail: string;
  address: string;
  deliveryCharges: {
    insideDhaka: number;
    outsideDhaka: number;
    codFeePercent: number;
  };
  /** Marketing-site content edited from Admin → Settings → Website. */
  content?: {
    testimonials: Array<{ name?: string; role?: string; quote?: string; rating?: number }>;
    milestones: Array<{ year?: string; title?: string; description?: string }>;
    team: Array<{ name?: string; role?: string; bio?: string }>;
  };
};

export type SiteStats = {
  parcelsDelivered: number;
  totalParcels: number;
  merchants: number;
  riders: number;
  hubs: number;
  successRate: number;
  districts?: number;
};

export type KbArticle = {
  id: string;
  title: string;
  category: string;
  content: string;
  tags?: string[];
  views?: number;
  createdAt?: string;
  updatedAt?: string;
};

async function getPublic<T>(path: string, fallback: T): Promise<T> {
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      headers: { 'Content-Type': 'application/json' },
      next: { revalidate: 300 },
    });
    if (!res.ok) return fallback;
    const body = await res.json();
    return body?.data ?? fallback;
  } catch {
    return fallback;
  }
}

export async function fetchSiteNews(): Promise<SiteNewsItem[]> {
  const data = await getPublic<{ news: SiteNewsItem[] }>('/public/news', { news: [] });
  return Array.isArray(data.news) ? data.news : [];
}

export async function fetchSiteConfig(): Promise<SiteConfig | null> {
  return getPublic<SiteConfig | null>('/public/site-config', null);
}

export async function fetchSiteStats(): Promise<SiteStats | null> {
  return getPublic<SiteStats | null>('/public/stats', null);
}

/** Published knowledge-base articles (used for the public FAQ and blog pages). */
export async function fetchKbArticles(options: { category?: string; search?: string } = {}): Promise<KbArticle[]> {
  const params = new URLSearchParams();
  if (options.category) params.set('category', options.category);
  if (options.search) params.set('search', options.search);
  const qs = params.toString();
  const data = await getPublic<{ articles: KbArticle[] }>(`/public/kb${qs ? `?${qs}` : ''}`, { articles: [] });
  return Array.isArray(data.articles) ? data.articles : [];
}

/** Single published article by id. */
export async function fetchKbArticle(id: string): Promise<KbArticle | null> {
  return getPublic<KbArticle | null>(`/public/kb/${encodeURIComponent(id)}`, null);
}

/** Group published articles by their category. */
export function groupArticlesByCategory(articles: KbArticle[]): Array<{ category: string; questions: Array<{ q: string; a: string }> }> {
  const map = new Map<string, Array<{ q: string; a: string }>>();
  for (const a of articles) {
    const list = map.get(a.category) ?? [];
    list.push({ q: a.title, a: a.content });
    map.set(a.category, list);
  }
  return Array.from(map.entries()).map(([category, questions]) => ({ category, questions }));
}

export async function submitContact(payload: { name: string; email: string; phone: string; subject: string; message: string }): Promise<{ ticketNumber?: string } | null> {
  try {
    const res = await fetch(`${API_BASE}/public/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    const body = await res.json();
    return body?.data ?? null;
  } catch {
    return null;
  }
}

export async function subscribeNewsletter(payload: { email: string; name?: string }): Promise<{ email?: string; status?: string } | null> {
  try {
    const res = await fetch(`${API_BASE}/public/newsletter`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    const body = await res.json();
    return body?.data ?? null;
  } catch {
    return null;
  }
}
