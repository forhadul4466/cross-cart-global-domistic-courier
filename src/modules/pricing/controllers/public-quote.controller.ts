import { FastifyRequest, FastifyReply } from 'fastify';
import { PublicQuoteService } from '../services/public-quote.service.js';
import { publicQuoteQuerySchema } from '../validators/public-quote.validator.js';
import { ValidationError } from '@core/errors/index.js';
import { sendSuccess } from '@core/utils/response.js';

const service = new PublicQuoteService();

export class PublicQuoteController {
  async quote(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const parsed = publicQuoteQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.flatten().fieldErrors as Record<string, string[]>);
    }
    sendSuccess(reply, await service.quote(parsed.data), 'Quote calculated');
  }
}
