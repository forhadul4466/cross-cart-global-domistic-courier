import { FastifyRequest, FastifyReply } from 'fastify';
import { BadRequestError } from '@core/errors/index.js';
import { WebhookService } from '../webhook.service.js';
import { sendSuccess } from '@core/utils/response.js';

const service = new WebhookService();

export class WebhookController {
  /**
   * Verify a webhook signature (for merchant debugging).
   */
  async verifySignature(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { payload, signature, secret } = req.body as { payload: string; signature: string; secret: string };
    if (!payload || !signature || !secret) {
      throw new BadRequestError('payload, signature, and secret are required');
    }
    const valid = service.verifySignature(payload, secret, signature);
    sendSuccess(reply, { valid });
  }

  /**
   * Generate an idempotency key.
   */
  async generateIdempotency(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { webhookId, event, payload } = req.body as { webhookId: string; event: string; payload: string };
    const key = service.generateIdempotencyKey(webhookId, event, payload);
    sendSuccess(reply, { idempotencyKey: key });
  }

  /**
   * Calculate retry delay.
   */
  async retryDelay(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { retryCount } = req.query as { retryCount?: string };
    const count = Number(retryCount) || 0;
    sendSuccess(reply, { retryCount: count, delayMs: service.retryDelay(count) });
  }
}