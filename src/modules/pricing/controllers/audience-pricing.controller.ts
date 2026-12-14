import { FastifyRequest, FastifyReply } from 'fastify';
import { AudiencePricingService } from '../services/audience-pricing.service.js';
import { sendSuccess, sendCreated, sendPaginated } from '@core/utils/response.js';
import { ValidationError } from '@core/errors/index.js';
import {
  createAudienceRuleSchema,
  updateAudienceRuleSchema,
  bulkUpdateSchema,
  previewSchema,
} from '../validators/audience-pricing.validator.js';

const service = new AudiencePricingService();

export class AudiencePricingController {
  async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await service.list(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  async getById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(reply, await service.getById(id));
  }

  async create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const parsed = createAudienceRuleSchema.safeParse(request.body);
    if (!parsed.success) throw new ValidationError(parsed.error.flatten().fieldErrors as any);
    const rule = await service.create(parsed.data, request.user!);
    sendCreated(reply, rule, 'Pricing rule created');
  }

  async update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const parsed = updateAudienceRuleSchema.safeParse(request.body);
    if (!parsed.success) throw new ValidationError(parsed.error.flatten().fieldErrors as any);
    const rule = await service.update(id, parsed.data, request.user!);
    sendSuccess(reply, rule, 'Pricing rule updated');
  }

  async toggle(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const isActive = request.body ? (request.body as any).isActive !== false : true;
    sendSuccess(reply, await service.toggle(id, isActive, request.user!), 'Pricing rule updated');
  }

  async remove(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(reply, await service.remove(id, request.user!), 'Pricing rule deleted');
  }

  async duplicate(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const rule = await service.duplicate(id, request.user!);
    sendCreated(reply, rule, 'Pricing rule duplicated');
  }

  async bulkUpdate(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const parsed = bulkUpdateSchema.safeParse(request.body);
    if (!parsed.success) throw new ValidationError(parsed.error.flatten().fieldErrors as any);
    const result = await service.bulkUpdate(parsed.data.ids, parsed.data, request.user!);
    sendSuccess(reply, result, 'Rules updated');
  }

  async preview(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const parsed = previewSchema.safeParse(request.body);
    if (!parsed.success) throw new ValidationError(parsed.error.flatten().fieldErrors as any);
    sendSuccess(reply, await service.preview(parsed.data));
  }

  async quote(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const parsed = previewSchema.safeParse(request.query);
    if (!parsed.success) throw new ValidationError(parsed.error.flatten().fieldErrors as any);
    sendSuccess(reply, await service.quote(parsed.data));
  }
}
