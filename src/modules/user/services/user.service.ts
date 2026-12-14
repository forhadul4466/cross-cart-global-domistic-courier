import { User, UserPermission, AuditLog, Session, Hub, PickupShop } from '@dbmodels/models/index.js';
import { auditService } from '@core/audit/audit.service.js';
import { AuditAction, UserRole, AuthUser } from '@core/types/index.js';
import { NotFoundError, BadRequestError, ForbiddenError } from '@core/errors/index.js';
import { hashPassword } from '@core/security/encryption.js';
import { parsePagination } from '@core/utils/helpers.js';
import { SYSTEM_PERMISSIONS } from '@core/constants/index.js';

const VALID_SYSTEM_PERMISSIONS = new Set<string>(Object.values(SYSTEM_PERMISSIONS));

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Parse an ISO date query param; `endOfDay` widens a bare date to 23:59:59.999. */
function parseDateParam(value: unknown, endOfDay = false): Date | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  if (endOfDay && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    date.setUTCHours(23, 59, 59, 999);
  }
  return date;
}

/** Keys whose values must never reach the activity view. */
const SENSITIVE_KEY = /pass(word)?|token|secret|hash|otp|recovery|totp/i;

function redactDetails(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactDetails);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE_KEY.test(k) ? '[redacted]' : redactDetails(v);
    }
    return out;
  }
  return value;
}

/** Audit `details` is stored as a string; parse it when it is JSON. */
function parseAuditDetails(raw: unknown): unknown {
  if (raw == null || raw === '') return null;
  if (typeof raw !== 'string') return redactDetails(raw);
  try {
    return redactDetails(JSON.parse(raw));
  } catch {
    return raw;
  }
}

const ACTIVITY_DESCRIPTIONS: Record<string, string> = {
  USER_CREATED: 'Account created',
  USER_UPDATED: 'Account details updated',
  USER_DELETED: 'Account deleted',
  ROLE_CHANGED: 'Role changed',
  PERMISSION_ASSIGNED: 'Permission granted',
  PERMISSION_REMOVED: 'Permission revoked',
  LOGIN: 'Signed in',
  LOGOUT: 'Signed out',
};

function buildUserFilter(query: Record<string, any>): Record<string, any> {
  const filter: Record<string, any> = { deletedAt: null };
  if (query.role) filter.role = query.role;
  // The route schema coerces these to booleans; raw callers may still send strings.
  if (query.isActive !== undefined && query.isActive !== '') filter.isActive = query.isActive === true || query.isActive === 'true';
  if (query.isVerified !== undefined && query.isVerified !== '') filter.isVerified = query.isVerified === true || query.isVerified === 'true';
  if (query.merchantId) filter.merchantId = query.merchantId;
  if (query.hubId) filter.hubId = query.hubId;
  if (query.pickupShopId) filter.pickupShopId = query.pickupShopId;
  if (query.fullNameSearch) filter.fullName = { $regex: escapeRegex(String(query.fullNameSearch)), $options: 'i' };
  if (query.phoneSearch) filter.phone = { $regex: escapeRegex(String(query.phoneSearch)) };

  // Joined-date window (ISO dates, inclusive of the whole "to" day).
  const createdFrom = parseDateParam(query.createdFrom);
  const createdTo = parseDateParam(query.createdTo, true);
  if (createdFrom || createdTo) {
    filter.createdAt = {
      ...(createdFrom ? { $gte: createdFrom } : {}),
      ...(createdTo ? { $lte: createdTo } : {}),
    };
  }

  // Free-text search from the admin panel: match the name, phone or email.
  // The panel sends `search`, while older callers send `*Search` filters.
  const search = typeof query.search === 'string' ? query.search.trim() : '';
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ fullName: rx }, { phone: rx }, { email: rx }];
  }
  return filter;
}

export class UserService {
  // Hub staff must be attached to a hub before they can work.
  private isHubRole(role?: string): boolean {
    return role === UserRole.HUB_MANAGER || role === UserRole.HUB_OPERATOR;
  }

  private isShopRole(role?: string): boolean {
    return role === UserRole.PICKUP_SHOP_MANAGER || role === UserRole.PICKUP_SHOP_STAFF;
  }

  private isSuperAdmin(role?: string | null): boolean {
    return role === UserRole.SUPER_ADMIN;
  }

  /** Validate an optional hubId; when `required` it must be present and real. */
  private async assertValidHub(hubId: string | undefined, required = false): Promise<void> {
    if (!hubId) {
      if (required) throw new BadRequestError('A hub must be assigned to HUB_MANAGER / HUB_OPERATOR accounts');
      return;
    }
    const hub = await Hub.findById(hubId).select('_id').lean();
    if (!hub) throw new BadRequestError('Selected hub does not exist');
  }

  /** Validate an optional pickupShopId; when `required` it must be present and real. */
  private async assertValidPickupShop(pickupShopId: string | undefined, required = false): Promise<void> {
    if (!pickupShopId) {
      if (required) throw new BadRequestError('A pickup shop must be assigned to PICKUP_SHOP_MANAGER / PICKUP_SHOP_STAFF accounts');
      return;
    }
    const shop = await PickupShop.findById(pickupShopId).select('_id').lean();
    if (!shop) throw new BadRequestError('Selected pickup shop does not exist');
  }

  /**
   * Profile / status edits.
   *
   * Admins may edit the details of *every* account, including a super admin's
   * name, phone, email and avatar. Only the three actions that would let an
   * admin take over or disable the platform owner stay super-admin-only:
   * password reset, deactivation and deletion.
   */
  private assertActorCanUpdateProfile(
    target: { role: string },
    actor: AuthUser,
    data: { password?: string; isActive?: boolean },
  ): void {
    if (this.isSuperAdmin(actor.role) || !this.isSuperAdmin(target.role)) return;
    if (data.password) {
      throw new ForbiddenError('Only a super admin can reset a super admin password');
    }
    if (data.isActive === false) {
      throw new ForbiddenError('Only a super admin can deactivate a super admin account');
    }
  }

  /**
   * Role changes. An admin may re-role any account except a super admin and may
   * never grant SUPER_ADMIN itself — otherwise "manage users" would be a
   * one-click privilege escalation.
   */
  private assertActorCanChangeRole(target: { role: string }, actor: AuthUser, nextRole: string): void {
    if (this.isSuperAdmin(actor.role)) return;
    if (this.isSuperAdmin(target.role)) {
      throw new ForbiddenError('Only a super admin can change a super admin role');
    }
    if (this.isSuperAdmin(nextRole)) {
      throw new ForbiddenError('Only a super admin can grant the super admin role');
    }
  }

  /** Deleting a super admin account stays super-admin-only. */
  private assertActorCanDelete(target: { role: string }, actor: AuthUser): void {
    if (this.isSuperAdmin(actor.role) || !this.isSuperAdmin(target.role)) return;
    throw new ForbiddenError('Only a super admin can delete a super admin account');
  }

  private assertValidPermission(permission: string): void {
    if (!VALID_SYSTEM_PERMISSIONS.has(permission)) {
      throw new BadRequestError(`Unknown permission: ${permission}`);
    }
  }

  async list(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter = buildUserFilter(query);

    const [data, total] = await Promise.all([
      User.find(filter)
        .select('fullName phone email role isActive isVerified lastLoginAt createdAt merchantId hubId pickupShopId avatarUrl')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      User.countDocuments(filter),
    ]);

    return {
      data: data.map((u: any) => ({ ...u, id: u._id })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async getById(id: string) {
    // Explicit projection: passwordHash, twoFactorSecret and recovery codes are
    // never selected, so they cannot leak through this endpoint.
    const user = await User.findById(id)
      .select('fullName phone email role isActive isVerified emailVerifiedAt lastLoginAt createdAt updatedAt merchantId hubId pickupShopId avatarUrl deletedAt twoFactorEnabled')
      .lean();
    if (!user) throw new NotFoundError('User not found');

    const [permissions, hub, pickupShop, creation] = await Promise.all([
      UserPermission.find({ userId: id }).select('permission').lean(),
      (user as any).hubId ? Hub.findById((user as any).hubId).select('name code district').lean() : null,
      (user as any).pickupShopId ? PickupShop.findById((user as any).pickupShopId).select('name code district').lean() : null,
      // The account has no createdBy column; the USER_CREATED audit row is the
      // system of record for who created it.
      AuditLog.findOne({ action: AuditAction.USER_CREATED, resourceType: 'user', resourceId: id })
        .sort({ createdAt: 1 }).select('actorId createdAt').lean(),
    ]);

    let createdBy: { id: string; fullName: string | null; role: string | null } | null = null;
    if (creation) {
      const creator = await User.findById((creation as any).actorId).select('fullName role').lean();
      createdBy = {
        id: String((creation as any).actorId),
        fullName: (creator as any)?.fullName ?? null,
        role: (creator as any)?.role ?? null,
      };
    }

    return {
      ...user,
      id: (user as any)._id,
      permissions: permissions.map((p: any) => p.permission),
      hub: hub ? { id: String((hub as any)._id), name: (hub as any).name, code: (hub as any).code, district: (hub as any).district ?? null } : null,
      pickupShop: pickupShop
        ? { id: String((pickupShop as any)._id), name: (pickupShop as any).name, code: (pickupShop as any).code, district: (pickupShop as any).district ?? null }
        : null,
      createdBy,
    };
  }

  /** Headline counts for the Users dashboard. Excludes soft-deleted accounts. */
  async stats() {
    const base = { deletedAt: null };
    const since30d = new Date(Date.now() - 30 * 24 * 3600 * 1000);
    const [total, active, verified, newLast30Days, byRoleRows] = await Promise.all([
      User.countDocuments(base),
      User.countDocuments({ ...base, isActive: true }),
      User.countDocuments({ ...base, isVerified: true }),
      User.countDocuments({ ...base, createdAt: { $gte: since30d } }),
      User.aggregate([{ $match: base }, { $group: { _id: '$role', count: { $sum: 1 } } }]),
    ]);
    const byRole: Record<string, number> = {};
    for (const row of byRoleRows as Array<{ _id: string; count: number }>) byRole[row._id] = row.count;
    return {
      totalUsers: total,
      activeUsers: active,
      inactiveUsers: total - active,
      verifiedUsers: verified,
      unverifiedUsers: total - verified,
      newLast30Days,
      byRole,
    };
  }

  async create(data: { fullName: string; phone: string; email?: string; password: string; role: UserRole; merchantId?: string; hubId?: string; pickupShopId?: string }, actor: AuthUser) {
    // Creating a super admin is itself a privilege escalation.
    if (this.isSuperAdmin(data.role) && !this.isSuperAdmin(actor.role)) {
      throw new ForbiddenError('Only a super admin can create a super admin account');
    }

    const existing = await User.findOne({ phone: data.phone }).lean();
    if (existing) throw new BadRequestError('Phone already exists');

    const passwordHash = await hashPassword(data.password);
    // Hub staff accounts must be created against a real hub.
    await this.assertValidHub(data.hubId, this.isHubRole(data.role));
    // Pickup shop accounts are scoped to a real shop.
    await this.assertValidPickupShop(data.pickupShopId, this.isShopRole(data.role));
    const doc = await User.create({
      fullName: data.fullName, phone: data.phone, email: data.email,
      passwordHash, role: data.role as UserRole,
      merchantId: data.merchantId, hubId: data.hubId, pickupShopId: data.pickupShopId,
    });
    const user = (doc as any).toObject();

    await auditService.record({
      action: AuditAction.USER_CREATED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'user', resourceId: user._id,
      details: { createdRole: data.role },
    });

    return { id: user._id, fullName: user.fullName, phone: user.phone, role: user.role };
  }

  async update(id: string, data: { fullName?: string; phone?: string; email?: string; avatarUrl?: string; password?: string; isActive?: boolean; merchantId?: string; hubId?: string; pickupShopId?: string }, actor: AuthUser) {
    const user = await User.findById(id).lean();
    if (!user) throw new NotFoundError('User not found');
    this.assertActorCanUpdateProfile(user, actor, data);
    if (data.isActive === false && String(id) === String(actor.id)) {
      throw new ForbiddenError('You cannot deactivate your own account');
    }

    // Explicit whitelist: role / isVerified / twoFactor* / passwordHash must
    // never be accepted from the generic update endpoint.
    const updateData: Record<string, any> = {};
    for (const field of ['fullName', 'phone', 'email', 'avatarUrl', 'isActive', 'merchantId', 'hubId', 'pickupShopId'] as const) {
      if ((data as any)[field] !== undefined) updateData[field] = (data as any)[field];
    }
    // An empty string clears an optional contact field instead of failing
    // email/url validation — the admin panel sends '' when the field is emptied.
    if (updateData.email === '') updateData.email = null;
    if (updateData.avatarUrl === '') updateData.avatarUrl = null;

    if (data.phone && data.phone !== (user as any).phone) {
      const existing = await User.findOne({ phone: data.phone, _id: { $ne: id } }).lean();
      if (existing) throw new BadRequestError('Phone already exists');
    }
    if (data.password) {
      updateData.passwordHash = await hashPassword(data.password);
      updateData.loginAttempts = 0;
      updateData.lockedUntil = null;
    }
    // Deactivating the last active super admin would lock everyone out.
    if (data.isActive === false) {
      await this.assertNotLastSuperAdmin(id);
    }
    // hubId is only accepted when it points to a real hub. When moving a hub
    // staff account OFF a hub (hubId set to empty/null), refuse for hub roles.
    if (data.hubId !== undefined) {
      const targetUser = await User.findById(id).select('role').lean();
      const wasHubRole = this.isHubRole((targetUser as any)?.role);
      const nextHubId = data.hubId;
      if (nextHubId === '' || nextHubId === null) {
        if (wasHubRole) throw new BadRequestError('HUB_MANAGER / HUB_OPERATOR accounts must remain assigned to a hub');
        delete updateData.hubId;
      } else {
        await this.assertValidHub(nextHubId);
        updateData.hubId = nextHubId;
      }
    }

    // pickupShopId follows the same rule: shop accounts must stay scoped.
    if (data.pickupShopId !== undefined) {
      const targetUser = await User.findById(id).select('role').lean();
      const wasShopRole = this.isShopRole((targetUser as any)?.role);
      const nextShopId = data.pickupShopId;
      if (nextShopId === '' || nextShopId === null) {
        if (wasShopRole) throw new BadRequestError('PICKUP_SHOP_MANAGER / PICKUP_SHOP_STAFF accounts must remain assigned to a pickup shop');
        delete updateData.pickupShopId;
      } else {
        await this.assertValidPickupShop(nextShopId);
        updateData.pickupShopId = nextShopId;
      }
    }

    const updated = await User.findByIdAndUpdate(id, { $set: updateData }, { returnDocument: 'after', runValidators: true }).lean();

    // Deactivating an account or changing credentials invalidates all sessions.
    if (data.isActive === false || data.password) {
      await Session.updateMany({ userId: id, isActive: true }, { $set: { isActive: false } });
    }

    await auditService.record({
      action: AuditAction.USER_UPDATED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'user', resourceId: id,
      // Never log the password itself — only that it changed.
      details: {
        changedFields: Object.keys(updateData).filter((f) => f !== 'passwordHash'),
        passwordChanged: !!data.password,
      },
    });

    return { id: (updated as any)._id, fullName: (updated as any).fullName, phone: (updated as any).phone, role: (updated as any).role, isActive: (updated as any).isActive };
  }

  private async assertNotLastSuperAdmin(userId: string, nextRole?: string): Promise<void> {
    const user = await User.findById(userId).select('role').lean();
    if (!user || (user as any).role !== UserRole.SUPER_ADMIN) return;
    if (nextRole === UserRole.SUPER_ADMIN) return;
    const remaining = await User.countDocuments({
      role: UserRole.SUPER_ADMIN,
      isActive: true,
      deletedAt: null,
      _id: { $ne: userId },
    });
    if (remaining === 0) throw new BadRequestError('Cannot remove the last active super admin');
  }

  async delete(id: string, actor: AuthUser) {
    const user = await User.findById(id).lean();
    if (!user) throw new NotFoundError('User not found');
    if (String(id) === String(actor.id)) throw new ForbiddenError('You cannot delete your own account');
    this.assertActorCanDelete(user, actor);
    await this.assertNotLastSuperAdmin(id);

    await User.findByIdAndUpdate(id, { $set: { isActive: false, deletedAt: new Date() } });
    await Session.updateMany({ userId: id, isActive: true }, { $set: { isActive: false } });
  }

  async assignRole(id: string, role: string, actor: AuthUser, hubId?: string, pickupShopId?: string) {
    const user = await User.findById(id).lean();
    if (!user) throw new NotFoundError('User not found');
    if (!Object.values(UserRole).includes(role as UserRole)) {
      throw new BadRequestError('Invalid role');
    }
    if (String(id) === String(actor.id) && role !== (user as any).role) {
      throw new ForbiddenError('You cannot change your own role');
    }
    this.assertActorCanChangeRole(user, actor, role);
    await this.assertNotLastSuperAdmin(id, role);

    const updateData: Record<string, any> = { role: role as UserRole };
    // When (re)pointing someone at a hub, the hub must exist. Hub staff roles
    // are only usable with a hub attached to the account.
    if (hubId !== undefined) {
      if (hubId === '' || hubId === null) {
        if (this.isHubRole(role)) throw new BadRequestError('HUB_MANAGER / HUB_OPERATOR accounts must remain assigned to a hub');
        updateData.hubId = null;
      } else {
        await this.assertValidHub(hubId, true);
        updateData.hubId = hubId;
      }
    } else if (this.isHubRole(role) && !(user as any).hubId) {
      throw new BadRequestError('This user needs a hub assigned to become HUB_MANAGER / HUB_OPERATOR - pass hubId too');
    }

    if (pickupShopId !== undefined) {
      if (pickupShopId === '' || pickupShopId === null) {
        if (this.isShopRole(role)) throw new BadRequestError('Pickup shop accounts must remain assigned to a pickup shop');
        updateData.pickupShopId = null;
      } else {
        await this.assertValidPickupShop(pickupShopId, true);
        updateData.pickupShopId = pickupShopId;
      }
    } else if (this.isShopRole(role) && !(user as any).pickupShopId) {
      throw new BadRequestError('This user needs a pickup shop assigned to become PICKUP_SHOP_MANAGER / PICKUP_SHOP_STAFF - pass pickupShopId too');
    }

    await User.findByIdAndUpdate(id, { $set: updateData });
    // A role change must not leave a session carrying the old privileges.
    await Session.updateMany({ userId: id, isActive: true }, { $set: { isActive: false } });

    await auditService.record({
      action: AuditAction.ROLE_CHANGED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'user', resourceId: id,
      details: { oldRole: user.role, newRole: role, hubId: updateData.hubId ?? (user as any).hubId, pickupShopId: updateData.pickupShopId ?? (user as any).pickupShopId },
    });

    return { id, role, hubId: updateData.hubId ?? (user as any).hubId, pickupShopId: updateData.pickupShopId ?? (user as any).pickupShopId };
  }

  /**
   * Grant a granular permission to any account.
   *
   * Deliberately *not* restricted to non-super-admin targets: an admin manages
   * everyone's permissions. A super admin already bypasses granular checks, so
   * this cannot be used to elevate an admin. The grant takes effect on the
   * user's next token refresh (refresh recomputes permissions from the DB).
   */
  async assignPermission(id: string, permission: string, actor: AuthUser) {
    const user = await User.findById(id).lean();
    if (!user) throw new NotFoundError('User not found');
    this.assertValidPermission(permission);

    const existing = await UserPermission.findOne({ userId: id, permission }).lean();
    if (existing) throw new BadRequestError('Permission already assigned');

    await UserPermission.create({ userId: id, permission });

    await auditService.record({
      action: AuditAction.PERMISSION_ASSIGNED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'user', resourceId: id,
      details: { assignedPermission: permission, targetRole: (user as any).role },
    });

    return { id, permission };
  }

  /** Revoke a granular permission from any account. */
  async removePermission(id: string, permission: string, actor: AuthUser) {
    const user = await User.findById(id).lean();
    if (!user) throw new NotFoundError('User not found');

    await UserPermission.deleteOne({ userId: id, permission });

    await auditService.record({
      action: AuditAction.PERMISSION_REMOVED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'user', resourceId: id,
      details: { removedPermission: permission, targetRole: (user as any).role },
    });

    return { id, permission };
  }

  /**
   * Activity for one account: actions the user performed AND administrative
   * actions taken on the user. Each row is normalized for the admin timeline;
   * denied-permission attempts (logged with `insufficient_*` reasons) show as
   * FAILURE, and sensitive keys are redacted from the technical details.
   */
  async getActivityLogs(id: string, query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter = { $or: [{ actorId: id }, { resourceType: 'user', resourceId: id }] };

    const [rows, total] = await Promise.all([
      AuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      AuditLog.countDocuments(filter),
    ]);

    const actorIds = [...new Set(rows.map((r: any) => String(r.actorId)))];
    const actors = actorIds.length
      ? await User.find({ _id: { $in: actorIds } }).select('fullName role').lean()
      : [];
    const actorMap = new Map((actors as any[]).map((a) => [String(a._id), a]));

    const data = rows.map((r: any) => {
      const details = parseAuditDetails(r.details);
      const denied = typeof r.details === 'string' && /insufficient_(role|permission)/.test(r.details);
      const actor = actorMap.get(String(r.actorId));
      return {
        id: String(r._id),
        action: r.action,
        description: ACTIVITY_DESCRIPTIONS[r.action] ?? String(r.action).replace(/_/g, ' ').toLowerCase(),
        status: denied ? 'FAILURE' : 'SUCCESS',
        timestamp: r.createdAt,
        ipAddress: r.ipAddress ?? null,
        requestId: r.correlationId ?? null,
        actor: { id: String(r.actorId), fullName: actor?.fullName ?? null, role: r.actorRole ?? actor?.role ?? null },
        resourceType: r.resourceType,
        resourceId: r.resourceId,
        // Technical details are shown only in the expandable section.
        technical: details,
      };
    });

    return {
      data,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }
}
