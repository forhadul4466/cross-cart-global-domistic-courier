import { AuthUser, UserRole } from '@core/types/index.js';
import { ForbiddenError } from '@core/errors/index.js';

export interface ScopeFieldMap {
  organization?: string;
  franchise?: string;
  branch?: string;
  hub?: string;
}

/**
 * Global actors are super admins and unscoped admins. Any admin explicitly
 * attached to an organization/franchise/branch/hub is constrained to it.
 */
export function isGlobalScope(user: AuthUser): boolean {
  if (user.role === UserRole.SUPER_ADMIN) return true;
  if (user.role !== UserRole.ADMIN) return false;
  return !user.organizationId && !user.franchiseId && !user.branchId && !user.hubId;
}

/** Build a Mongo filter fragment for the actor's assigned scope. */
export function scopeFilter(user: AuthUser, fields: ScopeFieldMap): Record<string, any> {
  if (isGlobalScope(user)) return {};
  const filter: Record<string, any> = {};
  if (user.organizationId && fields.organization) filter[fields.organization] = user.organizationId;
  if (user.franchiseId && fields.franchise) filter[fields.franchise] = user.franchiseId;
  if (user.branchId && fields.branch) filter[fields.branch] = user.branchId;
  if (user.hubId && fields.hub) filter[fields.hub] = user.hubId;
  return filter;
}

/** Throw 403 when a document belongs outside the actor's scope. */
export function assertInScope(
  user: AuthUser,
  doc: Record<string, any> | null | undefined,
  fields: ScopeFieldMap,
  message = 'This record is outside your assigned scope',
): void {
  if (!doc || isGlobalScope(user)) return;
  if (user.organizationId && fields.organization && String(doc[fields.organization] || '') !== String(user.organizationId)) {
    throw new ForbiddenError(message);
  }
  if (user.franchiseId && fields.franchise && String(doc[fields.franchise] || '') !== String(user.franchiseId)) {
    throw new ForbiddenError(message);
  }
  if (user.branchId && fields.branch && String(doc[fields.branch] || '') !== String(user.branchId)) {
    throw new ForbiddenError(message);
  }
  if (user.hubId && fields.hub && String(doc[fields.hub] || '') !== String(user.hubId)) {
    throw new ForbiddenError(message);
  }
}

export function pageParams(query: Record<string, any>): { page: number; limit: number; skip: number } {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(200, Math.max(1, Number(query.limit) || 20));
  return { page, limit, skip: (page - 1) * limit };
}

export function pagedMeta(total: number, page: number, limit: number) {
  return {
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit) || 1,
    hasNext: page * limit < total,
    hasPrev: page > 1,
  };
}

export function newNumber(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

export function todayKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}
