import { FastifyRequest, FastifyReply } from 'fastify';
import { sendSuccess, sendPaginated } from '@core/utils/response.js';
import { smsService } from '../services/sms.service.js';
import { listSmsTemplates } from '../templates/sms-templates.js';

export class SmsController {
  // ============================================
  // ADMIN
  // ============================================

  async listLogs(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await smsService.listLogs(request.query as Record<string, any>);
    sendPaginated(reply, result.data, result.meta);
  }

  /** Manual send: { phone?, userId?, message, template?, vars? } */
  async send(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const body = request.body as { phone?: string; userId?: string; message: string; template?: string; vars?: Record<string, string> };
    const result = body.userId
      ? await smsService.sendToUser(body.userId, body.message, {
          ...(body.template ? { template: body.template } : {}),
          ...(body.vars ? { vars: body.vars } : {}),
          triggeredBy: request.user!.id,
        })
      : await smsService.send(body.phone as string, body.message, {
          ...(body.template ? { template: body.template } : {}),
          ...(body.vars ? { vars: body.vars } : {}),
          triggeredBy: request.user!.id,
        });
    sendSuccess(reply, { sms: result }, 'SMS processed', 201);
  }

  /** E2E provider check: { phone, message } — bypasses user resolution + opt-out. */
  async sendTest(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const body = request.body as { phone: string; message: string };
    const result = await smsService.sendTest(body.phone, body.message, request.user!.id);
    sendSuccess(reply, { sms: result }, 'Test SMS processed', 201);
  }

  async stats(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const stats = await smsService.stats();
    sendSuccess(reply, stats);
  }

  async templates(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    sendSuccess(reply, { templates: listSmsTemplates() });
  }

  // ============================================
  // DEVICE TOKENS (self-service, any authenticated user)
  // ============================================

  async registerDevice(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const body = request.body as { token: string; platform?: string };
    const device = await smsService.registerDevice(request.user!.id, body.token, body.platform);
    sendSuccess(reply, { device }, 'Device token registered', 201);
  }

  async deleteDevice(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { token } = request.params as { token: string };
    const decodedToken = decodeURIComponent(token);
    const result = await smsService.removeDevice(request.user!.id, decodedToken);
    sendSuccess(reply, result, 'Device token removed');
  }

  async myDevices(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const devices = await smsService.myDevices(request.user!.id);
    sendSuccess(reply, { devices });
  }
}
