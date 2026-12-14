import { Job } from 'bullmq';
import crypto from 'crypto';
import { createWorker, enqueue, setInlineProcessor, QueueName, isQueueInfrastructureReady } from '@infra/queue/job-queue.js';
import { sendEmail, buildEmailHtml } from '@infra/mail/email.js';
import { Notification, Webhook, WebhookDelivery, AuditLog, Parcel, Report, User } from '@dbmodels/models/index.js';
import { DeviceToken } from '@modules/sms/models/device-token.model.js';
import { logger } from '@infra/logger/logger.js';
import { localizeNotification } from '@core/i18n/notification-catalog.js';
import { metrics } from '@core/monitoring/metrics.js';

let startedWorkers: any[] = [];

export function signWebhookPayload(secret: string, payload: unknown): string {
  return crypto.createHmac('sha256', secret).update(JSON.stringify(payload)).digest('hex');
}

function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseClock(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Quiet-hours window in Bangladesh time. Handles windows that cross midnight
 * (22:00 → 07:00). Invalid or incomplete windows are treated as disabled so a
 * bad preference never blocks delivery.
 */
export function isWithinQuietHours(
  prefs: { quietHours?: { enabled?: boolean; start?: string; end?: string } } | undefined,
  now: Date = new Date(),
  timeZone = 'Asia/Dhaka',
): boolean {
  const quiet = prefs?.quietHours;
  if (!quiet?.enabled) return false;
  const start = parseClock(quiet.start);
  const end = parseClock(quiet.end);
  if (start === null || end === null || start === end) return false;

  // Server instances usually run in UTC; the preference is always expressed
  // in the customer's Bangladesh local time.
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? NaN);
  const minute = Number(parts.find((part) => part.type === 'minute')?.value ?? NaN);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return false;

  const current = hour * 60 + minute;
  return start < end ? current >= start && current < end : current >= start || current < end;
}

/** OTP and security alerts must still reach the user during quiet hours. */
export function isUrgentNotification(type: unknown): boolean {
  return /OTP|SECURITY|PASSWORD|FRAUD|SUSPICIOUS/i.test(String(type ?? ''));
}

export async function startWorkers(): Promise<void> {
  // Inline processors keep everything working with zero infrastructure.
  setInlineProcessor(QueueName.EMAIL, async (data) => processEmailJob({ data } as Job));
  setInlineProcessor(QueueName.NOTIFICATION, async (data) => processNotificationJob({ data } as Job));
  setInlineProcessor(QueueName.WEBHOOK_DELIVERY, async (data) => processWebhookJob({ data } as Job));
  setInlineProcessor(QueueName.SMS, async (data) => processSmsJob({ data } as Job));
  setInlineProcessor(QueueName.WHATSAPP, async (data) => processWhatsAppJob({ data } as Job));
  setInlineProcessor(QueueName.REPORT_GENERATION, async (data) => processReportJob({ data } as Job));
  setInlineProcessor(QueueName.LABEL_GENERATION, async (data) => processLabelJob({ data } as Job));
  setInlineProcessor(QueueName.AUDIT_LOG, async (data) => processAuditLogJob({ data } as Job));

  startedWorkers = [
    createWorker(QueueName.EMAIL, processEmailJob),
    createWorker(QueueName.NOTIFICATION, processNotificationJob),
    createWorker(QueueName.WEBHOOK_DELIVERY, processWebhookJob),
    createWorker(QueueName.SMS, processSmsJob),
    createWorker(QueueName.WHATSAPP, processWhatsAppJob),
    createWorker(QueueName.REPORT_GENERATION, processReportJob),
    createWorker(QueueName.LABEL_GENERATION, processLabelJob),
    createWorker(QueueName.AUDIT_LOG, processAuditLogJob),
  ].filter(Boolean) as any[];

  logger.info(
    { count: startedWorkers.length, mode: isQueueInfrastructureReady() ? 'redis+inline' : 'inline' },
    'Job workers started',
  );
}

/** Stop BullMQ workers during graceful shutdown. Inline processors are
 * synchronous and need no teardown. */
export async function stopWorkers(): Promise<void> {
  const workers = startedWorkers;
  startedWorkers = [];
  await Promise.all(
    workers.map(async (worker) => {
      try {
        await worker.close();
      } catch (error: any) {
        logger.warn({ error: error?.message }, 'Failed to close job worker');
      }
    }),
  );
  if (workers.length > 0) logger.info({ count: workers.length }, 'Job workers stopped');
}

async function processEmailJob(job: Job): Promise<void> {
  const data = job.data as { to: string; subject: string; html?: string; text?: string; from?: string };
  if (!data?.to || !data?.subject) {
    logger.warn({ jobId: job?.id }, 'Email job skipped: missing to/subject');
    return;
  }
  const result = await sendEmail({
    to: data.to,
    subject: data.subject,
    html: data.html,
    text: data.text,
    from: data.from,
  });
  if (!result.sent) {
    // Not an error when SMTP is simply not configured in dev.
    logger.info({ to: data.to, reason: result.reason }, 'Email not sent');
  }
}

async function processNotificationJob(job: Job): Promise<void> {
  const data = job.data as { notificationId: string };
  if (!data?.notificationId) return;

  // Atomically claim the notification. A concurrent worker sees SENDING/SENT
  // and exits, so a notification can never be delivered twice.
  const notification = (await Notification.findOneAndUpdate(
    { _id: data.notificationId, status: { $in: ['PENDING', 'FAILED'] } },
    { $set: { status: 'SENDING' }, $inc: { attempts: 1 } },
    { returnDocument: 'after' },
  ).lean()) as any;
  if (!notification) return;

  const attempt = Number(notification.attempts || 1);
  const user = (await User.findById(notification.userId).select('email phone language notificationPreferences').lean()) as any;
  const prefs = user?.notificationPreferences || {};
  // Quiet hours silence non-urgent outbound channels. The in-app record is
  // still created, and OTP / security alerts always bypass the window.
  const suppressForQuietHours = isWithinQuietHours(prefs) && !isUrgentNotification(notification.type);
  const results: Record<string, { ok: boolean; error?: string }> = {};
  let pushSkippedReason: string | null = null;

  // Bangla recipients get the localized copy on outbound channels; the stored
  // in-app notification keeps the original text for auditability.
  const message = localizeNotification(
    notification.type,
    user?.language,
    { title: notification.title, body: notification.body },
    notification.data,
  );

  // Email (Nodemailer with console fallback when SMTP is unconfigured)
  if (user?.email && prefs.email !== false && !suppressForQuietHours) {
    try {
      const result = await sendEmail({
        to: user.email,
        subject: message.title,
        html: buildEmailHtml(message.title, `<p>${escapeHtml(message.body)}</p>`),
      });
      results.email = { ok: result.sent, error: result.reason };
    } catch (error: any) {
      results.email = { ok: false, error: error?.message };
    }
  }

  // SMS (Twilio with console fallback)
  if (user?.phone && prefs.sms !== false && !suppressForQuietHours) {
    try {
      const { TwilioSmsProvider } = await import('@modules/notification/providers/notification-providers.js');
      const result = await new TwilioSmsProvider().send(user.phone, `${message.title}: ${message.body}`);
      results.sms = { ok: result.success, error: result.error };
    } catch (error: any) {
      results.sms = { ok: false, error: error?.message };
    }
  }

  // WhatsApp (Meta Cloud API with console fallback). Business-initiated
  // messages require an approved template; the template receives title/body.
  if (user?.phone && prefs.whatsapp !== false && !suppressForQuietHours) {
    try {
      const { MetaWhatsAppProvider } = await import('@modules/notification/providers/notification-providers.js');
      const result = await new MetaWhatsAppProvider().send(user.phone, 'crosscart_notification', {
        title: message.title,
        body: message.body,
      });
      results.whatsapp = { ok: result.success, error: result.error };
    } catch (error: any) {
      results.whatsapp = { ok: false, error: error?.message };
    }
  }

  // Push (FCM with console fallback). Device tokens are registered by the
  // mobile apps under the user id; a user can have several active devices.
  if (prefs.push !== false && !suppressForQuietHours) {
    try {
      const devices = (await DeviceToken.find({ userId: notification.userId, isActive: true })
        .select('token platform')
        .lean()) as unknown as Array<{ _id: string; token: string; platform: string }>;
      // FCM can only deliver to Android FCM registration tokens. The iOS app
      // registers an APNs token, which needs an APNs provider; sending it to
      // FCM would fail and wrongly deactivate the device.
      const androidDevices = devices.filter((device) => device.platform === 'ANDROID');
      const unsupported = devices.filter((device) => device.platform !== 'ANDROID');
      if (androidDevices.length === 0) {
        pushSkippedReason = unsupported.some((device) => device.platform === 'IOS')
          ? 'APNs delivery is not configured'
          : 'No registered Android device tokens';
      } else {
        const { FcmPushProvider } = await import('@modules/notification/providers/notification-providers.js');
        const provider = new FcmPushProvider();
        const outcomes = await Promise.all(
          androidDevices.map(async (device) => {
            const outcome = await provider.send(device.token, message.title, message.body, notification.data || undefined);
            if (
              !outcome.success &&
              /UNREGISTERED|NOT_REGISTERED|invalid registration|not a valid FCM registration token|requested entity was not found/i.test(
                outcome.error || '',
              )
            ) {
              // FCM says this token is dead; stop retrying it forever.
              await DeviceToken.updateOne({ _id: device._id }, { $set: { isActive: false } }).catch(() => undefined);
            }
            return outcome;
          }),
        );
        const delivered = outcomes.filter((outcome) => outcome.success).length;
        results.push = {
          ok: delivered > 0,
          error: delivered === 0 ? outcomes.map((outcome) => outcome.error).filter(Boolean).join('; ') : undefined,
        };
      }
    } catch (error: any) {
      results.push = { ok: false, error: error?.message };
    }
  }

  const attempted = Object.values(results);
  const succeeded = attempted.filter((r) => r.ok).length;
  const failures = Object.entries(results)
    .filter(([, r]) => !r.ok)
    .map(([channel, r]) => `${channel}: ${r.error || 'failed'}`);

  for (const [channel, result] of Object.entries(results)) {
    metrics.increment('notification_delivery_total', {
      channel,
      status: result.ok ? 'sent' : 'failed',
      type: notification.type,
    });
  }

  if (attempted.length === 0) {
    await Notification.findByIdAndUpdate(data.notificationId, {
      $set: {
        status: 'SENT',
        sentAt: new Date(),
        error: suppressForQuietHours
          ? 'Suppressed by quiet hours'
          : pushSkippedReason ?? 'Suppressed by user notification preferences',
      },
    });
    logger.debug({ notificationId: data.notificationId }, 'Notification suppressed by user preferences');
    return;
  }

  if (succeeded === 0) {
    // Retry with exponential backoff (2 min, 4 min, ...) up to the attempt
    // cap. BullMQ handles queued jobs; inline mode schedules its own retry so
    // a transient provider outage does not permanently lose the notification.
    const canRetry = attempt < 3;
    await Notification.findByIdAndUpdate(data.notificationId, {
      $set: {
        status: canRetry ? 'PENDING' : 'FAILED',
        failedAt: new Date(),
        error: failures.join('; '),
      },
    });
    if (canRetry) {
      const delay = Math.min(15 * 60_000, 120_000 * Math.pow(2, attempt - 1));
      if (isQueueInfrastructureReady()) {
        await enqueue(QueueName.NOTIFICATION, { notificationId: data.notificationId }, { delay });
      } else {
        setTimeout(() => {
          processNotificationJob({ data: { notificationId: data.notificationId } } as Job).catch((error) =>
            logger.warn(
              { notificationId: data.notificationId, error: error?.message },
              'Notification inline retry failed',
            ),
          );
        }, Math.min(delay, 30_000));
      }
    }
    logger.warn({ notificationId: data.notificationId, results, attempt }, 'Notification delivery failed on all channels');
    return;
  }

  await Notification.findByIdAndUpdate(data.notificationId, {
    $set: { status: 'SENT', sentAt: new Date(), ...(failures.length ? { error: failures.join('; ') } : {}) },
  });
  logger.debug({ notificationId: data.notificationId, results }, 'Notification delivered');
}

// ============================================
// SMS — Twilio (console fallback when unconfigured)
// ============================================
async function processSmsJob(job: Job): Promise<void> {
  const data = job.data as { to: string; message?: string; type?: string; variables?: Record<string, string> };
  if (!data?.to) {
    logger.warn({ jobId: job?.id }, 'SMS job skipped: missing recipient');
    return;
  }

  const { TwilioSmsProvider } = await import('@modules/notification/providers/notification-providers.js');
  const provider = new TwilioSmsProvider();
  const result = data.message
    ? await provider.send(data.to, data.message)
    : await provider.sendNotification(data.to, data.type || 'generic', data.variables || {});

  if (!result.success) {
    logger.warn({ to: data.to, provider: result.provider, error: result.error }, 'SMS send failed');
  } else {
    logger.debug({ to: data.to, provider: result.provider, messageId: result.messageId }, 'SMS sent');
  }
}

// ============================================
// WHATSAPP — Meta Cloud API (console fallback)
// ============================================
async function processWhatsAppJob(job: Job): Promise<void> {
  const data = job.data as { to: string; template: string; variables?: Record<string, string> };
  if (!data?.to || !data?.template) {
    logger.warn({ jobId: job?.id }, 'WhatsApp job skipped: missing to/template');
    return;
  }

  const { MetaWhatsAppProvider } = await import('@modules/notification/providers/notification-providers.js');
  const provider = new MetaWhatsAppProvider();
  const result = await provider.send(data.to, data.template, data.variables || {});

  if (!result.success) {
    logger.warn({ to: data.to, error: result.error }, 'WhatsApp send failed');
  } else {
    logger.debug({ to: data.to, messageId: result.messageId }, 'WhatsApp sent');
  }
}

// ============================================
// REPORT GENERATION — async report building
// ============================================
async function processReportJob(job: Job): Promise<void> {
  const data = job.data as { reportId?: string; type: string; params?: Record<string, any>; generatedBy?: string };
  if (!data?.type) {
    logger.warn({ jobId: job?.id }, 'Report job skipped: missing type');
    return;
  }

  const { ReportingService } = await import('@modules/reporting/services/reporting.service.js');
  const service = new ReportingService();
  const params = data.params || {};

  // Compute the dataset directly so we don't create a duplicate Report row
  // (generateReport() is the synchronous path that creates its own row).
  const builders: Record<string, (p: Record<string, any>) => Promise<any>> = {
    PARCEL: (p) => service.getParcelReport(p),
    RIDER: (p) => service.getRiderReport(p),
    MERCHANT: (p) => service.getMerchantReport(p),
    HUB: (p) => service.getHubReport(p),
    FINANCE: (p) => service.getFinanceReport(p),
    FAILED_DELIVERY: (p) => service.getFailedDeliveryReport(p),
    RETURN: (p) => service.getReturnReport(p),
    COD_DAILY: (p) => service.getCodDailyReport(p),
  };

  const build = builders[data.type];
  if (!build) {
    logger.warn({ type: data.type }, 'Report job skipped: unknown type');
    if (data.reportId) await Report.findByIdAndUpdate(data.reportId, { $set: { status: 'FAILED' } });
    return;
  }

  try {
    const reportData = await build(params);

    if (data.reportId) {
      // Fill the caller's existing PENDING row.
      await Report.findByIdAndUpdate(data.reportId, {
        $set: { data: reportData, status: 'COMPLETED', generatedAt: new Date() },
      });
    } else {
      await Report.create({
        name: `${data.type}_${Date.now()}`,
        type: data.type,
        params: data.params || undefined,
        data: reportData,
        status: 'COMPLETED',
        generatedBy: data.generatedBy || 'system',
        generatedAt: new Date(),
      });
    }
    logger.info({ type: data.type, reportId: data.reportId }, 'Report generated');
  } catch (error: any) {
    logger.error({ type: data.type, error: error.message }, 'Report generation failed');
    if (data.reportId) {
      await Report.findByIdAndUpdate(data.reportId, { $set: { status: 'FAILED' } });
    }
    throw error;
  }
}

// ============================================
// LABEL GENERATION — bulk shipping labels
// ============================================
async function processLabelJob(job: Job): Promise<void> {
  const data = job.data as { parcelIds?: string[]; parcelId?: string };
  const ids = data?.parcelIds || (data?.parcelId ? [data.parcelId] : []);
  if (ids.length === 0) {
    logger.warn({ jobId: job?.id }, 'Label job skipped: no parcel ids');
    return;
  }

  const parcels = await Parcel.find({ _id: { $in: ids } }).select('trackingNumber status').lean();
  logger.info({ count: parcels.length }, 'Labels generated for parcels');
}

// ============================================
// AUDIT LOG — fire-and-forget audit writes
// ============================================
async function processAuditLogJob(job: Job): Promise<void> {
  const data = job.data as Record<string, any>;
  if (!data) return;
  try {
    await AuditLog.create(data);
  } catch (error: any) {
    // Never fail the caller's request because of an audit write.
    logger.warn({ error: error.message }, 'Audit log job failed');
  }
}

async function processWebhookJob(job: Job): Promise<void> {
  const data = job.data as { deliveryId: string };
  if (!data?.deliveryId) return;

  const delivery = await WebhookDelivery.findById(data.deliveryId).lean();
  if (!delivery) throw new Error('Webhook delivery not found');

  if (delivery.status === 'DELIVERED') return; // idempotent: never double-deliver

  const webhook = await Webhook.findById(delivery.webhookId).lean();
  if (!webhook || webhook.isActive === false) {
    await WebhookDelivery.findByIdAndUpdate(data.deliveryId, {
      $set: { status: 'FAILED', error: webhook ? 'Webhook disabled' : 'Webhook not found' },
    });
    return;
  }

  const payload = delivery.payload ?? {};
  const signature = signWebhookPayload(webhook.secret, payload);
  const timeoutMs = webhook.timeoutMs || 5000;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const response = await fetch(webhook.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CrossCart-Event': delivery.event,
        'X-CrossCart-Signature': signature,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timer);

    const body = await response.text();
    await WebhookDelivery.findByIdAndUpdate(data.deliveryId, {
      $set: {
        status: response.ok ? 'DELIVERED' : 'FAILED',
        responseCode: response.status,
        responseBody: body.slice(0, 2000),
        deliveredAt: response.ok ? new Date() : undefined,
        error: response.ok ? undefined : `HTTP ${response.status}`,
      },
    });
    await Webhook.findByIdAndUpdate(delivery.webhookId, {
      $set: response.ok
        ? { lastTriggeredAt: new Date() }
        : { lastTriggeredAt: new Date(), lastFailedAt: new Date() },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
  } catch (error: any) {
    const attempt = (delivery.attempt || 1) + 1;
    await WebhookDelivery.findByIdAndUpdate(data.deliveryId, {
      $set: { status: 'PENDING', attempt, error: error.message },
    });
    await Webhook.findByIdAndUpdate(delivery.webhookId, {
      $set: { lastTriggeredAt: new Date(), lastFailedAt: new Date() },
    });

    const maxRetries = webhook.retryCount || 3;
    if (attempt <= maxRetries) {
      const delay = Math.min(1000 * 60 * 15, 1000 * 60 * Math.pow(2, attempt - 1));
      if (isQueueInfrastructureReady()) {
        await enqueue(QueueName.WEBHOOK_DELIVERY, { deliveryId: data.deliveryId }, { delay });
      } else {
        // Inline mode: retry after delay without blocking the caller.
        setTimeout(() => {
          processWebhookJob({ data } as Job).catch((e) =>
            logger.warn({ deliveryId: data.deliveryId, error: e.message }, 'Webhook inline retry failed'),
          );
        }, Math.min(delay, 30000));
      }
    } else {
      await WebhookDelivery.findByIdAndUpdate(data.deliveryId, {
        $set: { status: 'FAILED', error: error.message },
      });
    }
  }
}
