import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { ok, paginated, paginationQuery, str } from '@core/utils/swagger.js';
import { logger } from '@infra/logger/logger.js';
import { syncSandboxOutboxTtl } from '@infra/sandbox/sandbox-message.model.js';
import { SystemController } from '../controllers/system.controller.js';

/**
 * System routes (mounted at /api/v1/system in src/index.ts). Read access for
 * SUPER_ADMIN and ADMIN; clearing the sandbox outbox is SUPER_ADMIN only.
 */

const controller = new SystemController();
const adminOnly = authorize(UserRole.ADMIN);
const superAdminOnly = authorize(UserRole.SUPER_ADMIN);

export async function systemRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  await syncSandboxOutboxTtl().catch((error: any) => {
    logger.warn({ error: error?.message }, 'Sandbox outbox TTL sync failed');
  });

  app.get('/integrations', {
    preHandler: [adminOnly],
    schema: {
      tags: ['System'],
      summary: 'Integration modes',
      description:
        'Mode of every external integration (LIVE, SANDBOX, LOCAL, PUBLIC, MANUAL, DISABLED), computed from the current env, with the env vars still missing for LIVE (SUPER_ADMIN, ADMIN).',
      response: ok({ type: 'object', additionalProperties: true }),
    },
  }, controller.integrations.bind(controller));

  app.get('/sandbox-outbox', {
    preHandler: [adminOnly],
    schema: {
      tags: ['System'],
      summary: 'Sandbox outbox',
      description:
        'Messages captured while a channel runs in SANDBOX mode, newest first. Optional channel filter: sms, email, whatsapp, push (SUPER_ADMIN, ADMIN).',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          channel: str('sms | email | whatsapp | push'),
        },
      },
      response: paginated({ type: 'object', additionalProperties: true }),
    },
  }, controller.sandboxOutbox.bind(controller));

  app.delete('/sandbox-outbox', {
    preHandler: [superAdminOnly],
    schema: {
      tags: ['System'],
      summary: 'Clear sandbox outbox',
      description: 'Delete every captured sandbox message (SUPER_ADMIN only).',
      response: ok({ type: 'object', additionalProperties: true }),
    },
  }, controller.clearSandboxOutbox.bind(controller));
}
