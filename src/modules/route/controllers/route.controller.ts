import { FastifyRequest, FastifyReply } from 'fastify';
import { RouteService } from '../services/route.service.js';
import { sendSuccess } from '@core/utils/response.js';

const routeService = new RouteService();

export class RouteController {
  async optimizeDeliveryRoute(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await routeService.optimizeDeliveryRoute(request.body as any);
    sendSuccess(reply, data);
  }
  async getEta(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await routeService.getEta(request.query as any);
    sendSuccess(reply, data);
  }
  async getDistanceMatrix(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await routeService.getDistanceMatrix(request.body as any);
    sendSuccess(reply, data);
  }
  async assignRiderToZone(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await routeService.assignRiderToZone(request.body as any);
    sendSuccess(reply, data, 'Rider assigned to zone');
  }
  async getHubForDistrict(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { district } = request.params as { district: string };
    const data = await routeService.getHubForDistrict(district);
    sendSuccess(reply, data);
  }
}
