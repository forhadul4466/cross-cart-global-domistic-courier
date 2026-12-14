import { FastifyRequest, FastifyReply } from 'fastify';
import { claimsService } from '../services/claims.service.js';
import { sendSuccess, sendCreated, sendPaginated } from '@core/utils/response.js';

export class ClaimsController {
  async create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await claimsService.create(request.body as any, request.user!);
    sendCreated(reply, data, 'Claim submitted');
  }

  async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await claimsService.list(request.query as any, request.user!);
    sendPaginated(reply, result.data, result.meta);
  }

  async stats(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    sendSuccess(reply, await claimsService.stats(request.user!));
  }

  async getById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(reply, await claimsService.getById(id, request.user!));
  }

  async review(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(reply, await claimsService.review(id, request.body as any, request.user!), 'Claim under review');
  }

  async decide(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(reply, await claimsService.decide(id, request.body as any, request.user!), 'Claim decision saved');
  }

  async settle(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(reply, await claimsService.settle(id, request.body as any, request.user!), 'Claim settled');
  }

  async cancel(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(reply, await claimsService.cancel(id, request.user!), 'Claim cancelled');
  }
}
