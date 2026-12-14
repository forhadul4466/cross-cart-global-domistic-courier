import { FastifyInstance } from 'fastify';
import { authenticate } from '@core/middleware/auth.js';
import { authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { AuditController } from '../controllers/audit.controller.js';
import { paginated, paginationQuery, str } from '@core/utils/swagger.js';

const controller = new AuditController();

export async function auditRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.get('/', {
    schema: {
      tags: ['Audit'],
      summary: 'List audit logs',
      description: 'Paginated list of audit log entries (admin)',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          action: str('Filter by audit action'),
          actorId: str('Filter by actor user ID'),
          resourceType: str('Filter by resource type'),
          hubId: str('Filter by hub ID (hub roles are auto-scoped to their hub)'),
        },
      },
      response: paginated({
        type: 'object',
        properties: {
          id: str(),
          action: str(),
          actorId: str(),
          actorRole: str(),
          resourceType: str(),
          resourceId: str(),
          details: { type: 'object', additionalProperties: true },
          ipAddress: str(),
          userAgent: str(),
          createdAt: str(),
        },
      }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.FINANCE_MANAGER)],
  }, controller.list.bind(controller));
}
