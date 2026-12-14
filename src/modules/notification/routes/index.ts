import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { NotificationController } from '../controllers/notification.controller.js';
import { ok, created, paginated, idParam, paginationQuery, str, bool } from '@core/utils/swagger.js';

const controller = new NotificationController();

const notificationSchema = {
  type: 'object',
  properties: {
    id: str('Notification ID'),
    type: str(),
    title: str(),
    body: str(),
    data: { type: 'object', additionalProperties: true },
    isRead: bool(),
    readAt: str(),
    createdAt: str(),
  },
};

export async function notificationRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.get('/', {
    schema: {
      tags: ['Notifications'],
      summary: 'List notifications',
      description: 'Paginated list of notifications for the authenticated user',
      query: {
        ...paginationQuery,
        properties: { ...paginationQuery.properties, unreadOnly: bool('Only show unread notifications') },
      },
      response: paginated(notificationSchema),
    },
  }, controller.list.bind(controller));

  app.get('/unread-count', {
    schema: {
      tags: ['Notifications'],
      summary: 'Unread count',
      description: 'Number of unread notifications for the authenticated user',
      response: ok({ unreadCount: { type: 'integer' } }),
    },
  }, controller.getUnreadCount.bind(controller));

  app.get('/preferences', {
    schema: {
      tags: ['Notifications'],
      summary: 'Get notification preferences',
      description: 'Channel preferences (email / SMS / push / WhatsApp) and quiet hours for the authenticated user',
      response: ok({ type: 'object', additionalProperties: true }),
    },
  }, controller.getPreferences.bind(controller));

  app.put('/preferences', {
    schema: {
      tags: ['Notifications'],
      summary: 'Update notification preferences',
      description: 'Update channel preferences and quiet hours for the authenticated user',
      body: {
        type: 'object',
        additionalProperties: false,
        properties: {
          email: bool(),
          sms: bool(),
          push: bool(),
          whatsapp: bool(),
          language: str('Preferred language: en or bn'),
          quietHours: {
            type: 'object',
            additionalProperties: false,
            properties: {
              enabled: bool(),
              start: str('HH:mm'),
              end: str('HH:mm'),
            },
          },
        },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
  }, controller.updatePreferences.bind(controller));

  app.put('/:id/read', {
    schema: {
      tags: ['Notifications'],
      summary: 'Mark as read',
      description: 'Mark a single notification as read',
      params: idParam,
      response: ok({ notification: notificationSchema }),
    },
  }, controller.markRead.bind(controller));

  app.put('/read-all', {
    schema: {
      tags: ['Notifications'],
      summary: 'Mark all as read',
      description: 'Mark all notifications of the user as read',
      response: ok({ markedCount: { type: 'integer' } }),
    },
  }, controller.markAllRead.bind(controller));

  app.get('/templates', {
    schema: {
      tags: ['Notifications'],
      summary: 'Notification templates',
      description: 'List available notification templates',
      response: ok({ type: 'array', items: { type: 'object', additionalProperties: true } }),
    },
  }, controller.getTemplates.bind(controller));

  app.get('/templates/all', {
    schema: {
      tags: ['Notifications'],
      summary: 'List all templates',
      description: 'List all notification templates including inactive (admin)',
      response: ok({ type: 'array', items: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.listTemplates.bind(controller));

  app.post('/templates', {
    schema: {
      tags: ['Notifications'],
      summary: 'Create template',
      description: 'Create a notification template (admin)',
      body: {
        type: 'object',
        required: ['code', 'name', 'type', 'template'],
        properties: {
          code: str('Unique template code'),
          name: str('Template name'),
          type: str('Notification type / channel'),
          subject: str(),
          template: str('Template body with placeholders like {{name}}'),
          variables: { type: 'array', items: str() },
          isActive: bool(),
        },
      },
      response: ok({ template: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.createTemplate.bind(controller));

  app.put('/templates/:id', {
    schema: {
      tags: ['Notifications'],
      summary: 'Update template',
      description: 'Update a notification template (admin)',
      params: idParam,
      body: {
        type: 'object',
        properties: {
          code: str(),
          name: str(),
          type: str(),
          subject: str(),
          template: str(),
          variables: { type: 'array', items: str() },
          isActive: bool(),
        },
      },
      response: ok({ template: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.updateTemplate.bind(controller));

  app.delete('/templates/:id', {
    schema: {
      tags: ['Notifications'],
      summary: 'Delete template',
      description: 'Delete a notification template (admin)',
      params: idParam,
      response: ok(),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.deleteTemplate.bind(controller));
}
