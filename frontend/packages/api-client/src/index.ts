import axios, { AxiosInstance, AxiosRequestConfig, AxiosError } from 'axios';
import type {
  ApiResponse,
  InitiatePaymentResponse,
  IntegrationStatus,
  PaginatedResponse,
  PaymentProofInput,
  PaymentView,
  SandboxChannel,
  SandboxMessage,
} from '@crosscart/types';
import { config } from '@crosscart/config';

let accessToken: string | null = null;
let refreshTokenValue: string | null = null;
let onLogout: (() => void) | null = null;

export function setTokens(access: string, refresh: string) {
  accessToken = access;
  refreshTokenValue = refresh;
  localStorage.setItem('accessToken', access);
  localStorage.setItem('refreshToken', refresh);
}

export function clearTokens() {
  accessToken = null;
  refreshTokenValue = null;
  localStorage.removeItem('accessToken');
  localStorage.removeItem('refreshToken');
}

export function loadTokens() {
  accessToken = localStorage.getItem('accessToken');
  refreshTokenValue = localStorage.getItem('refreshToken');
}

export function setLogoutHandler(handler: () => void) {
  onLogout = handler;
}

export function getAccessToken() {
  return accessToken;
}

const api: AxiosInstance = axios.create({
  baseURL: config.apiUrl,
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

let isRefreshing = false;
let failedQueue: Array<{ resolve: (token: string) => void; reject: (err: unknown) => void }> = [];

const processQueue = (error: unknown, token: string | null = null) => {
  failedQueue.forEach((prom) => {
    if (error) prom.reject(error);
    else if (token) prom.resolve(token);
  });
  failedQueue = [];
};

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as AxiosRequestConfig & { _retry?: boolean };

    if (error.response?.status === 401 && !originalRequest._retry) {
      if (!refreshTokenValue) {
        clearTokens();
        onLogout?.();
        return Promise.reject(error);
      }

      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve: (token: string) => { originalRequest.headers!.Authorization = `Bearer ${token}`; resolve(api(originalRequest)); }, reject });
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const { data } = await axios.post(`${api.defaults.baseURL}/auth/refresh`, {
          refreshToken: refreshTokenValue,
        });
        const { accessToken: newAccess, refreshToken: newRefresh } = data.data;
        setTokens(newAccess, newRefresh);
        processQueue(null, newAccess);
        originalRequest.headers!.Authorization = `Bearer ${newAccess}`;
        return api(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        clearTokens();
        onLogout?.();
        throw refreshError;
      } finally {
        isRefreshing = false;
      }
    }
    return Promise.reject(error);
  },
);

// ===== Generic API helpers =====
async function request<T>(config: AxiosRequestConfig): Promise<T> {
  const { data } = await api.request<ApiResponse<T>>(config);
  return data.data as T;
}

async function paginated<T>(config: AxiosRequestConfig): Promise<PaginatedResponse<T> & { summary?: Record<string, any> }> {
  const { data: response } = await api.request<any>(config);
  return { data: response.data ?? [], meta: response.meta ?? {}, ...(response.summary ? { summary: response.summary } : {}) };
}

/**
 * Walk every page of a paginated endpoint and return one flat array.
 * Address hierarchy lists are capped at 100 rows per page; callers that need
 * the complete list (districts, thanas, postal codes) use this helper.
 */
async function paginatedAll<T>(config: AxiosRequestConfig): Promise<T[]> {
  const rows: T[] = [];
  let page = 1;
  for (;;) {
    const result = await paginated<T>({
      ...config,
      params: { ...(config.params || {}), page, limit: 100 },
    });
    rows.push(...result.data);
    if (!result.meta?.hasNext) break;
    page += 1;
    if (page > 500) break;
  }
  return rows;
}

/** Fetch a binary response (PDF/XLSX) as a Blob for client-side download. */
async function requestBlob(config: AxiosRequestConfig): Promise<Blob> {
  const response = await api.request<Blob>({ ...config, responseType: 'blob' });
  return response.data as Blob;
}

/** Download helper: performs a blob request then saves it via a temporary object URL. */
export async function downloadFile(config: AxiosRequestConfig, filename: string): Promise<void> {
  const blob = await requestBlob(config);
  const url = window.URL.createObjectURL(new Blob([blob], { type: blob.type || 'application/octet-stream' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

/**
 * Normalize list responses. Older backends can serialize an array as `{}`
 * when the response schema does not declare `type: 'array'`; never let that
 * crash a page that expects to map over the result.
 */
function asArray<T = any>(value: any, key?: string): T[] {
  if (Array.isArray(value)) return value as T[];
  if (key && Array.isArray(value?.[key])) return value[key] as T[];
  return [];
}

// ===== Auth API =====
export const authApi = {
  login: (payload: { phone: string; password: string; deviceInfo?: string; totpCode?: string }) =>
    request<{ user: any; accessToken: string; refreshToken: string; permissions: string[] }>({ url: '/auth/login', method: 'POST', data: payload }),
  register: (payload: { fullName: string; phone: string; email?: string; password: string; role?: string; metadata?: Record<string, unknown> }) =>
    request<any>({ url: '/auth/register', method: 'POST', data: payload }),
  refresh: (refreshToken: string) =>
    request<{ accessToken: string; refreshToken: string }>({ url: '/auth/refresh', method: 'POST', data: { refreshToken } }),
  logout: () => request<void>({ url: '/auth/logout', method: 'POST' }),
  me: () => request<any>({ url: '/auth/me', method: 'GET' }),
  updateMe: (payload: Record<string, unknown>) => request<any>({ url: '/auth/me', method: 'PUT', data: payload }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<void>({ url: '/auth/password/change', method: 'POST', data: { currentPassword, newPassword } }),
  setup: (payload: { fullName: string; phone: string; password: string }) =>
    request<{ user: any; initialized: boolean }>({ url: '/auth/setup', method: 'POST', data: payload }),
  sendOtp: (identifier: string, purpose: string) =>
    request<void>({ url: '/auth/otp/send', method: 'POST', data: { identifier, purpose } }),
  verifyOtp: (identifier: string, otp: string, purpose: string) =>
    request<{ verified: boolean; user?: any; accessToken?: string; refreshToken?: string; resetToken?: string }>({ url: '/auth/otp/verify', method: 'POST', data: { identifier, otp, purpose } }),
  forgotPassword: (identifier: string) =>
    request<void>({ url: '/auth/password/forgot', method: 'POST', data: { identifier } }),
  resetPassword: (token: string, password: string) =>
    request<void>({ url: '/auth/password/reset', method: 'POST', data: { token, password } }),
  verifyEmail: (token: string) =>
    request<{ verified: boolean }>({ url: '/auth/email/verify', method: 'POST', data: { token } }),
  resendVerification: (identifier: string) =>
    request<{ sent: boolean; reason?: string }>({ url: '/auth/email/resend', method: 'POST', data: { identifier } }),
  sessions: () => request<any[]>({ url: '/auth/sessions', method: 'GET' }),
  revokeSession: (id: string) => request<void>({ url: `/auth/sessions/${id}`, method: 'DELETE' }),
  // ===== 2FA (TOTP) =====
  twoFaStatus: () => request<{ enabled: boolean }>({ url: '/auth/2fa/status', method: 'GET' }),
  twoFaSetup: () => request<{ secret: string; otpauthUrl: string }>({ url: '/auth/2fa/setup', method: 'POST' }),
  twoFaVerify: (token: string) => request<{ enabled: boolean }>({ url: '/auth/2fa/verify', method: 'POST', data: { token } }),
  twoFaDisable: (token: string) => request<{ enabled: boolean }>({ url: '/auth/2fa/disable', method: 'POST', data: { token } }),
  deleteAccount: () => request<{ deleted: boolean }>({ url: '/auth/account', method: 'DELETE', data: {} }),
};

// ===== Users API =====
export const usersApi = {
  list: (params?: Record<string, any>) => paginated<any>({ url: '/users', method: 'GET', params }),
  getById: (id: string) => request<any>({ url: `/users/${id}`, method: 'GET' }),
  create: (data: any) => request<any>({ url: '/users', method: 'POST', data }),
  update: (id: string, data: any) => request<any>({ url: `/users/${id}`, method: 'PUT', data }),
  delete: (id: string) => request<void>({ url: `/users/${id}`, method: 'DELETE' }),
  assignRole: (id: string, role: string, hubId?: string, pickupShopId?: string) => request<any>({
    url: `/users/${id}/role`,
    method: 'PATCH',
    data: {
      role,
      ...(hubId !== undefined ? { hubId } : {}),
      ...(pickupShopId !== undefined ? { pickupShopId } : {}),
    },
  }),
  assignPermission: (id: string, permission: string) => request<any>({ url: `/users/${id}/permissions`, method: 'POST', data: { permission } }),
  removePermission: (id: string, permission: string) => request<any>({ url: `/users/${id}/permissions`, method: 'DELETE', data: { permission } }),
  activity: (id: string, params?: Record<string, any>) => paginated<any>({ url: `/users/${id}/activity`, method: 'GET', params }),
  permissionsCatalog: () => request<{ rolePermissions: Record<string, string[]>; systemPermissions: string[] }>({ url: '/users/permissions/catalog', method: 'GET' }),
  stats: () => request<{
    totalUsers: number;
    activeUsers: number;
    inactiveUsers: number;
    verifiedUsers: number;
    unverifiedUsers: number;
    newLast30Days: number;
    byRole: Record<string, number>;
  }>({ url: '/users/stats', method: 'GET' }),
};

// ===== Merchant API =====
export const merchantsApi = {
  list: (params?: Record<string, any>) => paginated<any>({ url: '/merchants', method: 'GET', params }),
  lookup: (params?: Record<string, any>) => paginated<any>({ url: '/merchants/lookup', method: 'GET', params }),
  getById: (id: string) => request<any>({ url: `/merchants/${id}`, method: 'GET' }),
  getHealth: (id: string) => request<any>({ url: `/merchants/${id}/health`, method: 'GET' }),
  create: (data: any) => request<any>({ url: '/merchants', method: 'POST', data }),
  update: (id: string, data: any) => request<any>({ url: `/merchants/${id}`, method: 'PUT', data }),
  verify: (id: string) => request<any>({ url: `/merchants/${id}/verify`, method: 'PATCH' }),
  reject: (id: string, reason?: string) => request<any>({ url: `/merchants/${id}/reject`, method: 'PATCH', data: { reason } }),
  remove: (id: string) => request<void>({ url: `/merchants/${id}`, method: 'DELETE' }),
  getMeProfile: () => request<any>({ url: '/merchants/me/profile', method: 'GET' }),
  updateMyProfile: (data: any) => request<any>({ url: '/merchants/me/profile', method: 'PUT', data }),
  getPricing: (id: string) => request<any>({ url: `/merchants/${id}/pricing`, method: 'GET' }).then((v) => asArray(v, 'pricing')),
  myWallet: () => request<any>({ url: '/merchants/wallet/me', method: 'GET' }),
  getQuote: (id: string, params?: Record<string, any>) => request<any>({ url: `/merchants/${id}/pricing/quote`, method: 'GET', params }),
  setPricing: (id: string, data: any[]) => request<any>({ url: `/merchants/${id}/pricing`, method: 'PUT', data }),
  getApiKeys: (id: string) => request<any>({ url: `/merchants/${id}/api-keys`, method: 'GET' }).then((v) => asArray(v, 'apiKeys')),
  createApiKey: (id: string, data: any) => request<any>({ url: `/merchants/${id}/api-keys`, method: 'POST', data }),
  revokeApiKey: (id: string, keyId: string) => request<void>({ url: `/merchants/${id}/api-keys/${keyId}`, method: 'DELETE' }),
  getWebhooks: (id: string) => request<any>({ url: `/merchants/${id}/webhooks`, method: 'GET' }).then((v) => asArray(v, 'webhooks')),
  createWebhook: (id: string, data: any) => request<any>({ url: `/merchants/${id}/webhooks`, method: 'POST', data }),
  updateWebhook: (id: string, webhookId: string, data: any) => request<any>({ url: `/merchants/${id}/webhooks/${webhookId}`, method: 'PUT', data }),
  deleteWebhook: (id: string, webhookId: string) => request<void>({ url: `/merchants/${id}/webhooks/${webhookId}`, method: 'DELETE' }),
  uploadDocument: (id: string, formData: FormData) =>
    request<any>({ url: `/merchants/${id}/documents`, method: 'POST', data: formData, headers: { 'Content-Type': undefined } }),
  getLabelDesign: (id: string) => request<any>({ url: `/merchants/${id}/label-design`, method: 'GET' }),
  updateLabelDesign: (id: string, data: any) => request<any>({ url: `/merchants/${id}/label-design`, method: 'PUT', data }),
  getWallet: (id: string) => request<any>({ url: `/merchants/${id}/wallet`, method: 'GET' }),
  getSettlements: (id: string, params?: Record<string, any>) => paginated<any>({ url: `/merchants/${id}/settlements`, method: 'GET', params }),
  getInvoices: (id: string, params?: Record<string, any>) => paginated<any>({ url: `/merchants/${id}/invoices`, method: 'GET', params }),
  getDashboard: (id: string) => request<any>({ url: `/merchants/${id}/dashboard`, method: 'GET' }),
  getEarningsSummary: (id: string) => request<any>({ url: `/merchants/${id}/earnings/summary`, method: 'GET' }),
  getAddresses: (id: string) => request<any>({ url: `/merchants/${id}/addresses`, method: 'GET' }).then((v) => asArray(v, 'addresses')),
  createAddress: (id: string, data: any) => request<any>({ url: `/merchants/${id}/addresses`, method: 'POST', data }),
  updateAddress: (id: string, addressId: string, data: any) => request<any>({ url: `/merchants/${id}/addresses/${addressId}`, method: 'PUT', data }),
  deleteAddress: (id: string, addressId: string) => request<void>({ url: `/merchants/${id}/addresses/${addressId}`, method: 'DELETE' }),
  setDefaultAddress: (id: string, addressId: string) => request<void>({ url: `/merchants/${id}/addresses/${addressId}/default`, method: 'PATCH' }),

  // Stores (pickup / sender locations)
  getMyStores: () => request<any>({ url: '/merchants/me/stores', method: 'GET' }).then((v) => asArray(v, 'stores')),
  createStore: (data: any) => request<any>({ url: '/merchants/me/stores', method: 'POST', data }),
  updateStore: (storeId: string, data: any) => request<any>({ url: `/merchants/me/stores/${storeId}`, method: 'PUT', data }),
  deleteStore: (storeId: string) => request<void>({ url: `/merchants/me/stores/${storeId}`, method: 'DELETE' }),
  setDefaultStore: (storeId: string) => request<void>({ url: `/merchants/me/stores/${storeId}/default`, method: 'PATCH' }),

  // Recipient address book (owner + staff)
  getAddressBook: (params?: Record<string, any>) => paginated<any>({ url: '/merchants/me/address-book', method: 'GET', params }),
  createAddressBookEntry: (data: any) => request<any>({ url: '/merchants/me/address-book', method: 'POST', data }),
  updateAddressBookEntry: (addressId: string, data: any) =>
    request<any>({ url: `/merchants/me/address-book/${addressId}`, method: 'PUT', data }),
  deleteAddressBookEntry: (addressId: string) =>
    request<void>({ url: `/merchants/me/address-book/${addressId}`, method: 'DELETE' }),
  setDefaultAddressBookEntry: (addressId: string) =>
    request<void>({ url: `/merchants/me/address-book/${addressId}/default`, method: 'PATCH' }),
  markAddressBookEntryUsed: (addressId: string) =>
    request<any>({ url: `/merchants/me/address-book/${addressId}/used`, method: 'POST' }),

  // End-of-day handover manifest
  getEndOfDayManifest: (params?: { date?: string; storeId?: string; status?: string }) =>
    request<any>({ url: '/merchants/me/manifests/eod', method: 'GET', params }),
  downloadEndOfDayManifestCsv: (params?: { date?: string; storeId?: string; status?: string }) =>
    downloadFile(
      { url: '/merchants/me/manifests/eod.csv', method: 'GET', params },
      `eod-manifest-${new Date().toISOString().slice(0, 10)}.csv`,
    ),

  getWebhookDeliveries: (id: string, webhookId: string, params?: Record<string, any>) => paginated<any>({ url: `/merchants/${id}/webhooks/${webhookId}/deliveries`, method: 'GET', params }),
  replayWebhookDelivery: (id: string, webhookId: string, deliveryId: string) =>
    request<any>({ url: `/merchants/${id}/webhooks/${webhookId}/deliveries/${deliveryId}/replay`, method: 'POST' }),

  // Staff sub-accounts (merchant self-service)
  getMyStaff: (params?: Record<string, any>) => paginated<any>({ url: '/merchants/me/staff', method: 'GET', params }),
  createStaff: (data: any) => request<any>({ url: '/merchants/me/staff', method: 'POST', data }),
  updateStaff: (staffId: string, data: any) => request<any>({ url: `/merchants/me/staff/${staffId}`, method: 'PUT', data }),
  removeStaff: (staffId: string) => request<void>({ url: `/merchants/me/staff/${staffId}`, method: 'DELETE' }),
};

// ===== Merchant contracts, credit control and CRM =====
export const contractsApi = {
  stats: () => request<any>({ url: '/contracts/stats', method: 'GET' }),
  list: (params?: Record<string, any>) => paginated<any>({ url: '/contracts', method: 'GET', params }),
  getById: (id: string) => request<any>({ url: `/contracts/${id}`, method: 'GET' }),
  create: (data: any) => request<any>({ url: '/contracts', method: 'POST', data }),
  update: (id: string, data: any) => request<any>({ url: `/contracts/${id}`, method: 'PUT', data }),
  changeStatus: (id: string, data: { status: string; reason?: string }) =>
    request<any>({ url: `/contracts/${id}/status`, method: 'PATCH', data }),
  renew: (id: string, data: any) => request<any>({ url: `/contracts/${id}/renew`, method: 'POST', data }),

  myContracts: (params?: Record<string, any>) => paginated<any>({ url: '/contracts/me/contracts', method: 'GET', params }),
  myCredit: () => request<any>({ url: '/contracts/me/credit', method: 'GET' }),
  credit: (merchantId: string) => request<any>({ url: `/contracts/merchants/${merchantId}/credit`, method: 'GET' }),
  setCreditHold: (merchantId: string, data: { hold: boolean; reason?: string }) =>
    request<any>({ url: `/contracts/merchants/${merchantId}/credit-hold`, method: 'PUT', data }),

  listRateCards: (params?: Record<string, any>) => paginated<any>({ url: '/contracts/rate-cards', method: 'GET', params }),
  getRateCard: (id: string) => request<any>({ url: `/contracts/rate-cards/${id}`, method: 'GET' }),
  createRateCard: (data: any) => request<any>({ url: '/contracts/rate-cards', method: 'POST', data }),
  updateRateCard: (id: string, data: any) => request<any>({ url: `/contracts/rate-cards/${id}`, method: 'PUT', data }),
  archiveRateCard: (id: string) => request<any>({ url: `/contracts/rate-cards/${id}/archive`, method: 'POST' }),
  duplicateRateCard: (id: string) => request<any>({ url: `/contracts/rate-cards/${id}/duplicate`, method: 'POST' }),

  listCrm: (merchantId: string, params?: Record<string, any>) =>
    paginated<any>({ url: `/contracts/merchants/${merchantId}/crm`, method: 'GET', params }),
  createCrm: (merchantId: string, data: any) =>
    request<any>({ url: `/contracts/merchants/${merchantId}/crm`, method: 'POST', data }),
  updateCrm: (id: string, data: any) => request<any>({ url: `/contracts/crm/${id}`, method: 'PATCH', data }),
  deleteCrm: (id: string) => request<void>({ url: `/contracts/crm/${id}`, method: 'DELETE' }),
};

// ===== Maps API =====
export const mapsApi = {
  reverse: (lat: number, lng: number) => request<any>({ url: '/maps/reverse', method: 'GET', params: { lat, lng } }),
  geocode: (query: string, limit = 5) => request<any>({ url: '/maps/geocode', method: 'GET', params: { q: query, limit } }),
  config: () => request<any>({ url: '/maps/config', method: 'GET' }),
};

// ===== Parcel API =====
export const parcelsApi = {
  create: (data: any) => request<any>({ url: '/parcels', method: 'POST', data }),
  bulkCreate: (data: any[]) => request<any[]>({ url: '/parcels/bulk', method: 'POST', data }),
  /** Upload a .csv/.xlsx of parcel rows (multipart, field "file", max 500 rows / 5MB). */
  bulkCreateFile: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return request<any>({ url: '/parcels/bulk-file', method: 'POST', data: formData, headers: { 'Content-Type': undefined } });
  },
  /** Download the server-generated .xlsx bulk-import template. */
  bulkTemplate: async (): Promise<Blob> => {
    const response = await api.get('/parcels/bulk-template', { responseType: 'blob' });
    return response.data as Blob;
  },
  list: (params?: Record<string, any>) => paginated<any>({ url: '/parcels', method: 'GET', params }),
  getById: (id: string) => request<any>({ url: `/parcels/${id}`, method: 'GET' }),
  getDeliveryOptions: (id: string) => request<any>({ url: `/parcels/${id}/delivery-options`, method: 'GET' }),
  updateDeliveryOptions: (id: string, data: any) => request<any>({ url: `/parcels/${id}/delivery-options`, method: 'PUT', data }),
  update: (id: string, data: any) => request<any>({ url: `/parcels/${id}`, method: 'PUT', data }),
  updateStatus: (id: string, data: any) => request<any>({ url: `/parcels/${id}/status`, method: 'PUT', data }),
  updatePriority: (id: string, data: any) => request<any>({ url: `/parcels/${id}/priority`, method: 'PUT', data }),
  cancel: (id: string) => request<any>({ url: `/parcels/${id}/cancel`, method: 'POST' }),
  return: (id: string, data: any) => request<any>({ url: `/parcels/${id}/return`, method: 'POST', data }),
  generateLabel: (id: string) => request<any>({ url: `/parcels/${id}/label`, method: 'POST' }),
  bulkLabels: (ids: string[]) => request<any>({ url: '/parcels/labels/bulk', method: 'POST', data: { parcelIds: ids } }),
  getPod: (id: string) => request<any>({ url: `/parcels/${id}/pod`, method: 'GET' }),
  getParcelTimeline: (id: string) => request<any[]>({ url: `/parcels/${id}/timeline`, method: 'GET' }),
  getScans: (id: string) => request<any[]>({ url: `/parcels/${id}/scans`, method: 'GET' }),
  getScanCaptures: (id: string) => request<any[]>({ url: `/parcels/${id}/scan-captures`, method: 'GET' }),
  getActivity: (id: string) => request<any[]>({ url: `/parcels/${id}/activity`, method: 'GET' }),
  merge: (data: any) => request<any>({ url: '/parcels/merge', method: 'POST', data }),
  split: (id: string, data: any) => request<any[]>({ url: `/parcels/${id}/split`, method: 'POST', data }),
  receiverHistory: (phone: string, name?: string, limit = 10) =>
    request<any>({ url: '/parcels/receiver-history', method: 'GET', params: { phone, name: name || undefined, limit } }),
  myDeliveries: (params?: Record<string, any>) => paginated<any>({ url: '/parcels/my-deliveries', method: 'GET', params }),
  track: (trackingNumber: string) => request<any>({ url: `/parcels/tracking/${trackingNumber}`, method: 'GET' }),
  getTimeline: (trackingNumber: string) => request<any>({ url: `/parcels/tracking/${trackingNumber}/timeline`, method: 'GET' }),
  getReview: (trackingNumber: string) => request<any>({ url: `/parcels/tracking/${trackingNumber}/review`, method: 'GET' }),
  submitReview: (trackingNumber: string, data: any) => request<any>({ url: `/parcels/tracking/${trackingNumber}/review`, method: 'POST', data }),
  deliveryStats: (params?: Record<string, any>) => request<any>({ url: '/parcels/stats/delivery', method: 'GET', params }),
};

// ===== Rider API =====
export const ridersApi = {
  list: (params?: Record<string, any>) => paginated<any>({ url: '/riders', method: 'GET', params }),
  getById: (id: string) => request<any>({ url: `/riders/${id}`, method: 'GET' }),
  create: (data: any) => request<any>({ url: '/riders', method: 'POST', data }),
  update: (id: string, data: any) => request<any>({ url: `/riders/${id}`, method: 'PUT', data }),
  verify: (id: string) => request<any>({ url: `/riders/${id}/verify`, method: 'PATCH' }),
  reject: (id: string, reason?: string) => request<any>({ url: `/riders/${id}/reject`, method: 'PATCH', data: { reason } }),
  remove: (id: string) => request<void>({ url: `/riders/${id}`, method: 'DELETE' }),
  getPerformance: (id: string) => request<any>({ url: `/riders/${id}/performance`, method: 'GET' }),
  getEarnings: (id: string, params?: Record<string, any>) => paginated<any>({ url: `/riders/${id}/earnings`, method: 'GET', params }),
  updateLocation: (id: string, data: any) => request<any>({ url: `/riders/${id}/location`, method: 'PUT', data }),
  getAttendance: (id: string, params?: Record<string, any>) => paginated<any>({ url: `/riders/${id}/attendance`, method: 'GET', params }),
  getCashLedger: (id: string) => request<any>({ url: `/riders/${id}/cash-ledger`, method: 'GET' }),
  heatmap: (params?: Record<string, any>) => request<any[]>({ url: '/riders/heatmap', method: 'GET', params }),

  me: () => request<any>({ url: '/riders/me', method: 'GET' }),
  updateMe: (data: any) => request<any>({ url: '/riders/me', method: 'PATCH', data }),
  uploadDocument: (formData: FormData) =>
    request<any>({ url: '/riders/me/documents', method: 'POST', data: formData, headers: { 'Content-Type': undefined } }),
  uploadPhoto: (formData: FormData) =>
    request<any>({ url: '/riders/me/photo', method: 'POST', data: formData, headers: { 'Content-Type': undefined } }),
  updateSettings: (settings: Record<string, any>) => request<any>({ url: '/riders/me/settings', method: 'PUT', data: { settings } }),
  updateStatus: (status: string) => request<any>({ url: '/riders/me/status', method: 'PATCH', data: { status } }),
  updateMyLocation: (data: any) => request<any>({ url: '/riders/me/location', method: 'PUT', data }),
  getWallet: () => request<any>({ url: '/riders/me/wallet', method: 'GET' }),
  withdraw: (data: any) => request<any>({ url: '/riders/me/withdraw', method: 'POST', data }),
  getWithdrawals: (params?: Record<string, any>) => paginated<any>({ url: '/riders/me/withdrawals', method: 'GET', params }),
  listAllWithdrawals: (params?: Record<string, any>) => paginated<any>({ url: '/riders/withdrawals', method: 'GET', params }),
  getWithdrawalById: (id: string) => request<any>({ url: `/riders/withdrawals/${id}`, method: 'GET' }),
  approveWithdrawal: (id: string) => request<any>({ url: `/riders/withdrawals/${id}/approve`, method: 'POST' }),
  rejectWithdrawal: (id: string, note: string) => request<any>({ url: `/riders/withdrawals/${id}/reject`, method: 'POST', data: { note } }),
  processWithdrawal: (id: string) => request<any>({ url: `/riders/withdrawals/${id}/process`, method: 'POST' }),

  // Attendance (rider self-service)
  getMyAttendance: (params?: Record<string, any>) => paginated<any>({ url: '/riders/me/attendance', method: 'GET', params }),
  getMyAttendanceSummary: () => request<any>({ url: '/riders/me/attendance/summary', method: 'GET' }),
  checkIn: (data?: { latitude?: number; longitude?: number; date?: string; location?: string; notes?: string }) =>
    request<any>({
      url: '/riders/me/attendance/check-in',
      method: 'POST',
      data: {
        date: data?.date,
        notes: data?.notes,
        location:
          data?.location ??
          (data?.latitude != null && data?.longitude != null
            ? `${data.latitude.toFixed(5)},${data.longitude.toFixed(5)}`
            : undefined),
      },
    }),
  checkOut: (data?: { latitude?: number; longitude?: number; date?: string; location?: string; notes?: string }) =>
    request<any>({
      url: '/riders/me/attendance/check-out',
      method: 'POST',
      data: {
        date: data?.date,
        notes: data?.notes,
        location:
          data?.location ??
          (data?.latitude != null && data?.longitude != null
            ? `${data.latitude.toFixed(5)},${data.longitude.toFixed(5)}`
            : undefined),
      },
    }),
};

// ===== Staff attendance API =====
export const attendanceApi = {
  getMine: (params?: Record<string, any>) => paginated<any>({ url: '/attendance/me', method: 'GET', params }),
  getMySummary: (params?: Record<string, any>) => request<any>({ url: '/attendance/me/summary', method: 'GET', params }),
  checkIn: (data?: { latitude?: number; longitude?: number; date?: string; location?: string; notes?: string }) =>
    request<any>({
      url: '/attendance/me/check-in',
      method: 'POST',
      data: {
        date: data?.date,
        notes: data?.notes,
        location:
          data?.location ??
          (data?.latitude != null && data?.longitude != null
            ? `${data.latitude.toFixed(5)},${data.longitude.toFixed(5)}`
            : undefined),
      },
    }),
  checkOut: (data?: { latitude?: number; longitude?: number; date?: string; location?: string; notes?: string }) =>
    request<any>({
      url: '/attendance/me/check-out',
      method: 'POST',
      data: {
        date: data?.date,
        notes: data?.notes,
        location:
          data?.location ??
          (data?.latitude != null && data?.longitude != null
            ? `${data.latitude.toFixed(5)},${data.longitude.toFixed(5)}`
            : undefined),
      },
    }),
  getOverview: (params?: Record<string, any>) =>
    paginated<any>({ url: '/attendance/overview', method: 'GET', params }),
  getUserAttendance: (userId: string, params?: Record<string, any>) =>
    paginated<any>({ url: `/attendance/users/${userId}`, method: 'GET', params }),
  getUserSummary: (userId: string, params?: Record<string, any>) =>
    request<any>({ url: `/attendance/users/${userId}/summary`, method: 'GET', params }),
};

// ===== Pickup API =====
export const pickupsApi = {
  create: (data: any) => request<any>({ url: '/pickups', method: 'POST', data }),
  list: (params?: Record<string, any>) => paginated<any>({ url: '/pickups', method: 'GET', params }),
  getById: (id: string) => request<any>({ url: `/pickups/${id}`, method: 'GET' }),
  my: (params?: Record<string, any>) => paginated<any>({ url: '/pickups/my', method: 'GET', params }),
  assign: (id: string, data: any) => request<any>({ url: `/pickups/${id}/assign`, method: 'POST', data }),
  accept: (id: string) => request<any>({ url: `/pickups/${id}/accept`, method: 'POST' }),
  reject: (id: string, reason: string) => request<any>({ url: `/pickups/${id}/reject`, method: 'POST', data: { reason } }),
  scan: (id: string, data: any) => request<any>({ url: `/pickups/${id}/scan`, method: 'POST', data }),
  complete: (id: string, data: any) => request<any>({ url: `/pickups/${id}/complete`, method: 'POST', data }),
  cancel: (id: string) => request<void>({ url: `/pickups/${id}/cancel`, method: 'POST' }),
  schedules: (params?: Record<string, any>) => paginated<any>({ url: '/pickups/schedules', method: 'GET', params }),
  getSchedule: (id: string) => request<any>({ url: `/pickups/schedules/${id}`, method: 'GET' }),
  createSchedule: (data: any) => request<any>({ url: '/pickups/schedules', method: 'POST', data }),
  updateSchedule: (id: string, data: any) => request<any>({ url: `/pickups/schedules/${id}`, method: 'PUT', data }),
  setScheduleStatus: (id: string, status: string) =>
    request<any>({ url: `/pickups/schedules/${id}/status`, method: 'PATCH', data: { status } }),
};

// ===== Delivery API =====
export const deliveriesApi = {
  scan: (data: any) => request<any>({ url: '/deliveries/scan', method: 'POST', data }),
  assign: (data: any) => request<any>({ url: '/deliveries/assign', method: 'POST', data }),
  reassign: (data: any) => request<any>({ url: '/deliveries/reassign', method: 'POST', data }),
  autoAssign: (data: any) => request<any>({ url: '/deliveries/auto-assign', method: 'POST', data }),
  statsByHub: (params?: Record<string, any>) => request<any>({ url: '/deliveries/stats', method: 'GET', params }),
  start: (id: string) => request<any>({ url: `/deliveries/${id}/start`, method: 'POST', data: {} }),
  confirm: (id: string, data: any) => request<any>({ url: `/deliveries/${id}/confirm`, method: 'POST', data }),
  fail: (id: string, data: any) => request<any>({ url: `/deliveries/${id}/fail`, method: 'POST', data }),
  verifyOtp: (id: string, data: any) => request<any>({ url: `/deliveries/${id}/verify-otp`, method: 'POST', data }),
  regenerateOtp: (id: string) => request<any>({ url: `/deliveries/${id}/otp/regenerate`, method: 'POST', data: {} }),
  redeliver: (id: string, data: any) => request<any>({ url: `/deliveries/${id}/redeliver`, method: 'POST', data }),
  myDeliveries: (params?: Record<string, any>) => paginated<any>({ url: '/deliveries/my-deliveries', method: 'GET', params }),
  availableDeliveries: (params?: Record<string, any>) => paginated<any>({ url: '/deliveries/available', method: 'GET', params }),
  availableDelivery: (parcelId: string) => request<any>({ url: `/deliveries/available/${parcelId}`, method: 'GET' }),
  listByHub: (params?: Record<string, any>) => paginated<any>({ url: '/deliveries', method: 'GET', params }),
  getById: (id: string) => request<any>({ url: `/deliveries/${id}`, method: 'GET' }),
};

// ===== Return API =====
export const returnsApi = {
  create: (data: any) => request<any>({ url: '/returns', method: 'POST', data }),
  list: (params?: Record<string, any>) => paginated<any>({ url: '/returns', method: 'GET', params }),
  getById: (id: string) => request<any>({ url: `/returns/${id}`, method: 'GET' }),
  approve: (id: string) => request<any>({ url: `/returns/${id}/approve`, method: 'POST', data: {} }),
  assign: (id: string, data: any) => request<any>({ url: `/returns/${id}/assign`, method: 'POST', data }),
  scan: (id: string, data: any) => request<any>({ url: `/returns/${id}/scan`, method: 'POST', data }),
  cancel: (id: string, data: any) => request<any>({ url: `/returns/${id}/cancel`, method: 'POST', data }),
  reject: (id: string) => request<any>({ url: `/returns/${id}/reject`, method: 'POST', data: {} }),
  process: (id: string, data: any) => request<any>({ url: `/returns/${id}/process`, method: 'POST', data }),
};

// ===== Parcel claims =====
export const claimsApi = {
  create: (data: any) => request<any>({ url: '/claims', method: 'POST', data }),
  list: (params?: Record<string, any>) => paginated<any>({ url: '/claims', method: 'GET', params }),
  stats: () => request<any>({ url: '/claims/stats', method: 'GET' }),
  getById: (id: string) => request<any>({ url: `/claims/${id}`, method: 'GET' }),
  review: (id: string, data?: any) => request<any>({ url: `/claims/${id}/review`, method: 'POST', data: data ?? {} }),
  decide: (id: string, data: { status: 'APPROVED' | 'REJECTED'; approvedAmount?: number; resolutionNote?: string }) =>
    request<any>({ url: `/claims/${id}/decide`, method: 'POST', data }),
  settle: (id: string, data?: any) => request<any>({ url: `/claims/${id}/settle`, method: 'POST', data: data ?? {} }),
  cancel: (id: string) => request<any>({ url: `/claims/${id}/cancel`, method: 'POST', data: {} }),
};

// ===== Fleet / vehicles =====
export const vehiclesApi = {
  create: (data: any) => request<any>({ url: '/vehicles', method: 'POST', data }),
  list: (params?: Record<string, any>) => paginated<any>({ url: '/vehicles', method: 'GET', params }),
  stats: () => request<any>({ url: '/vehicles/stats', method: 'GET' }),
  getById: (id: string) => request<any>({ url: `/vehicles/${id}`, method: 'GET' }),
  update: (id: string, data: any) => request<any>({ url: `/vehicles/${id}`, method: 'PUT', data }),
  remove: (id: string) => request<any>({ url: `/vehicles/${id}`, method: 'DELETE' }),
  assign: (id: string, data: any) => request<any>({ url: `/vehicles/${id}/assign`, method: 'POST', data }),
  unassign: (id: string, data?: any) => request<any>({ url: `/vehicles/${id}/unassign`, method: 'POST', data: data ?? {} }),
  addMaintenance: (id: string, data: any) =>
    request<any>({ url: `/vehicles/${id}/maintenance`, method: 'POST', data }),
  maintenanceHistory: (id: string, params?: Record<string, any>) =>
    paginated<any>({ url: `/vehicles/${id}/maintenance`, method: 'GET', params }),
  myVehicle: () => request<any>({ url: '/vehicles/my', method: 'GET' }),
};

// ===== Locker API =====
export const lockersApi = {
  create: (data: any) => request<any>({ url: '/lockers', method: 'POST', data }),
  list: (params?: Record<string, any>) => paginated<any>({ url: '/lockers', method: 'GET', params }),
  getById: (id: string) => request<any>({ url: `/lockers/${id}`, method: 'GET' }),
  update: (id: string, data: any) => request<any>({ url: `/lockers/${id}`, method: 'PUT', data }),
  remove: (id: string) => request<void>({ url: `/lockers/${id}`, method: 'DELETE' }),
  occupancyStats: () => request<any>({ url: '/lockers/stats/occupancy', method: 'GET' }),
  assignCompartment: (id: string, data: any) => request<any>({ url: `/lockers/${id}/assign`, method: 'POST', data }),
  unlockCompartment: (id: string, compartmentId: string, data: any) =>
    request<any>({ url: `/lockers/${id}/compartments/${compartmentId}/unlock`, method: 'POST', data }),
  updateCompartments: (id: string, compartments: Array<{ id: string; size?: string; isActive?: boolean }>) =>
    request<any>({ url: `/lockers/${id}/compartments`, method: 'PUT', data: { compartments } }),
  updateStatus: (id: string, status: string) => request<any>({ url: `/lockers/${id}/status`, method: 'PATCH', data: { status } }),
  pairingCode: (id: string) => request<any>({ url: `/lockers/${id}/pairing-code`, method: 'POST', data: {} }),
  revokeKiosk: (id: string) => request<any>({ url: `/lockers/${id}/kiosk`, method: 'DELETE' }),
};

// ===== Parcel-level locker bookings =====
export const lockerBookingsApi = {
  available: (params?: Record<string, any>) =>
    request<any[]>({ url: '/locker-bookings/available', method: 'GET', params }),
  list: (params?: Record<string, any>) =>
    paginated<any>({ url: '/locker-bookings', method: 'GET', params }),
  adminList: (params?: Record<string, any>) =>
    paginated<any>({ url: '/locker-bookings/admin/all', method: 'GET', params }),
  getById: (id: string) => request<any>({ url: `/locker-bookings/${id}`, method: 'GET' }),
  cancel: (id: string, reason?: string) =>
    request<{ id: string; status: string }>({
      url: `/locker-bookings/${id}/cancel`,
      method: 'POST',
      data: { ...(reason ? { reason } : {}) },
    }),
  releaseExpired: () =>
    request<{ expired: number; overdueCreated?: number }>({ url: '/locker-bookings/admin/expire', method: 'POST', data: {} }),
  riderParcelBookings: (parcelId: string) =>
    request<{ bookings: any[]; parcel?: any; riderId?: string }>({
      url: `/locker-bookings/rider/parcel/${parcelId}`,
      method: 'GET',
    }),
  riderAuthorization: (bookingId: string) =>
    request<{ code: string; expiresAt: string; action: string; booking: any }>({
      url: `/locker-bookings/rider/${bookingId}/authorization`,
      method: 'POST',
      data: {},
    }),
};

// ===== Smart Locker Display (kiosk) API =====
// The display authenticates with x-locker-key, not a staff JWT.
const kioskHeaders = (deviceKey: string) => ({ 'x-locker-key': deviceKey });

export const lockerKioskApi = {
  pair: (data: { code: string; pairingCode: string }) =>
    request<{ lockerId: string; lockerCode: string; lockerName: string; deviceKey: string }>({
      url: '/locker-kiosk/pair',
      method: 'POST',
      data,
    }),
  me: (deviceKey: string) =>
    request<any>({ url: '/locker-kiosk/me', method: 'GET', headers: kioskHeaders(deviceKey) }),
  heartbeat: (deviceKey: string) =>
    request<{ ok: boolean; status: string; serverTime: string }>({
      url: '/locker-kiosk/heartbeat',
      method: 'POST',
      headers: kioskHeaders(deviceKey),
      data: {},
    }),
  unlock: (deviceKey: string, data: { otp?: string; qr?: string }) =>
    request<{ unlocked: boolean; compartment: string; trackingNumber?: string; parcelId?: string }>({
      url: '/locker-kiosk/unlock',
      method: 'POST',
      headers: kioskHeaders(deviceKey),
      data,
    }),
  assign: (deviceKey: string, data: { staffPin: string; trackingNumber: string; size?: string }) =>
    request<any>({
      url: '/locker-kiosk/assign',
      method: 'POST',
      headers: kioskHeaders(deviceKey),
      data,
    }),
  dropOff: (deviceKey: string, data: { trackingNumber: string; dropCode: string }) =>
    request<{ action: string; compartment: string; trackingNumber: string }>({
      url: '/locker-kiosk/drop-off',
      method: 'POST',
      headers: kioskHeaders(deviceKey),
      data,
    }),
  courierAccess: (deviceKey: string, data: { code: string }) =>
    request<{ action: string; compartment: string; trackingNumber: string; pickupSent?: boolean }>({
      url: '/locker-kiosk/courier-access',
      method: 'POST',
      headers: kioskHeaders(deviceKey),
      data,
    }),
  accessLogs: (deviceKey: string, data: { staffPin: string; limit?: number }) =>
    request<{ logs: any[] }>({
      url: '/locker-kiosk/access-logs',
      method: 'POST',
      headers: kioskHeaders(deviceKey),
      data,
    }),
  maintenance: (deviceKey: string, data: { staffPin: string; status: 'AVAILABLE' | 'MAINTENANCE' }) =>
    request<{ status: string }>({
      url: '/locker-kiosk/maintenance',
      method: 'POST',
      headers: kioskHeaders(deviceKey),
      data,
    }),
  unpair: (deviceKey: string, data: { staffPin: string }) =>
    request<{ paired: boolean }>({
      url: '/locker-kiosk/unpair',
      method: 'POST',
      headers: kioskHeaders(deviceKey),
      data,
    }),
};

// ===== Payment API (manual: the payer submits proof, staff approve or reject) =====
export const paymentsApi = {
  initiate: (data: { amount: number; method: string; merchantId?: string; purpose?: string; reference?: string }) =>
    request<InitiatePaymentResponse>({ url: '/payments', method: 'POST', data }),
  list: (params?: Record<string, any>) => paginated<any>({ url: '/payments', method: 'GET', params }),
  getById: (id: string) => request<any>({ url: `/payments/${id}`, method: 'GET' }),
  submitProof: (id: string, data: PaymentProofInput) =>
    request<{ payment: PaymentView }>({ url: `/payments/${id}/proof`, method: 'POST', data }),
  approve: (id: string, data: { gatewayTransactionId?: string; note?: string; gatewayFee?: number }) => request<any>({ url: `/payments/${id}/approve`, method: 'POST', data }),
  reject: (id: string, data: { reason: string }) => request<any>({ url: `/payments/${id}/reject`, method: 'POST', data }),
};

// Public locker-fee page: the payment id in the payment link is the token.
export const lockerPaymentsApi = {
  get: (id: string) => request<any>({ url: `/locker-payments/${id}`, method: 'GET' }),
  submitProof: (id: string, data: PaymentProofInput) =>
    request<{ payment: PaymentView }>({ url: `/locker-payments/${id}/proof`, method: 'POST', data }),
};

// ===== SMS API (device tokens + admin logs) =====
export const smsApi = {
  // ADMIN + SUPER_ADMIN
  listLogs: (params?: Record<string, any>) => paginated<any>({ url: '/sms/logs', method: 'GET', params }),
  send: (body: { phone?: string; userId?: string; message: string; template?: 'otp' | 'booking_update' | 'cod_settlement'; vars?: Record<string, string> }) =>
    request<any>({ url: '/sms/send', method: 'POST', data: body }),
  sendTest: (body: { phone: string; message: string }) => request<any>({ url: '/sms/test', method: 'POST', data: body }),
  stats: () => request<any>({ url: '/sms/stats', method: 'GET' }),
  listTemplates: () => request<any>({ url: '/sms/templates', method: 'GET' }),
  // Any authenticated user (device tokens pushed from panels)
  registerDevice: (body: { token: string; platform?: 'ANDROID' | 'IOS' | 'WEB' }) => request<any>({ url: '/sms/devices', method: 'POST', data: body }),
  listMyDevices: () => request<any>({ url: '/sms/devices/me', method: 'GET' }),
  removeDevice: (token: string) => request<any>({ url: `/sms/devices/${encodeURIComponent(token)}`, method: 'DELETE' }),
};

// ===== Integrations API (Shopify/WooCommerce import + courier partner adapters) =====
export const integrationsApi = {
  list: () => request<any>({ url: '/integrations', method: 'GET' }),
  connectShopify: (body: { storeUrl: string; accessToken: string; webhookSecret?: string }) =>
    request<any>({ url: '/integrations/shopify/connect', method: 'POST', data: body }),
  connectWoo: (body: { storeUrl: string; consumerKey: string; consumerSecret: string; webhookSecret?: string }) =>
    request<any>({ url: '/integrations/woocommerce/connect', method: 'POST', data: body }),
  getById: (id: string) => request<any>({ url: `/integrations/${id}`, method: 'GET' }),
  remove: (id: string) => request<void>({ url: `/integrations/${id}`, method: 'DELETE' }),
  sync: (id: string) => request<any>({ url: `/integrations/${id}/sync`, method: 'POST' }),
  adminList: (params?: { page?: number; limit?: number; provider?: string; merchantId?: string; status?: string }) =>
    paginated<any>({ url: '/integrations/admin', method: 'GET', params }),
  syncLogs: (id: string, params?: { page?: number; limit?: number; status?: string }) =>
    paginated<any>({ url: `/integrations/${id}/sync-logs`, method: 'GET', params }),
  bookCourier: (provider: 'PATHAO' | 'STEADFAST' | 'REDX', parcelId: string) =>
    request<any>({ url: `/integrations/couriers/${provider}/book`, method: 'POST', data: { parcelId } }),
  courierStatus: (provider: 'PATHAO' | 'STEADFAST' | 'REDX', parcelId: string) =>
    request<any>({ url: `/integrations/couriers/${provider}/status`, method: 'POST', data: { parcelId } }),
  courierLinks: (parcelId: string, params?: { provider?: string; page?: number; limit?: number }) =>
    paginated<any>({ url: '/integrations/couriers/links', method: 'GET', params: { parcelId, ...params } }),
  courierProviders: () => request<any>({ url: '/integrations/couriers/providers', method: 'GET' }),
};

// ===== System API (integration modes and the sandbox outbox) =====
export const systemApi = {
  integrations: () => request<{ integrations: IntegrationStatus[] }>({ url: '/system/integrations', method: 'GET' }),
  sandboxOutbox: (params?: { channel?: SandboxChannel; page?: number; limit?: number }) =>
    paginated<SandboxMessage>({ url: '/system/sandbox-outbox', method: 'GET', params }),
  clearSandboxOutbox: () => request<{ deleted?: number }>({ url: '/system/sandbox-outbox', method: 'DELETE' }),
};

// ===== Hub API =====
export const hubsApi = {
  create: (data: any) => request<any>({ url: '/hubs', method: 'POST', data }),
  list: (params?: Record<string, any>) => paginated<any>({ url: '/hubs', method: 'GET', params }),
  getById: (id: string) => request<any>({ url: `/hubs/${id}`, method: 'GET' }),
  update: (id: string, data: any) => request<any>({ url: `/hubs/${id}`, method: 'PUT', data }),
  remove: (id: string) => request<void>({ url: `/hubs/${id}`, method: 'DELETE' }),
  scanInbound: (id: string, data: any) => request<any>({ url: `/hubs/${id}/scan/inbound`, method: 'POST', data }),
  scanOutbound: (id: string, data: any) => request<any>({ url: `/hubs/${id}/scan/outbound`, method: 'POST', data }),
  scanCaptures: (id: string, parcelIds: string[]) => request<any[]>({ url: `/hubs/${id}/scan-captures`, method: 'GET', params: { parcelIds: parcelIds.join(',') } }),
  createScanCapture: (id: string, data: any) => request<any>({ url: `/hubs/${id}/scan-captures`, method: 'POST', data }),
  getInventory: (id: string) => request<any>({ url: `/hubs/${id}/inventory`, method: 'GET' }),
  createManifest: (id: string, data: any) => request<any>({ url: `/hubs/${id}/manifests`, method: 'POST', data }),
  getManifest: (manifestId: string) => request<any>({ url: `/hubs/manifests/${manifestId}`, method: 'GET' }),
  dispatchManifest: (manifestId: string, data: any) => request<any>({ url: `/hubs/manifests/${manifestId}/dispatch`, method: 'POST', data }),
  receiveManifest: (manifestId: string, data: any) => request<any>({ url: `/hubs/manifests/${manifestId}/receive`, method: 'POST', data }),
  verifyManifest: (manifestId: string) => request<any>({ url: `/hubs/manifests/${manifestId}/verify`, method: 'POST' }),
  getStats: (id: string) => request<any>({ url: `/hubs/${id}/stats`, method: 'GET' }),
  getScans: (id: string, params?: Record<string, any>) => paginated<any>({ url: `/hubs/${id}/scans`, method: 'GET', params }),
  sortParcels: (id: string, data: any) => request<any>({ url: `/hubs/${id}/parcels/sort`, method: 'POST', data }),
  getCodSummary: (id: string) => request<any>({ url: `/hubs/${id}/cod-summary`, method: 'GET' }),
  listManifests: (params?: Record<string, any>) => paginated<any>({ url: '/hubs/manifests', method: 'GET', params }),
  /** Destination hubs for Create Manifest (active hubs excluding the caller hub). */
  listTransferDestinations: (params?: { excludeHubId?: string }) =>
    request<any>({ url: '/hubs/transfer-destinations', method: 'GET', params })
      .then((r: any) => (Array.isArray(r) ? r : (r?.hubs ?? []))),
};

// ===== Finance API =====
function normalizeSettlement<T extends Record<string, any>>(settlement: T): T & Record<string, any> {
  if (!settlement) return settlement;
  const netAmount = settlement.netAmount ?? settlement.amount ?? settlement.netPayable ?? settlement.total ?? 0;
  const totalParcels = settlement.totalParcels ?? settlement.parcelCount ?? settlement.parcels?.length ?? 0;
  const totalCodAmount = settlement.totalCodAmount ?? settlement.codAmount ?? 0;
  return {
    ...settlement,
    netAmount: Number(netAmount || 0),
    totalParcels: Number(totalParcels || 0),
    totalCodAmount: Number(totalCodAmount || 0),
    merchant: settlement.merchant
      ?? (settlement.merchantName ? { id: settlement.merchantId, companyName: settlement.merchantName } : null),
  };
}

function normalizeInvoice<T extends Record<string, any>>(invoice: T): T & Record<string, any> {
  if (!invoice) return invoice;
  const totalAmount = invoice.totalAmount ?? invoice.total ?? invoice.subtotal ?? 0;
  return {
    ...invoice,
    totalAmount: Number(totalAmount || 0),
    total: Number(invoice.total ?? totalAmount ?? 0),
    merchant: invoice.merchant
      ?? (invoice.merchantName ? { id: invoice.merchantId, companyName: invoice.merchantName } : null),
  };
}

export const financeApi = {
  createSettlement: (data: any) => request<any>({ url: '/finance/settlements', method: 'POST', data }),
  listSettlements: async (params?: Record<string, any>) => {
    const result = await paginated<any>({ url: '/finance/settlements', method: 'GET', params });
    return { ...result, data: (result.data ?? []).map(normalizeSettlement) };
  },
  getSettlementById: async (id: string) => {
    const result = await request<any>({ url: `/finance/settlements/${id}`, method: 'GET' });
    return normalizeSettlement(result?.settlement ?? result);
  },
  approveSettlement: (id: string) => request<any>({ url: `/finance/settlements/${id}/approve`, method: 'POST' }),
  processSettlement: (id: string, data: any) => request<any>({ url: `/finance/settlements/${id}/process`, method: 'POST', data }),
  getWalletTransactions: (merchantId: string, params?: Record<string, any>) => paginated<any>({ url: `/finance/wallets/${merchantId}/transactions`, method: 'GET', params }),
  listWalletTransactions: (params?: Record<string, any>) => paginated<any>({ url: '/finance/wallets/transactions', method: 'GET', params }),
  listMerchantWallets: (params?: Record<string, any>) => paginated<any>({ url: '/finance/wallets', method: 'GET', params }),
  getMerchantWallet: (merchantId: string) => request<any>({ url: `/finance/wallets/summary/${merchantId}`, method: 'GET' }),
  topUpMerchantWallet: (merchantId: string, data: { amount: number; method?: string; reference?: string; note?: string }) =>
    request<any>({ url: `/finance/wallets/${merchantId}/top-up`, method: 'POST', data }),
  adjustMerchantWallet: (merchantId: string, data: { amount: number; type: 'ADMIN_ADJUST' | 'ADMIN_DEDUCT'; reason: string }) =>
    request<any>({ url: `/finance/wallets/${merchantId}/adjust`, method: 'POST', data }),
  createRefund: (data: any) => request<any>({ url: '/finance/refunds', method: 'POST', data }),
  listRefunds: (params?: Record<string, any>) => paginated<any>({ url: '/finance/refunds', method: 'GET', params }),
  createExpense: (data: any) => request<any>({ url: '/finance/expenses', method: 'POST', data }),
  listExpenses: (params?: Record<string, any>) => paginated<any>({ url: '/finance/expenses', method: 'GET', params }),
  reviewExpense: (id: string, data: { decision: 'APPROVED' | 'REJECTED'; note?: string }) =>
    request<any>({ url: `/finance/expenses/${id}/review`, method: 'POST', data }),
  importReconciliation: (rows: any[]) => request<any>({ url: '/finance/reconciliation/import', method: 'POST', data: { rows } }),
  listReconciliation: (params?: Record<string, any>) => paginated<any>({ url: '/finance/reconciliation', method: 'GET', params }),
  matchReconciliation: (id: string, data: { type: 'SETTLEMENT' | 'PAYMENT' | 'REFUND'; targetId: string }) =>
    request<any>({ url: `/finance/reconciliation/${id}/match`, method: 'POST', data }),
  ignoreReconciliation: (id: string, reason: string) =>
    request<any>({ url: `/finance/reconciliation/${id}/ignore`, method: 'POST', data: { reason } }),
  getRefundById: (id: string) => request<any>({ url: `/finance/refunds/${id}`, method: 'GET' }),
  approveRefund: (id: string) => request<any>({ url: `/finance/refunds/${id}/approve`, method: 'POST' }),
  rejectRefund: (id: string, note?: string) => request<any>({ url: `/finance/refunds/${id}/reject`, method: 'POST', data: { note } }),
  processRefund: (id: string) => request<any>({ url: `/finance/refunds/${id}/process`, method: 'POST' }),
  revenueReport: (params?: Record<string, any>) => request<any>({ url: '/finance/reports/revenue', method: 'GET', params }),
  codSummary: (params?: Record<string, any>) => request<any>({ url: '/finance/reports/cod', method: 'GET', params }),
  createRiderDeposit: (data: any) => request<any>({ url: '/finance/rider-deposits', method: 'POST', data }),
  listRiderDeposits: (params?: Record<string, any>) => paginated<any>({ url: '/finance/rider-deposits', method: 'GET', params }),
  getRiderDepositById: (id: string) => request<any>({ url: `/finance/rider-deposits/${id}`, method: 'GET' }),
  approveRiderDeposit: (id: string) => request<any>({ url: `/finance/rider-deposits/${id}/approve`, method: 'POST' }),
  rejectRiderDeposit: (id: string, note: string) => request<any>({ url: `/finance/rider-deposits/${id}/reject`, method: 'POST', data: { note } }),
  adoptRiderDeposit: (id: string) => request<any>({ url: `/finance/rider-deposits/${id}/adopt`, method: 'POST' }),
  generateInvoice: (data: any) => request<any>({ url: '/finance/invoices', method: 'POST', data }),
  getInvoice: async (id: string) => {
    const result = await request<any>({ url: `/finance/invoices/${id}`, method: 'GET' });
    return normalizeInvoice(result?.invoice ?? result);
  },
  getInvoiceHtml: async (id: string): Promise<string> => {
    const response = await api.get(`/finance/invoices/${id}/html`, { responseType: 'text' });
    return response.data as string;
  },
  getInvoicePdf: async (id: string): Promise<Blob> => requestBlob({ url: `/finance/invoices/${id}/pdf`, method: 'GET' }),
  downloadInvoicePdf: async (id: string, invoiceNumber?: string) =>
    downloadFile({ url: `/finance/invoices/${id}/pdf`, method: 'GET' }, `${invoiceNumber || id}.pdf`),
  listInvoices: async (params?: Record<string, any>) => {
    const result = await paginated<any>({ url: '/finance/invoices', method: 'GET', params });
    return { ...result, data: (result.data ?? []).map(normalizeInvoice) };
  },
  updateInvoiceStatus: (id: string, data: { status: string; note?: string }) =>
    request<any>({ url: `/finance/invoices/${id}/status`, method: 'PATCH', data }),
  sendInvoice: (id: string) => request<any>({ url: `/finance/invoices/${id}/send`, method: 'POST' }),
  remindInvoice: (id: string) => request<any>({ url: `/finance/invoices/${id}/remind`, method: 'POST' }),
  markOverdueInvoices: () => request<any>({ url: '/finance/invoices/mark-overdue', method: 'POST' }),
  bulkGenerateInvoices: (data: { merchantIds: string[]; periodStart: string; periodEnd: string; type?: string }) =>
    request<any>({ url: '/finance/invoices/bulk', method: 'POST', data }),
  paySettlementPartial: (id: string, data: { amount: number; paymentMethod: string; paymentReference?: string; note?: string }) =>
    request<any>({ url: `/finance/settlements/${id}/pay-partial`, method: 'POST', data }),
  createSettlementDispute: (id: string, data: { amount?: number; reason: string; description?: string; evidenceUrls?: string[] }) =>
    request<any>({ url: `/finance/settlements/${id}/disputes`, method: 'POST', data }),
  listSettlementDisputes: (params?: Record<string, any>) => paginated<any>({ url: '/finance/settlement-disputes', method: 'GET', params }),
  resolveSettlementDispute: (id: string, data: { status: 'UNDER_REVIEW' | 'RESOLVED' | 'REJECTED'; resolutionNote: string }) =>
    request<any>({ url: `/finance/settlement-disputes/${id}`, method: 'PATCH', data }),
  generatePayoutBatch: async (settlementIds: string[]) => {
    const response = await api.post('/finance/settlements/payout-batch', { settlementIds }, { responseType: 'blob' });
    return {
      blob: response.data as Blob,
      batchNumber: response.headers['x-batch-number'] as string | undefined,
      fileName: `payout-batch-${new Date().toISOString().slice(0, 10)}.csv`,
    };
  },
  listPayoutBatches: (params?: Record<string, any>) => paginated<any>({ url: '/finance/payout-batches', method: 'GET', params }),
  gatewayReport: (params?: Record<string, any>) => request<any>({ url: '/finance/reports/gateway', method: 'GET', params }),
  getRiderCodSummary: (riderId: string) => request<any>({ url: `/finance/riders/${riderId}/cod-summary`, method: 'GET' }),
  listCommissionRules: (params?: Record<string, any>) => paginated<any>({ url: '/finance/commissions/rules', method: 'GET', params }),
  createCommissionRule: (data: any) => request<any>({ url: '/finance/commissions/rules', method: 'POST', data }),
  updateCommissionRule: (id: string, data: any) => request<any>({ url: `/finance/commissions/rules/${id}`, method: 'PUT', data }),
  toggleCommissionRule: (id: string) => request<any>({ url: `/finance/commissions/rules/${id}/status`, method: 'PATCH' }),
  merchantCommissionReport: (params?: Record<string, any>) => request<any>({ url: '/finance/reports/merchant-commissions', method: 'GET', params }),
  riderCommissionReport: (params?: Record<string, any>) => request<any>({ url: '/finance/reports/rider-commissions', method: 'GET', params }),
  financialReport: (params?: Record<string, any>) => request<any>({ url: '/finance/reports/financial', method: 'GET', params }),
  taxReport: (params?: Record<string, any>) => request<any>({ url: '/finance/reports/tax', method: 'GET', params }),
};

// ===== Settlement module API (/settlement) =====
// The finance endpoints above delegate to this lifecycle; exposed here for
// adjustments and direct settlement-module operations.
export const settlementApi = {
  calculate: (data: any) => request<any>({ url: '/settlement/calculate', method: 'POST', data }),
  addAdjustment: (id: string, data: { amount: number; reason: string }) =>
    request<any>({ url: `/settlement/${id}/adjustments`, method: 'POST', data }),
  approve: (id: string) => request<any>({ url: `/settlement/${id}/approve`, method: 'POST', data: {} }),
  process: (id: string) => request<any>({ url: `/settlement/${id}/process`, method: 'POST', data: {} }),
  markPaid: (id: string, data?: { paymentMethod?: string; paymentReference?: string }) =>
    request<any>({ url: `/settlement/${id}/pay`, method: 'POST', data }),
};

// ===== Support API =====
export const supportApi = {
  createTicket: (data: any) => request<any>({ url: '/support', method: 'POST', data }),
  listTickets: (params?: Record<string, any>) => paginated<any>({ url: '/support', method: 'GET', params }),
  getTicket: (id: string) => request<any>({ url: `/support/${id}`, method: 'GET' }),
  assignTicket: (id: string, data: any) => request<any>({ url: `/support/${id}/assign`, method: 'POST', data }),
  addMessage: (id: string, data: any) => request<any>({ url: `/support/${id}/messages`, method: 'POST', data }),
  resolveTicket: (id: string, data: any) => request<any>({ url: `/support/${id}/resolve`, method: 'POST', data }),
  escalateTicket: (id: string) => request<any>({ url: `/support/${id}/escalate`, method: 'POST' }),
  closeTicket: (id: string) => request<any>({ url: `/support/${id}/close`, method: 'POST' }),
  reopenTicket: (id: string) => request<any>({ url: `/support/${id}/reopen`, method: 'POST' }),
  listAgents: () => request<any[]>({ url: '/support/agents', method: 'GET' }),
  getStats: () => request<any>({ url: '/support/stats', method: 'GET' }),
  negativeFeedback: (params?: Record<string, any>) => request<any[]>({ url: '/support/negative-feedback', method: 'GET', params }),
  getReports: (params?: Record<string, any>) => request<any>({ url: '/support/reports', method: 'GET', params }),
  getSlaOverview: () => request<any>({ url: '/support/sla', method: 'GET' }),
  refreshSla: () => request<any>({ url: '/support/sla/refresh', method: 'POST', data: {} }),
  addAttachment: (id: string, data: any) => request<any>({ url: `/support/${id}/attachments`, method: 'POST', data }),
  rateTicket: (id: string, data: any) => request<any>({ url: `/support/${id}/rating`, method: 'POST', data }),
  getRating: (id: string) => request<any>({ url: `/support/${id}/rating`, method: 'GET' }),
  exportTickets: async (params?: Record<string, any>): Promise<Blob> => {
    const response = await api.get('/support/reports/export', { params, responseType: 'blob' });
    return response.data as Blob;
  },
};

// ===== Knowledge Base API =====
export const knowledgeApi = {
  listArticles: (params?: Record<string, any>) => paginated<any>({ url: '/support/articles', method: 'GET', params }),
  getArticle: (id: string) => request<any>({ url: `/support/articles/${id}`, method: 'GET' }),
  createArticle: (data: any) => request<any>({ url: '/support/articles', method: 'POST', data }),
  updateArticle: (id: string, data: any) => request<any>({ url: `/support/articles/${id}`, method: 'PUT', data }),
  deleteArticle: (id: string) => request<any>({ url: `/support/articles/${id}`, method: 'DELETE' }),
};

// ===== Notification API =====
export const notificationsApi = {
  list: (params?: Record<string, any>) => paginated<any>({ url: '/notifications', method: 'GET', params }),
  unreadCount: () => request<{ count: number }>({ url: '/notifications/unread-count', method: 'GET' }),
  markRead: (id: string) => request<void>({ url: `/notifications/${id}/read`, method: 'PUT' }),
  markAllRead: () => request<void>({ url: '/notifications/read-all', method: 'PUT' }),
  getPreferences: () => request<any>({ url: '/notifications/preferences', method: 'GET' }),
  updatePreferences: (data: any) => request<any>({ url: '/notifications/preferences', method: 'PUT', data }),
  templates: () => request<any[]>({ url: '/notifications/templates', method: 'GET' }),
  listTemplates: () => request<any[]>({ url: '/notifications/templates/all', method: 'GET' }),
  createTemplate: (data: any) => request<any>({ url: '/notifications/templates', method: 'POST', data }),
  updateTemplate: (id: string, data: any) => request<any>({ url: `/notifications/templates/${id}`, method: 'PUT', data }),
  deleteTemplate: (id: string) => request<void>({ url: `/notifications/templates/${id}`, method: 'DELETE' }),
};

// ===== COD API (cash-in-hand ledger) =====
export const codApi = {
  collect: (data: {
    riderId: string;
    parcelId: string;
    codAmount: number;
    depositMethod: string;
    notes?: string;
    latitude?: number;
    longitude?: number;
  }) => request<any>({ url: '/cod/collect', method: 'POST', data }),
  deposit: (data: {
    riderId: string;
    amount: number;
    parcelIds: string[];
    method: string;
    hubId?: string;
    depositNumber?: string;
  }) => request<any>({ url: '/cod/deposit', method: 'POST', data }),
  verify: (depositId: string) => request<any>({ url: '/cod/verify', method: 'POST', data: { depositId } }),
  approve: (depositId: string) => request<any>({ url: '/cod/approve', method: 'POST', data: { depositId } }),
  summary: (params?: Record<string, any>) => request<any>({ url: '/cod/summary', method: 'GET', params }),
};

// ===== Exceptions API (operations oversight) =====
export const exceptionsApi = {
  list: (params?: Record<string, any>) => paginated<any>({ url: '/exceptions', method: 'GET', params }),
  stats: (params?: Record<string, any>) => request<any>({ url: '/exceptions/stats', method: 'GET', params }),
  getById: (id: string) => request<any>({ url: `/exceptions/${id}`, method: 'GET' }),
  assign: (id: string, data: { userId: string }) => request<any>({ url: `/exceptions/${id}/assign`, method: 'POST', data }),
  resolve: (id: string, data: { resolutionNote: string }) => request<any>({ url: `/exceptions/${id}/resolve`, method: 'POST', data }),
  dismiss: (id: string, data: { reason: string }) => request<any>({ url: `/exceptions/${id}/dismiss`, method: 'POST', data }),
};

// ===== Pickup shop network =====
export const pickupShopsApi = {
  /** Public counter lookup (no auth required). */
  nearby: (params?: Record<string, any>) => request<any[]>({ url: '/pickup-shops/nearby', method: 'GET', params }),
  list: (params?: Record<string, any>) => paginated<any>({ url: '/pickup-shops', method: 'GET', params }),
  stats: () => request<any>({ url: '/pickup-shops/stats', method: 'GET' }),
  getById: (id: string) => request<any>({ url: `/pickup-shops/${id}`, method: 'GET' }),
  create: (data: any) => request<any>({ url: '/pickup-shops', method: 'POST', data }),
  update: (id: string, data: any) => request<any>({ url: `/pickup-shops/${id}`, method: 'PUT', data }),
  updateStatus: (id: string, status: string) => request<any>({ url: `/pickup-shops/${id}/status`, method: 'PATCH', data: { status } }),
  me: () => request<any>({ url: '/pickup-shops/me', method: 'GET' }),
  updateMe: (data: any) => request<any>({ url: '/pickup-shops/me', method: 'PUT', data }),
  stock: (params?: Record<string, any>) => paginated<any>({ url: '/pickup-shops/me/stock', method: 'GET', params }),
  scans: (params?: Record<string, any>) => paginated<any>({ url: '/pickup-shops/me/scans', method: 'GET', params }),
  collections: (params?: Record<string, any>) => paginated<any>({ url: '/pickup-shops/me/collections', method: 'GET', params }),
  intake: (data: any) => request<any>({ url: '/pickup-shops/me/intake', method: 'POST', data }),
  collect: (data: any) => request<any>({ url: '/pickup-shops/me/collect', method: 'POST', data }),
  staff: () => request<any[]>({ url: '/pickup-shops/me/staff', method: 'GET' }),
};

// ===== Reporting API =====
export const reportingApi = {
  kpi: (params?: Record<string, any>) => request<any>({ url: '/reports/kpi', method: 'GET', params }),
  generate: (data: any) => request<any>({ url: '/reports/generate', method: 'POST', data }),
  list: (params?: Record<string, any>) => paginated<any>({ url: '/reports', method: 'GET', params }),
  parcelReport: (params?: Record<string, any>) => request<any>({ url: '/reports/parcels', method: 'GET', params }),
  riderReport: (params?: Record<string, any>) => request<any>({ url: '/reports/riders', method: 'GET', params }),
  merchantReport: (params?: Record<string, any>) => request<any>({ url: '/reports/merchants', method: 'GET', params }),
  hubReport: (params?: Record<string, any>) => request<any>({ url: '/reports/hubs', method: 'GET', params }),
  failedDeliveryReport: (params?: Record<string, any>) => request<any>({ url: '/reports/failed-deliveries', method: 'GET', params }),
  returnReport: (params?: Record<string, any>) => request<any>({ url: '/reports/returns', method: 'GET', params }),
  codDailyReport: (params?: Record<string, any>) => request<any>({ url: '/reports/cod-daily', method: 'GET', params }),
  listScheduledReports: (params?: Record<string, any>) => paginated<any>({ url: '/reports/scheduled', method: 'GET', params }),
  createScheduledReport: (data: any) => request<any>({ url: '/reports/scheduled', method: 'POST', data }),
  updateScheduledReport: (id: string, data: any) => request<any>({ url: `/reports/scheduled/${id}`, method: 'PUT', data }),
  runScheduledReport: (id: string) => request<any>({ url: `/reports/scheduled/${id}/run`, method: 'POST' }),
  exportParcelsCsv: async (params?: Record<string, any>): Promise<string> => {
    const response = await api.get('/reports/export/parcels', { params, responseType: 'text' });
    return response.data as string;
  },
  exportRidersCsv: async (params?: Record<string, any>): Promise<string> => {
    const response = await api.get('/reports/export/riders', { params, responseType: 'text' });
    return response.data as string;
  },
  exportMerchantsCsv: async (params?: Record<string, any>): Promise<string> => {
    const response = await api.get('/reports/export/merchants', { params, responseType: 'text' });
    return response.data as string;
  },
  exportSettlementsCsv: async (params?: Record<string, any>): Promise<string> => {
    const response = await api.get('/reports/export/settlements', { params, responseType: 'text' });
    return response.data as string;
  },
  exportDepositsCsv: async (params?: Record<string, any>): Promise<string> => {
    const response = await api.get('/reports/export/deposits', { params, responseType: 'text' });
    return response.data as string;
  },
  // ===== Excel (xlsx) exports =====
  exportXlsx: (entity: 'parcels' | 'riders' | 'merchants' | 'settlements' | 'deposits', params?: Record<string, any>) =>
    requestBlob({ url: `/reports/export/${entity}.xlsx`, method: 'GET', params }),
  downloadXlsx: async (entity: 'parcels' | 'riders' | 'merchants' | 'settlements' | 'deposits', params?: Record<string, any>) =>
    downloadFile({ url: `/reports/export/${entity}.xlsx`, method: 'GET', params }, `cross-cart-${entity}-${new Date().toISOString().slice(0, 10)}.xlsx`),
  // ===== PDF summary =====
  downloadSummaryPdf: async (params?: Record<string, any>) =>
    downloadFile({ url: '/reports/export/summary.pdf', method: 'GET', params }, `cross-cart-summary-${new Date().toISOString().slice(0, 10)}.pdf`),
};

// ===== Hub-scoped reports (hub panel) =====
export const hubReportsApi = {
  summary: (params?: { hubId?: string; period?: 'today' | 'week' | 'month' | 'custom'; fromDate?: string; toDate?: string }) =>
    request<any>({ url: '/reports/hub-summary', method: 'GET', params }),
  downloadManifestsXlsx: (params?: { sourceHubId?: string; destinationHubId?: string; status?: string; fromDate?: string; toDate?: string }) =>
    downloadFile({ url: '/reports/export/hub-manifests.xlsx', method: 'GET', params }, `hub-manifests-${new Date().toISOString().slice(0, 10)}.xlsx`),
};

// ===== Public (no-auth) endpoints for the marketing/tracking websites =====
export const publicPricingApi = {
  quote: (params?: Record<string, any>) => request<any>({ url: '/public/pricing/quote', method: 'GET', params }),
};

export const publicServicePointsApi = {
  list: (params?: Record<string, any>) => request<any>({ url: '/address/service-points', method: 'GET', params }),
};

export const publicStatsApi = {
  get: () => request<any>({ url: '/public/stats', method: 'GET' }),
};

export const publicSiteConfigApi = {
  get: () => request<any>({ url: '/public/site-config', method: 'GET' }),
};

export const publicContactApi = {
  submit: (data: { name?: string; email?: string; phone?: string; subject: string; message: string }) =>
    request<any>({ url: '/public/contact', method: 'POST', data }),
};

export const publicNewsletterApi = {
  subscribe: (data: { email: string }) => request<any>({ url: '/public/newsletter', method: 'POST', data }),
};

// ===== Pricing API =====
export const pricingApi = {
  list: (params?: Record<string, any>) => paginated<any>({ url: '/pricing', method: 'GET', params }),
  getById: (id: string) => request<any>({ url: `/pricing/${id}`, method: 'GET' }),
  create: (data: any) => request<any>({ url: '/pricing', method: 'POST', data }),
  update: (id: string, data: any) => request<any>({ url: `/pricing/${id}`, method: 'PUT', data }),
  remove: (id: string) => request<any>({ url: `/pricing/${id}`, method: 'DELETE' }),
  toggle: (id: string, isActive: boolean) => request<any>({ url: `/pricing/${id}/status`, method: 'PATCH', data: { isActive } }),
  quote: (params?: Record<string, any>) => request<any>({ url: '/pricing/quote', method: 'GET', params }),

  // ===== Multi-audience rules (customer / merchant / hub-booking) =====
  listRules: (params?: Record<string, any>) => paginated<any>({ url: '/pricing/rules', method: 'GET', params }),
  getRule: (id: string) => request<any>({ url: `/pricing/rules/${id}`, method: 'GET' }),
  createRule: (data: any) => request<any>({ url: '/pricing/rules', method: 'POST', data }),
  updateRule: (id: string, data: any) => request<any>({ url: `/pricing/rules/${id}`, method: 'PUT', data }),
  toggleRule: (id: string, isActive: boolean) => request<any>({ url: `/pricing/rules/${id}/status`, method: 'PATCH', data: { isActive } }),
  deleteRule: (id: string) => request<any>({ url: `/pricing/rules/${id}`, method: 'DELETE' }),
  duplicateRule: (id: string) => request<any>({ url: `/pricing/rules/${id}/duplicate`, method: 'POST' }),
  bulkUpdateRules: (data: { ids: string[]; isActive?: boolean; priority?: number }) =>
    request<any>({ url: '/pricing/rules/bulk-update', method: 'POST', data }),
  previewPrice: (data: any) => request<any>({ url: '/pricing/rules/preview', method: 'POST', data }),
  quoteRule: (params: Record<string, any>) => request<any>({ url: '/pricing/rules/quote', method: 'GET', params }),
};

// ===== Pricing governance: promotions, approvals, versions =====
export const pricingGovernanceApi = {
  listPromotions: (params?: Record<string, any>) =>
    paginated<any>({ url: '/pricing-governance/promotions', method: 'GET', params }),
  getPromotion: (id: string) => request<any>({ url: `/pricing-governance/promotions/${id}`, method: 'GET' }),
  createPromotion: (data: any) => request<any>({ url: '/pricing-governance/promotions', method: 'POST', data }),
  updatePromotion: (id: string, data: any) =>
    request<any>({ url: `/pricing-governance/promotions/${id}`, method: 'PUT', data }),
  changePromotionStatus: (id: string, status: string) =>
    request<any>({ url: `/pricing-governance/promotions/${id}/status`, method: 'PATCH', data: { status } }),
  validatePromotion: (data: any) =>
    request<any>({ url: '/pricing-governance/promotions/validate', method: 'POST', data }),
  listRedemptions: (id: string, params?: Record<string, any>) =>
    paginated<any>({ url: `/pricing-governance/promotions/${id}/redemptions`, method: 'GET', params }),

  listChanges: (params?: Record<string, any>) =>
    paginated<any>({ url: '/pricing-governance/pricing-changes', method: 'GET', params }),
  getChange: (id: string) => request<any>({ url: `/pricing-governance/pricing-changes/${id}`, method: 'GET' }),
  createChange: (data: any) => request<any>({ url: '/pricing-governance/pricing-changes', method: 'POST', data }),
  approveChange: (id: string, reviewNote?: string) =>
    request<any>({ url: `/pricing-governance/pricing-changes/${id}/approve`, method: 'POST', data: { reviewNote } }),
  rejectChange: (id: string, reviewNote: string) =>
    request<any>({ url: `/pricing-governance/pricing-changes/${id}/reject`, method: 'POST', data: { reviewNote } }),
  withdrawChange: (id: string, reviewNote?: string) =>
    request<any>({ url: `/pricing-governance/pricing-changes/${id}/withdraw`, method: 'POST', data: { reviewNote } }),

  listVersions: (merchantId: string, params?: Record<string, any>) =>
    request<any>({ url: `/pricing-governance/merchants/${merchantId}/pricing/versions`, method: 'GET', params }),
  getVersion: (id: string) => request<any>({ url: `/pricing-governance/pricing-versions/${id}`, method: 'GET' }),
  restoreVersion: (id: string) =>
    request<any>({ url: `/pricing-governance/pricing-versions/${id}/restore`, method: 'POST' }),
};

// ===== Customer Wallet API (staff views; customer portal uses its own lib/api.ts) =====
export const customerWalletApi = {
  listWallets: (params?: Record<string, any>) => paginated<any>({ url: '/customer/wallet/admin/wallets', method: 'GET', params }),
  listTransactions: (params?: Record<string, any>) => paginated<any>({ url: '/customer/wallet/admin/transactions', method: 'GET', params }),
  getWallet: (userId: string) => request<any>({ url: `/customer/wallet/admin/${userId}`, method: 'GET' }),
  adjust: (userId: string, data: { amount: number; type: 'BONUS' | 'ADMIN_ADJUST' | 'ADMIN_DEDUCT'; reason: string }) =>
    request<any>({ url: `/customer/wallet/admin/${userId}/adjust`, method: 'POST', data }),
  refundParcel: (data: { parcelId: string; reason?: string }) =>
    request<any>({ url: '/customer/wallet/admin/refund', method: 'POST', data }),
};

// ===== Hub Bookings API =====
export const hubBookingsApi = {
  quote: (params: Record<string, any>) => request<any>({ url: '/hub-bookings/quote', method: 'GET', params }),
  create: (data: any) => request<any>({ url: '/hub-bookings', method: 'POST', data }),
  listMine: (params?: Record<string, any>) => paginated<any>({ url: '/hub-bookings', method: 'GET', params }),
  cancel: (id: string) => request<any>({ url: `/hub-bookings/${id}/cancel`, method: 'POST' }),
  listAll: (params?: Record<string, any>) => paginated<any>({ url: '/hub-bookings/admin/all', method: 'GET', params }),
  complete: (id: string) => request<any>({ url: `/hub-bookings/admin/${id}/complete`, method: 'POST' }),
};

// ===== Audit API =====
export const auditApi = {
  list: (params?: Record<string, any>) => paginated<any>({ url: '/audit', method: 'GET', params }),
};

// ===== Automation Management API =====
export const automationsApi = {
  list: () =>
    request<{ automations: any[] }>({ url: '/automations', method: 'GET' }).then((r) => r.automations ?? []),
  health: () => request<any>({ url: '/automations/health', method: 'GET' }),
  update: (key: string, data: { enabled?: boolean; settings?: Record<string, any> }) =>
    request<any>({ url: `/automations/${encodeURIComponent(key)}`, method: 'PATCH', data }),
  runNow: (key: string) =>
    request<any>({ url: `/automations/${encodeURIComponent(key)}/run`, method: 'POST', data: {} }),
  runs: (params?: Record<string, any>) =>
    paginated<any>({ url: '/automations/runs', method: 'GET', params }),
  getRun: (id: string) => request<any>({ url: `/automations/runs/${id}`, method: 'GET' }),
  retryRun: (id: string) =>
    request<any>({ url: `/automations/runs/${id}/retry`, method: 'POST', data: {} }),
};

// ===== Global search & operations =====
export const searchApi = {
  global: (q: string, params?: Record<string, any>) =>
    request<{ query: string; groups: any[] }>({ url: '/search', method: 'GET', params: { q, ...params } }),
};

export const opsApi = {
  today: () => request<any>({ url: '/ops/today', method: 'GET' }),
};

// ===== Settings API =====
export const settingsApi = {
  getAll: () => request<Record<string, any>>({ url: '/settings', method: 'GET' }),
  getByKey: (key: string) => request<any>({ url: `/settings/${key}`, method: 'GET' }),
  upsert: (key: string, value: any) => request<any>({ url: `/settings/${key}`, method: 'PUT', data: { value } }),
  updateMany: (settings: Record<string, any>) => request<any>({ url: '/settings/bulk', method: 'POST', data: { settings } }),
  initializeSystem: (data: { fullName: string; phone: string; password: string }) =>
    request<{ initialized: boolean; user?: any }>({ url: '/settings/initialize', method: 'POST', data }),
  isInitialized: () => request<{ initialized: boolean }>({ url: '/settings/initialized', method: 'GET' }),
};

// ===== Route API =====
export const routeApi = {
  optimize: (data: any) => request<any>({ url: '/routes/optimize', method: 'POST', data }),
  eta: (params: Record<string, any>) => request<any>({ url: '/routes/eta', method: 'GET', params }),
  distanceMatrix: (data: any) => request<any>({ url: '/routes/distance-matrix', method: 'POST', data }),
  hubForDistrict: (district: string) => request<any>({ url: `/routes/hub-for-district/${district}`, method: 'GET' }),
};

// ===== Uploads API =====
export const uploadsApi = {
  upload: (purpose: string, file: File) => {
    const formData = new FormData();
    formData.append('purpose', purpose);
    formData.append('file', file);
    return request<{ url: string; publicId: string; purpose: string }>({
      url: '/uploads',
      method: 'POST',
      data: formData,
      headers: { 'Content-Type': undefined },
    });
  },
};

// ===== Site CMS API =====
export const siteApi = {
  listNews: () => request<{ news: any[] }>({ url: '/site/news', method: 'GET' }),
  createNews: (data: any) => request<any>({ url: '/site/news', method: 'POST', data }),
  updateNews: (id: string, data: any) => request<any>({ url: `/site/news/${id}`, method: 'PUT', data }),
  deleteNews: (id: string) => request<any>({ url: `/site/news/${id}`, method: 'DELETE' }),
  listSubscribers: () => request<{ subscribers: any[] }>({ url: '/site/newsletter-subscribers', method: 'GET' }),
};

// ===== Locations API =====
export const locationsApi = {
  // Public
  getAll: () => request<any>({ url: '/address/hierarchy', method: 'GET' }),
  /** Admin-only: every hierarchy row in one response (no 20/100-row cap). */
  getAdminHierarchy: () => request<any>({ url: '/address/admin/all', method: 'GET' }),
  searchAddress: (q: string, limit = 10) => request<any[]>({ url: '/address/search', method: 'GET', params: { q, limit } }),
  /**
   * Filtered address autocomplete. Returns `{ suggestions, source, count }`
   * and accepts optional hierarchy filters so form pickers can stay inside a
   * selected division/district/thana/area.
   */
  suggestAddress: (params: {
    q: string;
    limit?: number;
    divisionId?: string;
    districtId?: string;
    upazilaId?: string;
    thanaId?: string;
    areaId?: string;
    postalCode?: string;
    deliveryAvailable?: boolean;
    geocoding?: boolean;
  }) => request<{ query?: string; source?: string; count?: number; suggestions: any[] }>({
    url: '/address/suggest',
    method: 'GET',
    params,
  }),
  /**
   * Authenticated: resolve a complete typed address into verified delivery
   * areas. Returns { status, match, candidates, ... }.
   */
  resolveAddress: (data: {
    address: string;
    limit?: number;
    geocoding?: boolean;
    hints?: {
      divisionName?: string;
      districtName?: string;
      thanaName?: string;
      upazilaName?: string;
      postalCode?: string;
      latitude?: number;
      longitude?: number;
    };
  }) => request<any>({ url: '/address/resolve', method: 'POST', data }),
  resolveAddressBulk: (addresses: Array<{ address: string; hints?: Record<string, any> }>) =>
    request<any[]>({ url: '/address/resolve-bulk', method: 'POST', data: { addresses } }),
  getArea: (id: string) => request<any>({ url: `/address/areas/${id}`, method: 'GET' }),
  // NOTE: the address module's list endpoints return a paginated envelope
  // ({ data: [...], meta }) — unwrap `.data` so consumers receive plain arrays.
  getDivisions: () => paginatedAll<any>({ url: '/address/divisions', method: 'GET' }),
  getDistricts: (divisionId?: string) =>
    paginatedAll<any>({ url: '/address/districts', method: 'GET', params: divisionId ? { divisionId } : {} }),
  getUpazilas: (districtId?: string) =>
    paginatedAll<any>({ url: '/address/upazilas', method: 'GET', params: districtId ? { districtId } : {} }),
  getAreas: (params?: string | Record<string, any>) => request<any>({
    url: '/address/areas',
    method: 'GET',
    params: typeof params === 'string' ? { thanaId: params } : (params || {}),
  }).then((v: any) => (Array.isArray(v) ? v : v?.data ?? [])),
  getPostalCodes: (params?: Record<string, any>) =>
    paginatedAll<any>({ url: '/address/postal-codes', method: 'GET', params }),
  getThanas: (params?: Record<string, any>) =>
    paginatedAll<any>({ url: '/address/thanas', method: 'GET', params }),
  // Admin CRUD
  createDivision: (data: any) => request<any>({ url: '/address/divisions', method: 'POST', data }),
  updateDivision: (id: string, data: any) => request<any>({ url: `/address/divisions/${id}`, method: 'PATCH', data }),
  deleteDivision: (id: string) => request<any>({ url: `/address/divisions/${id}`, method: 'DELETE' }),
  createDistrict: (data: any) => request<any>({ url: '/address/districts', method: 'POST', data }),
  updateDistrict: (id: string, data: any) => request<any>({ url: `/address/districts/${id}`, method: 'PATCH', data }),
  deleteDistrict: (id: string) => request<any>({ url: `/address/districts/${id}`, method: 'DELETE' }),
  createUpazila: (data: any) => request<any>({ url: '/address/upazilas', method: 'POST', data }),
  updateUpazila: (id: string, data: any) => request<any>({ url: `/address/upazilas/${id}`, method: 'PATCH', data }),
  deleteUpazila: (id: string) => request<any>({ url: `/address/upazilas/${id}`, method: 'DELETE' }),
  createArea: (data: any) => request<any>({ url: '/address/areas', method: 'POST', data }),
  updateArea: (id: string, data: any) => request<any>({ url: `/address/areas/${id}`, method: 'PATCH', data }),
  deleteArea: (id: string) => request<any>({ url: `/address/areas/${id}`, method: 'DELETE' }),
  createPostalCode: (data: any) => request<any>({ url: '/address/postal-codes', method: 'POST', data }),
  updatePostalCode: (id: string, data: any) => request<any>({ url: `/address/postal-codes/${id}`, method: 'PATCH', data }),
  deletePostalCode: (id: string) => request<any>({ url: `/address/postal-codes/${id}`, method: 'DELETE' }),

  
  createThana: (data: any) => request<any>({ url: '/address/thanas', method: 'POST', data }),
  updateThana: (id: string, data: any) => request<any>({ url: `/address/thanas/${id}`, method: 'PATCH', data }),
  deleteThana: (id: string) => request<any>({ url: `/address/thanas/${id}`, method: 'DELETE' }),
  
};


// ===== Enterprise modules (organizations, franchises, branches, transfers) =====
export const organizationsApi = {
  list: (params?: Record<string, any>) => paginated<any>({ url: '/organizations', method: 'GET', params }),
  getById: (id: string) => request<any>({ url: `/organizations/${id}`, method: 'GET' }),
  create: (data: any) => request<any>({ url: '/organizations', method: 'POST', data }),
  update: (id: string, data: any) => request<any>({ url: `/organizations/${id}`, method: 'PUT', data }),
  structure: (id: string) => request<any>({ url: `/organizations/${id}/structure`, method: 'GET' }),
  users: (id: string, params?: Record<string, any>) => paginated<any>({ url: `/organizations/${id}/users`, method: 'GET', params }),
  branches: (id: string, params?: Record<string, any>) => request<any>({ url: `/organizations/${id}/branches`, method: 'GET', params }),
  franchises: (id: string, params?: Record<string, any>) => request<any>({ url: `/organizations/${id}/franchises`, method: 'GET', params }),
  financialSummary: (id: string) => request<any>({ url: `/organizations/${id}/financial-summary`, method: 'GET' }),
};

export const franchisesApi = {
  list: (params?: Record<string, any>) => paginated<any>({ url: '/franchises', method: 'GET', params }),
  getById: (id: string) => request<any>({ url: `/franchises/${id}`, method: 'GET' }),
  create: (data: any) => request<any>({ url: '/franchises', method: 'POST', data }),
  update: (id: string, data: any) => request<any>({ url: `/franchises/${id}`, method: 'PUT', data }),
  setStatus: (id: string, status: string) => request<any>({ url: `/franchises/${id}/status`, method: 'PATCH', data: { status } }),
  approve: (id: string) => request<any>({ url: `/franchises/${id}/approve`, method: 'POST', data: {} }),
  reject: (id: string, reason: string) => request<any>({ url: `/franchises/${id}/reject`, method: 'POST', data: { reason } }),
  branches: (id: string) => request<any>({ url: `/franchises/${id}/branches`, method: 'GET' }),
  assignBranch: (id: string, branchId: string) => request<any>({ url: `/franchises/${id}/branches`, method: 'POST', data: { branchId } }),
  commission: (id: string) => request<any>({ url: `/franchises/${id}/commission`, method: 'GET' }),
  updateCommission: (id: string, data: any) => request<any>({ url: `/franchises/${id}/commission`, method: 'PUT', data }),
  settlements: (id: string, params?: Record<string, any>) => paginated<any>({ url: `/franchises/${id}/settlements`, method: 'GET', params }),
  createSettlement: (id: string, data: any) => request<any>({ url: `/franchises/${id}/settlements`, method: 'POST', data }),
  approveSettlement: (id: string, settlementId: string) => request<any>({ url: `/franchises/${id}/settlements/${settlementId}/approve`, method: 'POST', data: {} }),
  ledger: (id: string, params?: Record<string, any>) => paginated<any>({ url: `/franchises/${id}/ledger`, method: 'GET', params }),
  performance: (id: string) => request<any>({ url: `/franchises/${id}/performance`, method: 'GET' }),
  documents: (id: string) => request<any>({ url: `/franchises/${id}/documents`, method: 'GET' }),
  addDocument: (id: string, data: any) => request<any>({ url: `/franchises/${id}/documents`, method: 'POST', data }),
};

export const branchesApi = {
  list: (params?: Record<string, any>) => paginated<any>({ url: '/branches', method: 'GET', params }),
  getById: (id: string) => request<any>({ url: `/branches/${id}`, method: 'GET' }),
  create: (data: any) => request<any>({ url: '/branches', method: 'POST', data }),
  update: (id: string, data: any) => request<any>({ url: `/branches/${id}`, method: 'PUT', data }),
  setStatus: (id: string, status: string) => request<any>({ url: `/branches/${id}/status`, method: 'PATCH', data: { status } }),
  archive: (id: string) => request<any>({ url: `/branches/${id}`, method: 'DELETE' }),
  staff: (id: string) => request<any>({ url: `/branches/${id}/staff`, method: 'GET' }),
  assignStaff: (id: string, data: any) => request<any>({ url: `/branches/${id}/staff`, method: 'POST', data }),
  removeStaff: (id: string, userId: string) => request<any>({ url: `/branches/${id}/staff/${userId}`, method: 'DELETE' }),
  riders: (id: string) => request<any>({ url: `/branches/${id}/riders`, method: 'GET' }),
  parcels: (id: string, params?: Record<string, any>) => paginated<any>({ url: `/branches/${id}/parcels`, method: 'GET', params }),
  cod: (id: string) => request<any>({ url: `/branches/${id}/cod`, method: 'GET' }),
  ledger: (id: string, params?: Record<string, any>) => paginated<any>({ url: `/branches/${id}/ledger`, method: 'GET', params }),
  performance: (id: string) => request<any>({ url: `/branches/${id}/performance`, method: 'GET' }),
  workingHours: (id: string) => request<any>({ url: `/branches/${id}/working-hours`, method: 'GET' }),
  updateWorkingHours: (id: string, workingHours: any) => request<any>({ url: `/branches/${id}/working-hours`, method: 'PUT', data: { workingHours } }),
};

export const transfersApi = {
  list: (params?: Record<string, any>) => paginated<any>({ url: '/transfers', method: 'GET', params }),
  manifests: (params?: Record<string, any>) => paginated<any>({ url: '/transfers/manifest', method: 'GET', params }),
  getById: (id: string) => request<any>({ url: `/transfers/${id}`, method: 'GET' }),
  create: (data: any) => request<any>({ url: '/transfers', method: 'POST', data }),
  addParcels: (id: string, parcelIds: string[]) => request<any>({ url: `/transfers/${id}/parcels`, method: 'POST', data: { parcelIds } }),
  removeParcel: (id: string, parcelId: string) => request<any>({ url: `/transfers/${id}/parcels/${parcelId}`, method: 'DELETE' }),
  verify: (id: string) => request<any>({ url: `/transfers/${id}/verify`, method: 'POST', data: {} }),
  dispatch: (id: string, data?: any) => request<any>({ url: `/transfers/${id}/dispatch`, method: 'POST', data: data || {} }),
  receive: (id: string, data?: any) => request<any>({ url: `/transfers/${id}/receive`, method: 'POST', data: data || {} }),
  reportShortage: (id: string, data: any) => request<any>({ url: `/transfers/${id}/shortage`, method: 'POST', data }),
  reportDamage: (id: string, data: any) => request<any>({ url: `/transfers/${id}/damage`, method: 'POST', data }),
  timeline: (id: string) => request<any>({ url: `/transfers/${id}/timeline`, method: 'GET' }),
  manifest: (id: string) => request<any>({ url: `/transfers/${id}/manifest`, method: 'GET' }),
};

// ===== Access / Roles =====
export const accessApi = {
  permissions: () => request<any>({ url: '/permissions', method: 'GET' }),
  roles: (params?: Record<string, any>) => paginated<any>({ url: '/roles', method: 'GET', params }),
  getRole: (id: string) => request<any>({ url: `/roles/${id}`, method: 'GET' }),
  createRole: (data: any) => request<any>({ url: '/roles', method: 'POST', data }),
  updateRole: (id: string, data: any) => request<any>({ url: `/roles/${id}`, method: 'PUT', data }),
  deleteRole: (id: string) => request<any>({ url: `/roles/${id}`, method: 'DELETE' }),
  addRolePermissions: (id: string, permissions: string[]) => request<any>({ url: `/roles/${id}/permissions`, method: 'POST', data: { permissions } }),
  setRolePermissions: (id: string, permissions: string[]) => request<any>({ url: `/roles/${id}/permissions`, method: 'PUT', data: { permissions } }),
  userRoles: (userId: string) => request<any>({ url: `/users/${userId}/roles`, method: 'GET' }),
  assignRole: (userId: string, data: any) => request<any>({ url: `/users/${userId}/roles`, method: 'POST', data }),
  removeRole: (userId: string, roleId: string) => request<any>({ url: `/users/${userId}/roles/${roleId}`, method: 'DELETE' }),
};

// ===== Extension APIs =====
export const pricingExtApi = {
  zones: (params?: Record<string, any>) => paginated<any>({ url: '/pricing/zones', method: 'GET', params }),
  createZone: (data: any) => request<any>({ url: '/pricing/zones', method: 'POST', data }),
  updateZone: (id: string, data: any) => request<any>({ url: `/pricing/zones/${id}`, method: 'PUT', data }),
  setZoneStatus: (id: string, isActive: boolean) => request<any>({ url: `/pricing/zones/${id}/status`, method: 'PATCH', data: { isActive } }),
  deleteZone: (id: string) => request<any>({ url: `/pricing/zones/${id}`, method: 'DELETE' }),
  surcharges: (params?: Record<string, any>) => paginated<any>({ url: '/pricing/surcharges', method: 'GET', params }),
  createSurcharge: (data: any) => request<any>({ url: '/pricing/surcharges', method: 'POST', data }),
  updateSurcharge: (id: string, data: any) => request<any>({ url: `/pricing/surcharges/${id}`, method: 'PUT', data }),
  setSurchargeStatus: (id: string, isActive: boolean) => request<any>({ url: `/pricing/surcharges/${id}/status`, method: 'PATCH', data: { isActive } }),
  deleteSurcharge: (id: string) => request<any>({ url: `/pricing/surcharges/${id}`, method: 'DELETE' }),
  history: (params?: Record<string, any>) => paginated<any>({ url: '/pricing/history', method: 'GET', params }),
};

export const parcelOpsApi = {
  reassign: (id: string, data: any) => request<any>({ url: `/parcels/${id}/reassign`, method: 'POST', data }),
  hold: (id: string, data: any) => request<any>({ url: `/parcels/${id}/hold`, method: 'POST', data }),
  release: (id: string, data?: any) => request<any>({ url: `/parcels/${id}/release`, method: 'POST', data: data || {} }),
  actions: (id: string) => request<any>({ url: `/parcels/${id}/actions`, method: 'GET' }),
};

export const deliveryExtApi = {
  proof: (id: string) => request<any>({ url: `/deliveries/${id}/proof`, method: 'GET' }),
  attempts: (id: string) => request<any>({ url: `/deliveries/${id}/attempts`, method: 'GET' }),
};

export const codExtApi = {
  collections: (params?: Record<string, any>) => paginated<any>({ url: '/cod/collections', method: 'GET', params }),
  deposits: (params?: Record<string, any>) => paginated<any>({ url: '/cod/deposits', method: 'GET', params }),
  reconciliations: (params?: Record<string, any>) => paginated<any>({ url: '/cod/reconciliation', method: 'GET', params }),
  dailySummary: (params?: Record<string, any>) => request<any>({ url: '/cod/daily-summary', method: 'GET', params }),
  riderCollections: (riderId: string) => request<any>({ url: `/cod/riders/${riderId}/collections`, method: 'GET' }),
  handover: (riderId: string, data: any) => request<any>({ url: `/cod/riders/${riderId}/handover`, method: 'POST', data }),
  confirmHandover: (id: string) => request<any>({ url: `/cod/handovers/${id}/confirm`, method: 'POST', data: {} }),
  disputeHandover: (id: string, reason: string) => request<any>({ url: `/cod/handovers/${id}/dispute`, method: 'POST', data: { reason } }),
  branchReconciliation: (branchId: string, params?: Record<string, any>) => request<any>({ url: `/cod/branches/${branchId}/reconciliation`, method: 'GET', params }),
  verifyReconciliation: (id: string) => request<any>({ url: `/cod/reconciliation/${id}/verify`, method: 'POST', data: {} }),
  closeReconciliation: (id: string) => request<any>({ url: `/cod/reconciliation/${id}/close`, method: 'POST', data: {} }),
  merchantPayable: (merchantId: string, params?: Record<string, any>) => request<any>({ url: `/cod/merchants/${merchantId}/payable`, method: 'GET', params }),
  calculateMerchantSettlement: (data: any) => request<any>({ url: '/cod/merchant-settlements/calculate', method: 'POST', data }),
  createMerchantSettlement: (data: any) => request<any>({ url: '/cod/merchant-settlements', method: 'POST', data }),
  approveMerchantSettlement: (id: string) => request<any>({ url: `/cod/merchant-settlements/${id}/approve`, method: 'POST', data: {} }),
  payMerchantSettlement: (id: string, data?: any) => request<any>({ url: `/cod/merchant-settlements/${id}/pay`, method: 'POST', data: data || {} }),
};

export const hubExtApi = {
  capacity: (id: string) => request<any>({ url: `/hubs/${id}/capacity`, method: 'GET' }),
  updateCapacity: (id: string, capacity: number) => request<any>({ url: `/hubs/${id}/capacity`, method: 'PUT', data: { capacity } }),
  reconciliation: (id: string, params?: Record<string, any>) => request<any>({ url: `/hubs/${id}/reconciliation`, method: 'GET', params }),
  recordReconciliation: (id: string, data: any) => request<any>({ url: `/hubs/${id}/reconciliation`, method: 'POST', data }),
};

export const vehicleExtApi = {
  trips: (id: string, params?: Record<string, any>) => paginated<any>({ url: `/vehicles/${id}/trips`, method: 'GET', params }),
  addTrip: (id: string, data: any) => request<any>({ url: `/vehicles/${id}/trips`, method: 'POST', data }),
  updateTrip: (id: string, tripId: string, data: any) => request<any>({ url: `/vehicles/${id}/trips/${tripId}`, method: 'PATCH', data }),
  fuel: (id: string, params?: Record<string, any>) => paginated<any>({ url: `/vehicles/${id}/fuel`, method: 'GET', params }),
  addFuel: (id: string, data: any) => request<any>({ url: `/vehicles/${id}/fuel`, method: 'POST', data }),
  expenses: (id: string, params?: Record<string, any>) => paginated<any>({ url: `/vehicles/${id}/expenses`, method: 'GET', params }),
  addExpense: (id: string, data: any) => request<any>({ url: `/vehicles/${id}/expenses`, method: 'POST', data }),
  setExpenseStatus: (id: string, expenseId: string, status: string) => request<any>({ url: `/vehicles/${id}/expenses/${expenseId}/status`, method: 'PATCH', data: { status } }),
};

export const employeesApi = {
  list: (params?: Record<string, any>) => paginated<any>({ url: '/employees', method: 'GET', params }),
  getById: (id: string) => request<any>({ url: `/employees/${id}`, method: 'GET' }),
  create: (data: any) => request<any>({ url: '/employees', method: 'POST', data }),
  update: (id: string, data: any) => request<any>({ url: `/employees/${id}`, method: 'PUT', data }),
  archive: (id: string) => request<any>({ url: `/employees/${id}`, method: 'DELETE' }),
  documents: (id: string) => request<any>({ url: `/employees/${id}/documents`, method: 'GET' }),
  addDocument: (id: string, data: any) => request<any>({ url: `/employees/${id}/documents`, method: 'POST', data }),
  branches: (id: string) => request<any>({ url: `/employees/${id}/branches`, method: 'GET' }),
  assignBranch: (id: string, branchId: string) => request<any>({ url: `/employees/${id}/branches`, method: 'POST', data: { branchId } }),
  removeBranch: (id: string, branchId: string) => request<any>({ url: `/employees/${id}/branches/${branchId}`, method: 'DELETE' }),
};

export const payrollApi = {
  list: (params?: Record<string, any>) => paginated<any>({ url: '/payroll', method: 'GET', params }),
  getById: (id: string) => request<any>({ url: `/payroll/${id}`, method: 'GET' }),
  generate: (data: any) => request<any>({ url: '/payroll', method: 'POST', data }),
  approve: (id: string) => request<any>({ url: `/payroll/${id}/approve`, method: 'POST', data: {} }),
  pay: (id: string, data?: any) => request<any>({ url: `/payroll/${id}/pay`, method: 'POST', data: data || {} }),
};

export const claimsExtApi = {
  attachments: (id: string) => request<any>({ url: `/claims/${id}/attachments`, method: 'GET' }),
  addAttachment: (id: string, data: any) => request<any>({ url: `/claims/${id}/attachments`, method: 'POST', data }),
  history: (id: string) => request<any>({ url: `/claims/${id}/history`, method: 'GET' }),
};

export const slaApi = {
  rules: (params?: Record<string, any>) => paginated<any>({ url: '/sla/rules', method: 'GET', params }),
  createRule: (data: any) => request<any>({ url: '/sla/rules', method: 'POST', data }),
  updateRule: (id: string, data: any) => request<any>({ url: `/sla/rules/${id}`, method: 'PUT', data }),
  deleteRule: (id: string) => request<any>({ url: `/sla/rules/${id}`, method: 'DELETE' }),
  violations: (params?: Record<string, any>) => paginated<any>({ url: '/sla/violations', method: 'GET', params }),
  updateViolation: (id: string, data: any) => request<any>({ url: `/sla/violations/${id}/status`, method: 'PATCH', data }),
  reports: () => request<any>({ url: '/sla/reports', method: 'GET' }),
};

export const fraudApi = {
  rules: (params?: Record<string, any>) => paginated<any>({ url: '/fraud/rules', method: 'GET', params }),
  createRule: (data: any) => request<any>({ url: '/fraud/rules', method: 'POST', data }),
  updateRule: (id: string, data: any) => request<any>({ url: `/fraud/rules/${id}`, method: 'PUT', data }),
  deleteRule: (id: string) => request<any>({ url: `/fraud/rules/${id}`, method: 'DELETE' }),
  alerts: (params?: Record<string, any>) => paginated<any>({ url: '/fraud/alerts', method: 'GET', params }),
  check: (data: any) => request<any>({ url: '/fraud/check', method: 'POST', data }),
  investigate: (id: string, data: any) => request<any>({ url: `/fraud/${id}/investigate`, method: 'POST', data }),
};

export const inventoryApi = {
  list: (params?: Record<string, any>) => paginated<any>({ url: '/inventory', method: 'GET', params }),
  getById: (id: string) => request<any>({ url: `/inventory/${id}`, method: 'GET' }),
  create: (data: any) => request<any>({ url: '/inventory', method: 'POST', data }),
  update: (id: string, data: any) => request<any>({ url: `/inventory/${id}`, method: 'PUT', data }),
  deactivate: (id: string) => request<any>({ url: `/inventory/${id}`, method: 'DELETE' }),
  adjustments: (params?: Record<string, any>) => paginated<any>({ url: '/inventory/adjustments', method: 'GET', params }),
  adjust: (data: any) => request<any>({ url: '/inventory/adjustments', method: 'POST', data }),
  reconciliations: (params?: Record<string, any>) => paginated<any>({ url: '/inventory/reconciliation', method: 'GET', params }),
  reconcile: (data: any) => request<any>({ url: '/inventory/reconciliation', method: 'POST', data }),
};

export const developerApi = {
  apiKeys: (params?: Record<string, any>) => paginated<any>({ url: '/developer/api-keys', method: 'GET', params }),
  createApiKey: (data: any) => request<any>({ url: '/developer/api-keys', method: 'POST', data }),
  revokeApiKey: (id: string) => request<any>({ url: `/developer/api-keys/${id}`, method: 'DELETE' }),
  webhooks: (params?: Record<string, any>) => paginated<any>({ url: '/developer/webhooks', method: 'GET', params }),
  getWebhook: (id: string) => request<any>({ url: `/developer/webhooks/${id}`, method: 'GET' }),
  createWebhook: (data: any) => request<any>({ url: '/developer/webhooks', method: 'POST', data }),
  updateWebhook: (id: string, data: any) => request<any>({ url: `/developer/webhooks/${id}`, method: 'PUT', data }),
  deleteWebhook: (id: string) => request<any>({ url: `/developer/webhooks/${id}`, method: 'DELETE' }),
  logs: (params?: Record<string, any>) => paginated<any>({ url: '/developer/logs', method: 'GET', params }),
};

export const securityApi = {
  events: (params?: Record<string, any>) => paginated<any>({ url: '/security/events', method: 'GET', params }),
  loginAttempts: (params?: Record<string, any>) => paginated<any>({ url: '/security/login-attempts', method: 'GET', params }),
  revokeAll: (userId?: string) => request<any>({ url: '/security/sessions/revoke-all', method: 'POST', data: userId ? { userId } : {} }),
};

export const backupApi = {
  list: (params?: Record<string, any>) => paginated<any>({ url: '/backups', method: 'GET', params }),
  create: (data: any) => request<any>({ url: '/backups', method: 'POST', data }),
};

export const jobsApi = {
  list: (params?: Record<string, any>) => paginated<any>({ url: '/jobs', method: 'GET', params }),
  getById: (id: string) => request<any>({ url: `/jobs/${id}`, method: 'GET' }),
  retry: (id: string) => request<any>({ url: `/jobs/${id}/retry`, method: 'POST', data: {} }),
};

export const systemOpsApi = {
  queues: () => request<any>({ url: '/system/queues', method: 'GET' }),
  errors: (params?: Record<string, any>) => paginated<any>({ url: '/system/errors', method: 'GET', params }),
  resolveError: (id: string) => request<any>({ url: `/system/errors/${id}/resolve`, method: 'PATCH', data: {} }),
};

export const auditExtApi = {
  getById: (id: string) => request<any>({ url: `/audit/${id}`, method: 'GET' }),
  exportCsv: (params?: Record<string, any>) => api.get('/audit/export', { params, responseType: 'blob' }).then((r) => r.data as Blob),
};

export default api;
