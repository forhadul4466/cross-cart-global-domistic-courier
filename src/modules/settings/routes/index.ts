import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { SettingsController } from '../controllers/settings.controller.js';
import { ok, paginated, str, params } from '@core/utils/swagger.js';

const controller = new SettingsController();

const settingSchema = {
  type: 'object',
  properties: {
    key: str('Setting key'),
    value: { description: 'Setting value (any JSON)' },
    group: str('Setting group'),
    isPublic: { type: 'boolean' },
    updatedBy: str('User ID'),
    updatedAt: str(),
  },
};

export async function settingsRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);
  app.get('/', {
    schema: {
      tags: ['Settings'],
      summary: 'List settings',
      description: 'List all system settings as a key → value map (admin)',
      response: ok({ type: 'object', additionalProperties: true, description: 'Map of setting key → value' }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.getAll.bind(controller));

  app.get('/:key', {
    schema: {
      tags: ['Settings'],
      summary: 'Get setting',
      description: 'Get a single setting by key (admin)',
      params: params({ key: str('Setting key') }, ['key']),
      response: ok(settingSchema),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.getByKey.bind(controller));

  app.put('/:key', {
    schema: {
      tags: ['Settings'],
      summary: 'Upsert setting',
      description: 'Create or update a setting by key (super admin or admin)',
      params: params({ key: str('Setting key') }, ['key']),
      body: {
        type: 'object',
        properties: {
          value: { description: 'Setting value (any JSON)' },
          group: str(),
          isPublic: { type: 'boolean' },
        },
      },
      response: ok({ setting: settingSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.upsert.bind(controller));

  app.post('/bulk', {
    schema: {
      tags: ['Settings'],
      summary: 'Bulk update settings',
      description: 'Update multiple settings at once (super admin or admin)',
      body: {
        type: 'object',
        required: ['settings'],
        properties: {
          settings: { type: 'object', additionalProperties: true },
        },
      },
      response: ok({ updated: { type: 'integer' }, settings: { type: 'array', items: settingSchema } }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.updateMany.bind(controller));
}

/**
 * Unauthenticated settings surface. Only values explicitly flagged
 * `isPublic` are ever returned, so operational secrets stay private.
 * First-run detection and initialization must also live here: the admin
 * panel calls them before any session exists.
 */
export async function publicSettingsRoutes(app: FastifyInstance): Promise<void> {
  app.get('/public', {
    schema: {
      tags: ['Settings'],
      summary: 'Public settings',
      description: 'Settings marked public as a key → value map (no authentication required)',
      response: ok({ type: 'object', additionalProperties: true, description: 'Map of public setting key → value' }),
    },
  }, controller.getPublicSettings.bind(controller));

  app.get('/public/:key', {
    schema: {
      tags: ['Settings'],
      summary: 'Get public setting',
      description: 'Get a single public setting by key (no authentication required)',
      params: params({ key: str('Setting key') }, ['key']),
      response: ok(settingSchema),
    },
  }, controller.getPublicByKey.bind(controller));

  /**
   * Initialize the system — create the first super admin.
   * Only works once, before the system is initialized.
   */
  app.post('/initialize', {
    config: { rateLimit: { max: 5, timeWindow: 60_000 } },
    schema: {
      tags: ['Settings'],
      summary: 'Initialize system',
      description: 'Initialize the platform with the first super admin. Only works before initialization.',
      body: {
        type: 'object',
        required: ['fullName', 'phone', 'password'],
        properties: {
          fullName: { type: 'string', description: 'Full name of the super admin' },
          phone: { type: 'string', description: 'Phone number (Bangladesh format)' },
          password: { type: 'string', minLength: 8, description: 'Password for the super admin account' },
        },
      },
      response: ok({ user: { type: 'object', additionalProperties: true }, initialized: { type: 'boolean' } }),
    },
  }, controller.initializeSystem.bind(controller));

  app.get('/initialized', {
    config: { rateLimit: { max: 60, timeWindow: 60_000 } },
    schema: {
      tags: ['Settings'],
      summary: 'Check if system is initialized',
      description: 'Check whether the system has been initialized with a super admin (no authentication required)',
      response: ok({ initialized: { type: 'boolean' } }),
    },
  }, controller.isInitialized.bind(controller));
}
