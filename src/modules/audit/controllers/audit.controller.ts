import { FastifyRequest, FastifyReply } from 'fastify';
import { auditService } from '@core/audit/audit.service.js';
import { sendPaginated } from '@core/utils/response.js';
import { parsePagination } from '@core/utils/helpers.js';
import { UserRole } from '@core/types/index.js';

export class AuditController {
  async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const query = request.query as Record<string, any>;
    const { page, limit } = parsePagination(query);
    const user = request.user as any;
    const isHubRole = user && (user.role === UserRole.HUB_MANAGER || user.role === UserRole.HUB_OPERATOR);
    const result = await auditService.query({
      actorId: query.actorId,
      action: query.action,
      resourceType: query.resourceType,
      resourceId: query.resourceId,
      hubId: isHubRole ? user.hubId : query.hubId,
      fromDate: query.fromDate ? new Date(query.fromDate) : undefined,
      toDate: query.toDate ? new Date(query.toDate) : undefined,
      page,
      limit,
    });
    sendPaginated(reply, result.data, result.meta);
  }
}