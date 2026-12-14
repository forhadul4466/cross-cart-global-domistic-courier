import { FastifyRequest, FastifyReply } from 'fastify';
import { UserService } from '../services/user.service.js';
import { sendSuccess, sendCreated, sendPaginated } from '@core/utils/response.js';
import { ROLE_PERMISSIONS, SYSTEM_PERMISSIONS } from '@core/constants/index.js';
import { BadRequestError } from '@core/errors/index.js';

const userService = new UserService();

export class UserController {
  async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await userService.list(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  async getStats(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const stats = await userService.stats();
    sendSuccess(reply, stats);
  }

  async getPermissionsCatalog(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    sendSuccess(reply, { rolePermissions: ROLE_PERMISSIONS, systemPermissions: SYSTEM_PERMISSIONS });
  }

  async getById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const user = await userService.getById(id);
    sendSuccess(reply, user);
  }

  async create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const user = await userService.create(request.body as any, request.user!);
    sendCreated(reply, user, 'User created');
  }

  async update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const user = await userService.update(id, request.body as any, request.user!);
    sendSuccess(reply, user, 'User updated');
  }

  async delete(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    await userService.delete(id, request.user!);
    sendSuccess(reply, null, 'User deleted');
  }

  async assignRole(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const { role, hubId, pickupShopId } = request.body as { role: string; hubId?: string; pickupShopId?: string };
    const user = await userService.assignRole(id, role, request.user!, hubId, pickupShopId);
    sendSuccess(reply, user, 'Role assigned');
  }

  async assignPermission(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const body = request.body as { permission?: string; permissions?: string[] };
    const permissions = body.permissions?.length ? body.permissions : (body.permission ? [body.permission] : []);
    if (!permissions.length) {
      throw new BadRequestError('permission or permissions is required');
    }
    let user: any = null;
    for (const permission of permissions) {
      user = await userService.assignPermission(id, permission, request.user!);
    }
    sendSuccess(reply, user, 'Permission assigned');
  }

  async removePermission(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const body = request.body as { permission?: string; permissions?: string[] };
    const permissions = body.permissions?.length ? body.permissions : (body.permission ? [body.permission] : []);
    if (!permissions.length) {
      throw new BadRequestError('permission or permissions is required');
    }
    let user: any = null;
    for (const permission of permissions) {
      user = await userService.removePermission(id, permission, request.user!);
    }
    sendSuccess(reply, user ?? { id }, 'Permission removed');
  }

  async getActivityLogs(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const result = await userService.getActivityLogs(id, request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }
}
