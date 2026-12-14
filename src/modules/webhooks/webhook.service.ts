import crypto from 'crypto';
import mongoose from 'mongoose';
import { BadRequestError } from '@core/errors/index.js';
import { getRedis } from '@infra/cache/redis.js';

// ============================================
// WEBHOOK MODEL (already exists in models/index.ts)
// We create the service layer here.
// ============================================

export interface WebhookEventMap {
  'shipment.created': { awb: string; merchantId: string; trackingNumber: string };
  'shipment.picked_up': { awb: string; merchantId: string; riderId?: string };
  'shipment.in_transit': { awb: string; hubId?: string };
  'shipment.out_for_delivery': { awb: string; riderId: string };
  'shipment.delivered': { awb: string; merchantId: string; codAmount?: number };
  'shipment.failed': { awb: string; reason: string };
  'shipment.returned': { awb: string; merchantId: string; returnReason: string };
  'settlement.paid': { merchantId: string; settlementNumber: string; amount: number };
}

export class WebhookService {
  /**
   * Verify webhook signature using HMAC-SHA256.
   */
  verifySignature(payload: string, secret: string, signature: string): boolean {
    const expected = crypto
      .createHmac('sha256', secret)
      .update(payload)
      .digest('hex');
    try {
      return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(signature, 'hex'));
    } catch {
      return false;
    }
  }

  /**
   * Generate an idempotency key for webhook processing.
   */
  generateIdempotencyKey(webhookId: string, event: string, payload: string): string {
    return `wh_${webhookId}_${event}_${crypto.createHash('md5').update(payload).digest('hex').substr(0, 16)}`;
  }

  /**
   * Build the webhook payload for a given event.
   */
  buildPayload(eventName: string, data: Record<string, unknown>): WebhookPayload {
    return {
      event: eventName,
      timestamp: new Date().toISOString(),
      data,
    };
  }

  /**
   * Check if a webhook delivery should be retried.
   */
  shouldRetry(status: string, retryCount: number, maxRetries: number = 3): boolean {
    return (status === 'FAILED' || status === 'ERROR') && retryCount < maxRetries;
  }

  /**
   * Calculate retry delay with exponential backoff.
   */
  retryDelay(retryCount: number): number {
    const base = 1000;
    return Math.min(base * Math.pow(2, retryCount), 30000);
  }
}

export interface WebhookPayload {
  event: string;
  timestamp: string;
  data: Record<string, unknown>;
}

export interface WebhookDeliveryRecord {
  id: string;
  webhookId: string;
  event: string;
  payload: any;
  responseCode?: number;
  responseBody?: string;
  status: 'PENDING' | 'SENT' | 'DELIVERED' | 'FAILED' | 'ERROR';
  attempt: number;
  deliveredAt?: Date;
  error?: string;
  idempotencyKey: string;
}