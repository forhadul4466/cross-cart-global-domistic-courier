import { FastifyInstance, FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { authenticate, authorize, requirePermission } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { SYSTEM_PERMISSIONS } from '@core/constants/index.js';
import { AutomationController } from '../controllers/automation.controller.js';
import { ok, paginated, str, int, bool, params } from '@core/utils/swagger.js';

const controller = new AutomationController();

const convertSchema = (schema: any) => z.toJSONSchema(schema, { target: 'draft-7', io: 'input' });

const updateAutomationSchema = z.object({
  enabled: z.boolean().optional(),
  settings: z.record(z.string(), z.any()).optional(),
});

const listRunsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  automation: z.string().optional(),
  status: z.enum(['RUNNING', 'SUCCESS', 'FAILED', 'SKIPPED']).optional(),
});

const runSchema = {
  type: 'object',
  properties: {
    id: str('Run ID'),
    automation: str('Automation key'),
    status: { type: 'string', enum: ['RUNNING', 'SUCCESS', 'FAILED', 'SKIPPED'] },
    triggeredBy: str('Triggering user or "scheduler"'),
    // Execution payloads are free-form: keep them schema-less so
    // fast-json-stringify never has to resolve a union type (older builds
    // returned 500 while serializing these fields).
    input: { description: 'Execution input' },
    output: { description: 'Execution output' },
    error: str(),
    durationMs: int('Execution duration in milliseconds'),
    startedAt: str(),
    finishedAt: str(),
    retryOf: str('Previous failed run this retry is chained to'),
    retryCount: int(),
  },
};

const automationSchema = {
  type: 'object',
  properties: {
    key: str('Automation key'),
    label: str(),
    description: str(),
    defaultEnabled: bool(),
    enabled: bool('Live on/off state'),
    settings: { type: 'object', additionalProperties: true, description: 'Resolved setting values' },
  },
};

/** Mutations: SUPER_ADMIN/ADMIN with the automation:manage permission. */
const manageMutation = {
  preHandler: [
    authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN),
    requirePermission(SYSTEM_PERMISSIONS.AUTOMATION_MANAGE),
  ],
};

export const automationRoutes: FastifyPluginAsync = async (app: FastifyInstance): Promise<void> => {
  app.addHook('preHandler', authenticate);

  // Read access: admins plus finance managers.
  const READ = authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER);

  app.get('/health', {
    schema: {
      tags: ['Automations'],
      summary: 'Automation health',
      description: '7-day success rate, last failure and average duration per automation.',
      response: ok({
        summary: { type: 'object', additionalProperties: true },
        automations: { type: 'array', items: { type: 'object', additionalProperties: true } },
      }),
    },
    preHandler: [READ],
  }, controller.health.bind(controller));

  app.get('/', {
    schema: {
      tags: ['Automations'],
      summary: 'List automations',
      description: 'Automation registry merged with live configuration (enabled state + resolved settings)',
      response: ok({ automations: { type: 'array', items: automationSchema } }),
    },
    preHandler: [READ],
  }, controller.list.bind(controller));

  app.patch('/:key', {
    ...manageMutation,
    schema: {
      tags: ['Automations'],
      summary: 'Update automation',
      description: 'Enable/disable an automation and/or update its settings (super admin or admin)',
      params: params({ key: str('Automation key') }, ['key']),
      body: convertSchema(updateAutomationSchema),
      response: ok({ automation: automationSchema }),
    },
  }, controller.update.bind(controller));

  app.get('/runs', {
    schema: {
      tags: ['Automations'],
      summary: 'List automation runs',
      description: 'Paginated automation execution history, newest first',
      query: convertSchema(listRunsQuerySchema),
      response: paginated(runSchema),
    },
    preHandler: [READ],
  }, controller.listRuns.bind(controller));

  app.get('/runs/:id', {
    schema: {
      tags: ['Automations'],
      summary: 'Get automation run',
      description: 'Single automation run with input, output and error details',
      params: params({ id: str('Run ID') }, ['id']),
      response: ok({ run: runSchema }),
    },
    preHandler: [READ],
  }, controller.getRun.bind(controller));

  app.post('/:key/run', {
    ...manageMutation,
    schema: {
      tags: ['Automations'],
      summary: 'Run automation now',
      description: 'Manually execute an automation that has a registered runner (super admin or admin)',
      params: params({ key: str('Automation key') }, ['key']),
      response: ok(runSchema),
    },
  }, controller.run.bind(controller));

  app.post('/runs/:id/retry', {
    ...manageMutation,
    schema: {
      tags: ['Automations'],
      summary: 'Retry automation run',
      description: 'Retry a failed run as a new chained run (only for automations wired to runners)',
      params: params({ id: str('Run ID') }, ['id']),
      response: ok({ run: runSchema }),
    },
  }, controller.retryRun.bind(controller));
};
