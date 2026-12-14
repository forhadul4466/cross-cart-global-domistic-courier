import { FastifyInstance } from 'fastify';
import { authenticate } from '@core/middleware/auth.js';
import { int, str } from '@core/utils/swagger.js';
import { SearchController } from '../controllers/search.controller.js';

const controller = new SearchController();

export async function searchRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.get('/', {
    schema: {
      tags: ['Search'],
      summary: 'Global search',
      description: 'Role-scoped search across parcels, merchants, riders, hubs, support tickets and users.',
      query: {
        type: 'object',
        required: ['q'],
        properties: {
          q: str('Search term (minimum 2 characters)'),
          limit: int('Results per group (1-10, default 5)'),
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            message: { type: 'string' },
            data: {
              type: 'object',
              properties: {
                query: { type: 'string' },
                groups: { type: 'array', items: { type: 'object', additionalProperties: true } },
              },
            },
          },
        },
      },
    },
  }, controller.search.bind(controller));
}
