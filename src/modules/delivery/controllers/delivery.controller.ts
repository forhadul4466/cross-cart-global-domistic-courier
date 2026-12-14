import { FastifyRequest, FastifyReply } from 'fastify';
import { DeliveryService } from '../services/delivery.service.js';
import { UserRole } from '@core/types/index.js';
import { sendSuccess, sendCreated, sendPaginated } from '@core/utils/response.js';

const deliveryService = new DeliveryService();

export class DeliveryController {
  async scanBarcode(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await deliveryService.scanBarcode(request.body as any, request.user!);
    sendSuccess(reply, data, data.delivered ? 'Delivery confirmed' : 'Barcode scanned');
  }
  async assign(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await deliveryService.assign(request.body as any, request.user!);
    sendSuccess(reply, data, 'Delivery assigned');
  }
  async startDelivery(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await deliveryService.startDelivery(id, request.user!);
    sendSuccess(reply, data, 'Delivery started');
  }
  async confirmDelivery(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await deliveryService.confirmDelivery(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Delivery confirmed');
  }
  async failDelivery(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await deliveryService.failDelivery(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Delivery marked as failed');
  }
  async getRiderDeliveries(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await deliveryService.getRiderDeliveries(request.user!.id, request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }
  async getAvailableDeliveries(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await deliveryService.getAvailableDeliveries(request.user!.id, request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }
  async getAvailableDeliveryById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { parcelId } = request.params as { parcelId: string };
    const data = await deliveryService.getAvailableDeliveryById(request.user!.id, parcelId);
    sendSuccess(reply, data);
  }
  async getById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await deliveryService.getById(id, request.user!);
    sendSuccess(reply, data);
  }
  async listByHub(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const user = request.user as any;
    const isHubRole = user && (user.role === UserRole.HUB_MANAGER || user.role === UserRole.HUB_OPERATOR);
    const hubId = isHubRole ? user.hubId : (request.query as any).hubId;
    const result = await deliveryService.listByHub(hubId, request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  async statsByHub(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const user = request.user as any;
    const isHubRole = user && (user.role === UserRole.HUB_MANAGER || user.role === UserRole.HUB_OPERATOR);
    const hubId = isHubRole ? user.hubId : (request.query as any).hubId;
    const data = await deliveryService.statsByHub(hubId);
    sendSuccess(reply, data);
  }
  async verifyOtp(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await deliveryService.verifyOtp(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'OTP verified');
  }
  async regenerateOtp(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await deliveryService.regenerateOtp(id, request.user!);
    sendSuccess(reply, data, 'New OTP sent to the recipient');
  }
  async scheduleRedelivery(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await deliveryService.scheduleRedelivery(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Redelivery scheduled');
  }
}
