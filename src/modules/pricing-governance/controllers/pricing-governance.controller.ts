import { FastifyReply, FastifyRequest } from 'fastify';
import { promotionsService } from '../services/promotions.service.js';
import { pricingGovernanceService } from '../services/governance.service.js';
import { sendSuccess, sendCreated, sendPaginated } from '@core/utils/response.js';

export class PricingGovernanceController {
  // ---- Promotions ---------------------------------------------------------

  async listPromotions(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await promotionsService.list(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  async getPromotion(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(reply, await promotionsService.getById(id));
  }

  async createPromotion(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    sendCreated(reply, await promotionsService.create(request.body as any, request.user!.id), 'Promotion created');
  }

  async updatePromotion(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(
      reply,
      await promotionsService.update(id, request.body as any, request.user!.id),
      'Promotion updated',
    );
  }

  async changePromotionStatus(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(
      reply,
      await promotionsService.changeStatus(id, request.body as any, request.user!.id),
      'Promotion status updated',
    );
  }

  async validatePromotion(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const body = request.body as any;
    const user = request.user!;
    const evaluation = await promotionsService.evaluate(String(body.code || ''), {
      audience: body.audience,
      merchantId: body.merchantId || user.merchantId,
      customerId: body.customerId || (user.role === 'CUSTOMER' ? user.id : undefined),
      zoneType: body.zoneType,
      serviceType: body.serviceType,
      deliveryCharge: body.deliveryCharge,
      codFee: body.codFee,
      orderValue: body.orderValue,
    });
    sendSuccess(reply, evaluation);
  }

  async listRedemptions(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const result = await promotionsService.listRedemptions(id, request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  // ---- Pricing change requests -------------------------------------------

  async listChanges(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await pricingGovernanceService.listChanges(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  async getChange(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(reply, await pricingGovernanceService.getChange(id));
  }

  async createChange(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await pricingGovernanceService.createChange(request.body as any, request.user!);
    sendCreated(reply, result, 'Pricing change submitted for approval');
  }

  async approveChange(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const result = await pricingGovernanceService.approveChange(id, request.body as any, request.user!);
    sendSuccess(reply, result, 'Pricing change approved and applied');
  }

  async rejectChange(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(
      reply,
      await pricingGovernanceService.rejectChange(id, request.body as any, request.user!),
      'Pricing change rejected',
    );
  }

  async withdrawChange(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(
      reply,
      await pricingGovernanceService.withdrawChange(id, request.body as any, request.user!),
      'Pricing change withdrawn',
    );
  }

  // ---- Price versions -----------------------------------------------------

  async listVersions(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { merchantId } = request.params as { merchantId: string };
    const result = await pricingGovernanceService.listVersions(merchantId, request.query as any);
    sendPaginated(reply, result.data, result.meta, 'Success', { merchant: result.merchant });
  }

  async getVersion(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(reply, await pricingGovernanceService.getVersion(id));
  }

  async restoreVersion(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(
      reply,
      await pricingGovernanceService.restoreVersion(id, request.user!),
      'Pricing version restored',
    );
  }
}
