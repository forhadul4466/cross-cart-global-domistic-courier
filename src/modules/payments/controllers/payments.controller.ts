import { FastifyRequest, FastifyReply } from 'fastify';
import { PaymentsService } from '../services/payments.service.js';
import { sendSuccess, sendCreated, sendPaginated } from '@core/utils/response.js';
import { verifyPaymentSignature } from '../payment-signature.js';
import { config } from '@config/index.js';
import type { PaymentProofInput } from '../manual-payment.js';

const paymentsService = new PaymentsService();

export class PaymentsController {
  async initiate(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await paymentsService.initiate(request.body as any, request.user!);
    sendCreated(reply, data, 'Payment initiated');
  }
  async execute(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await paymentsService.execute(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Payment executed');
  }
  async executeOwn(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await paymentsService.executeOwn(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Payment completed');
  }
  async submitProof(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await paymentsService.submitProof(id, request.body as PaymentProofInput, request.user!);
    sendSuccess(reply, data, 'Payment proof submitted');
  }
  async approve(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await paymentsService.approve(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Payment approved');
  }
  async reject(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await paymentsService.reject(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Payment rejected');
  }
  async webhook(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { gateway } = request.params as { gateway: string };
    // Gateway callbacks carry no JWT. They are refused (403) unless
    // PAYMENT_WEBHOOK_SECRET is set and the HMAC over the raw body verifies.
    const rawBody = (request as any).rawBody ?? '';
    const signatureHeader = request.headers['x-signature'];
    verifyPaymentSignature(
      rawBody,
      typeof signatureHeader === 'string' ? signatureHeader : undefined,
      config.payment.webhookSecret,
    );
    const data = await paymentsService.webhook(gateway, request.body as any);
    sendSuccess(reply, data, 'Webhook received');
  }
  async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await paymentsService.list(request.query as any, request.user!);
    sendPaginated(reply, result.data, result.meta, 'Success', { summary: result.summary });
  }
  async getById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await paymentsService.getById(id, request.user!);
    sendSuccess(reply, data);
  }
}
