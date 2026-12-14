import { useQuery, useMutation, useQueryClient, UseQueryOptions, QueryClient, QueryCache, MutationCache, QueryClientConfig } from '@tanstack/react-query';
import { toast } from '@crosscart/ui';
import { useAuth } from '@crosscart/auth';
import { useSocket } from '@crosscart/socket';
import { useEffect, useState, useCallback, useRef } from 'react';
export { useMinWidth } from './use-min-width';
import { useNavigate } from 'react-router-dom';
import {
  authApi, usersApi, merchantsApi, parcelsApi, ridersApi, attendanceApi,
  pickupsApi, deliveriesApi, hubsApi, financeApi, supportApi, knowledgeApi,
  notificationsApi, reportingApi, routeApi, lockersApi, lockerBookingsApi, paymentsApi, uploadsApi, returnsApi, auditApi,
  settingsApi, codApi, integrationsApi, searchApi, opsApi, automationsApi, hubBookingsApi,
} from '@crosscart/api-client';

// ===== Query Client Factory =====
// Auth failures (401/403) are handled by the auth layer (logout/redirect),
// so they are not surfaced as toasts here.
function isAuthError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /\b(401|403)\b/.test(message) || /unauthorized|forbidden/i.test(message);
}

function handleQueryError(error: Error) {
  if (isAuthError(error)) return;
  toast({
    title: 'Request failed',
    description: error.message || 'Something went wrong. Please try again.',
    type: 'error',
  });
}

/**
 * Shared QueryClient factory: surfaces query/mutation errors via toast
 * (except auth errors) with sensible defaults (retry once, 30s staleTime).
 * Per-app `defaultOptions` are merged on top of the defaults.
 */
export function createQueryClient(options?: QueryClientConfig): QueryClient {
  const defaults = options?.defaultOptions ?? {};
  return new QueryClient({
    ...options,
    queryCache: new QueryCache({ onError: handleQueryError }),
    mutationCache: new MutationCache({ onError: handleQueryError }),
    defaultOptions: {
      queries: { retry: 1, staleTime: 30000, ...defaults.queries },
      mutations: { retry: 1, ...defaults.mutations },
    },
  });
}

// ===== Auth Hooks =====
export function useLogin() {
  const login = useAuth((s) => s.login);
  return useMutation({ mutationFn: ({ phone, password }: { phone: string; password: string }) => login(phone, password) });
}

export function useLogout() {
  const logout = useAuth((s) => s.logout);
  return useMutation({ mutationFn: () => logout() });
}

export function useCurrentUser() {
  return useAuth((s) => s.user);
}

export function useIsAuthenticated() {
  return useAuth((s) => s.isAuthenticated);
}

export function useAuthLoading() {
  return useAuth((s) => s.isLoading);
}

// ===== Setup Hooks =====
export function useIsSetupComplete() {
  return useQuery({
    queryKey: ['system-initialized'],
    queryFn: () => settingsApi.isInitialized(),
    staleTime: 5 * 60 * 1000,
  });
}

export function useSetup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ fullName, phone, password }: { fullName: string; phone: string; password: string }) =>
      authApi.setup({ fullName, phone, password }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['system-initialized'] });
    },
  });
}

export function useVerifyEmail() {
  return useMutation({
    mutationFn: (token: string) => authApi.verifyEmail(token),
    onSuccess: () => {
      // User state lives in the auth store, not react-query — refresh it so
      // `isVerified` flips without a re-login. No-op when logged out (the
      // verification link is typically opened from the email inbox).
      useAuth.getState().loadUser().catch(() => {});
    },
  });
}

export function useResendVerification() {
  return useMutation({
    mutationFn: (identifier: string) => authApi.resendVerification(identifier),
  });
}

// ===== User Hooks =====
export function useUsers(params?: Record<string, any>) {
  return useQuery({ queryKey: ['users', params], queryFn: () => usersApi.list(params) });
}

export function useUser(id: string) {
  return useQuery({ queryKey: ['users', id], queryFn: () => usersApi.getById(id), enabled: !!id });
}

export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (data: any) => usersApi.create(data), onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }) });
}

export function useDeleteUser() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => usersApi.delete(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }) });
}

export function useUpdateUser() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ id, data }: { id: string; data: any }) => usersApi.update(id, data), onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }) });
}

export function useAssignRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, role, hubId }: { id: string; role: string; hubId?: string }) => usersApi.assignRole(id, role, hubId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }),
  });
}

export function useAssignPermission() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ id, permission }: { id: string; permission: string }) => usersApi.assignPermission(id, permission), onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }) });
}

export function useRemovePermission() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ id, permission }: { id: string; permission: string }) => usersApi.removePermission(id, permission), onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }) });
}

export function useUserStats() {
  return useQuery({ queryKey: ['users', 'stats'], queryFn: () => usersApi.stats(), staleTime: 30 * 1000 });
}

export function useUserActivity(id: string, params?: Record<string, any>) {
  return useQuery({ queryKey: ['users', id, 'activity', params], queryFn: () => usersApi.activity(id, params), enabled: !!id });
}

// ===== Merchant Hooks =====
export function useMerchants(params?: Record<string, any>, options?: { enabled?: boolean }) {
  return useQuery({ queryKey: ['merchants', params], queryFn: () => merchantsApi.list(params), enabled: options?.enabled ?? true });
}

/** Lightweight merchant options for pickers; works for hub roles too. */
export function useMerchantLookup(params?: Record<string, any>, options?: { enabled?: boolean }) {
  return useQuery({ queryKey: ['merchants', 'lookup', params], queryFn: () => merchantsApi.lookup(params), enabled: options?.enabled ?? true });
}

export function useMerchant(id: string) {
  return useQuery({ queryKey: ['merchants', id], queryFn: () => merchantsApi.getById(id), enabled: !!id });
}

export function useMerchantProfile() {
  return useQuery({ queryKey: ['merchants', 'me', 'profile'], queryFn: () => merchantsApi.getMeProfile() });
}

export function useMyStores() {
  return useQuery({
    queryKey: ['merchant-stores'],
    queryFn: () => merchantsApi.getMyStores(),
    // Stores are the sender / pickup address; never show a stale list.
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });
}

export function useUpdateMerchant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ data }: { id: string; data: any }) => merchantsApi.updateMyProfile(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['merchants'] });
      qc.invalidateQueries({ queryKey: ['merchants', 'me', 'profile'] });
    },
  });
}

export function useMerchantApiKeys(id: string) {
  return useQuery({ queryKey: ['merchants', id, 'api-keys'], queryFn: () => merchantsApi.getApiKeys(id), enabled: !!id });
}

export function useCreateApiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ merchantId, data }: { merchantId: string; data: any }) => merchantsApi.createApiKey(merchantId, data),
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['merchants', v.merchantId, 'api-keys'] }),
  });
}

export function useRevokeApiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ merchantId, keyId }: { merchantId: string; keyId: string }) => merchantsApi.revokeApiKey(merchantId, keyId),
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['merchants', v.merchantId, 'api-keys'] }),
  });
}

export function useMerchantWebhooks(id: string) {
  return useQuery({ queryKey: ['merchants', id, 'webhooks'], queryFn: () => merchantsApi.getWebhooks(id), enabled: !!id });
}

export function useCreateWebhook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ merchantId, data }: { merchantId: string; data: any }) => merchantsApi.createWebhook(merchantId, data),
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['merchants', v.merchantId, 'webhooks'] }),
  });
}

export function useUpdateWebhook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ merchantId, webhookId, data }: { merchantId: string; webhookId: string; data: any }) => merchantsApi.updateWebhook(merchantId, webhookId, data),
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['merchants', v.merchantId, 'webhooks'] }),
  });
}

export function useDeleteWebhook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ merchantId, webhookId }: { merchantId: string; webhookId: string }) => merchantsApi.deleteWebhook(merchantId, webhookId),
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['merchants', v.merchantId, 'webhooks'] }),
  });
}

export function useWebhookDeliveries(id: string, webhookId: string, params?: Record<string, any>) {
  return useQuery({
    queryKey: ['merchants', id, 'webhooks', webhookId, 'deliveries', params],
    queryFn: () => merchantsApi.getWebhookDeliveries(id, webhookId, params),
    enabled: !!id && !!webhookId,
  });
}

export function useUploadDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ merchantId, documentType, file }: { merchantId: string; documentType: string; file: File }) => {
      const formData = new FormData();
      formData.append('documentType', documentType);
      formData.append('file', file);
      return merchantsApi.uploadDocument(merchantId, formData);
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['merchants', v.merchantId] }),
  });
}

export function useUploadFile() {
  return useMutation({
    mutationFn: ({ purpose, file }: { purpose: string; file: File }) => uploadsApi.upload(purpose, file),
  });
}

export function useMerchantWallet(id: string) {
  return useQuery({ queryKey: ['merchants', id, 'wallet'], queryFn: () => merchantsApi.getWallet(id), enabled: !!id });
}

export function useMerchantSettlements(id: string, params?: Record<string, any>) {
  const result = useQuery({ queryKey: ['merchants', id, 'settlements', params], queryFn: () => merchantsApi.getSettlements(id, params), enabled: !!id });
  return { data: result.data, isLoading: result.isLoading, isError: result.isError, refetch: result.refetch };
}

export function useMerchantInvoices(id: string, params?: Record<string, any>) {
  const result = useQuery({ queryKey: ['merchants', id, 'invoices', params], queryFn: () => merchantsApi.getInvoices(id, params), enabled: !!id });
  return { data: result.data, isLoading: result.isLoading, isError: result.isError, refetch: result.refetch };
}

export function useVerifyMerchant() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => merchantsApi.verify(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['merchants'] }) });
}

export function useRejectMerchant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) => merchantsApi.reject(id, reason),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['merchants'] }),
  });
}

export function useMerchantLabelDesign(id: string) {
  return useQuery({ queryKey: ['merchants', id, 'label-design'], queryFn: () => merchantsApi.getLabelDesign(id), enabled: !!id });
}

export function useMerchantDashboard(id: string) {
  return useQuery({ queryKey: ['merchants', id, 'dashboard'], queryFn: () => merchantsApi.getDashboard(id), enabled: !!id });
}

export function useMerchantEarnings(id: string) {
  const result = useQuery({ queryKey: ['merchants', id, 'earnings'], queryFn: () => merchantsApi.getEarningsSummary(id), enabled: !!id });
  return { data: result.data, isLoading: result.isLoading, isError: result.isError, refetch: result.refetch };
}

export function useMerchantAddresses(id: string) {
  return useQuery({ queryKey: ['merchants', id, 'addresses'], queryFn: () => merchantsApi.getAddresses(id), enabled: !!id });
}

export function useCreateAddress() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ merchantId, data }: { merchantId: string; data: any }) => merchantsApi.createAddress(merchantId, data),
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['merchants', v.merchantId, 'addresses'] }),
  });
}

export function useUpdateAddress() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ merchantId, addressId, data }: { merchantId: string; addressId: string; data: any }) => merchantsApi.updateAddress(merchantId, addressId, data),
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['merchants', v.merchantId, 'addresses'] }),
  });
}

export function useDeleteAddress() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ merchantId, addressId }: { merchantId: string; addressId: string }) => merchantsApi.deleteAddress(merchantId, addressId),
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['merchants', v.merchantId, 'addresses'] }),
  });
}

export function useSetDefaultAddress() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ merchantId, addressId }: { merchantId: string; addressId: string }) => merchantsApi.setDefaultAddress(merchantId, addressId),
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['merchants', v.merchantId, 'addresses'] }),
  });
}

// ===== Parcel Hooks =====
export function useParcels(params?: Record<string, any>) {
  return useQuery({ queryKey: ['parcels', params], queryFn: () => parcelsApi.list(params) });
}

export function useParcel(id: string) {
  return useQuery({ queryKey: ['parcels', id], queryFn: () => parcelsApi.getById(id), enabled: !!id });
}

export function useCreateParcel() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (data: any) => parcelsApi.create(data), onSuccess: () => qc.invalidateQueries({ queryKey: ['parcels'] }) });
}

export function useBulkCreateParcel() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (data: any[]) => parcelsApi.bulkCreate(data), onSuccess: () => qc.invalidateQueries({ queryKey: ['parcels'] }) });
}

export function useUpdateParcel() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ id, data }: { id: string; data: any }) => parcelsApi.update(id, data), onSuccess: () => qc.invalidateQueries({ queryKey: ['parcels'] }) });
}

export function useCancelParcel() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => parcelsApi.cancel(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['parcels'] }) });
}

export function useReturnParcel() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ id, ...data }: any) => parcelsApi.return(id, data), onSuccess: () => qc.invalidateQueries({ queryKey: ['parcels'] }) });
}

export function useParcelLabel() {
  return useMutation({ mutationFn: (id: string) => parcelsApi.generateLabel(id) });
}

export function useBulkParcelLabel() {
  return useMutation({ mutationFn: (ids: string[]) => parcelsApi.bulkLabels(ids) });
}

export function useTrackParcel(trackingNumber: string) {
  return useQuery({
    queryKey: ['parcels', 'tracking', trackingNumber],
    queryFn: () => parcelsApi.track(trackingNumber),
    enabled: !!trackingNumber,
    refetchInterval: 15000,
  });
}

export function useParcelScans(id: string) {
  return useQuery({ queryKey: ['parcels', id, 'scans'], queryFn: () => parcelsApi.getScans(id), enabled: !!id });
}

export function useParcelTimeline(trackingNumber: string) {
  return useQuery({
    queryKey: ['parcels', 'timeline', trackingNumber],
    queryFn: () => parcelsApi.getTimeline(trackingNumber),
    enabled: !!trackingNumber,
  });
}

export function useParcelActivity(id: string) {
  return useQuery({
    queryKey: ['parcels', id, 'activity'],
    queryFn: () => parcelsApi.getActivity(id),
    enabled: !!id,
  });
}

export function useParcelDeliveryStats(params?: Record<string, any>) {
  return useQuery({ queryKey: ['parcels', 'stats', params], queryFn: () => parcelsApi.deliveryStats(params) });
}

// ===== Rider Hooks =====
export function useRiders(params?: Record<string, any>) {
  return useQuery({ queryKey: ['riders', params], queryFn: () => ridersApi.list(params) });
}

export function useRider(id: string) {
  return useQuery({ queryKey: ['riders', id], queryFn: () => ridersApi.getById(id), enabled: !!id });
}

export function useCreateRider() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: any) => ridersApi.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['riders'] });
      qc.invalidateQueries({ queryKey: ['users'] });
    },
  });
}

export function useRiderPerformance(id: string) {
  return useQuery({ queryKey: ['riders', id, 'performance'], queryFn: () => ridersApi.getPerformance(id), enabled: !!id });
}

export function useRiderEarnings(id: string, params?: Record<string, any>) {
  return useQuery({ queryKey: ['riders', id, 'earnings', params], queryFn: () => ridersApi.getEarnings(id, params), enabled: !!id });
}

export function useRiderHeatmap(params?: Record<string, any>) {
  return useQuery({ queryKey: ['riders', 'heatmap', params], queryFn: () => ridersApi.heatmap(params) });
}

export function useRiderMe() {
  return useQuery({ queryKey: ['riders', 'me'], queryFn: () => ridersApi.me() });
}

export function useUpdateRiderStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (status: string) => ridersApi.updateStatus(status),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['riders', 'me'] }),
  });
}

export function useUpdateRiderProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: any) => ridersApi.updateMe(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['riders', 'me'] }),
  });
}

export function useUploadRiderDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ documentType, file }: { documentType: 'NID' | 'LICENSE'; file: File }) => {
      const formData = new FormData();
      formData.append('documentType', documentType);
      formData.append('file', file);
      return ridersApi.uploadDocument(formData);
    },
    onSuccess: (data) => qc.setQueryData(['riders', 'me'], data),
  });
}

export function useUploadRiderPhoto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      return ridersApi.uploadPhoto(formData);
    },
    onSuccess: (data) => qc.setQueryData(['riders', 'me'], data),
  });
}

export function useUpdateRiderSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (settings: Record<string, any>) => ridersApi.updateSettings(settings),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['riders', 'me'] }),
  });
}

export function useAllWithdrawals(params?: Record<string, any>) {
  return useQuery({ queryKey: ['riders', 'withdrawals', params], queryFn: () => ridersApi.listAllWithdrawals(params) });
}

export function useApproveWithdrawal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => ridersApi.approveWithdrawal(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['riders', 'withdrawals'] }),
  });
}

export function useRejectWithdrawal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, note }: { id: string; note: string }) => ridersApi.rejectWithdrawal(id, note),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['riders', 'withdrawals'] }),
  });
}

export function useProcessWithdrawal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => ridersApi.processWithdrawal(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['riders', 'withdrawals'] }),
  });
}

export function useUpdateRiderLocation() {
  return useMutation({ mutationFn: (data: any) => ridersApi.updateMyLocation(data) });
}

export function useRiderWallet() {
  return useQuery({ queryKey: ['riders', 'me', 'wallet'], queryFn: () => ridersApi.getWallet() });
}

export function useRiderWithdraw() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: any) => ridersApi.withdraw(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['riders', 'me', 'wallet'] });
      qc.invalidateQueries({ queryKey: ['riders', 'me', 'withdrawals'] });
      qc.invalidateQueries({ queryKey: ['riders', 'me'] });
    },
  });
}

export function useRiderWithdrawals(params?: Record<string, any>) {
  return useQuery({ queryKey: ['riders', 'me', 'withdrawals', params], queryFn: () => ridersApi.getWithdrawals(params) });
}

export function useRiderCodSummary(riderId: string) {
  return useQuery({ queryKey: ['finance', 'rider-cod-summary', riderId], queryFn: () => financeApi.getRiderCodSummary(riderId), enabled: !!riderId });
}

export function useCreateRiderDeposit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: any) => financeApi.createRiderDeposit(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['finance', 'rider-deposits'] });
      qc.invalidateQueries({ queryKey: ['finance', 'rider-cod-summary'] });
    },
  });
}

export function useApproveRiderDeposit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => financeApi.approveRiderDeposit(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['finance', 'rider-deposits'] }),
  });
}

export function useRejectRiderDeposit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, note }: { id: string; note: string }) => financeApi.rejectRiderDeposit(id, note),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['finance', 'rider-deposits'] }),
  });
}

export function useRiderDeposits(params?: Record<string, any>) {
  return useQuery({ queryKey: ['finance', 'rider-deposits', params], queryFn: () => financeApi.listRiderDeposits(params) });
}

// ===== Pickup Hooks =====
export function usePickups(params?: Record<string, any>) {
  return useQuery({ queryKey: ['pickups', params], queryFn: () => pickupsApi.list(params) });
}

export function usePickup(id: string) {
  return useQuery({ queryKey: ['pickups', id], queryFn: () => pickupsApi.getById(id), enabled: !!id });
}

export function useMyPickups(params?: Record<string, any>) {
  return useQuery({ queryKey: ['pickups', 'my', params], queryFn: () => pickupsApi.my(params) });
}

export function useCreatePickup() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (data: any) => pickupsApi.create(data), onSuccess: () => qc.invalidateQueries({ queryKey: ['pickups'] }) });
}

export function useAssignPickup() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ id, ...data }: any) => pickupsApi.assign(id, data), onSuccess: () => qc.invalidateQueries({ queryKey: ['pickups'] }) });
}

export function useAcceptPickup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => pickupsApi.accept(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pickups'] }),
  });
}

export function useRejectPickup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => pickupsApi.reject(id, reason),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pickups'] }),
  });
}

export function useCompletePickup() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ id, ...data }: any) => pickupsApi.complete(id, data), onSuccess: () => qc.invalidateQueries({ queryKey: ['pickups'] }) });
}

export function useCancelPickup() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => pickupsApi.cancel(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['pickups'] }) });
}

export function useScanPickup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: any) => pickupsApi.scan(id, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pickups'] }),
  });
}

// ===== Delivery Hooks =====
export function useMyDeliveries(params?: Record<string, any>) {
  return useQuery({ queryKey: ['deliveries', 'my', params], queryFn: () => deliveriesApi.myDeliveries(params) });
}

export function useAvailableDeliveries(params?: Record<string, any>) {
  return useQuery({ queryKey: ['deliveries', 'available', params], queryFn: () => deliveriesApi.availableDeliveries(params) });
}

export function useAvailableDelivery(parcelId: string) {
  return useQuery({
    queryKey: ['deliveries', 'available', parcelId],
    queryFn: () => deliveriesApi.availableDelivery(parcelId),
    enabled: !!parcelId,
  });
}

export function useVerifyDeliveryOtp() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ id, ...data }: any) => deliveriesApi.verifyOtp(id, data), onSuccess: () => qc.invalidateQueries({ queryKey: ['deliveries'] }) });
}

export function useRegenerateDeliveryOtp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deliveriesApi.regenerateOtp(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['deliveries'] }),
  });
}

export function useDeliveryScan() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (data: any) => deliveriesApi.scan(data), onSuccess: () => qc.invalidateQueries({ queryKey: ['deliveries'] }) });
}

export function useAssignDelivery() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: any) => deliveriesApi.assign(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['deliveries'] });
      qc.invalidateQueries({ queryKey: ['parcels'] });
    },
  });
}

export function useStartDelivery() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => deliveriesApi.start(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['deliveries'] }) });
}

export function useConfirmDelivery() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ id, ...data }: any) => deliveriesApi.confirm(id, data), onSuccess: () => qc.invalidateQueries({ queryKey: ['deliveries'] }) });
}

export function useFailDelivery() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ id, ...data }: any) => deliveriesApi.fail(id, data), onSuccess: () => qc.invalidateQueries({ queryKey: ['deliveries'] }) });
}

export function useScheduleRedelivery() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ id, ...data }: any) => deliveriesApi.redeliver(id, data), onSuccess: () => qc.invalidateQueries({ queryKey: ['deliveries'] }) });
}

// ===== Finance Hooks =====
export function useSettlements(params?: Record<string, any>) {
  return useQuery({ queryKey: ['settlements', params], queryFn: () => financeApi.listSettlements(params) });
}

export function useRefunds(params?: Record<string, any>) {
  return useQuery({ queryKey: ['finance', 'refunds', params], queryFn: () => financeApi.listRefunds(params) });
}

export function useCreateRefund() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { parcelId: string; amount: number; reason: string }) => financeApi.createRefund(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['finance', 'refunds'] }),
  });
}

export function useApproveRefund() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => financeApi.approveRefund(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['finance', 'refunds'] });
      qc.invalidateQueries({ queryKey: ['settlements'] });
    },
  });
}

export function useRejectRefund() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, note }: { id: string; note?: string }) => financeApi.rejectRefund(id, note),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['finance', 'refunds'] }),
  });
}

export function useProcessRefund() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => financeApi.processRefund(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['finance', 'refunds'] });
      qc.invalidateQueries({ queryKey: ['settlements'] });
    },
  });
}

export function useWalletTransactions(params?: Record<string, any>) {
  return useQuery({
    queryKey: ['finance', 'wallet-transactions', params],
    queryFn: () => financeApi.listWalletTransactions(params),
  });
}

export function useMerchantWallets(params?: Record<string, any>) {
  return useQuery({
    queryKey: ['finance', 'merchant-wallets', params],
    queryFn: () => financeApi.listMerchantWallets(params),
  });
}

export function useTopUpMerchantWallet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ merchantId, data }: { merchantId: string; data: { amount: number; method?: string; reference?: string; note?: string } }) =>
      financeApi.topUpMerchantWallet(merchantId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['finance', 'merchant-wallets'] });
      qc.invalidateQueries({ queryKey: ['finance', 'wallet-transactions'] });
    },
  });
}

export function useAdjustMerchantWallet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ merchantId, data }: { merchantId: string; data: { amount: number; type: 'ADMIN_ADJUST' | 'ADMIN_DEDUCT'; reason: string } }) =>
      financeApi.adjustMerchantWallet(merchantId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['finance', 'merchant-wallets'] });
      qc.invalidateQueries({ queryKey: ['finance', 'wallet-transactions'] });
    },
  });
}

export function useExpenses(params?: Record<string, any>) {
  return useQuery({ queryKey: ['finance', 'expenses', params], queryFn: () => financeApi.listExpenses(params) });
}

export function useCreateExpense() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: any) => financeApi.createExpense(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['finance', 'expenses'] }),
  });
}

export function useReviewExpense() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: { decision: 'APPROVED' | 'REJECTED'; note?: string } }) =>
      financeApi.reviewExpense(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['finance', 'expenses'] });
      qc.invalidateQueries({ queryKey: ['finance', 'reports', 'financial'] });
    },
  });
}

export function useReconciliation(params?: Record<string, any>) {
  return useQuery({ queryKey: ['finance', 'reconciliation', params], queryFn: () => financeApi.listReconciliation(params) });
}

export function useImportReconciliation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (rows: any[]) => financeApi.importReconciliation(rows),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['finance', 'reconciliation'] }),
  });
}

export function useMatchReconciliation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: { type: 'SETTLEMENT' | 'PAYMENT' | 'REFUND'; targetId: string } }) =>
      financeApi.matchReconciliation(id, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['finance', 'reconciliation'] }),
  });
}

export function useIgnoreReconciliation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => financeApi.ignoreReconciliation(id, reason),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['finance', 'reconciliation'] }),
  });
}

export function usePaySettlementPartial() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: { amount: number; paymentMethod: string; paymentReference?: string; note?: string } }) =>
      financeApi.paySettlementPartial(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['settlements'] });
      qc.invalidateQueries({ queryKey: ['finance', 'wallet-transactions'] });
    },
  });
}

export function useSettlementDisputes(params?: Record<string, any>) {
  return useQuery({ queryKey: ['finance', 'settlement-disputes', params], queryFn: () => financeApi.listSettlementDisputes(params) });
}

export function useCreateSettlementDispute() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => financeApi.createSettlementDispute(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['finance', 'settlement-disputes'] });
      qc.invalidateQueries({ queryKey: ['settlements'] });
    },
  });
}

export function useResolveSettlementDispute() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: { status: 'UNDER_REVIEW' | 'RESOLVED' | 'REJECTED'; resolutionNote: string } }) =>
      financeApi.resolveSettlementDispute(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['finance', 'settlement-disputes'] });
      qc.invalidateQueries({ queryKey: ['settlements'] });
    },
  });
}

export function useGatewayReport(params?: Record<string, any>) {
  return useQuery({ queryKey: ['finance', 'reports', 'gateway', params], queryFn: () => financeApi.gatewayReport(params) });
}

export function usePayoutBatches(params?: Record<string, any>) {
  return useQuery({ queryKey: ['finance', 'payout-batches', params], queryFn: () => financeApi.listPayoutBatches(params) });
}

export function useSettlement(id: string) {
  return useQuery({ queryKey: ['settlements', id], queryFn: () => financeApi.getSettlementById(id), enabled: !!id });
}

export function useCreateSettlement() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (data: any) => financeApi.createSettlement(data), onSuccess: () => qc.invalidateQueries({ queryKey: ['settlements'] }) });
}

export function useApproveSettlement() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => financeApi.approveSettlement(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['settlements'] }) });
}

export function useProcessSettlement() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ id, ...data }: any) => financeApi.processSettlement(id, data), onSuccess: () => qc.invalidateQueries({ queryKey: ['settlements'] }) });
}

export function useRevenueReport(params?: Record<string, any>) {
  return useQuery({ queryKey: ['reports', 'revenue', params], queryFn: () => financeApi.revenueReport(params) });
}

export function useCodSummary(params?: Record<string, any>) {
  return useQuery({ queryKey: ['reports', 'cod', params], queryFn: () => financeApi.codSummary(params) });
}

export function useCommissionRules(params?: Record<string, any>) {
  return useQuery({ queryKey: ['finance', 'commission-rules', params], queryFn: () => financeApi.listCommissionRules(params) });
}

export function useCreateCommissionRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: any) => financeApi.createCommissionRule(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['finance', 'commission-rules'] }),
  });
}

export function useUpdateCommissionRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => financeApi.updateCommissionRule(id, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['finance', 'commission-rules'] }),
  });
}

export function useToggleCommissionRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => financeApi.toggleCommissionRule(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['finance', 'commission-rules'] }),
  });
}

export function useMerchantCommissionReport(params?: Record<string, any>) {
  return useQuery({ queryKey: ['finance', 'reports', 'merchant-commissions', params], queryFn: () => financeApi.merchantCommissionReport(params) });
}

export function useRiderCommissionReport(params?: Record<string, any>) {
  return useQuery({ queryKey: ['finance', 'reports', 'rider-commissions', params], queryFn: () => financeApi.riderCommissionReport(params) });
}

export function useFinanceInvoices(params?: Record<string, any>) {
  return useQuery({ queryKey: ['finance', 'invoices', params], queryFn: () => financeApi.listInvoices(params) });
}

export function useGenerateInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: any) => financeApi.generateInvoice(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['finance', 'invoices'] }),
  });
}

export function useFinancialReport(params?: Record<string, any>) {
  return useQuery({ queryKey: ['finance', 'reports', 'financial', params], queryFn: () => financeApi.financialReport(params) });
}

export function useTaxReport(params?: Record<string, any>) {
  return useQuery({ queryKey: ['finance', 'reports', 'tax', params], queryFn: () => financeApi.taxReport(params) });
}

// ===== Payment Hooks =====
export function usePayments(params?: Record<string, any>) {
  return useQuery({ queryKey: ['payments', params], queryFn: () => paymentsApi.list(params) });
}

export function usePayment(id: string) {
  return useQuery({ queryKey: ['payments', id], queryFn: () => paymentsApi.getById(id), enabled: !!id });
}

// ===== Support Hooks =====
export function useTickets(params?: Record<string, any>) {
  return useQuery({ queryKey: ['tickets', params], queryFn: () => supportApi.listTickets(params) });
}

export function useTicket(id: string) {
  return useQuery({ queryKey: ['tickets', id], queryFn: () => supportApi.getTicket(id), enabled: !!id });
}

export function useCreateTicket() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (data: any) => supportApi.createTicket(data), onSuccess: () => qc.invalidateQueries({ queryKey: ['tickets'] }) });
}

export function useAssignTicket() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ id, ...data }: any) => supportApi.assignTicket(id, data), onSuccess: () => qc.invalidateQueries({ queryKey: ['tickets'] }) });
}

export function useAddTicketMessage() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ id, ...data }: any) => supportApi.addMessage(id, data), onSuccess: () => qc.invalidateQueries({ queryKey: ['tickets'] }) });
}

export function useResolveTicket() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ id, ...data }: any) => supportApi.resolveTicket(id, data), onSuccess: () => qc.invalidateQueries({ queryKey: ['tickets'] }) });
}

export function useEscalateTicket() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => supportApi.escalateTicket(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['tickets'] }) });
}

export function useCloseTicket() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => supportApi.closeTicket(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['tickets'] }) });
}

export function useReopenTicket() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => supportApi.reopenTicket(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['tickets'] }) });
}

export function useSupportAgents() {
  return useQuery({ queryKey: ['support', 'agents'], queryFn: () => supportApi.listAgents() });
}

export function useSupportStats() {
  return useQuery({ queryKey: ['support', 'stats'], queryFn: () => supportApi.getStats() });
}

export function useSupportReports(params?: Record<string, any>) {
  return useQuery({ queryKey: ['support', 'reports', params], queryFn: () => supportApi.getReports(params) });
}

export function useSupportSla() {
  return useQuery({ queryKey: ['support', 'sla'], queryFn: () => supportApi.getSlaOverview() });
}

export function useAddTicketAttachment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => supportApi.addAttachment(id, data),
    onSuccess: (_res, vars) => qc.invalidateQueries({ queryKey: ['tickets', vars.id] }),
  });
}

export function useRateTicket() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => supportApi.rateTicket(id, data),
    onSuccess: (_res, vars) => qc.invalidateQueries({ queryKey: ['tickets', vars.id] }),
  });
}

export function useTicketRating(id: string) {
  return useQuery({ queryKey: ['ticket', id, 'rating'], queryFn: () => supportApi.getRating(id), enabled: !!id });
}

export function useExportSupportTickets() {
  return useMutation({ mutationFn: (params?: Record<string, any>) => supportApi.exportTickets(params) });
}

// ===== Knowledge Base Hooks =====
export function useKnowledgeArticles(params?: Record<string, any>) {
  return useQuery({ queryKey: ['knowledge', params], queryFn: () => knowledgeApi.listArticles(params) });
}

export function useKnowledgeArticle(id: string) {
  return useQuery({ queryKey: ['knowledge', id], queryFn: () => knowledgeApi.getArticle(id), enabled: !!id });
}

export function useCreateKnowledgeArticle() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (data: any) => knowledgeApi.createArticle(data), onSuccess: () => qc.invalidateQueries({ queryKey: ['knowledge'] }) });
}

export function useUpdateKnowledgeArticle() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ id, ...data }: any) => knowledgeApi.updateArticle(id, data), onSuccess: () => qc.invalidateQueries({ queryKey: ['knowledge'] }) });
}

export function useDeleteKnowledgeArticle() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => knowledgeApi.deleteArticle(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['knowledge'] }) });
}

// ===== Notification Hooks =====
export function useNotifications(params?: Record<string, any>) {
  return useQuery({ queryKey: ['notifications', params], queryFn: () => notificationsApi.list(params) });
}

export function useUnreadCount() {
  return useQuery({ queryKey: ['notifications', 'unread-count'], queryFn: () => notificationsApi.unreadCount(), refetchInterval: 30000 });
}

export function useMarkNotificationRead() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => notificationsApi.markRead(id), onSuccess: () => { qc.invalidateQueries({ queryKey: ['notifications'] }); qc.invalidateQueries({ queryKey: ['notifications', 'unread-count'] }); } });
}

export function useMarkAllNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: () => notificationsApi.markAllRead(), onSuccess: () => { qc.invalidateQueries({ queryKey: ['notifications'] }); qc.invalidateQueries({ queryKey: ['notifications', 'unread-count'] }); } });
}

export function useNotificationTemplates() {
  return useQuery({ queryKey: ['notifications', 'templates'], queryFn: () => notificationsApi.templates() });
}

// ===== Dashboard Hook =====
export function useDashboardKpi(params?: Record<string, any>) {
  return useQuery({ queryKey: ['dashboard', 'kpi', params], queryFn: () => reportingApi.kpi(params) });
}

// ===== Global search & command center =====
export function useGlobalSearch(query: string, limit = 5) {
  return useQuery({
    queryKey: ['global-search', query, limit],
    queryFn: () => searchApi.global(query, { limit }),
    enabled: query.trim().length >= 2,
    staleTime: 10_000,
  });
}

export function useOpsToday() {
  return useQuery({
    queryKey: ['ops', 'today'],
    queryFn: () => opsApi.today(),
    // A 404 means the deployed API predates this endpoint; fail fast so the
    // Command Center can switch to its compatibility snapshot.
    retry: false,
    refetchInterval: 30_000,
  });
}

export function useAutomationHealth() {
  return useQuery({
    queryKey: ['automations', 'health'],
    queryFn: () => automationsApi.health(),
    // Older API builds return 404 for this endpoint; do not retry in a loop.
    retry: false,
    refetchInterval: 60_000,
  });
}

export function useParcelFullTimeline(id: string) {
  return useQuery({
    queryKey: ['parcels', id, 'timeline-full'],
    queryFn: () => parcelsApi.getParcelTimeline(id),
    enabled: !!id,
  });
}

export function useRiderCashLedger(id: string) {
  return useQuery({
    queryKey: ['riders', id, 'cash-ledger'],
    queryFn: () => ridersApi.getCashLedger(id),
    enabled: !!id,
  });
}

export function useMerchantHealth(id: string) {
  return useQuery({
    queryKey: ['merchants', id, 'health'],
    queryFn: () => merchantsApi.getHealth(id),
    enabled: !!id,
  });
}

// ===== Hub Hooks =====
export function useHubs(params?: Record<string, any>) {
  return useQuery({ queryKey: ['hubs', params], queryFn: () => hubsApi.list(params) });
}

/**
 * Destination hubs for manifests / outbound transfers. Unlike `useHubs`, this
 * is not hub-scoped for hub staff: it returns every other active hub so the
 * destination dropdown is never empty for a hub manager / operator.
 */
export function useTransferDestinations(params?: { excludeHubId?: string }) {
  return useQuery({
    queryKey: ['hubs', 'transfer-destinations', params],
    queryFn: () => hubsApi.listTransferDestinations(params),
  });
}

export function useHub(id: string) {
  return useQuery({ queryKey: ['hubs', id], queryFn: () => hubsApi.getById(id), enabled: !!id });
}

export function useHubInventory(id: string) {
  return useQuery({ queryKey: ['hubs', id, 'inventory'], queryFn: () => hubsApi.getInventory(id), enabled: !!id });
}

export function useHubStats(id: string) {
  return useQuery({ queryKey: ['hubs', id, 'stats'], queryFn: () => hubsApi.getStats(id), enabled: !!id });
}

export function useHubCodSummary(id: string) {
  return useQuery({ queryKey: ['hubs', id, 'cod-summary'], queryFn: () => hubsApi.getCodSummary(id), enabled: !!id });
}

export function useHubDeliveries(params?: Record<string, any>) {
  // `enabled: false` callers (e.g. an admin who has not picked a hub yet) skip
  // the request entirely instead of firing a doomed 400.
  const { enabled, ...rest } = (params ?? {}) as Record<string, any>;
  return useQuery({
    queryKey: ['deliveries', rest],
    queryFn: () => deliveriesApi.listByHub(rest),
    ...(enabled === false ? { enabled: false } : {}),
  });
}

export function useHubDeliveryStats(params?: Record<string, any>) {
  return useQuery({
    queryKey: ['deliveries', 'hub-stats', params],
    queryFn: () => deliveriesApi.statsByHub(params),
    enabled: Boolean(params?.hubId),
    retry: false,
  });
}

/**
 * Compatibility counters for API builds that predate `/deliveries/stats`.
 * Only runs after the stats endpoint fails, and derives today's numbers from
 * four small paginated list calls.
 */
export function useHubDeliveryStatsFallback(params?: Record<string, any>, enabled = false) {
  const base = { hubId: params?.hubId, limit: 1 };
  const assigned = useQuery({
    queryKey: ['deliveries', 'count', 'ASSIGNED', params?.hubId],
    queryFn: () => deliveriesApi.listByHub({ ...base, status: 'ASSIGNED' }),
    enabled: enabled && Boolean(params?.hubId),
  });
  const inTransit = useQuery({
    queryKey: ['deliveries', 'count', 'IN_TRANSIT', params?.hubId],
    queryFn: () => deliveriesApi.listByHub({ ...base, status: 'IN_TRANSIT' }),
    enabled: enabled && Boolean(params?.hubId),
  });
  const delivered = useQuery({
    queryKey: ['deliveries', 'count', 'DELIVERED', params?.hubId],
    queryFn: () => deliveriesApi.listByHub({ ...base, status: 'DELIVERED' }),
    enabled: enabled && Boolean(params?.hubId),
  });
  const failed = useQuery({
    queryKey: ['deliveries', 'count', 'FAILED', params?.hubId],
    queryFn: () => deliveriesApi.listByHub({ ...base, status: 'FAILED' }),
    enabled: enabled && Boolean(params?.hubId),
  });

  const rows = [assigned, inTransit, delivered, failed];
  if (!enabled || rows.some((row) => row.isError || row.data === undefined)) {
    return { data: undefined, refetch: () => rows.forEach((row) => row.refetch()) };
  }

  return {
    data: {
      assigned: assigned.data?.meta?.total ?? 0,
      inTransit: inTransit.data?.meta?.total ?? 0,
      active: (assigned.data?.meta?.total ?? 0) + (inTransit.data?.meta?.total ?? 0),
      deliveredToday: delivered.data?.meta?.total ?? 0,
      failedToday: failed.data?.meta?.total ?? 0,
      total: (assigned.data?.meta?.total ?? 0)
        + (inTransit.data?.meta?.total ?? 0)
        + (delivered.data?.meta?.total ?? 0)
        + (failed.data?.meta?.total ?? 0),
    },
    refetch: () => rows.forEach((row) => row.refetch()),
  };
}

export function useAutoAssignDelivery() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { parcelId: string; hubId?: string }) => deliveriesApi.autoAssign(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['deliveries'] });
      qc.invalidateQueries({ queryKey: ['parcels'] });
    },
  });
}

export function useReassignDelivery() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { assignmentId: string; riderId?: string }) => deliveriesApi.reassign(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['deliveries'] });
      qc.invalidateQueries({ queryKey: ['parcels'] });
    },
  });
}

export function useAuditLogs(params?: Record<string, any>) {
  return useQuery({ queryKey: ['audit', params], queryFn: () => auditApi.list(params) });
}

export function useParcelScanCaptures(parcelId: string) {
  return useQuery({
    queryKey: ['parcels', parcelId, 'scan-captures'],
    queryFn: () => parcelsApi.getScanCaptures(parcelId),
    enabled: !!parcelId,
  });
}

export function useHubScanCaptures(hubId: string, parcelIds: string[]) {
  const key = parcelIds.join(',');
  return useQuery({
    queryKey: ['hubs', hubId, 'scan-captures', key],
    queryFn: () => hubsApi.scanCaptures(hubId, parcelIds),
    enabled: !!hubId && parcelIds.length > 0,
  });
}

export function useCreateScanCapture() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ hubId, ...data }: { hubId: string; scanEventId: string; photo: string; parcelId?: string; trackingNumber?: string; latitude?: number; longitude?: number }) =>
      hubsApi.createScanCapture(hubId, data),
    onSuccess: (capture: any) => {
      qc.invalidateQueries({ queryKey: ['hubs', capture.hubId, 'scan-captures'] });
      qc.invalidateQueries({ queryKey: ['parcels', capture.parcelId, 'scan-captures'] });
    },
  });
}

export function useHubScans(id: string, params?: Record<string, any>) {
  return useQuery({ queryKey: ['hubs', id, 'scans', params], queryFn: () => hubsApi.getScans(id, params), enabled: !!id });
}

export function useSortParcels() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ hubId, parcelIds, ...evidence }: { hubId: string; parcelIds: string[]; photo?: string; latitude?: number; longitude?: number }) => hubsApi.sortParcels(hubId, { parcelIds, ...evidence }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['parcels'] });
      qc.invalidateQueries({ queryKey: ['hubs'] });
    },
  });
}

export function useScanInbound() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ hubId, parcelIds, ...evidence }: { hubId: string; parcelIds: string[]; photo?: string; latitude?: number; longitude?: number }) => hubsApi.scanInbound(hubId, { parcelIds, ...evidence }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['hubs'] });
      qc.invalidateQueries({ queryKey: ['parcels'] });
    },
  });
}

export function useScanOutbound() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ hubId, parcelIds, ...evidence }: { hubId: string; parcelIds: string[]; destinationHubId?: string; photo?: string; latitude?: number; longitude?: number }) => hubsApi.scanOutbound(hubId, { parcelIds, ...evidence }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['hubs'] });
      qc.invalidateQueries({ queryKey: ['parcels'] });
    },
  });
}

export function useManifests(params?: Record<string, any>) {
  return useQuery({ queryKey: ['manifests', params], queryFn: () => hubsApi.listManifests(params) });
}

export function useReturns(params?: Record<string, any>) {
  return useQuery({ queryKey: ['returns', params], queryFn: () => returnsApi.list(params) });
}

export function useHubBookings(params?: Record<string, any>) {
  return useQuery({ queryKey: ['hub-bookings', params], queryFn: () => hubBookingsApi.listAll(params) });
}

export function useCompleteHubBooking() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => hubBookingsApi.complete(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['hub-bookings'] }),
  });
}

export function useManifest(id: string) {
  return useQuery({ queryKey: ['manifests', id], queryFn: () => hubsApi.getManifest(id), enabled: !!id });
}

export function useCreateManifest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ hubId, ...data }: any) => hubsApi.createManifest(hubId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['manifests'] });
      qc.invalidateQueries({ queryKey: ['hubs'] });
      qc.invalidateQueries({ queryKey: ['parcels'] });
    },
  });
}

export function useDispatchManifest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ manifestId, ...data }: any) => hubsApi.dispatchManifest(manifestId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['manifests'] });
      qc.invalidateQueries({ queryKey: ['hubs'] });
      qc.invalidateQueries({ queryKey: ['parcels'] });
    },
  });
}

export function useReceiveManifest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ manifestId, ...data }: any) => hubsApi.receiveManifest(manifestId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['manifests'] });
      qc.invalidateQueries({ queryKey: ['hubs'] });
      qc.invalidateQueries({ queryKey: ['parcels'] });
    },
  });
}

export function useVerifyManifest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (manifestId: string) => hubsApi.verifyManifest(manifestId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['manifests'] });
      qc.invalidateQueries({ queryKey: ['hubs'] });
    },
  });
}

// ===== Locker Hooks =====
export function useLockers(params?: Record<string, any>) {
  return useQuery({ queryKey: ['lockers', params], queryFn: () => lockersApi.list(params) });
}

export function useLocker(id: string) {
  return useQuery({ queryKey: ['lockers', id], queryFn: () => lockersApi.getById(id), enabled: !!id });
}

export function useLockerOccupancy() {
  return useQuery({ queryKey: ['lockers', 'stats', 'occupancy'], queryFn: () => lockersApi.occupancyStats() });
}

export function useCreateLocker() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: any) => lockersApi.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lockers'] });
      qc.invalidateQueries({ queryKey: ['lockers', 'stats', 'occupancy'] });
    },
  });
}

export function useUpdateLocker() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => lockersApi.update(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lockers'] });
      qc.invalidateQueries({ queryKey: ['lockers', 'stats', 'occupancy'] });
    },
  });
}

export function useDeleteLocker() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => lockersApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lockers'] });
      qc.invalidateQueries({ queryKey: ['lockers', 'stats', 'occupancy'] });
    },
  });
}

export function useAvailableLockers(params?: Record<string, any>) {
  return useQuery({
    queryKey: ['locker-bookings', 'available', params],
    queryFn: () => lockerBookingsApi.available(params),
  });
}

export function useLockerBookings(params?: Record<string, any>) {
  return useQuery({
    queryKey: ['locker-bookings', 'mine', params],
    queryFn: () => lockerBookingsApi.list(params),
  });
}

export function useAdminLockerBookings(params?: Record<string, any>) {
  return useQuery({
    queryKey: ['locker-bookings', 'admin', params],
    queryFn: () => lockerBookingsApi.adminList(params),
  });
}

export function useRiderParcelLockerBookings(parcelId: string) {
  return useQuery({
    queryKey: ['locker-bookings', 'rider-parcel', parcelId],
    queryFn: () => lockerBookingsApi.riderParcelBookings(parcelId),
    enabled: !!parcelId,
  });
}

export function useRiderLockerAuthorization() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (bookingId: string) => lockerBookingsApi.riderAuthorization(bookingId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['locker-bookings'] }),
  });
}

export function useCancelLockerBooking() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      lockerBookingsApi.cancel(id, reason),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['locker-bookings'] });
      qc.invalidateQueries({ queryKey: ['lockers'] });
      qc.invalidateQueries({ queryKey: ['parcels'] });
    },
  });
}

export function useReleaseExpiredLockerBookings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => lockerBookingsApi.releaseExpired(),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['locker-bookings'] });
      qc.invalidateQueries({ queryKey: ['lockers'] });
    },
  });
}

export function useUpdateLockerCompartments() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, compartments }: { id: string; compartments: Array<{ id: string; size?: string; isActive?: boolean }> }) =>
      lockersApi.updateCompartments(id, compartments),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lockers'] });
      qc.invalidateQueries({ queryKey: ['lockers', 'stats', 'occupancy'] });
    },
  });
}

export function useUpdateLockerStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => lockersApi.updateStatus(id, status),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lockers'] });
      qc.invalidateQueries({ queryKey: ['lockers', 'stats', 'occupancy'] });
    },
  });
}

// ===== Socket Hook =====
export function useSocketEvent<T = any>(event: string, handler: (data: T) => void) {
  const socket = useSocket();
  useEffect(() => {
    if (!socket) return;
    socket.on(event, handler);
    return () => { socket.off(event, handler); };
  }, [socket, event, handler]);
}

// ===== Realtime Hooks =====
const NOTIFICATION_EVENTS = [
  'parcel.created',
  'parcel.pickedup',
  'parcel.delivered',
  'parcel.cancelled',
  'parcel.returned',
  'pickup.assigned',
  'pickup.completed',
  'return.assigned',
  'return.processed',
  'payment.completed',
  'notification:new',
  'notification:read',
];

const PARCEL_EVENTS = ['parcel.created', 'parcel.pickedup', 'parcel.delivered', 'parcel.cancelled', 'parcel.returned', 'return.processed'];

export function useRealtimeParcelStatus(trackingNumber: string) {
  const [currentStatus, setCurrentStatus] = useState<any>(null);
  const queryClient = useQueryClient();

  useSocketEvent('parcel:status-update', (data: { trackingNumber: string; status: string }) => {
    if (data.trackingNumber === trackingNumber) {
      setCurrentStatus(data);
      queryClient.invalidateQueries({ queryKey: ['parcels', 'tracking', trackingNumber] });
    }
  });

  for (const event of PARCEL_EVENTS) {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useSocketEvent(event, (data: any) => {
      const payload = data?.payload ?? data;
      if (payload?.trackingNumber === trackingNumber) {
        setCurrentStatus({ trackingNumber, status: payload.status || event, event });
        queryClient.invalidateQueries({ queryKey: ['parcels', 'tracking', trackingNumber] });
      }
    });
  }

  return currentStatus;
}

export function useRealtimeNotifications() {
  const queryClient = useQueryClient();

  for (const event of NOTIFICATION_EVENTS) {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useSocketEvent(event, () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['notifications', 'unread-count'] });
    });
  }
}

export function useRealtimeParcels() {
  const queryClient = useQueryClient();

  for (const event of PARCEL_EVENTS) {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useSocketEvent(event, () => {
      queryClient.invalidateQueries({ queryKey: ['parcels'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['notifications', 'unread-count'] });
    });
  }
}

export function useRealtimeDashboard() {
  const queryClient = useQueryClient();

  for (const event of PARCEL_EVENTS) {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useSocketEvent(event, () => {
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['parcels'] });
    });
  }
}

// ===== Pagination Hook =====
export function usePagination(initialPage = 1, initialLimit = 20) {
  const [page, setPage] = useState(initialPage);
  const [limit, setLimit] = useState(initialLimit);
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [filters, setFilters] = useState<Record<string, any>>({});

  const queryParams = { page, limit, sortBy, sortOrder, ...filters };

  const reset = useCallback(() => {
    setPage(1);
    setFilters({});
  }, []);

  return { page, setPage, limit, setLimit, sortBy, setSortBy, sortOrder, setSortOrder, filters, setFilters, queryParams, reset };
}

// ===== COD ledger hooks =====
export function useCodLedgerSummary(params?: Record<string, any>) {
  return useQuery({ queryKey: ['cod', 'summary', params], queryFn: () => codApi.summary(params) });
}

export function useCodDeposits(params?: Record<string, any>) {
  return useQuery({ queryKey: ['cod', 'deposits', params], queryFn: () => financeApi.listRiderDeposits(params) });
}

export function useCollectCod() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Parameters<typeof codApi.collect>[0]) => codApi.collect(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cod'] });
      qc.invalidateQueries({ queryKey: ['finance'] });
      qc.invalidateQueries({ queryKey: ['parcels'] });
      qc.invalidateQueries({ queryKey: ['hubs'] });
    },
  });
}

export function useDepositCod() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Parameters<typeof codApi.deposit>[0]) => codApi.deposit(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cod'] });
      qc.invalidateQueries({ queryKey: ['finance'] });
      qc.invalidateQueries({ queryKey: ['parcels'] });
      qc.invalidateQueries({ queryKey: ['hubs'] });
    },
  });
}

export function useVerifyCod() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (depositId: string) => codApi.verify(depositId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cod'] });
      qc.invalidateQueries({ queryKey: ['finance'] });
      qc.invalidateQueries({ queryKey: ['hubs'] });
    },
  });
}

// ===== Return scan / cancel =====
export function useScanReturn() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string; barcode: string; latitude?: number; longitude?: number }) =>
      returnsApi.scan(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['returns'] });
      qc.invalidateQueries({ queryKey: ['parcels'] });
    },
  });
}

export function useCancelReturn() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) => returnsApi.cancel(id, { reason }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['returns'] });
      qc.invalidateQueries({ queryKey: ['parcels'] });
    },
  });
}

// ===== Labels / POD =====
export function useBulkParcelLabels() {
  return useMutation({ mutationFn: (ids: string[]) => parcelsApi.bulkLabels(ids) });
}

export function useParcelPod(id: string) {
  return useQuery({ queryKey: ['parcels', id, 'pod'], queryFn: () => parcelsApi.getPod(id), enabled: !!id });
}

// ===== Rider attendance =====
export function useRiderAttendance(id: string, params?: Record<string, any>) {
  return useQuery({
    queryKey: ['riders', id, 'attendance', params],
    queryFn: () => ridersApi.getAttendance(id, params),
    enabled: !!id,
  });
}

// ===== Rider self-service attendance =====
export function useMyAttendance(params?: Record<string, any>) {
  return useQuery({ queryKey: ['riders', 'me', 'attendance', params], queryFn: () => ridersApi.getMyAttendance(params) });
}

export function useMyAttendanceSummary() {
  return useQuery({ queryKey: ['riders', 'me', 'attendance-summary'], queryFn: () => ridersApi.getMyAttendanceSummary() });
}

export function useAttendanceCheckIn() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data?: { latitude?: number; longitude?: number }) => ridersApi.checkIn(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['riders', 'me'] }),
  });
}

export function useAttendanceCheckOut() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data?: { latitude?: number; longitude?: number }) => ridersApi.checkOut(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['riders', 'me'] }),
  });
}

// ===== Staff self-service attendance =====
export function useStaffAttendance(params?: Record<string, any>) {
  return useQuery({
    queryKey: ['attendance', 'me', params],
    queryFn: () => attendanceApi.getMine(params),
  });
}

export function useStaffAttendanceSummary(params?: Record<string, any>) {
  return useQuery({
    queryKey: ['attendance', 'me', 'summary', params],
    queryFn: () => attendanceApi.getMySummary(params),
  });
}

export function useStaffCheckIn() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data?: { latitude?: number; longitude?: number }) => attendanceApi.checkIn(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['attendance', 'me'] }),
  });
}

export function useStaffCheckOut() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data?: { latitude?: number; longitude?: number }) => attendanceApi.checkOut(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['attendance', 'me'] }),
  });
}

// ===== Attendance oversight (admin) =====
export function useAttendanceOverview(params?: Record<string, any>) {
  return useQuery({
    queryKey: ['attendance', 'overview', params],
    queryFn: () => attendanceApi.getOverview(params),
  });
}

export function useUserAttendance(userId: string, params?: Record<string, any>) {
  return useQuery({
    queryKey: ['attendance', 'user', userId, params],
    queryFn: () => attendanceApi.getUserAttendance(userId, params),
    enabled: !!userId,
  });
}

export function useUserAttendanceSummary(userId: string, params?: Record<string, any>) {
  return useQuery({
    queryKey: ['attendance', 'user', userId, 'summary', params],
    queryFn: () => attendanceApi.getUserSummary(userId, params),
    enabled: !!userId,
  });
}

// ===== Notification preferences =====
export function useNotificationPreferences() {
  return useQuery({ queryKey: ['notifications', 'preferences'], queryFn: () => notificationsApi.getPreferences() });
}

export function useUpdateNotificationPreferences() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: any) => notificationsApi.updatePreferences(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

// ===== Support SLA =====
export function useSlaOverview() {
  return useQuery({ queryKey: ['support', 'sla'], queryFn: () => supportApi.getSlaOverview() });
}

export function useRefreshSla() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => supportApi.refreshSla(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['support'] }),
  });
}

// ===== Merchant staff sub-accounts =====
export function useMyStaff(params?: Record<string, any>) {
  return useQuery({ queryKey: ['merchants', 'staff', params], queryFn: () => merchantsApi.getMyStaff(params) });
}

export function useCreateStaff() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (data: any) => merchantsApi.createStaff(data), onSuccess: () => qc.invalidateQueries({ queryKey: ['merchants', 'staff'] }) });
}

export function useUpdateStaff() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ staffId, data }: { staffId: string; data: any }) => merchantsApi.updateStaff(staffId, data), onSuccess: () => qc.invalidateQueries({ queryKey: ['merchants', 'staff'] }) });
}

export function useRemoveStaff() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (staffId: string) => merchantsApi.removeStaff(staffId), onSuccess: () => qc.invalidateQueries({ queryKey: ['merchants', 'staff'] }) });
}

// ===== Merchant storefront integrations (Shopify / WooCommerce) =====
export function useIntegrations() {
  return useQuery({ queryKey: ['integrations'], queryFn: () => integrationsApi.list() });
}

export function useConnectIntegration() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ provider, ...data }: { provider: 'shopify' | 'woocommerce'; storeUrl: string; accessToken?: string; consumerKey?: string; consumerSecret?: string; webhookSecret?: string }) =>
      provider === 'shopify'
        ? integrationsApi.connectShopify({ storeUrl: data.storeUrl, accessToken: data.accessToken!, webhookSecret: data.webhookSecret })
        : integrationsApi.connectWoo({ storeUrl: data.storeUrl, consumerKey: data.consumerKey!, consumerSecret: data.consumerSecret!, webhookSecret: data.webhookSecret }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['integrations'] }),
  });
}

export function useSyncIntegration() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => integrationsApi.sync(id),
    onSuccess: (_d, id) => {
      qc.invalidateQueries({ queryKey: ['integrations'] });
      qc.invalidateQueries({ queryKey: ['integrations', id, 'sync-logs'] });
      qc.invalidateQueries({ queryKey: ['parcels'] });
    },
  });
}

export function useRemoveIntegration() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => integrationsApi.remove(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['integrations'] }) });
}

export function useIntegrationSyncLogs(id: string, params?: { page?: number; limit?: number; status?: string }) {
  return useQuery({
    queryKey: ['integrations', id, 'sync-logs', params],
    queryFn: () => integrationsApi.syncLogs(id, params),
    enabled: !!id,
  });
}

// ===== Misc parcel actions =====
export function useUpdateParcelPriority() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ id, data }: { id: string; data: any }) => parcelsApi.updatePriority(id, data), onSuccess: () => qc.invalidateQueries({ queryKey: ['parcels'] }) });
}

export function useReplayWebhookDelivery() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ merchantId, webhookId, deliveryId }: { merchantId: string; webhookId: string; deliveryId: string }) =>
      merchantsApi.replayWebhookDelivery(merchantId, webhookId, deliveryId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['merchants'] }),
  });
}

// ===== Debounce Hook =====
export function useDebounce<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
