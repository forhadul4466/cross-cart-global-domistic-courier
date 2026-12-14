import { FastifyRequest, FastifyReply } from 'fastify';
import { PickupService } from '../services/pickup.service.js';
import { sendSuccess, sendCreated, sendPaginated } from '@core/utils/response.js';

const pickupService = new PickupService();

export class PickupController {
  async create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await pickupService.create(request.body as any, request.user!);
    sendCreated(reply, data, 'Pickup requested');
  }
  async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await pickupService.list(request.query as any, request.user!);
    sendPaginated(reply, result.data, result.meta);
  }
  async listMy(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await pickupService.listMy(request.user!.id, request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }
  async getById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const pickup = await pickupService.getById(id, request.user!);
    sendSuccess(reply, pickup);
  }
  async assign(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await pickupService.assign(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Rider assigned');
  }

  async scanBarcode(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await pickupService.scanBarcode(id, request.body as any, request.user!);
    sendSuccess(reply, data, data.pickupCompleted ? 'Pickup completed' : 'Parcel scanned');
  }
  async complete(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await pickupService.complete(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Pickup completed');
  }
  async cancel(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    await pickupService.cancel(id, request.user!);
    sendSuccess(reply, null, 'Pickup cancelled');
  }
}
