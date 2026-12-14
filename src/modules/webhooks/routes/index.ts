import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { WebhookController } from '../controllers/webhook.controller.js';
import { WebhookService } from '../webhook.service.js';
import { sendSuccess } from '@core/utils/response.js';

const controller = new WebhookController();
const adminOnly = authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN);

export async function webhookRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.post('/verify-signature', controller.verifySignature.bind(controller));
  app.post('/generate-idempotency', controller.generateIdempotency.bind(controller));
  app.get('/retry-delay', controller.retryDelay.bind(controller));

  // Merchant webhook management requires admin permissions (or own merchant)
  app.post('/webhooks', { preHandler: [adminOnly] }, async (req, reply) => {
    const service = new WebhookService();
    sendSuccess(reply, { message: 'Webhook registration handled via merchant portal' });
  });
}