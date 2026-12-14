/**
 * Unit Tests for Webhook Service
 */

import { WebhookService } from '../../../src/modules/webhooks/webhook.service';

describe('WebhookService', () => {
  let service: WebhookService;

  beforeEach(() => {
    service = new WebhookService();
  });

  describe('verifySignature', () => {
    it('should verify valid HMAC signature', () => {
      const payload = JSON.stringify({ event: 'test', data: {} });
      const secret = 'test-secret';
      const crypto = require('crypto');
      const signature = crypto.createHmac('sha256', secret).update(payload).digest('hex');
      expect(service.verifySignature(payload, secret, signature)).toBe(true);
    });

    it('should reject invalid signature', () => {
      const payload = JSON.stringify({ event: 'test', data: {} });
      expect(service.verifySignature(payload, 'secret', 'invalidsignature')).toBe(false);
    });

    it('should return false for malformed signature', () => {
      const payload = JSON.stringify({ event: 'test' });
      expect(service.verifySignature(payload, 'secret', 'not-a-hex-string')).toBe(false);
    });
  });

  describe('generateIdempotencyKey', () => {
    it('should generate consistent keys', () => {
      const key1 = service.generateIdempotencyKey('wh_123', 'shipment.created', '{}');
      const key2 = service.generateIdempotencyKey('wh_123', 'shipment.created', '{}');
      expect(key1).toBe(key2);
    });

    it('should generate different keys for different events', () => {
      const key1 = service.generateIdempotencyKey('wh_123', 'shipment.created', '{}');
      const key2 = service.generateIdempotencyKey('wh_123', 'shipment.delivered', '{}');
      expect(key1).not.toBe(key2);
    });
  });

  describe('shouldRetry', () => {
    it('should retry failed deliveries within max attempts', () => {
      expect(service.shouldRetry('FAILED', 0)).toBe(true);
      expect(service.shouldRetry('FAILED', 1)).toBe(true);
      expect(service.shouldRetry('FAILED', 2)).toBe(true);
    });

    it('should not retry beyond max attempts', () => {
      expect(service.shouldRetry('FAILED', 3)).toBe(false);
    });

    it('should not retry successful deliveries', () => {
      expect(service.shouldRetry('DELIVERED', 0)).toBe(false);
    });
  });

  describe('retryDelay', () => {
    it('should calculate exponential backoff', () => {
      expect(service.retryDelay(0)).toBe(1000);
      expect(service.retryDelay(1)).toBe(2000);
      expect(service.retryDelay(2)).toBe(4000);
      expect(service.retryDelay(3)).toBe(8000);
      expect(service.retryDelay(4)).toBe(16000);
      expect(service.retryDelay(5)).toBe(30000); // capped
    });
  });

  describe('buildPayload', () => {
    it('should build valid webhook payload', () => {
      const payload = service.buildPayload('shipment.created', { awb: 'CC123' });
      expect(payload.event).toBe('shipment.created');
      expect(payload.data).toEqual({ awb: 'CC123' });
      expect(payload.timestamp).toBeDefined();
    });
  });
});
