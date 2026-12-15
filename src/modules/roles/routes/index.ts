import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@core/errors/index.js';
import { sendCreated, sendPaginated, sendSuccess } from '@core/utils/response.js';
import { SYSTEM_PERMISSIONS } from '@core/constants/index.js';
import { UserRole, AuthUser } from '@core/types/index.js';
import { ROLE_PERMISSIONS } from '@core/constants/index.js';
import { User, UserPermission } from '@dbmodels/models/index.js';
import { AccessRole, UserRoleAssignment } from '@dbmodels/enterprise.models.js';
import { pagedMeta, pageParams } from '@core/utils/scope.js';

const ADMIN_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN] as const;
const READ_ROLES = [...ADMIN_ROLES, UserRole.FRANCHISE_ADMIN, UserRole.BRANCH_MANAGER, UserRole.SUPPORT_MANAGER] as const;

const LEGACY_ROLE_BY_CODE: Record<string, UserRole> = {
  GLOBAL_ADMIN: UserRole.SUPER_ADMIN,
  ORGANIZATION_ADMIN: UserRole.ORGANIZATION_ADMIN,
  FRANCHISE_ADMIN: UserRole.FRANCHISE_ADMIN,
  BRANCH_MANAGER: UserRole.BRANCH_MANAGER,
  HUB_MANAGER: UserRole.HUB_MANAGER,
  OPERATIONS_MANAGER: UserRole.OPERATIONS_MANAGER,
  FINANCE_OFFICER: UserRole.FINANCE_MANAGER,
  SUPPORT_AGENT: UserRole.SUPPORT_AGENT,
  RIDER: UserRole.RIDER,
  MERCHANT: UserRole.MERCHANT,
  CUSTOMER: UserRole.CUSTOMER,
};

const SYSTEM_ROLE_DEFINITIONS: Array<{ code: string; name: string; scope: string; description: string; permissions: string[] }> = [
  { code: 'GLOBAL_ADMIN', name: 'Global Admin', scope: 'GLOBAL', description: 'Unrestricted platform administrator', permissions: Object.values(SYSTEM_PERMISSIONS) },
  { code: 'ORGANIZATION_ADMIN', name: 'Organization Admin', scope: 'ORGANIZATION', description: 'Administers one organization', permissions: [...ROLE_PERMISSIONS[UserRole.ORGANIZATION_ADMIN]] },
  { code: 'FRANCHISE_ADMIN', name: 'Franchise Admin', scope: 'FRANCHISE', description: 'Administers one franchise', permissions: [...ROLE_PERMISSIONS[UserRole.FRANCHISE_ADMIN]] },
  { code: 'BRANCH_MANAGER', name: 'Branch Manager', scope: 'BRANCH', description: 'Manages one branch', permissions: [...ROLE_PERMISSIONS[UserRole.BRANCH_MANAGER]] },
  { code: 'HUB_MANAGER', name: 'Hub Manager', scope: 'HUB', description: 'Manages one hub', permissions: [...ROLE_PERMISSIONS[UserRole.HUB_MANAGER], SYSTEM_PERMISSIONS.HUB_RECONCILE, SYSTEM_PERMISSIONS.TRANSFERS_READ, SYSTEM_PERMISSIONS.TRANSFERS_DISPATCH, SYSTEM_PERMISSIONS.TRANSFERS_RECEIVE] },
  { code: 'OPERATIONS_MANAGER', name: 'Operations Manager', scope: 'GLOBAL', description: 'Runs network operations', permissions: [...ROLE_PERMISSIONS[UserRole.OPERATIONS_MANAGER]] },
  { code: 'FINANCE_OFFICER', name: 'Finance Officer', scope: 'GLOBAL', description: 'Finance and COD reconciliation', permissions: [...ROLE_PERMISSIONS[UserRole.FINANCE_MANAGER], SYSTEM_PERMISSIONS.COD_RECONCILE, SYSTEM_PERMISSIONS.PAYROLL_READ, SYSTEM_PERMISSIONS.PAYROLL_APPROVE, SYSTEM_PERMISSIONS.PAYROLL_PAY] },
  { code: 'SUPPORT_AGENT', name: 'Support Agent', scope: 'GLOBAL', description: 'Customer support agent', permissions: [...ROLE_PERMISSIONS[UserRole.SUPPORT_AGENT], SYSTEM_PERMISSIONS.SLA_READ] },
  { code: 'RIDER', name: 'Rider', scope: 'SELF', description: 'Field rider', permissions: [...ROLE_PERMISSIONS[UserRole.RIDER]] },
  { code: 'MERCHANT', name: 'Merchant', scope: 'SELF', description: 'Merchant account', permissions: [...ROLE_PERMISSIONS[UserRole.MERCHANT]] },
  { code: 'CUSTOMER', name: 'Customer', scope: 'SELF', description: 'Customer account', permissions: [...ROLE_PERMISSIONS[UserRole.CUSTOMER]] },
];

async function ensureSystemRoles(): Promise<void> {
  await Promise.all(
    SYSTEM_ROLE_DEFINITIONS.map((role) =>
      AccessRole.updateOne(
        { code: role.code },
        {
          $setOnInsert: {
            code: role.code,
            name: role.name,
            description: role.description,
            scope: role.scope,
            permissions: [...new Set(role.permissions)],
            isSystem: true,
            isActive: true,
          },
        },
        { upsert: true },
      ),
    ),
  );
}

function permissionCatalog() {
  return Object.entries(SYSTEM_PERMISSIONS).map(([key, value]) => {
    const module = String(value).split(':')[0];
    return {
      key,
      permission: value,
      module,
      description: `${key.replace(/_/g, ' ').toLowerCase()} (${module})`,
    };
  });
}

const VALID_PERMISSIONS = new Set<string>(Object.values(SYSTEM_PERMISSIONS));

function normalizePermissions(input: any): string[] {
  const list: string[] = Array.isArray(input)
    ? input
    : input?.permissions
      ? (Array.isArray(input.permissions) ? input.permissions : [input.permissions])
      : input?.permission
        ? [input.permission]
        : [];
  const permissions = [...new Set(list.map(String).map((p) => p.trim()).filter(Boolean))];
  for (const permission of permissions) {
    if (!VALID_PERMISSIONS.has(permission)) throw new BadRequestError(`Unknown permission: ${permission}`);
  }
  return permissions;
}

async function findRole(idOrCode: string) {
  await ensureSystemRoles();
  const role = await AccessRole.findOne({
    $or: [{ _id: idOrCode }, { code: idOrCode.toUpperCase() }],
  }).lean();
  if (!role) throw new NotFoundError('Role not found');
  return role as any;
}

function roleView(role: any) {
  return { ...role, id: role._id };
}

export async function accessRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  // ---- Permission catalog -------------------------------------------------
  app.get('/permissions', {
    schema: { tags: ['Access'], summary: 'List all system permissions' },
    preHandler: [authorize(...READ_ROLES, UserRole.FINANCE_MANAGER, UserRole.OPERATIONS_MANAGER)],
  }, async (_request, reply) => {
    const permissions = permissionCatalog();
    const modules = [...new Set(permissions.map((p) => p.module))];
    sendSuccess(reply, { permissions, modules, total: permissions.length });
  });

  // ---- Roles --------------------------------------------------------------
  app.post('/roles', {
    schema: { tags: ['Access'], summary: 'Create a custom role' },
    preHandler: [authorize(...ADMIN_ROLES)],
  }, async (request, reply) => {
    const body = (request.body || {}) as any;
    if (!body.name || !body.code) throw new BadRequestError('name and code are required');
    const code = String(body.code).trim().toUpperCase();
    const existing = await AccessRole.findOne({ code }).lean();
    if (existing) throw new ConflictError('Role code already exists');
    const permissions = normalizePermissions(body.permissions || []);
    const role = await AccessRole.create({
      code,
      name: String(body.name).trim(),
      description: body.description,
      scope: body.scope ? String(body.scope).toUpperCase() : 'ORGANIZATION',
      permissions,
      isSystem: false,
      isActive: true,
      organizationId: body.organizationId,
      createdBy: request.user!.id,
    });
    sendCreated(reply, roleView(role.toObject()), 'Role created');
  });

  app.get('/roles', {
    schema: { tags: ['Access'], summary: 'List roles' },
    preHandler: [authorize(...READ_ROLES, UserRole.FINANCE_MANAGER, UserRole.OPERATIONS_MANAGER)],
  }, async (request, reply) => {
    await ensureSystemRoles();
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = {};
    if (query.scope) filter.scope = String(query.scope).toUpperCase();
    if (query.isActive !== undefined && query.isActive !== '') filter.isActive = query.isActive === true || query.isActive === 'true';
    if (query.search) {
      const rx = new RegExp(String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: rx }, { code: rx }, { description: rx }];
    }
    const actor = request.user!;
    if (![UserRole.SUPER_ADMIN, UserRole.ADMIN].includes(actor.role) && actor.organizationId) {
      filter.$and = [{ $or: [{ organizationId: actor.organizationId }, { organizationId: { $exists: false } }, { organizationId: null }] }];
    }
    const [roles, total] = await Promise.all([
      AccessRole.find(filter).sort({ isSystem: -1, name: 1 }).skip(skip).limit(limit).lean(),
      AccessRole.countDocuments(filter),
    ]);
    const roleIds = roles.map((r: any) => r._id);
    const counts = await UserRoleAssignment.aggregate([
      { $match: { roleId: { $in: roleIds }, isActive: true } },
      { $group: { _id: '$roleId', count: { $sum: 1 } } },
    ]);
    const countMap = new Map((counts as any[]).map((c) => [String(c._id), c.count]));
    sendPaginated(reply, roles.map((r: any) => ({ ...roleView(r), assignedUsers: countMap.get(String(r._id)) || 0 })), pagedMeta(total, page, limit));
  });

  app.get('/roles/:id', {
    schema: { tags: ['Access'], summary: 'Get a role' },
    preHandler: [authorize(...READ_ROLES, UserRole.FINANCE_MANAGER, UserRole.OPERATIONS_MANAGER)],
  }, async (request, reply) => {
    const role = await findRole((request.params as any).id);
    const assignedUsers = await UserRoleAssignment.countDocuments({ roleId: role._id, isActive: true });
    sendSuccess(reply, { ...roleView(role), assignedUsers });
  });

  app.put('/roles/:id', {
    schema: { tags: ['Access'], summary: 'Update a role' },
    preHandler: [authorize(...ADMIN_ROLES)],
  }, async (request, reply) => {
    const role = await findRole((request.params as any).id);
    const body = (request.body || {}) as any;
    const update: Record<string, any> = {};
    if (body.name !== undefined) update.name = String(body.name).trim();
    if (body.description !== undefined) update.description = body.description;
    if (body.scope !== undefined) update.scope = String(body.scope).toUpperCase();
    if (body.isActive !== undefined) update.isActive = Boolean(body.isActive);
    if (body.permissions !== undefined) update.permissions = normalizePermissions(body.permissions);
    const updated = await AccessRole.findByIdAndUpdate(role._id, { $set: update }, { new: true }).lean();
    sendSuccess(reply, roleView(updated), 'Role updated');
  });

  app.delete('/roles/:id', {
    schema: { tags: ['Access'], summary: 'Delete a custom role' },
    preHandler: [authorize(...ADMIN_ROLES)],
  }, async (request, reply) => {
    const role = await findRole((request.params as any).id);
    if (role.isSystem) throw new BadRequestError('System roles cannot be deleted');
    const assigned = await UserRoleAssignment.countDocuments({ roleId: role._id, isActive: true });
    if (assigned > 0) throw new ConflictError('Role is assigned to active users; remove assignments first');
    await AccessRole.deleteOne({ _id: role._id });
    sendSuccess(reply, { id: role._id, deleted: true }, 'Role deleted');
  });

  app.post('/roles/:id/permissions', {
    schema: { tags: ['Access'], summary: 'Add permissions to a role' },
    preHandler: [authorize(...ADMIN_ROLES)],
  }, async (request, reply) => {
    const role = await findRole((request.params as any).id);
    const toAdd = normalizePermissions(request.body || {});
    if (toAdd.length === 0) throw new BadRequestError('At least one permission is required');
    const merged = [...new Set([...(role.permissions || []), ...toAdd])];
    const updated = await AccessRole.findByIdAndUpdate(role._id, { $set: { permissions: merged } }, { new: true }).lean();
    sendSuccess(reply, roleView(updated), 'Permissions assigned');
  });

  app.put('/roles/:id/permissions', {
    schema: { tags: ['Access'], summary: 'Replace role permissions' },
    preHandler: [authorize(...ADMIN_ROLES)],
  }, async (request, reply) => {
    const role = await findRole((request.params as any).id);
    const permissions = normalizePermissions(request.body || {});
    const updated = await AccessRole.findByIdAndUpdate(role._id, { $set: { permissions } }, { new: true }).lean();
    sendSuccess(reply, roleView(updated), 'Permissions updated');
  });

  // ---- User role assignments ---------------------------------------------
  app.get('/users/:userId/roles', {
    schema: { tags: ['Access'], summary: 'List roles assigned to a user' },
    preHandler: [authorize(...READ_ROLES, UserRole.FINANCE_MANAGER, UserRole.OPERATIONS_MANAGER)],
  }, async (request, reply) => {
    const { userId } = request.params as any;
    const user = await User.findById(userId).select('fullName phone email role organizationId franchiseId branchId hubId').lean();
    if (!user) throw new NotFoundError('User not found');
    const assignments = await UserRoleAssignment.find({ userId, isActive: true }).lean();
    const roleIds = assignments.map((a: any) => a.roleId);
    const roles = await AccessRole.find({ _id: { $in: roleIds } }).lean();
    const roleMap = new Map((roles as any[]).map((r) => [String(r._id), r]));
    const direct = await UserPermission.find({ userId }).select('permission').lean();
    const effective = new Set<string>([
      ...(((ROLE_PERMISSIONS as any)[(user as any).role] as string[]) || []),
      ...direct.map((d: any) => d.permission),
    ]);
    for (const role of roles as any[]) for (const p of role.permissions || []) effective.add(p);
    sendSuccess(reply, {
      userId,
      baseRole: (user as any).role,
      scope: {
        organizationId: (user as any).organizationId,
        franchiseId: (user as any).franchiseId,
        branchId: (user as any).branchId,
        hubId: (user as any).hubId,
      },
      assignments: assignments.map((a: any) => ({ ...a, id: a._id, role: roleMap.get(String(a.roleId)) || null })),
      effectivePermissions: [...effective],
    });
  });

  app.post('/users/:userId/roles', {
    schema: { tags: ['Access'], summary: 'Assign a role to a user with optional scope' },
    preHandler: [authorize(...ADMIN_ROLES)],
  }, async (request, reply) => {
    const { userId } = request.params as any;
    const body = (request.body || {}) as any;
    const actor = request.user as AuthUser;
    const user = await User.findById(userId).lean();
    if (!user) throw new NotFoundError('User not found');
    if (!body.roleId && !body.roleCode && !body.role) throw new BadRequestError('roleId or roleCode is required');
    const role = await findRole(String(body.roleId || body.roleCode || body.role));
    if (role.code === 'GLOBAL_ADMIN' && actor.role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenError('Only a super admin can assign the Global Admin role');
    }
    if (actor.role === UserRole.ORGANIZATION_ADMIN && role.scope === 'GLOBAL') {
      throw new ForbiddenError('Organization admins cannot assign global roles');
    }
    const organizationId = body.organizationId || (user as any).organizationId || actor.organizationId;
    const franchiseId = body.franchiseId || (user as any).franchiseId || actor.franchiseId;
    const branchId = body.branchId || (user as any).branchId || actor.branchId;
    const hubId = body.hubId || (user as any).hubId || actor.hubId;
    if (actor.organizationId && organizationId && String(organizationId) !== String(actor.organizationId)) {
      throw new ForbiddenError('Cannot assign a role outside your organization');
    }
    if (role.scope === 'ORGANIZATION' && !organizationId) throw new BadRequestError('organizationId is required for this role');
    if (role.scope === 'FRANCHISE' && !franchiseId) throw new BadRequestError('franchiseId is required for this role');
    if (role.scope === 'BRANCH' && !branchId) throw new BadRequestError('branchId is required for this role');
    if (role.scope === 'HUB' && !hubId) throw new BadRequestError('hubId is required for this role');
    const assignment = await UserRoleAssignment.findOneAndUpdate(
      { userId, roleId: String(role._id) },
      {
        $set: {
          roleCode: role.code,
          scope: role.scope,
          organizationId,
          franchiseId,
          branchId,
          hubId,
          assignedBy: actor.id,
          isActive: true,
        },
        $setOnInsert: { assignedAt: new Date() },
      },
      { upsert: true, new: true },
    ).lean();
    const userUpdate: Record<string, any> = {};
    if (organizationId) userUpdate.organizationId = organizationId;
    if (franchiseId) userUpdate.franchiseId = franchiseId;
    if (branchId) userUpdate.branchId = branchId;
    if (hubId) userUpdate.hubId = hubId;
    userUpdate.scope = role.scope;
    const legacyRole = LEGACY_ROLE_BY_CODE[role.code];
    if (body.primaryRole === true && legacyRole) userUpdate.role = legacyRole;
    if (Object.keys(userUpdate).length > 0 && role.scope !== 'GLOBAL') {
      await User.updateOne({ _id: userId }, { $set: userUpdate });
    } else if (body.primaryRole === true && legacyRole) {
      await User.updateOne({ _id: userId }, { $set: { role: legacyRole } });
    }
    sendCreated(reply, { ...(assignment as any), id: (assignment as any)._id, role: roleView(role) }, 'Role assigned');
  });

  app.delete('/users/:userId/roles/:roleId', {
    schema: { tags: ['Access'], summary: 'Remove a role from a user' },
    preHandler: [authorize(...ADMIN_ROLES)],
  }, async (request, reply) => {
    const { userId, roleId } = request.params as any;
    const role = await findRole(roleId);
    const result = await UserRoleAssignment.deleteOne({ userId, roleId: String(role._id) });
    if (result.deletedCount === 0) throw new NotFoundError('Role assignment not found');
    sendSuccess(reply, { userId, roleId: role._id, removed: true }, 'Role removed');
  });
}
