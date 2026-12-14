import { format, formatDistanceToNow } from 'date-fns';
import { UserRole } from '@crosscart/types';

export const ADMIN_ROLES: string[] = [UserRole.SUPER_ADMIN, UserRole.ADMIN];

export const HUB_STAFF_ROLES: string[] = [UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR];

export const isHubStaffRole = (role?: string | null) => !!role && HUB_STAFF_ROLES.includes(role);

export const PICKUP_SHOP_ROLES: string[] = [UserRole.PICKUP_SHOP_MANAGER, UserRole.PICKUP_SHOP_STAFF];

export const isPickupShopRole = (role?: string | null) => !!role && PICKUP_SHOP_ROLES.includes(role);

/** Subtle role badge tone: admins in primary green, ops in info blue, external parties neutral. */
export const roleBadgeVariant = (role?: string | null) => {
  if (role === UserRole.SUPER_ADMIN) return 'purple' as const;
  if (role === UserRole.ADMIN) return 'blue' as const;
  if (role && [UserRole.MERCHANT, UserRole.MERCHANT_STAFF, UserRole.RIDER, UserRole.CUSTOMER].includes(role as UserRole)) {
    return 'gray' as const;
  }
  return 'indigo' as const;
};

export const formatRole = (role?: string | null) => (role ? role.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : '—');

export const getInitials = (name?: string | null) => {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
};

export const formatDateTime = (value?: string | Date | null) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : format(date, 'dd MMM yyyy, h:mm a');
};

export const formatDate = (value?: string | Date | null) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : format(date, 'dd MMM yyyy');
};

export const formatLastLogin = (value?: string | Date | null) => {
  if (!value) return 'Never';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return formatDistanceToNow(date, { addSuffix: true });
};

/** Joined-date presets mapped to ISO bounds for the list API. */
export type JoinedPreset = 'all' | 'today' | '7d' | '30d' | '90d';

export const joinedPresetRange = (preset: JoinedPreset): { createdFrom?: string; createdTo?: string } => {
  if (preset === 'all') return {};
  const now = new Date();
  const days = preset === 'today' ? 0 : preset === '7d' ? 7 : preset === '30d' ? 30 : 90;
  const from = new Date(now);
  from.setHours(0, 0, 0, 0);
  from.setDate(from.getDate() - days);
  return { createdFrom: from.toISOString(), createdTo: now.toISOString() };
};

/** Permission actions are stored as `group:action`; the UI shows the action part. */
export const permissionAction = (permission: string) => (permission.includes(':') ? permission.split(':')[1] : permission);

export { useMinWidth } from '@crosscart/hooks';
