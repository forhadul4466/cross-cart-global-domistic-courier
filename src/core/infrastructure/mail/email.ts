import nodemailer, { Transporter } from 'nodemailer';
import { config } from '@config/index.js';
import { logger } from '@infra/logger/logger.js';
import { captureSandboxMessage } from '@infra/sandbox/sandbox-outbox.js';

export function isEmailConfigured(): boolean {
  return Boolean(config.smtp.host && config.smtp.user && config.smtp.pass);
}

let transporter: Transporter | null = null;

function getTransporter(): Transporter | null {
  if (!isEmailConfigured()) return null;
  if (transporter) return transporter;
  transporter = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.port === 465,
    auth: {
      user: config.smtp.user,
      pass: config.smtp.pass,
    },
  });
  return transporter;
}

export interface SendEmailOptions {
  to: string;
  subject: string;
  html?: string;
  text?: string;
  from?: string;
}

export async function sendEmail(
  options: SendEmailOptions,
): Promise<{ sent: boolean; reason?: string; providerId?: string }> {
  const transport = getTransporter();
  if (!transport) {
    const captured = await captureSandboxMessage({
      channel: 'email',
      to: options.to,
      subject: options.subject,
      body: options.html || options.text || '',
      meta: { provider: 'sandbox-email' },
    });
    return captured.ok ? { sent: true, providerId: captured.providerId } : { sent: false, reason: captured.error };
  }

  try {
    await transport.sendMail({
      from: options.from || config.smtp.from,
      to: options.to,
      subject: options.subject,
      html: options.html,
      text: options.text,
    });
    logger.info({ to: options.to, subject: options.subject }, 'Email sent');
    return { sent: true };
  } catch (error: any) {
    logger.error({ to: options.to, subject: options.subject, error: error.message }, 'Email send failed');
    return { sent: false, reason: error.message };
  }
}

export function buildEmailHtml(title: string, bodyHtml: string): string {
  return `
    <div style="font-family: Inter, Arial, sans-serif; background:#f1f5f9; padding:24px;">
      <div style="max-width:560px; margin:0 auto; background:#ffffff; border-radius:12px; overflow:hidden; border:1px solid #e2e8f0;">
        <div style="background:#ffffff; padding:20px 24px; border-bottom:1px solid #e2e8f0;">
          <img src="https://crosscart.com.bd/LOGO_TYPE_MAIN.png" alt="Cross Cart" height="36" style="height:36px; width:auto; display:block;" />
        </div>
        <div style="padding:24px;">
          <h2 style="margin:0 0 12px; color:#0b1e31; font-size:18px;">${title}</h2>
          ${bodyHtml}
        </div>
        <div style="padding:16px 24px; background:#f8fafc; border-top:1px solid #e2e8f0; color:#64748b; font-size:12px;">
          &copy; ${new Date().getFullYear()} Cross Cart Bangladesh &middot; This is an automated message, please do not reply.
        </div>
      </div>
    </div>
  `;
}
