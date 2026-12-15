import { UserRole } from '@crosscart/types';

const ROLE_HIERARCHY: Record<UserRole, number> = {
  SUPER_ADMIN: 100,
  ADMIN: 90,
  ORGANIZATION_ADMIN: 85,
  OPERATIONS_MANAGER: 82,
  FRANCHISE_ADMIN: 80,
  FINANCE_MANAGER: 80,
  BRANCH_MANAGER: 75,
  HUB_MANAGER: 70,
  PICKUP_SHOP_MANAGER: 70,
  SUPPORT_MANAGER: 60,
  MERCHANT: 50,
  HUB_OPERATOR: 40,
  PICKUP_SHOP_STAFF: 40,
  FINANCE_AGENT: 30,
  SUPPORT_AGENT: 20,
  MERCHANT_STAFF: 10,
  RIDER: 5,
  CUSTOMER: 1,
};

export function hasPermission(userPermissions: string[], requiredPermission: string): boolean {
  return userPermissions.includes(requiredPermission);
}

export function hasAllPermissions(userPermissions: string[], requiredPermissions: string[]): boolean {
  return requiredPermissions.every((p) => userPermissions.includes(p));
}

export function hasAnyPermission(userPermissions: string[], requiredPermissions: string[]): boolean {
  return requiredPermissions.some((p) => userPermissions.includes(p));
}

export function isRoleAtLeast(userRole: UserRole, minimumRole: UserRole): boolean {
  return (ROLE_HIERARCHY[userRole] || 0) >= (ROLE_HIERARCHY[minimumRole] || 0);
}

export function isRoleAbove(userRole: UserRole, otherRole: UserRole): boolean {
  return (ROLE_HIERARCHY[userRole] || 0) > (ROLE_HIERARCHY[otherRole] || 0);
}

export function canManageRole(actorRole: UserRole, targetRole: UserRole): boolean {
  return isRoleAbove(actorRole, targetRole);
}

export const RoleGuard = ({ userRole, allowedRoles, children }: { userRole: UserRole; allowedRoles: UserRole[]; children: React.ReactNode }) => {
  if (allowedRoles.includes(userRole)) return <>{children}</>;
  return null;
};

export const PermissionGuard = ({ permissions, required, children }: { permissions: string[]; required: string[]; children: React.ReactNode }) => {
  if (hasAllPermissions(permissions, required)) return <>{children}</>;
  return null;
};

export function filterByPermission<T extends { id: string }>(items: T[], permissions: string[], requiredPermission: string): T[] {
  if (hasPermission(permissions, requiredPermission)) return items;
  return [];
}
