import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { SmsController } from '../controllers/sms.controller.js';
import { ok, created, paginated, params, str, anyData, paginationQuery } from '@core/utils/swagger.js';

const controller = new SmsController();

const smsLogSchema = {
  type: 'object',
  properties: {
    id: str('SMS log ID'),
    userId: str('Resolved platform user'),
    phone: str('Recipient phone (empty for push rows)'),
    message: str('Message body'),
    template: str('Template key when used'),
    channel: str('SMS or PUSH'),
    provider: str('Provider that handled the send'),
    status: str('SENT / FAILED / SKIPPED'),
    providerId: str('Provider-issued message id'),
    error: str('Failure reason'),
    sentAt: str('ISO timestamp'),
  },
};

const smsOutcomeSchema = {
  type: 'object',
  properties: {
    id: str('SMS log ID'),
    phone: str('Recipient phone'),
    userId: str('Resolved platform user'),
    provider: str(),
    status: str('SENT / FAILED / SKIPPED'),
    providerId: str('Provider-issued message id'),
    error: str('Failure reason'),
    message: str(),
    sentAt: str('ISO timestamp'),
  },
};

const deviceTokenSchema = {
  type: 'object',
  properties: {
    id: str('Device token record ID'),
    token: str('Push token'),
    platform: str('ANDROID / IOS / WEB'),
    isActive: { type: 'boolean' },
    lastSeenAt: str('ISO timestamp'),
  },
};

/** Admin-only routes share this guard (SUPER_ADMIN bypasses internally). */
const admin = [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)];

export async function smsRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  // ============================================
  // ADMIN — SMS logs, sends, stats
  // ============================================

  app.get('/logs', {
    schema: {
      tags: ['SMS'],
      summary: 'List SMS logs',
      description: 'Paginated SMS/push delivery log with filters (admin)',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          phone: str('Filter by recipient phone (any formatting)'),
          status: str('SENT / FAILED / SKIPPED'),
          channel: str('SMS / PUSH'),
          userId: str('Filter by platform user'),
          from: str('Date range start (ISO)'),
          to: str('Date range end (ISO)'),
        },
      },
      response: paginated(smsLogSchema),
    },
    preHandler: admin,
  }, controller.listLogs.bind(controller));

  app.post('/send', {
    schema: {
      tags: ['SMS'],
      summary: 'Send an SMS',
      description: 'Send a message to a phone or platform user; user is resolved by phone when possible (admin)',
      body: {
        type: 'object',
        required: ['message'],
        properties: {
          phone: str('Recipient phone (either phone or userId is required)'),
          userId: str('Target platform user (either phone or userId is required)'),
          message: str('Message body'),
          template: str('Optional template key (otp, booking_update, cod_settlement)'),
          vars: { type: 'object', additionalProperties: { type: 'string' } },
        },
      },
      response: created({ sms: smsOutcomeSchema }),
    } as any,
    preHandler: admin,
  }, controller.send.bind(controller));

  app.post('/test', {
    schema: {
      tags: ['SMS'],
      summary: 'Send a test SMS',
      description: 'Raw provider check — no user resolution, no opt-out filtering (admin)',
      body: {
        type: 'object',
        required: ['phone', 'message'],
        properties: {
          phone: str('Recipient phone'),
          message: str('Message body'),
        },
      },
      response: created({ sms: smsOutcomeSchema }),
    } as any,
    preHandler: admin,
  }, controller.sendTest.bind(controller));

  app.get('/stats', {
    schema: {
      tags: ['SMS'],
      summary: 'SMS stats',
      description: 'Message counts by status for today / 7d / 30d (admin)',
      response: ok({
        type: 'object',
        properties: {
          today: { type: 'object', additionalProperties: { type: 'number' } },
          week: { type: 'object', additionalProperties: { type: 'number' } },
          month: { type: 'object', additionalProperties: { type: 'number' } },
        },
      }),
    },
    preHandler: admin,
  }, controller.stats.bind(controller));

  app.get('/templates', {
    schema: {
      tags: ['SMS'],
      summary: 'SMS templates',
      description: 'Available SMS message templates (admin)',
      response: ok({ templates: { type: 'array', items: { type: 'object', additionalProperties: true } } }),
    },
    preHandler: admin,
  }, controller.templates.bind(controller));

  // ============================================
  // DEVICE TOKENS — self-service for any authenticated user
  // ============================================

  app.post('/devices', {
    schema: {
      tags: ['SMS'],
      summary: 'Register device token',
      description: 'Register (or refresh) a push notification token for the authenticated user',
      body: {
        type: 'object',
        required: ['token'],
        properties: {
          token: str('Push token (FCM / APNs / web-push)'),
          platform: str('ANDROID (default) / IOS / WEB'),
        },
      },
      response: created({ device: deviceTokenSchema }),
    } as any,
  }, controller.registerDevice.bind(controller));

  app.get('/devices/me', {
    schema: {
      tags: ['SMS'],
      summary: 'My device tokens',
      description: 'Active device tokens of the authenticated user',
      response: ok({ devices: { type: 'array', items: deviceTokenSchema } }),
    },
  }, controller.myDevices.bind(controller));

  app.delete('/devices/:token', {
    schema: {
      tags: ['SMS'],
      summary: 'Remove device token',
      description: 'Remove one of the authenticated user\'s device tokens',
      params: params({ token: str('Push token (URL-encoded)') }, ['token']),
      response: ok(anyData),
    } as any,
  }, controller.deleteDevice.bind(controller));
}
