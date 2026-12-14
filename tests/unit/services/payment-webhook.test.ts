/**
 * Unit Tests for Payment Gateway Webhook Signature Verification
 *
 * Gateways must send `x-signature` = HMAC-SHA256(rawBody, PAYMENT_WEBHOOK_SECRET).
 */

import { computePaymentSignature, verifyPaymentSignature } from '../../../src/modules/payments/payment-signature';
import { ForbiddenError } from '../../../src/core/errors';

const SECRET = 'test-payment-webhook-secret';
const BODY = JSON.stringify({ paymentId: 'pay_123', status: 'COMPLETED' });

describe('payment webhook signature', () => {
  it('computes a stable HMAC-SHA256 hex digest', () => {
    const signature = computePaymentSignature(BODY, SECRET);
    expect(signature).toMatch(/^[0-9a-f]{64}$/);
    expect(computePaymentSignature(BODY, SECRET)).toBe(signature);
  });

  it('accepts a valid signature regardless of hex casing', () => {
    const signature = computePaymentSignature(BODY, SECRET);
    expect(() => verifyPaymentSignature(BODY, signature, SECRET)).not.toThrow();
    expect(() => verifyPaymentSignature(BODY, signature.toUpperCase(), SECRET)).not.toThrow();
  });

  it('rejects a missing signature', () => {
    expect(() => verifyPaymentSignature(BODY, undefined, SECRET)).toThrow(ForbiddenError);
    expect(() => verifyPaymentSignature(BODY, '', SECRET)).toThrow(ForbiddenError);
  });

  it('rejects a signature computed with the wrong secret', () => {
    const signature = computePaymentSignature(BODY, 'another-secret');
    expect(() => verifyPaymentSignature(BODY, signature, SECRET)).toThrow(ForbiddenError);
  });

  it('rejects a signature over a tampered body', () => {
    const signature = computePaymentSignature(BODY, SECRET);
    const tampered = JSON.stringify({ paymentId: 'pay_123', status: 'FAILED' });
    expect(() => verifyPaymentSignature(tampered, signature, SECRET)).toThrow(ForbiddenError);
  });

  it('rejects non-hex garbage', () => {
    expect(() => verifyPaymentSignature(BODY, 'not-a-hex-signature', SECRET)).toThrow(ForbiddenError);
  });
});
