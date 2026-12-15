'use server';

import type { Parcel } from '@crosscart/types';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'https://cross-cart-local-load-balancer.onrender.com/api/v1';

interface TrackingResult {
  parcel: Parcel | null;
  error: string | null;
}

async function fetchJson<T = any>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { method: 'GET', headers: { 'Content-Type': 'application/json' }, next: { revalidate: 30 } });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.data ?? json;
  } catch {
    return null;
  }
}

export interface PublicStats {
  parcelsDelivered: number;
  totalParcels: number;
  merchants: number;
  riders: number;
  hubs: number;
  successRate: number;
  districts?: number;
}

/** Network-wide counters exposed by the public (unauthenticated) API. */
export async function getPublicStats(): Promise<PublicStats | null> {
  return fetchJson(`${API_URL}/public/stats`);
}

/** Support contact info from the site-config settings (admin-managed). */
export async function getSiteContact(): Promise<{ supportPhone?: string; supportEmail?: string } | null> {
  return fetchJson(`${API_URL}/public/site-config`);
}

export interface DivisionCoverage {
  id: string;
  name: string;
  code: string;
  districts: number;
}

export interface CoverageDivision extends DivisionCoverage {
  districts: number;
  districtNames: string[];
}

/** Divisions with the live list of network districts in each. */
export async function getCoverage(): Promise<CoverageDivision[]> {
  const [divisions, districts] = await Promise.all([
    fetchJson<any[]>(`${API_URL}/locations/divisions`),
    fetchJson<any[]>(`${API_URL}/locations/districts`),
  ]);
  if (!Array.isArray(divisions)) return [];

  const list = Array.isArray(districts) ? districts : [];
  return divisions
    .map((div) => {
      const id = String(div.id ?? div._id);
      const names = list
        .filter((d) => String(d.divisionId) === id)
        .map((d) => d.name)
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b));
      return { id, name: div.name, code: div.code, districts: names.length, districtNames: names };
    })
    .sort((a, b) => b.districts - a.districts || a.name.localeCompare(b.name));
}

/** Divisions with the real count of network districts in each (live from the locations API). */
export async function getDivisionCoverage(): Promise<DivisionCoverage[]> {
  const [divisions, districts] = await Promise.all([
    fetchJson<any[]>(`${API_URL}/locations/divisions`),
    fetchJson<any[]>(`${API_URL}/locations/districts`),
  ]);
  if (!Array.isArray(divisions)) return [];
  const countByDivision = new Map<string, number>();
  for (const d of Array.isArray(districts) ? districts : []) {
    if (!d?.divisionId) continue;
    countByDivision.set(d.divisionId, (countByDivision.get(d.divisionId) ?? 0) + 1);
  }
  return divisions
    .map((div) => ({
      id: div.id ?? div._id,
      name: div.name,
      code: div.code,
      districts: countByDivision.get(div.id ?? div._id) ?? 0,
    }))
    .sort((a, b) => b.districts - a.districts || a.name.localeCompare(b.name));
}

export interface PublicFaq {
  id: string;
  title: string;
  category: string;
  content: string;
}

/** Published FAQ articles from the knowledge base (admin-managed). */
export async function getPublicFaqs(limit = 30): Promise<PublicFaq[]> {
  const data = await fetchJson<{ articles: PublicFaq[] }>(`${API_URL}/public/kb?category=FAQ&limit=${limit}`);
  return Array.isArray(data?.articles) ? data.articles : [];
}

export async function getParcelByTrackingId(trackingId: string): Promise<TrackingResult> {
  if (!trackingId || trackingId.trim().length === 0) {
    return { parcel: null, error: 'Please provide a tracking ID.' };
  }

  try {
    const response = await fetch(`${API_URL}/parcels/tracking/${encodeURIComponent(trackingId.trim())}`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
      next: { revalidate: 30 },
    });

    if (!response.ok) {
      if (response.status === 404) {
        return { parcel: null, error: 'Parcel not found with this tracking ID.' };
      }
      return { parcel: null, error: 'Unable to fetch tracking information. Please try again.' };
    }

    const body = await response.json();
    const parcel: Parcel = body.data ?? body;
    const reviewRes = await fetchJson(`${API_URL}/parcels/tracking/${encodeURIComponent(trackingId.trim())}/review`);
    if (reviewRes?.review) {
      (parcel as any).review = reviewRes.review;
    }
    return { parcel, error: null };
  } catch {
    return { parcel: null, error: 'Network error. Please check your connection and try again.' };
  }
}
