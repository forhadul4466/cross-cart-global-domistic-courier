import { FastifyInstance } from 'fastify';
import { authenticate, authorize, requirePermission } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { SYSTEM_PERMISSIONS } from '@core/constants/index.js';
import { UserController } from '../controllers/user.controller.js';
import { createUserSchema, updateUserSchema, assignRoleSchema, assignPermissionSchema } from '../validators/user.validator.js';
import { z } from 'zod';
import { ok, created, paginated, idParam, paginationQuery, str, params } from '@core/utils/swagger.js';

const controller = new UserController();

const convertSchema = (schema: any) => z.toJSONSchema(schema, { target: 'draft-7', io: 'input' });

export async function userRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.get('/', {
    schema: {
      tags: ['Users'],
      summary: 'List users',
      description: 'Paginated list of every user, including super admins (admin / super admin)',
      query: {
        type: 'object',
        properties: {
          ...paginationQuery.properties,
          search: str('Free-text match on name, phone or email'),
          role: str('Filter by role'),
          isActive: { type: 'boolean', description: 'Filter by active status' },
          isVerified: { type: 'boolean', description: 'Filter by email/contact verification' },
          merchantId: str('Filter by merchant'),
          hubId: str('Filter by hub'),
          pickupShopId: str('Filter by pickup shop'),
          createdFrom: str('Joined on or after this ISO date'),
          createdTo: str('Joined on or before this ISO date (inclusive day)'),
        },
      },
      response: paginated({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.list.bind(controller));

  app.get('/stats', {
    schema: {
      tags: ['Users'],
      summary: 'User statistics',
      description: 'Headline counts for the users dashboard: totalUsers, activeUsers, inactiveUsers, verifiedUsers, unverifiedUsers, newLast30Days and per-role counts (requires users:read)',
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN), requirePermission(SYSTEM_PERMISSIONS.USERS_READ)],
  }, controller.getStats.bind(controller));

  app.get('/permissions/catalog', {
    schema: {
      tags: ['Users'],
      summary: 'Permissions catalog',
      description: 'Role-based permission map and the full system permission list (admin)',
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.getPermissionsCatalog.bind(controller));

  app.get('/:id', {
    schema: {
      tags: ['Users'],
      summary: 'Get user',
      description: 'Get a single user by id (admin)',
      params: idParam,
      response: ok({ user: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.getById.bind(controller));

  app.post('/', {
    schema: {
      tags: ['Users'],
      summary: 'Create user',
      description: 'Create an internal user / staff member (admin)',
      body: convertSchema(createUserSchema),
      response: created({ user: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.create.bind(controller));

  app.put('/:id', {
    schema: {
      tags: ['Users'],
      summary: 'Update user',
      description:
        'Update any user\'s details (name, phone, email, avatar, status, hub, merchant). Admins can edit every account including super admins; resetting a super admin password or deactivating them stays super-admin-only.',
      params: idParam,
      body: convertSchema(updateUserSchema),
      response: ok({ user: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.update.bind(controller));

  app.delete('/:id', {
    schema: {
      tags: ['Users'],
      summary: 'Delete user',
      description: 'Permanently remove a user (admin)',
      params: idParam,
      response: ok(),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.delete.bind(controller));

  app.patch('/:id/role', {
    schema: {
      tags: ['Users'],
      summary: 'Assign role',
      description: 'Change a user role (admin)',
      params: idParam,
      body: convertSchema(assignRoleSchema),
      response: ok({ user: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.assignRole.bind(controller));

  app.post('/:id/permissions', {
    schema: {
      tags: ['Users'],
      summary: 'Assign permissions',
      description:
        'Grant one or more granular permissions to any account (admin / super admin). Accepts `permission` or `permissions[]`.',
      params: idParam,
      body: convertSchema(assignPermissionSchema),
      response: ok({ user: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.assignPermission.bind(controller));

  app.delete('/:id/permissions', {
    schema: {
      tags: ['Users'],
      summary: 'Remove permissions',
      description: 'Revoke one or more granular permissions from any account (admin / super admin)',
      params: idParam,
      body: { type: 'object', properties: { permission: str(), permissions: { type: 'array', items: str() } } },
      response: ok({ user: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.removePermission.bind(controller));

  app.get('/:id/activity', {
    schema: {
      tags: ['Users'],
      summary: 'User activity',
      description: 'Get audit / activity logs for a user (admin / super admin)',
      params: idParam,
      query: paginationQuery,
      response: paginated({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.getActivityLogs.bind(controller));
}
