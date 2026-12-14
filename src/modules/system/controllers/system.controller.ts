import { FastifyRequest, FastifyReply } from 'fastify';
import { sendPaginated, sendSuccess } from '@core/utils/response.js';
import { systemService } from '../services/system.service.js';

export class SystemController {
  async integrations(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
    sendSuccess(reply, systemService.integrations());
  }

  async sandboxOutbox(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await systemService.listSandboxOutbox(request.query as Record<string, any>);
    sendPaginated(reply, result.data, result.meta);
  }

  async clearSandboxOutbox(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await systemService.clearSandboxOutbox();
    sendSuccess(reply, result, 'Sandbox outbox cleared');
  }
}
