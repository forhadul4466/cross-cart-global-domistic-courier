import crypto from 'crypto';
import { ForbiddenError } from '@core/errors/index.js';

/**
 * HMAC-SHA256 hex digest a payment gateway must send in the `x-signature`
 * header, computed over the exact raw JSON request body.
 */
export function computePaymentSignature(rawBody: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
}

/**
 * Timing-safe verification of an inbound gateway webhook signature. Webhooks
 * are refused (403) while no secret is configured, and on any signature failure.
 */
export function verifyPaymentSignature(
  rawBody: string,
  provided: string | undefined,
  secret: string,
): void {
  if (!secret) {
    throw new ForbiddenError('Payment webhooks are disabled until PAYMENT_WEBHOOK_SECRET is set');
  }
  if (!provided) {
    throw new ForbiddenError('Missing x-signature webhook signature');
  }

  const expected = Buffer.from(computePaymentSignature(rawBody, secret), 'hex');
  const actual = Buffer.from(String(provided).trim(), 'hex');

  if (actual.length !== expected.length || !crypto.timingSafeEqual(expected, actual)) {
    throw new ForbiddenError('Invalid webhook signature');
  }
}
