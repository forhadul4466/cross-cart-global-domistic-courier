import { AccessRole, UserRoleAssignment } from '@dbmodels/enterprise.models.js';
import { ROLE_PERMISSIONS } from '@core/constants/index.js';
import { UserRole } from '@core/types/index.js';

/**
 * Effective permissions = base role defaults + active custom role assignments
 * + direct user grants (added by the caller from UserPermission).
 */
export async function getRoleAssignmentPermissions(userId: string): Promise<string[]> {
  const assignments = await UserRoleAssignment.find({ userId, isActive: true }).lean();
  if (assignments.length === 0) return [];
  const roleIds = assignments.map((a: any) => a.roleId);
  const roles = await AccessRole.find({ _id: { $in: roleIds }, isActive: true }).select('permissions').lean();
  const permissions: string[] = [];
  for (const role of roles as any[]) {
    for (const permission of role.permissions || []) {
      if (!permissions.includes(permission)) permissions.push(permission);
    }
  }
  return permissions;
}

export function baseRolePermissions(role: string): string[] {
  return [...(((ROLE_PERMISSIONS as any)[role as UserRole] as string[]) || [])];
}
