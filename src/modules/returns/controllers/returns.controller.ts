import { FastifyRequest, FastifyReply } from 'fastify';
import { ReturnsService } from '../services/returns.service.js';
import { sendSuccess, sendCreated, sendPaginated } from '@core/utils/response.js';

const returnsService = new ReturnsService();

export class ReturnsController {
  async create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await returnsService.create(request.body as any, request.user!);
    sendCreated(reply, data, 'Return requested');
  }
  async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await returnsService.list(request.query as any, request.user!);
    sendPaginated(reply, result.data, result.meta);
  }
  async getById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await returnsService.getById(id, request.user!);
    sendSuccess(reply, data);
  }
  async approve(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await returnsService.approve(id, request.user!);
    sendSuccess(reply, data, 'Return approved');
  }
  async assign(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await returnsService.assign(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Rider assigned');
  }
  async scanBarcode(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await returnsService.scanBarcode(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Return completed');
  }
  async cancel(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await returnsService.cancel(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Return cancelled');
  }
  async reject(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await returnsService.reject(id, request.user!);
    sendSuccess(reply, data, 'Return rejected');
  }
  async process(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await returnsService.process(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Return processed');
  }
}
