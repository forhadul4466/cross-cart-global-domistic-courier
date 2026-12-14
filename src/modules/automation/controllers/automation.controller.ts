import { FastifyRequest, FastifyReply } from 'fastify';
import { AutomationService } from '../services/automation.service.js';
import { sendSuccess, sendPaginated } from '@core/utils/response.js';

const service = new AutomationService();

export class AutomationController {
  async list(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.listAutomations();
    sendSuccess(reply, data);
  }

  async health(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.health();
    sendSuccess(reply, data);
  }

  async update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { key } = request.params as { key: string };
    const data = await service.updateAutomation(key, request.body as any, request.user!);
    sendSuccess(reply, data, 'Automation updated');
  }

  async listRuns(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await service.listRuns(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  async getRun(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await service.getRun(id);
    sendSuccess(reply, data);
  }

  async run(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { key } = request.params as { key: string };
    const data = await service.runAutomation(key, request.user!);
    sendSuccess(reply, data, 'Automation started');
  }

  async retryRun(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await service.retryRun(id, request.user!);
    sendSuccess(reply, data, 'Retry started');
  }
}
