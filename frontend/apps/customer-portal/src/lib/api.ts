import type { InitiatePaymentResponse, ManualPaymentInstructions, PaymentProofInput, PaymentView } from '@crosscart/types';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'https://cross-cart-local-load-balancer.onrender.com/api/v1';

interface ApiOptions extends RequestInit {
  params?: Record<string, string | number | undefined>;
}

async function request<T>(endpoint: string, options: ApiOptions = {}): Promise<T> {
  const { params, ...fetchOptions } = options;

  let url = `${API_URL}${endpoint}`;
  if (params) {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined) searchParams.set(k, String(v)); });
    const qs = searchParams.toString();
    if (qs) url += `?${qs}`;
  }

  const token = typeof window !== 'undefined' ? localStorage.getItem('accessToken') : null;

  const body = 'body' in fetchOptions && fetchOptions.body != null;
  const headers: Record<string, string> = {
    ...(body ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(fetchOptions.headers as Record<string, string> | undefined),
  };

  const res = await fetch(url, {
    ...fetchOptions,
    headers,
  });

  const json = await res.json();

  if (!res.ok) {
    throw Object.assign(new Error(json.message || json.error || 'Request failed'), {
      status: res.status,
      code: json.code,
      reasons: json.reasons ?? json.errors?.reasons,
    });
  }

  return json.data as T;
}

/**
 * Paginated GET: the envelope carries the page array in `data` and the pager
 * in `meta`. Returns both so list pages can paginate without guessing shapes.
 */
async function requestPage<T>(endpoint: string, params?: Record<string, string | number | undefined>): Promise<{ data: T[]; meta: any }> {
  const json: any = await request<any>(endpoint, { method: 'GET', params });
  return {
    data: Array.isArray(json) ? json : (json?.data ?? []),
    meta: json?.meta ?? (Array.isArray(json) ? {} : json?.meta),
  };
}

export const api = {
  get: <T>(endpoint: string, params?: Record<string, string | number | undefined>) =>
    request<T>(endpoint, { method: 'GET', params }),
  post: <T>(endpoint: string, data?: unknown) =>
    request<T>(endpoint, { method: 'POST', body: data ? JSON.stringify(data) : undefined }),

  put: <T>(endpoint: string, data?: unknown) =>
    request<T>(endpoint, { method: 'PUT', body: data ? JSON.stringify(data) : undefined }),

  delete: <T>(endpoint: string, data?: unknown) =>
    request<T>(endpoint, { method: 'DELETE', body: data ? JSON.stringify(data) : undefined }),
};

/** Public locker-fee page payload: the payment plus the parcel and locker legs. */
export type LockerFeePayment = PaymentView & {
  payer?: 'SENDER' | 'RECEIVER';
  trackingNumber?: string;
  recipientName?: string | null;
  parcelStatus?: string;
  gateway?: { instructions: ManualPaymentInstructions } | null;
  bookings?: any[];
};

export const lockerPaymentsApi = {
  get: (id: string) => api.get<LockerFeePayment>(`/locker-payments/${id}`),
  submitProof: (id: string, data: PaymentProofInput) => api.post<{ payment: PaymentView }>(`/locker-payments/${id}/proof`, data),
};

export const trackingApi = {
  track: (trackingId: string) => api.get<any>(`/parcels/tracking/${trackingId}`),
  timeline: (trackingId: string) => api.get<any[]>(`/parcels/tracking/${trackingId}/timeline`),
};

export type PublicStats = {
  parcelsDelivered: number;
  totalParcels: number;
  merchants: number;
  riders: number;
  hubs: number;
  successRate: number;
  districts?: number;
};

export type PublicFaq = {
  id: string;
  title: string;
  category: string;
  content: string;
};

/** Public (unauthenticated) endpoints used by the landing/FAQ pages. */
export const publicApi = {
  getStats: () => api.get<PublicStats>('/public/stats'),
  getFaqs: (limit = 30) => api.get<{ articles: PublicFaq[] }>('/public/kb', { category: 'FAQ', limit }).then((d) => d.articles ?? []),
};

export const mapsApi = {
  reverse: (lat: number, lng: number) => api.get<any>('/maps/reverse', { lat, lng }),
};

export const customerApi = {
  getDashboard: () => api.get<any>('/customer/dashboard'),
  getParcels: (params?: Record<string, string | number | undefined>) => api.get<any>('/customer/parcels', params),
  getParcel: (id: string) => api.get<any>(`/customer/parcels/${id}`),
  createParcel: (data: any) => api.post<any>('/customer/parcels', data),
  updateParcel: (id: string, data: any) => api.put<any>(`/customer/parcels/${id}`, data),
  cancelParcel: (id: string) => api.post<any>(`/customer/parcels/${id}/cancel`),
  generateLabel: (id: string) => api.post<any>(`/customer/parcels/${id}/label`),
  getAddresses: () => api.get<any[]>('/customer/addresses'),
  createAddress: (data: any) => api.post<any>('/customer/addresses', data),
  updateAddress: (id: string, data: any) => api.put<any>(`/customer/addresses/${id}`, data),
  deleteAddress: (id: string) => api.delete(`/customer/addresses/${id}`),
  getTickets: () => api.get<any[]>('/customer/support/tickets'),
  createTicket: (data: any) => api.post<any>('/customer/support/tickets', data),
  getProfile: () => api.get<any>('/customer/profile'),
  updateProfile: (data: any) => api.put<any>('/customer/profile', data),
  getDeliveryPreferences: () => api.get<any>('/customer/delivery-preferences'),
  updateDeliveryPreferences: (data: any) => api.put<any>('/customer/delivery-preferences', data),
  trackParcel: (trackingNumber: string) => api.get<any>(`/customer/track/${trackingNumber}`),
  requestReschedule: (data: any) => api.post<any>('/customer/reschedule', data),
  requestReturn: (data: any) => api.post<any>('/customer/return-request', data),
  getReturnRequests: (params?: Record<string, string | number | undefined>) =>
    requestPage<any>('/customer/return-requests', params),
};

export const claimsApi = {
  create: (data: any) => api.post<any>('/claims', data),
  list: (params?: Record<string, string | number | undefined>) => requestPage<any>('/claims', params),
  stats: () => api.get<any>('/claims/stats'),
  getById: (id: string) => api.get<any>(`/claims/${id}`),
  cancel: (id: string) => api.post<any>(`/claims/${id}/cancel`, {}),
};

export const ratesApi = {
  /**
   * Public (no-auth) quote: the customer portal's /rates page sits in the
   * public navbar, so the auth-only rules-quote endpoint would 401 for
   * logged-out visitors. The public endpoint also resolves district → zone
   * server-side, so zone-based pricing applies correctly.
   */
  quote: (params: {
    weight: number;
    district?: string;
    areaId?: string;
    length?: number;
    width?: number;
    height?: number;
    codAmount?: number;
    serviceType?: string;
  }) => api.get<any>('/public/pricing/quote', { ...params }),
};

export const walletApi = {
  getWallet: () => api.get<any>('/customer/wallet'),
  getTransactions: (params?: Record<string, string | number | undefined>) =>
    requestPage<any>('/customer/wallet/transactions', params),
  topUp: (data: { amount: number; method: string }) => api.post<InitiatePaymentResponse>('/customer/wallet/top-up', data),
  payParcel: (parcelId: string) => api.post<any>('/customer/wallet/pay', { parcelId }),
};

export const authApi = {
  me: () => api.get<any>('/auth/me'),
  twoFaStatus: () => api.get<any>('/auth/2fa/status'),
  twoFaSetup: () => api.post<any>('/auth/2fa/setup', {}),
  twoFaVerify: (token: string) => api.post<any>('/auth/2fa/verify', { token }),
  twoFaDisable: (token: string) => api.post<any>('/auth/2fa/disable', { token }),
  deleteAccount: () => api.delete<{ deleted: boolean }>('/auth/account', {}),
};

export const hubsApi = {
  list: (params?: Record<string, string | number | undefined>) => requestPage<any>('/hubs', params),
};

export const paymentsApi = {
  /** Payer submits the transaction ID of a manual transfer; staff verify it before the wallet is credited. */
  submitProof: (id: string, data: PaymentProofInput) => api.post<{ payment: PaymentView }>(`/payments/${id}/proof`, data),
};

export const bookingsApi = {
  quote: (params: { hubId: string; lockerSize?: string; parcelCount?: number }) =>
    api.get<any>('/hub-bookings/quote', params as any),
  create: (data: any) => api.post<any>('/hub-bookings', data),
  listMine: (params?: Record<string, string | number | undefined>) =>
    requestPage<any>('/hub-bookings', params),
  cancel: (id: string) => api.post<any>(`/hub-bookings/${id}/cancel`),
};
