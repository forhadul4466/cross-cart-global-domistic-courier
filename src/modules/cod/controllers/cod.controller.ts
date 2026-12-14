import { FastifyRequest, FastifyReply } from 'fastify';
import { CodService } from '../services/cod.service.js';
import { sendSuccess, sendCreated } from '@core/utils/response.js';

const service = new CodService();

export class CodController {
  async collect(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.collect(req.body as any, req.user as any);
    sendCreated(reply, data, 'COD collected');
  }
  async deposit(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.deposit(req.body as any, req.user as any);
    sendCreated(reply, data, 'COD deposit submitted');
  }
  async verify(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.verify(req.body as any, req.user as any);
    sendSuccess(reply, data, 'COD verified');
  }
  async approve(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.approve(req.body as any, req.user as any);
    sendSuccess(reply, data, 'COD approved');
  }
  async summary(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.summary(req.query as any);
    sendSuccess(reply, data);
  }
}