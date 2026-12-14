import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { OpsController } from '../controllers/ops.controller.js';

const controller = new OpsController();

export async function opsRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.get('/today', {
    schema: {
      tags: ['Operations'],
      summary: 'Today command center',
      description:
        'Live operational snapshot for the current Asia/Dhaka day: bookings, pickups, deliveries, failures, RTO, COD, settlements, SLA and exceptions.',
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            message: { type: 'string' },
            data: { type: 'object', additionalProperties: true },
          },
        },
      },
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.today.bind(controller));
}
