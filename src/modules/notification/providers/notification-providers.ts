/**
 * Actual Notification Provider Implementations
 *
 * Email: Nodemailer (SMTP)
 * SMS: Twilio
 * WhatsApp: Meta Cloud API
 * Push: Firebase Cloud Messaging (FCM)
 *
 * LIVE when the channel's credentials are configured (see docs/INTEGRATIONS.md).
 * Otherwise each send is captured as one sandbox_messages document and returns a
 * `sandbox-` provider id.
 */

import nodemailer, { type Transporter, type SentMessageInfo, type SendMailOptions } from 'nodemailer';
import twilio from 'twilio';
import { SignJWT, importPKCS8 } from 'jose';
import { config } from '@config/index.js';
import { captureSandboxMessage, type SandboxMessageInput } from '@infra/sandbox/sandbox-outbox.js';

// ============================================
// Interfaces
// ============================================

export interface SmsProvider {
  send(to: string, message: string): Promise<SmsResult>;
}

export interface EmailProvider {
  send(to: string, subject: string, html: string): Promise<EmailResult>;
}

export interface WhatsAppProvider {
  send(to: string, template: string, variables: Record<string, string>): Promise<WhatsAppResult>;
}

export interface PushProvider {
  send(userId: string, title: string, body: string, data?: Record<string, unknown>): Promise<PushResult>;
}

export interface SmsResult {
  success: boolean;
  provider: string;
  messageId?: string;
  error?: string;
}

export interface EmailResult {
  success: boolean;
  provider: string;
  messageId?: string;
  error?: string;
}

export interface WhatsAppResult {
  success: boolean;
  provider: string;
  messageId?: string;
  error?: string;
}

export interface PushResult {
  success: boolean;
  provider: string;
  messageId?: string;
  error?: string;
}

export type NotificationChannel = 'sms' | 'email' | 'whatsapp' | 'push';

export interface NotificationPayload {
  userId: string;
  type: string;
  title: string;
  body: string;
  channel: NotificationChannel;
  variables?: Record<string, string>;
  recipient?: string;
}

// ============================================
// EMAIL PROVIDER — Nodemailer
// ============================================

export class NodemailerEmailProvider implements EmailProvider {
  private transporter: Transporter | null = null;
  private from: string;

  constructor() {
    this.from = config.smtp.from;
    this.initTransporter();
  }

  private initTransporter(): void {
    const smtpConfig = config.smtp;

    // Use existing SMTP config (already in config/index.ts)
    const transporterConfig: any = {
      host: smtpConfig.host,
      port: smtpConfig.port,
      secure: smtpConfig.port === 465, // Use secure for port 465
      auth: {
        user: smtpConfig.user,
        pass: smtpConfig.pass,
      },
      tls: {
        // Certificate verification stays ON by default; SMTP_ALLOW_INSECURE_TLS=true
        // is an explicit operator opt-out for self-signed internal relays.
        rejectUnauthorized: process.env.SMTP_ALLOW_INSECURE_TLS === 'true',
      },
    };

    // LIVE needs SMTP_HOST, SMTP_USER and SMTP_PASS.
    if (!smtpConfig.host || !smtpConfig.user || !smtpConfig.pass) {
      this.transporter = null;
      return;
    }

    this.transporter = nodemailer.createTransport(transporterConfig);
    console.log('[NodemailerEmailProvider] Transporter initialized with', smtpConfig.host);
  }

  async send(to: string, subject: string, html: string): Promise<EmailResult> {
    if (!this.transporter) {
      return new SandboxEmailProvider().send(to, subject, html);
    }

    try {
      const mailOptions: SendMailOptions = {
        from: this.from,
        to,
        subject,
        html,
      };

      const info: SentMessageInfo = await this.transporter.sendMail(mailOptions);
      return {
        success: true,
        provider: 'nodemailer',
        messageId: info.messageId,
      };
    } catch (error: any) {
      console.error('[NodemailerEmailProvider] Send failed:', error.message);
      return {
        success: false,
        provider: 'nodemailer',
        error: error.message,
      };
    }
  }

  /**
   * Send a templated notification email.
   */
  async sendNotification(
    to: string,
    type: string,
    variables: Record<string, string>
  ): Promise<EmailResult> {
    const template = this.getTemplate(type, variables);
    return this.send(to, template.subject, template.html);
  }

  private getTemplate(type: string, vars: Record<string, string>): { subject: string; html: string } {
    const templates: Record<string, { subject: string; html: string }> = {
      'parcel.created': {
        subject: `New Shipment ${vars.awb || ''} — Cross Cart`,
        html: this.buildHtml(`
          <h2>New Shipment Created</h2>
          <p>Your shipment <strong>${vars.awb || 'N/A'}</strong> has been created.</p>
          <p><strong>From:</strong> ${vars.senderName || 'N/A'}</p>
          <p><strong>To:</strong> ${vars.recipientName || 'N/A'}</p>
          <p><strong>COD Amount:</strong> ৳${vars.codAmount || '0'}</p>
          <p>Estimated delivery: ${vars.eta || 'N/A'}</p>
        `),
      },
      'parcel.picked_up': {
        subject: `📦 Parcel Picked Up — ${vars.awb || ''}`,
        html: this.buildHtml(`
          <h2>📦 Parcel Picked Up</h2>
          <p>Your shipment <strong>${vars.awb || ''}</strong> has been picked up.</p>
          <p>Status: <strong>In Transit</strong></p>
        `),
      },
      'parcel.delivered': {
        subject: `✅ Parcel Delivered — ${vars.awb || ''}`,
        html: this.buildHtml(`
          <h2>✅ Parcel Delivered!</h2>
          <p>Your shipment <strong>${vars.awb || ''}</strong> has been delivered.</p>
          <p>${vars.codAmount ? `<p><strong>COD Amount:</strong> ৳${vars.codAmount}</p>` : ''}</p>
        `),
      },
      'cod.collected': {
        subject: `💵 COD Collected — ${vars.awb || ''}`,
        html: this.buildHtml(`
          <h2>💵 COD Collected</h2>
          <p>Cash on delivery of ৳${vars.codAmount || '0'} has been collected for shipment <strong>${vars.awb || ''}</strong>.</p>
        `),
      },
      'settlement.paid': {
        subject: `💰 Settlement Paid — ${vars.settlementNumber || ''}`,
        html: this.buildHtml(`
          <h2>💰 Settlement Paid</h2>
          <p>Settlement <strong>${vars.settlementNumber || ''}</strong> of ৳${vars.amount || '0'} has been paid.</p>
        `),
      },
      'login.otp': {
        subject: '🔐 Your OTP Verification Code',
        html: this.buildHtml(`
          <h2>🔐 OTP Verification</h2>
          <p>Your verification code is: <strong style="font-size:24px; letter-spacing:4px;">${vars.otp || 'N/A'}</strong></p>
          <p>Valid for 5 minutes.</p>
        `),
      },
      'locker.parcel_stored': {
        subject: `Parcel ${vars.awb || ''} is ready in a locker — Cross Cart`,
        html: this.buildHtml(`
          <h2>📦 Parcel ready for locker pickup</h2>
          <p>Parcel <strong>${vars.awb || ''}</strong> is in <strong>${vars.lockerName || ''}</strong>, compartment <strong>${vars.compartment || ''}</strong>.</p>
          <p>Pickup PIN: <strong style="font-size:24px; letter-spacing:4px;">${vars.code || ''}</strong></p>
          <p><strong>Locker address:</strong> ${vars.lockerAddress || ''}</p>
        `),
      },
      'locker.parcel_overdue': {
        subject: `Parcel ${vars.awb || ''} is overdue at the locker — Cross Cart`,
        html: this.buildHtml(`
          <h2>⏰ Locker pickup overdue</h2>
          <p>Parcel <strong>${vars.awb || ''}</strong> was not collected from <strong>${vars.lockerName || ''}</strong> within 3 days.</p>
          <p>The parcel will be returned to the hub. Contact support if you still need it.</p>
        `),
      },
      'locker.fee_payment_due': {
        subject: `Locker fee pending for parcel ${vars.awb || ''} — Cross Cart`,
        html: this.buildHtml(`
          <h2>💳 Locker fee payment</h2>
          <p>A locker fee of <strong>৳${vars.amount || '0'}</strong> is pending for parcel <strong>${vars.awb || ''}</strong>.</p>
          <p><a href="${vars.paymentUrl || '#'}" style="display:inline-block;background:#2563eb;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;">Pay securely</a></p>
          <p>Or copy this link: <br><code>${vars.paymentUrl || ''}</code></p>
        `),
      },
    };

    return templates[type] || {
      subject: `Cross Cart — ${type}`,
      html: this.buildHtml(`<h2>${type}</h2><p>${JSON.stringify(vars)}</p>`),
    };
  }

  private buildHtml(body: string): string {
    return `
      <!DOCTYPE html>
      <html>
      <head><meta charset="utf-8"></head>
      <body style="font-family: 'Segoe UI', Arial, sans-serif; color: #111827; max-width: 600px; margin: 0 auto; padding: 20px;">
        <img src="https://crosscart.com.bd/LOGO_TYPE_MAIN.png" alt="Cross Cart" height="32" style="height:32px; width:auto; display:block; margin-bottom:20px;" />
        ${body}
        <hr style="margin-top: 30px; border: none; border-top: 1px solid #E5E7EB;">
        <p style="font-size: 12px; color: #9CA3AF;">
          This email is computer-generated. No signature required.<br>
          © ${new Date().getFullYear()} Cross Cart Local Courier. All rights reserved.
        </p>
      </body>
      </html>
    `;
  }
}

// ============================================
// SMS PROVIDER — Twilio
// ============================================

export class TwilioSmsProvider implements SmsProvider {
  private client: ReturnType<typeof twilio> | null = null;
  private fromNumber: string;

  constructor() {
    this.fromNumber = config.sms.senderId;
    const accountSid = config.sms.apiKey;
    const authToken = config.sms.apiSecret;

    // LIVE needs SMS_API_KEY, SMS_API_SECRET and SMS_SENDER_ID.
    if (!accountSid || !authToken || !this.fromNumber) {
      this.client = null;
      return;
    }

    this.client = twilio(accountSid, authToken);
    console.log('[TwilioSmsProvider] Client initialized');
  }

  async send(to: string, message: string): Promise<SmsResult> {
    if (!this.client) {
      return new SandboxSmsProvider().send(to, message);
    }

    try {
      const result = await this.client.messages.create({
        body: message,
        from: this.fromNumber,
        to,
      });

      return {
        success: true,
        provider: 'twilio',
        messageId: result.sid,
      };
    } catch (error: any) {
      console.error('[TwilioSmsProvider] Send failed:', error.message);
      return {
        success: false,
        provider: 'twilio',
        error: error.message,
      };
    }
  }

  /**
   * Send a templated SMS notification.
   */
  async sendNotification(to: string, type: string, vars: Record<string, string>): Promise<SmsResult> {
    const message = this.getMessage(type, vars);
    return this.send(to, message);
  }

  private getMessage(type: string, vars: Record<string, string>): string {
    const templates: Record<string, string> = {
      'parcel.created': `Cross Cart: Your shipment ${vars.awb || ''} is created. ETA: ${vars.eta || 'N/A'}`,
      'parcel.picked_up': `Cross Cart: Shipment ${vars.awb || ''} picked up. In transit.`,
      'parcel.delivered': `Cross Cart: Shipment ${vars.awb || ''} delivered! Thanks for choosing us.`,
      'cod.collected': `Cross Cart: COD ৳${vars.codAmount || '0'} collected for ${vars.awb || ''}`,
      'login.otp': `Cross Cart: Your OTP is ${vars.otp || 'N/A'}. Valid for 5 minutes.`,
      'rider.assigned': `Cross Cart: New pickup assigned for ${vars.awb || ''}`,
      'rider.delivery': `Cross Cart: Delivery for ${vars.awb || ''} is out for delivery`,
      'locker.parcel_stored': `Cross Cart: Parcel ${vars.awb || ''} is in locker ${vars.lockerName || ''}, compartment ${vars.compartment || ''}. Pickup PIN: ${vars.code || ''}. Address: ${vars.lockerAddress || ''}`,
      'locker.parcel_picked_up': `Cross Cart: Parcel ${vars.awb || ''} was picked up from locker ${vars.lockerName || ''}. Thank you.`,
      'locker.parcel_overdue': `Cross Cart: Parcel ${vars.awb || ''} was not collected from ${vars.lockerName || ''} within 3 days. It will be returned to the hub.`,
      'locker.fee_payment_due': `Cross Cart: Locker fee ৳${vars.amount || '0'} is pending for ${vars.awb || ''}. Pay here: ${vars.paymentUrl || ''}`,
    };

    return templates[type] || `Cross Cart: ${type} — ${JSON.stringify(vars)}`;
  }
}

// ============================================
// WHATSAPP PROVIDER — Meta Cloud API
// ============================================

export class MetaWhatsAppProvider implements WhatsAppProvider {
  private phoneNumberId: string;
  private accessToken: string;
  private apiUrl: string;
  private fromNumber: string;

  constructor() {
    this.phoneNumberId = config.whatsapp.phoneNumberId || '';
    this.accessToken = config.whatsapp.accessToken || '';
    this.apiUrl = config.whatsapp.apiUrl;
    this.fromNumber = config.sms.senderId || '';
  }

  async send(to: string, template: string, variables: Record<string, string>): Promise<WhatsAppResult> {
    if (!this.accessToken || !this.phoneNumberId) {
      return new SandboxWhatsAppProvider().send(to, template, variables);
    }

    try {
      const response = await fetch(`${this.apiUrl}/${this.phoneNumberId}/messages`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to,
          type: 'template',
          template: {
            name: template,
            language: { code: 'bn' },
            components: [
              {
                type: 'body',
                parameters: Object.values(variables).map((v) => ({ text: v })),
              },
            ],
          },
        }),
      });

      if (!response.ok) {
        throw new Error(`WhatsApp API error: ${response.status}`);
      }

      const data = (await response.json()) as any;
      return {
        success: true,
        provider: 'meta-whatsapp',
        messageId: data.messages?.[0]?.id,
      };
    } catch (error: any) {
      console.error('[MetaWhatsAppProvider] Send failed:', error.message);
      return {
        success: false,
        provider: 'meta-whatsapp',
        error: error.message,
      };
    }
  }
}

// ============================================
// PUSH PROVIDER — Firebase Cloud Messaging (FCM)
// ============================================

/**
 * Cached OAuth2 access token for the FCM HTTP v1 API. Service-account JWTs are
 * valid for one hour; refresh a minute early to avoid mid-request expiry.
 */
let fcmTokenCache: { key: string; token: string; expiresAt: number } | null = null;

export class FcmPushProvider implements PushProvider {
  private serverKey: string;
  private projectId: string;
  private clientEmail: string;
  private privateKey: string;

  constructor() {
    this.serverKey = config.push.serverKey;
    this.projectId = config.push.projectId || '';
    this.clientEmail = config.push.clientEmail || '';
    // Service-account keys are usually stored with escaped newlines.
    this.privateKey = (config.push.privateKey || '').replace(/\\n/g, '\n');
  }

  private get usesV1(): boolean {
    return Boolean(this.projectId && this.clientEmail && this.privateKey);
  }

  /** Mint (and cache) an OAuth2 bearer token for the FCM v1 API. */
  private async accessToken(): Promise<string> {
    const cacheKey = `${this.projectId}:${this.clientEmail}`;
    if (fcmTokenCache && fcmTokenCache.key === cacheKey && fcmTokenCache.expiresAt > Date.now() + 60_000) {
      return fcmTokenCache.token;
    }

    const now = Math.floor(Date.now() / 1000);
    const signingKey = await importPKCS8(this.privateKey, 'RS256');
    const assertion = await new SignJWT({
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
    })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .setIssuer(this.clientEmail)
      .setAudience('https://oauth2.googleapis.com/token')
      .setIssuedAt(now)
      .setExpirationTime(now + 3600)
      .sign(signingKey);

    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }).toString(),
    });
    const payload: any = await response.json().catch(() => ({}));
    if (!response.ok || !payload?.access_token) {
      throw new Error(
        `FCM OAuth error: ${response.status} ${payload?.error_description || payload?.error || ''}`.trim(),
      );
    }

    const expiresIn = Number(payload.expires_in) || 3600;
    fcmTokenCache = {
      key: cacheKey,
      token: payload.access_token,
      expiresAt: Date.now() + expiresIn * 1000,
    };
    return payload.access_token;
  }

  async send(userId: string, title: string, body: string, data?: Record<string, unknown>): Promise<PushResult> {
    // FCM v1 data values must be strings.
    const stringData: Record<string, string> = {};
    for (const [key, value] of Object.entries(data || {})) {
      if (value !== undefined && value !== null) {
        stringData[key] = typeof value === 'string' ? value : JSON.stringify(value);
      }
    }
    const hasData = Object.keys(stringData).length > 0;

    if (this.usesV1) {
      try {
        const accessToken = await this.accessToken();
        const response = await fetch(
          `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(this.projectId)}/messages:send`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              message: {
                token: userId,
                notification: { title, body },
                ...(hasData ? { data: stringData } : {}),
              },
            }),
          },
        );
        const payload: any = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(`FCM error: ${response.status} ${payload?.error?.message || ''}`.trim());
        }
        return { success: true, provider: 'fcm-v1', messageId: payload?.name };
      } catch (error: any) {
        console.error('[FcmPushProvider] v1 send failed:', error.message);
        return { success: false, provider: 'fcm-v1', error: error.message };
      }
    }

    // Legacy endpoint: deprecated by Google but still supported by older
    // deployments that only have FCM_SERVER_KEY configured.
    if (this.serverKey) {
      try {
        const response = await fetch('https://fcm.googleapis.com/fcm/send', {
          method: 'POST',
          headers: {
            Authorization: `key=${this.serverKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            to: userId,
            notification: { title, body },
            ...(hasData ? { data: stringData } : {}),
          }),
        });
        if (!response.ok) throw new Error(`FCM legacy error: ${response.status}`);
        const payload: any = await response.json().catch(() => ({}));
        if (payload?.failure) throw new Error('FCM legacy rejected the device token');
        return {
          success: true,
          provider: 'fcm-legacy',
          messageId: payload?.results?.[0]?.message_id || undefined,
        };
      } catch (error: any) {
        console.error('[FcmPushProvider] legacy send failed:', error.message);
        return { success: false, provider: 'fcm-legacy', error: error.message };
      }
    }

    return new SandboxPushProvider().send(userId, title, body, data);
  }
}

// ============================================
// SANDBOX PROVIDERS (used when credentials are not configured)
// ============================================

/** Device tokens are credential-adjacent: the outbox keeps only the ends. */
function maskDeviceToken(value: string): string {
  return value.length > 40 ? `${value.slice(0, 6)}...${value.slice(-4)}` : value;
}

async function captureSandbox(
  input: SandboxMessageInput,
  provider: string,
): Promise<{ success: boolean; provider: string; messageId?: string; error?: string }> {
  const result = await captureSandboxMessage(input);
  return result.ok
    ? { success: true, provider, messageId: result.providerId }
    : { success: false, provider, error: result.error };
}

export class SandboxSmsProvider implements SmsProvider {
  async send(to: string, message: string): Promise<SmsResult> {
    return captureSandbox({ channel: 'sms', to, body: message }, 'sandbox-sms');
  }
}

export class SandboxEmailProvider implements EmailProvider {
  async send(to: string, subject: string, html: string): Promise<EmailResult> {
    return captureSandbox({ channel: 'email', to, subject, body: html }, 'sandbox-email');
  }
}

export class SandboxWhatsAppProvider implements WhatsAppProvider {
  async send(to: string, template: string, variables: Record<string, string>): Promise<WhatsAppResult> {
    const body = Object.entries(variables)
      .map(([key, value]) => `${key}: ${value}`)
      .join('\n');
    return captureSandbox({ channel: 'whatsapp', to, body, meta: { template } }, 'sandbox-whatsapp');
  }
}

export class SandboxPushProvider implements PushProvider {
  async send(userId: string, title: string, body: string, data?: Record<string, unknown>): Promise<PushResult> {
    return captureSandbox(
      { channel: 'push', to: maskDeviceToken(userId), subject: title, body, meta: { ...(data ?? {}) } },
      'sandbox-push',
    );
  }
}
