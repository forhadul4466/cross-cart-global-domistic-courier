/**
 * SMS provider abstraction for the SMS module.
 *
 * Mirrors the notification module wiring (`SmsProvider` in
 * notification-providers.ts) but returns a normalized result so every caller can
 * log consistently. The adapter is chosen on each send from the env
 * (resolveSmsRoute in src/core/infrastructure/sandbox/integration-mode.ts):
 *
 *   SMS_PROVIDER=http + SMS_API_URL + SMS_API_KEY  → generic HTTP gateway (SSL Wireless /
 *                                                    BulkSMSBD / Alchemy-style: POST SMS_API_URL,
 *                                                    response → message id)
 *   SMS_API_KEY + SMS_API_SECRET + SMS_SENDER_ID   → Twilio (reuses the notification module's provider)
 *   anything else, including legacy SMS_PROVIDER=console → SANDBOX: one sandbox_messages document,
 *                                                    success with a `sandbox-` provider id
 */

import { config } from '@config/index.js';
import { logger } from '@infra/logger/logger.js';
import { resolveSmsRoute } from '@infra/sandbox/integration-mode.js';
import {
  SandboxSmsProvider,
  TwilioSmsProvider,
} from '@modules/notification/providers/notification-providers.js';

export type SmsProviderStatus = 'SENT' | 'FAILED';

export interface SmsSendResult {
  /** Provider-issued message id (or a locally generated one for fallbacks). */
  providerId: string;
  status: SmsProviderStatus;
  /** Human provider name, persisted on SmsLog. */
  provider: string;
  error?: string;
}

/** Contract every SMS provider must satisfy. */
export interface SmsProviderContract {
  readonly name: string;
  send(to: string, message: string): Promise<SmsSendResult>;
}

// ============================================
// GENERIC HTTP PROVIDER — SSL Wireless / BulkSMSBD / any JSON gateway
// ============================================

export class HttpSmsProvider implements SmsProviderContract {
  readonly name = 'http-sms';
  private readonly apiUrl: string;
  private readonly apiKey?: string;
  private readonly apiSecret?: string;
  private readonly senderId?: string;
  private readonly apiUser?: string;

  constructor() {
    this.apiUrl = config.sms.apiUrl || '';
    this.apiKey = config.sms.apiKey;
    this.apiSecret = config.sms.apiSecret;
    this.senderId = config.sms.senderId;
    // Some BD gateways (e.g. Alchemy/BulkSMSBD style) use user+password pairs.
    this.apiUser = (config as any).sms?.apiUser;
  }

  isConfigured(): boolean {
    return this.apiUrl.length > 0 && Boolean(this.apiKey);
  }

  async send(to: string, message: string): Promise<SmsSendResult> {
    if (!this.isConfigured()) {
      return new SandboxSmsAdapter().send(to, message);
    }

    try {
      const response = await fetch(this.apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}`, 'X-API-Key': this.apiKey } : {}),
        },
        body: JSON.stringify({
          to,
          message,
          sms: message,
          msisdn: to,
          sender: this.senderId,
          mask: this.senderId,
          ...(this.apiUser ? { user: this.apiUser, password: this.apiSecret } : {}),
        }),
        signal: AbortSignal.timeout(15_000),
      });

      if (!response.ok) {
        const body = (await response.text().catch(() => '')).slice(0, 200);
        return {
          providerId: `http-${Date.now()}`,
          status: 'FAILED',
          provider: this.name,
          error: `SMS gateway responded ${response.status}: ${body}`,
        };
      }

      const data: any = await response.json().catch(() => ({}));
      const providerId =
        data.message_id ?? data.sms_id ?? data.SMSMessageID ?? data.messageId ?? data.guid ?? `http-${Date.now()}`;

      // Gateways signal internal failures differently (uppercase/lowercase).
      const statusText = String(data.status ?? data.Status ?? 'SUCCESS').toUpperCase();
      if (statusText.includes('FAIL') || statusText.includes('ERROR')) {
        return { providerId, status: 'FAILED', provider: this.name, error: statusText };
      }

      return { providerId: String(providerId), status: 'SENT', provider: this.name };
    } catch (error: any) {
      return { providerId: `http-${Date.now()}`, status: 'FAILED', provider: this.name, error: error?.message };
    }
  }
}

// ============================================
// TWILIO PROVIDER — reuses the notification module's implementation
// ============================================

export class TwilioAdapter implements SmsProviderContract {
  readonly name = 'twilio';
  private delegate: TwilioSmsProvider | null = null;

  private async load(): Promise<TwilioSmsProvider> {
    if (!this.delegate) {
      this.delegate = new TwilioSmsProvider();
    }
    return this.delegate;
  }

  async send(to: string, message: string): Promise<SmsSendResult> {
    try {
      const provider = await this.load();
      const result = (await provider.send(to, message)) as {
        success: boolean;
        provider: string;
        messageId?: string;
        error?: string;
      };
      return {
        providerId: result.messageId ?? `twilio-${Date.now()}`,
        status: result.success ? 'SENT' : 'FAILED',
        provider: result.provider,
        error: result.error,
      };
    } catch (error: any) {
      return { providerId: `twilio-${Date.now()}`, status: 'FAILED', provider: this.name, error: error?.message };
    }
  }
}

// ============================================
// SANDBOX — captured in sandbox_messages, always labelled
// ============================================

export class SandboxSmsAdapter implements SmsProviderContract {
  readonly name = 'sandbox-sms';

  async send(to: string, message: string): Promise<SmsSendResult> {
    const result = await new SandboxSmsProvider().send(to, message);
    if (!result.success) {
      logger.warn({ error: result.error }, 'Sandbox SMS capture failed');
    }
    return {
      providerId: result.messageId ?? `sandbox-${Date.now()}`,
      status: result.success ? 'SENT' : 'FAILED',
      provider: this.name,
      error: result.error,
    };
  }
}

// ============================================
// PROVIDER RESOLUTION
// ============================================

/** Resolved on every call, so the adapter follows the current env. */
export function getSmsProvider(): SmsProviderContract {
  switch (resolveSmsRoute()) {
    case 'http':
      return new HttpSmsProvider();
    case 'twilio':
      return new TwilioAdapter();
    default:
      return new SandboxSmsAdapter();
  }
}
