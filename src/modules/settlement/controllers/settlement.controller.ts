import { FastifyRequest, FastifyReply } from 'fastify';
import { SettlementService } from '../services/settlement.service.js';
import { sendSuccess, sendCreated } from '@core/utils/response.js';

const service = new SettlementService();

export class SettlementController {
  async calculate(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.calculateSettlement(req.body as any);
    sendSuccess(reply, data);
  }
  async create(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    // Never trust client-supplied totals: the period is the only input and
    // every amount is recomputed server-side from the payable parcels.
    const data = await service.createSettlementFromPeriod(req.body as any, req.user as any);
    sendCreated(reply, data, 'Settlement created');
  }
  async addAdjustment(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.addAdjustment((req.params as any).id, req.body as any, req.user as any);
    sendSuccess(reply, data, 'Settlement adjusted');
  }
  async list(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.list(req.query as any, req.user);
    sendSuccess(reply, data);
  }
  async approve(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.approve((req.params as any).id, req.user as any);
    sendSuccess(reply, data, 'Settlement approved');
  }
  async process(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.process((req.params as any).id, req.user as any);
    sendSuccess(reply, data, 'Settlement processing');
  }
  async markPaid(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.markPaid(
      (req.params as any).id,
      req.user as any,
      (req.body as { paymentMethod?: string; paymentReference?: string } | undefined) ?? {},
    );
    sendSuccess(reply, data, 'Settlement paid');
  }
  async getById(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.getById((req.params as any).id, req.user);
    sendSuccess(reply, data);
  }
}