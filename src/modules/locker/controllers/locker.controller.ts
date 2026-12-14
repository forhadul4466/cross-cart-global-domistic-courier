import { FastifyRequest, FastifyReply } from 'fastify';
import { LockerService } from '../services/locker.service.js';
import { sendSuccess, sendCreated, sendPaginated } from '@core/utils/response.js';

const lockerService = new LockerService();

export class LockerController {
  async create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await lockerService.create(request.body as any);
    sendCreated(reply, data, 'Locker created');
  }
  async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await lockerService.list(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }
  async getById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const locker = await lockerService.getById(id);
    sendSuccess(reply, locker);
  }
  async assignCompartment(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await lockerService.assignCompartment(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Compartment assigned');
  }
  async unlockCompartment(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id, compartmentId } = request.params as { id: string; compartmentId: string };
    const data = await lockerService.unlockCompartment(id, compartmentId, request.body as any, request.user!);
    sendSuccess(reply, data, 'Compartment unlocked');
  }
  async getStatus(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await lockerService.getOccupancyStats();
    sendSuccess(reply, result);
  }
  async updateStatus(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await lockerService.updateStatus(id, request.body as any);
    sendSuccess(reply, data, 'Status updated');
  }

  async update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await lockerService.update(id, request.body as any);
    sendSuccess(reply, { locker: data }, 'Locker updated');
  }

  async updateCompartments(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await lockerService.updateCompartments(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Compartment setup updated');
  }

  async remove(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    await lockerService.remove(id);
    reply.status(204).send();
  }

  async issueKioskPairing(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await lockerService.issueKioskPairing(id, request.user!);
    sendSuccess(reply, data, 'Pairing code generated');
  }

  async revokeKiosk(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await lockerService.revokeKiosk(id, request.user!);
    sendSuccess(reply, data, 'Locker display revoked');
  }
}
