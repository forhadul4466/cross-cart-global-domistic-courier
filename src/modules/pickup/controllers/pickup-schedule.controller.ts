import { FastifyReply, FastifyRequest } from 'fastify';
import { pickupScheduleService } from '../services/pickup-schedule.service.js';
import { sendCreated, sendPaginated, sendSuccess } from '@core/utils/response.js';

export class PickupScheduleController {
  async create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const schedule = await pickupScheduleService.create(request.body as any, request.user!);
    sendCreated(reply, schedule, 'Recurring pickup scheduled');
  }

  async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await pickupScheduleService.list(request.query as any, request.user!);
    sendPaginated(reply, result.data, result.meta);
  }

  async get(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const schedule = await pickupScheduleService.get(id, request.user!);
    sendSuccess(reply, schedule);
  }

  async update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const schedule = await pickupScheduleService.update(id, request.body as any, request.user!);
    sendSuccess(reply, schedule, 'Pickup schedule updated');
  }

  async setStatus(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const { status } = request.body as { status: string };
    const schedule = await pickupScheduleService.setStatus(id, status, request.user!);
    sendSuccess(reply, schedule, 'Pickup schedule updated');
  }
}
