import { FastifyReply, FastifyRequest } from 'fastify';
import { sendSuccess } from '@core/utils/response.js';
import { searchService } from '../services/search.service.js';

export class SearchController {
  async search(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { q, limit } = request.query as { q: string; limit?: string };
    const result = await searchService.search(q, request.user!, Number(limit) || 5);
    sendSuccess(reply, result);
  }
}
