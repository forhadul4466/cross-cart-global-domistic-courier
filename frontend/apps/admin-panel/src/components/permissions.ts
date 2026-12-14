import { useQuery } from '@tanstack/react-query';
import { usersApi } from '@crosscart/api-client';

/**
 * Permission catalog backed by the real backend endpoint
 * `GET /users/permissions/catalog`:
 *   - rolePermissions: Record<UserRole, string[]> — base permissions per role
 *   - systemPermissions: every grantable permission string (`group:action`)
 *
 * The old invented AVAILABLE_PERMISSIONS list (0 matches with the backend)
 * is kept as an empty array for import compatibility and should not be used.
 */
export const AVAILABLE_PERMISSIONS: string[] = [];

export interface PermissionsCatalog {
  rolePermissions: Record<string, string[]>;
  systemPermissions: string[];
}

export const EMPTY_CATALOG: PermissionsCatalog = { rolePermissions: {}, systemPermissions: [] };

/** Normalize the backend payload (systemPermissions may arrive as map or array). */
function normalizeCatalog(raw: any): PermissionsCatalog {
  const systemPermissions = Array.isArray(raw?.systemPermissions)
    ? raw.systemPermissions
    : Object.values(raw?.systemPermissions ?? {});
  return {
    rolePermissions: raw?.rolePermissions && typeof raw.rolePermissions === 'object' ? raw.rolePermissions : {},
    systemPermissions: systemPermissions.filter((p: unknown): p is string => typeof p === 'string'),
  };
}

export function usePermissionsCatalog() {
  return useQuery<PermissionsCatalog>({
    queryKey: ['users', 'permissions-catalog'],
    queryFn: async () => normalizeCatalog(await usersApi.permissionsCatalog()),
    staleTime: 5 * 60 * 1000,
  });
}

export interface PermissionGroup {
  /** Prefix before `:` (e.g. `users` from `users:read`). */
  group: string;
  items: string[];
}

/** Group permission strings by the prefix before the first `:`. */
export function groupPermissions(permissions: string[]): PermissionGroup[] {
  const map = new Map<string, string[]>();
  for (const perm of permissions) {
    const group = perm.includes(':') ? perm.slice(0, perm.indexOf(':')) : 'other';
    if (!map.has(group)) map.set(group, []);
    map.get(group)!.push(perm);
  }
  return Array.from(map.entries()).map(([group, items]) => ({ group, items }));
}

/** Role labels shown next to base-permission context. */
export const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Admin',
  MERCHANT: 'Merchant',
  MERCHANT_STAFF: 'Merchant Staff',
  CUSTOMER: 'Customer',
  RIDER: 'Rider',
  HUB_MANAGER: 'Hub Manager',
  HUB_OPERATOR: 'Hub Operator',
  FINANCE_MANAGER: 'Finance Manager',
  FINANCE_AGENT: 'Finance Agent',
  SUPPORT_MANAGER: 'Support Manager',
  SUPPORT_AGENT: 'Support Agent',
};

/** Extract a human-readable message from an axios/server error. */
export function getApiErrorMessage(err: unknown, fallback?: string): string | undefined {
  const e = err as any;
  const message = e?.response?.data?.error || e?.response?.data?.message || e?.message;
  if (typeof message === 'string' && message.trim()) return message;
  return fallback;
}
