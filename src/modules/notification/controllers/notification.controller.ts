import { FastifyRequest, FastifyReply } from 'fastify';
import { NotificationService } from '../services/notification.service.js';
import { sendSuccess, sendPaginated } from '@core/utils/response.js';

const notificationService = new NotificationService();

export class NotificationController {
  async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await notificationService.list(request.user!.id, request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }
  async markRead(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    await notificationService.markRead(id, request.user!.id);
    sendSuccess(reply, null, 'Marked as read');
  }
  async markAllRead(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    await notificationService.markAllRead(request.user!.id);
    sendSuccess(reply, null, 'All marked as read');
  }
  async getUnreadCount(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const count = await notificationService.getUnreadCount(request.user!.id);
    sendSuccess(reply, { count });
  }
  async getPreferences(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const preferences = await notificationService.getPreferences(request.user!.id);
    sendSuccess(reply, preferences);
  }
  async updatePreferences(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const preferences = await notificationService.updatePreferences(request.user!.id, request.body as any);
    sendSuccess(reply, preferences, 'Notification preferences updated');
  }
  async getTemplates(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const templates = await notificationService.getTemplates();
    sendSuccess(reply, templates);
  }
  async listTemplates(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const templates = await notificationService.listTemplates();
    sendSuccess(reply, templates);
  }
  async createTemplate(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const template = await notificationService.createTemplate(request.body as any);
    sendSuccess(reply, { template }, 'Template created');
  }
  async updateTemplate(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const template = await notificationService.updateTemplate(id, request.body as any);
    sendSuccess(reply, { template }, 'Template updated');
  }
  async deleteTemplate(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    await notificationService.deleteTemplate(id);
    sendSuccess(reply, null, 'Template deleted');
  }
}
