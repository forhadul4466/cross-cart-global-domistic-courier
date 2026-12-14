import { UserRole } from '@crosscart/types';

/**
 * Single source of truth for hub-panel role gates.
 *
 * These mirror the `authorize(...)` lists in the backend routes
 * (`src/modules/{hub,delivery,pickup,returns,cod,reporting}/routes`). When the
 * backend allows a role, the UI must allow it too — otherwise operators see a
 * read-only panel while the API would accept their actions.
 */
export const ADMINS: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.ADMIN];

/** Admin + hub manager + hub operator: everyone who physically works a hub. */
export const HUB_STAFF: UserRole[] = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.HUB_MANAGER,
  UserRole.HUB_OPERATOR,
];

/** Admin + hub manager: approval / reconciliation actions. */
export const HUB_MANAGERS: UserRole[] = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.HUB_MANAGER,
];

/** Field actions: delivery lifecycle, pickup assign/complete/cancel. */
export const FIELD_ROLES = HUB_STAFF;

/** Return approval/assign/process/cancel (backend excludes HUB_OPERATOR). */
export const RETURN_MANAGERS = HUB_MANAGERS;

export function hasRole(user: { role?: string } | null | undefined, roles: UserRole[]): boolean {
  return !!user?.role && roles.includes(user.role as UserRole);
}
