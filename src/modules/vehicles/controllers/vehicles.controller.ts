import { FastifyRequest, FastifyReply } from 'fastify';
import { vehiclesService } from '../services/vehicles.service.js';
import { sendSuccess, sendCreated, sendPaginated } from '@core/utils/response.js';
import { NotFoundError } from '@core/errors/index.js';
import { Rider } from '@dbmodels/models/index.js';

export class VehiclesController {
  async create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await vehiclesService.create(request.body as any, request.user!);
    sendCreated(reply, data, 'Vehicle added');
  }

  async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await vehiclesService.list(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  async stats(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    sendSuccess(reply, await vehiclesService.stats());
  }

  async getById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(reply, await vehiclesService.getById(id));
  }

  async myVehicle(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const rider = await Rider.findOne({ userId: request.user!.id, deletedAt: null }).select('_id').lean();
    if (!rider) throw new NotFoundError('Rider profile not found');
    sendSuccess(reply, await vehiclesService.myVehicle(String((rider as any)._id)));
  }

  async update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(reply, await vehiclesService.update(id, request.body as any), 'Vehicle updated');
  }

  async assign(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(reply, await vehiclesService.assign(id, request.body as any, request.user!), 'Vehicle assigned');
  }

  async unassign(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(reply, await vehiclesService.unassign(id, request.body as any, request.user!), 'Vehicle unassigned');
  }

  async addMaintenance(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await vehiclesService.addMaintenance(id, request.body as any, request.user!);
    sendCreated(reply, data, 'Maintenance recorded');
  }

  async listMaintenance(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const result = await vehiclesService.listMaintenance(id, request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  async remove(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(reply, await vehiclesService.remove(id), 'Vehicle retired');
  }
}
