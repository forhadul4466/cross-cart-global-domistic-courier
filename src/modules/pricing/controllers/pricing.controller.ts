import { FastifyRequest, FastifyReply } from 'fastify';
import { PricingService } from '../services/pricing.service.js';
import { sendSuccess, sendCreated, sendPaginated } from '@core/utils/response.js';
import { ValidationError } from '@core/errors/index.js';
import { createPricingRuleSchema, updatePricingRuleSchema } from '../validators/pricing.validator.js';

const pricingService = new PricingService();

export class PricingController {
  async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await pricingService.list(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  async getById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const rule = await pricingService.getById(id);
    sendSuccess(reply, rule);
  }

  async create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const parsed = createPricingRuleSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.flatten().fieldErrors as any);
    }
    const rule = await pricingService.create(parsed.data);
    sendCreated(reply, rule, 'Pricing rule created');
  }

  async update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const parsed = updatePricingRuleSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.flatten().fieldErrors as any);
    }
    const rule = await pricingService.update(id, parsed.data);
    sendSuccess(reply, rule, 'Pricing rule updated');
  }

  async remove(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const rule = await pricingService.remove(id);
    sendSuccess(reply, rule, 'Pricing rule deleted');
  }

  async toggle(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const isActive = request.body ? (request.body as any).isActive !== false : true;
    const rule = await pricingService.toggle(id, isActive);
    sendSuccess(reply, rule, 'Pricing rule updated');
  }

  async quote(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await pricingService.quote(request.query as any);
    sendSuccess(reply, result);
  }
}
