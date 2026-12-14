import { parsePagination, normalizeBdPhone, phoneSearchVariants } from '@core/utils/helpers.js';
import { BadRequestError, NotFoundError } from '@core/errors/index.js';
import { logger } from '@infra/logger/logger.js';
import { User } from '@dbmodels/models/index.js';
import { SmsLog, SmsStatus, SmsChannel, type ISmsLog } from '../models/sms-log.model.js';
import { DeviceToken, DevicePlatform, type IDeviceToken } from '../models/device-token.model.js';
import { getSmsProvider, type SmsSendResult } from '../providers/sms-providers.js';
import { renderSmsTemplate, type SmsTemplateKey } from '../templates/sms-templates.js';

export interface SmsMeta {
  /** Template key when the message was built from one. */
  template?: string;
  /** Template variables, persisted for plain records / debugging. */
  vars?: Record<string, string>;
  /** Platform user resolved for the recipient (survives even if the phone lookup misses). */
  userId?: string;
  /** Human id of the acting admin/service, for audit trails. */
  triggeredBy?: string;
}

export interface SmsSendOutcome {
  id: string;
  phone?: string;
  message: string;
  provider: string;
  status: string;
  providerId?: string;
  error?: string;
  userId?: string;
  sentAt: Date;
}

type SmsLogRow = ISmsLog & { _id: string };

/** Push dispatcher abstraction (FCM in production, console in tests/dev). */
export interface PushDispatcher {
  /** Provider label persisted on the sms_logs row. */
  readonly name: string;
  dispatch(userId: string, token: string, platform: string, message: string): Promise<void>;
}

/**
 * Real push delivery via Firebase Cloud Messaging (HTTP v1 when the service
 * account is configured, legacy server key otherwise, console when neither).
 * Failures throw so `sendToDevices` records them as FAILED rows.
 */
export class ProviderPushDispatcher implements PushDispatcher {
  readonly name = 'fcm';

  async dispatch(userId: string, token: string, platform: string, message: string): Promise<void> {
    const { FcmPushProvider } = await import(
      '@modules/notification/providers/notification-providers.js'
    );
    const result = await new FcmPushProvider().send(token, 'Cross Cart', message, {
      platform,
      userId,
    });
    if (!result.success) throw new Error(result.error || 'Push delivery failed');
  }
}

/** Console fallback used by unit tests and local development. */
export class ConsolePushDispatcher implements PushDispatcher {
  readonly name = 'push-console';

  async dispatch(userId: string, token: string, platform: string, message: string): Promise<void> {
    logger.info(
      { userId, platform, tokenHint: `${token.slice(0, 8)}…`, message: message.slice(0, 80) },
      '[Push console] device notification not actually sent',
    );
  }
}

function toOutcome(row: SmsLogRow): SmsSendOutcome {
  return {
    id: row._id,
    phone: row.phone,
    message: row.message,
    provider: row.provider,
    status: row.status,
    providerId: row.providerId,
    error: row.error,
    userId: row.userId,
    sentAt: row.sentAt,
  };
}

export class SmsService {
  /** Injectable so tests / alternative providers can replace FCM. */
  pushDispatcher: PushDispatcher = new ProviderPushDispatcher();

  // ============================================
  // SENDING
  // ============================================

  /**
   * Send to a phone number. Resolves the platform user (read-only lookup) so
   * logs link back to the account. Provider failures are logged, never thrown.
   */
  async send(
    phone: string,
    message: string,
    meta: SmsMeta = {},
    opts: { respectOptOut?: boolean } = {},
  ): Promise<SmsSendOutcome> {
    if (!phone || !phone.trim()) throw new BadRequestError('phone is required');
    if (!message || !message.trim()) throw new BadRequestError('message is required');

    const normalizedPhone = normalizeBdPhone(phone);
    const user = await this.resolveUserByPhone(normalizedPhone);
    const userId = meta.userId ?? user?.id;

    if (user && user.smsOptedOut && opts.respectOptOut !== false) {
      const row = (await SmsLog.create({
        userId,
        phone: normalizedPhone,
        message,
        template: meta.template,
        channel: SmsChannel.SMS,
        provider: getSmsProvider().name,
        status: SmsStatus.SKIPPED,
        error: 'User opted out of SMS notifications',
        triggeredBy: meta.triggeredBy,
        meta: { vars: meta.vars },
      })) as unknown as SmsLogRow;
      return toOutcome(row);
    }

    const row = (await this.deliver({
      userId,
      phone: normalizedPhone,
      message,
      template: meta.template,
      triggeredBy: meta.triggeredBy,
      meta: meta.vars ? { vars: meta.vars } : undefined,
    })) as unknown as SmsLogRow;
    return toOutcome(row);
  }

  /** Send to a platform user by id (resolves their phone). */
  async sendToUser(userId: string, message: string, meta: Omit<SmsMeta, 'userId'> = {}): Promise<SmsSendOutcome> {
    if (!userId) throw new BadRequestError('userId is required');
    if (!message || !message.trim()) throw new BadRequestError('message is required');

    const user: any = await User.findById(userId).select('_id phone notificationPreferences').lean();
    if (!user) {
      // Graceful: record the failure instead of throwing, so batch callers
      // can continue processing the rest of their recipients.
      const row = (await this.deliver({
        message,
        template: meta.template,
        triggeredBy: meta.triggeredBy,
        statusOverride: SmsStatus.FAILED,
        error: 'User not found for the supplied userId',
      })) as unknown as SmsLogRow;
      return toOutcome(row);
    }

    return this.send(user.phone as string, message, { ...meta, userId }, { respectOptOut: false });
  }

  /** Deliver a registered template message. Convenience for other modules. */
  async sendTemplate(
    phone: string,
    template: SmsTemplateKey,
    vars: Record<string, string> = {},
    meta: Omit<SmsMeta, 'template' | 'vars'> = {},
    language: 'en' | 'bn' = 'en',
  ): Promise<SmsSendOutcome> {
    const message = renderSmsTemplate(template, vars, language);
    return this.send(phone, message, { ...meta, template, vars });
  }

  /**
   * Send to a set of users' registered devices (FCM push provider).
   * Every dispatch attempt is recorded as a PUSH row in sms_logs so stats and
   * audits span both channels.
   */
  async sendToDevices(
    userIds: string[],
    message: string,
    meta: Omit<SmsMeta, 'userId'> = {},
  ): Promise<{ recipientIds: string[]; sent: number; failed: number; skipped: number }> {
    if (!message || !message.trim()) throw new BadRequestError('message is required');

    const ids = [...new Set((userIds || []).filter(Boolean))];
    if (ids.length === 0) return { recipientIds: [], sent: 0, failed: 0, skipped: 0 };

    const tokens = (await DeviceToken.find({ userId: { $in: ids }, isActive: true }).lean()) as unknown as IDeviceToken[];
    const counts = { sent: 0, failed: 0, skipped: 0 };
    const recipientIds: string[] = [];

    for (const tokenDoc of tokens) {
      let status: string;
      let error: string | undefined;
      try {
        await this.pushDispatcher.dispatch(tokenDoc.userId, tokenDoc.token, tokenDoc.platform, message);
        status = SmsStatus.SENT;
        counts.sent += 1;
      } catch (err: any) {
        status = SmsStatus.FAILED;
        error = err?.message;
        counts.failed += 1;
      }
      recipientIds.push(String((tokenDoc as any).userId));
      await SmsLog.create({
        userId: tokenDoc.userId,
        message,
        template: meta.template,
        channel: SmsChannel.PUSH,
        provider: this.pushDispatcher.name,
        status,
        error,
        triggeredBy: meta.triggeredBy,
        meta: { platform: tokenDoc.platform, ...(meta.vars ? { vars: meta.vars } : {}) },
      });
    }

    // Users with no active device tokens: record the miss so senders know.
    const recipientsWithoutDevices = ids.filter((id) => !tokens.some((t) => t.userId === id));
    counts.skipped = recipientsWithoutDevices.length;
    for (const userId of recipientsWithoutDevices) {
      await SmsLog.create({
        userId,
        message,
        template: meta.template,
        channel: SmsChannel.PUSH,
        provider: this.pushDispatcher.name,
        status: SmsStatus.SKIPPED,
        error: 'No active device tokens registered for this user',
        triggeredBy: meta.triggeredBy,
      });
    }

    return { recipientIds, ...counts };
  }

  /** E2E check (admin): deliver raw without user resolution or opt-out checks. */
  async sendTest(phone: string, message: string, triggeredBy?: string): Promise<SmsSendOutcome> {
    if (!phone || !phone.trim()) throw new BadRequestError('phone is required');
    if (!message || !message.trim()) throw new BadRequestError('message is required');
    const row = (await this.deliver({
      phone: normalizeBdPhone(phone),
      message,
      triggeredBy,
    })) as unknown as SmsLogRow;
    return toOutcome(row);
  }

  // ============================================
  // ADMIN QUERIES
  // ============================================

  async listLogs(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};

    if (query.phone) filter.phone = { $in: phoneSearchVariants(String(query.phone)) };
    if (query.status) {
      if (!(Object.values(SmsStatus) as string[]).includes(query.status)) {
        throw new BadRequestError(`status must be one of ${Object.values(SmsStatus).join(', ')}`);
      }
      filter.status = query.status;
    }
    if (query.channel) {
      if (!(Object.values(SmsChannel) as string[]).includes(query.channel)) {
        throw new BadRequestError(`channel must be one of ${Object.values(SmsChannel).join(', ')}`);
      }
      filter.channel = query.channel;
    }
    if (query.userId) filter.userId = String(query.userId);

    const dateRange: Record<string, Date> = {};
    const from = query.from ? new Date(String(query.from)) : null;
    const to = query.to ? new Date(String(query.to)) : null;
    if (from && !Number.isNaN(from.getTime())) dateRange.$gte = from;
    if (to && !Number.isNaN(to.getTime())) dateRange.$lte = to;
    if (Object.keys(dateRange).length > 0) filter.sentAt = dateRange;

    const [rows, total] = await Promise.all([
      SmsLog.find(filter).sort({ sentAt: -1 }).skip(skip).limit(limit).lean(),
      SmsLog.countDocuments(filter),
    ]);

    return {
      data: (rows as unknown as SmsLogRow[]).map((r) => ({
        id: r._id,
        userId: r.userId,
        phone: r.phone,
        message: r.message,
        template: r.template,
        channel: r.channel,
        provider: r.provider,
        status: r.status,
        providerId: r.providerId,
        error: r.error,
        sentAt: r.sentAt,
      })),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNext: page * limit < total,
        hasPrev: page > 1,
      },
    };
  }

  async stats(): Promise<Record<'today' | 'week' | 'month', Record<string, number>>> {
    const now = new Date();
    const windows: Record<'today' | 'week' | 'month', Date> = {
      today: new Date(now.getFullYear(), now.getMonth(), now.getDate()),
      week: new Date(now.getTime() - 7 * 24 * 3600 * 1000),
      month: new Date(now.getTime() - 30 * 24 * 3600 * 1000),
    };

    const result: Record<string, Record<string, number>> = {};
    for (const [key, since] of Object.entries(windows)) {
      const rows = await SmsLog.aggregate<{ _id: string; count: number }>([
        { $match: { channel: SmsChannel.SMS, sentAt: { $gte: since } } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]);
      const byStatus: Record<string, number> = {};
      let total = 0;
      for (const r of rows) {
        byStatus[r._id] = r.count;
        total += r.count;
      }
      result[key] = { ...byStatus, TOTAL: total };
    }
    return result as Record<'today' | 'week' | 'month', Record<string, number>>;
  }

  // ============================================
  // DEVICE TOKENS
  // ============================================

  /** Register (or refresh) the caller's push device token. */
  async registerDevice(userId: string, token: string, platform?: string): Promise<Record<string, any>> {
    if (!token || token.trim().length < 10) {
      throw new BadRequestError('token must be a valid device token (>= 10 chars)');
    }
    const platformValue = (platform || DevicePlatform.ANDROID).toUpperCase();
    if (!(Object.values(DevicePlatform) as string[]).includes(platformValue)) {
      throw new BadRequestError(`platform must be one of ${Object.values(DevicePlatform).join(', ')}`);
    }

    const doc = (await DeviceToken.findOneAndUpdate(
      { token },
      { $set: { userId, platform: platformValue, isActive: true, lastSeenAt: new Date() } },
      { upsert: true, new: true },
    ).lean()) as unknown as IDeviceToken & { _id: string };

    return {
      id: doc._id,
      token: doc.token,
      platform: doc.platform,
      isActive: doc.isActive,
      lastSeenAt: doc.lastSeenAt,
    };
  }

  /** Remove one of the caller's tokens. Throws if they do not own it. */
  async removeDevice(userId: string, token: string): Promise<{ token: string; removed: boolean }> {
    if (!token) throw new BadRequestError('token is required');
    const doc = (await DeviceToken.findOne({ token, userId }).lean()) as unknown as (IDeviceToken & { _id: string }) | null;
    if (!doc) {
      // Idempotent-friendly: report instead of 404 for already-gone tokens.
      const existsElsewhere = await DeviceToken.exists({ token, userId: { $ne: userId } });
      throw existsElsewhere
        ? new NotFoundError('Device token not found for this user')
        : new NotFoundError('Device token not found');
    }
    await DeviceToken.deleteOne({ _id: doc._id });
    return { token: doc.token, removed: true };
  }

  async myDevices(userId: string): Promise<Record<string, any>[]> {
    const docs = (await DeviceToken.find({ userId, isActive: true }).sort({ lastSeenAt: -1 }).lean()) as unknown as (IDeviceToken & {
      _id: string;
    })[];
    return docs.map((doc) => ({
      id: doc._id,
      token: doc.token,
      platform: doc.platform,
      lastSeenAt: doc.lastSeenAt,
    }));
  }

  // ============================================
  // INTERNAL
  // ============================================

  /** Single provider call + one log write. Never throws for provider issues. */
  private async deliver(input: {
    message: string;
    phone?: string;
    userId?: string;
    template?: string;
    triggeredBy?: string;
    meta?: Record<string, any>;
    statusOverride?: string;
    error?: string;
  }) {
    const provider = getSmsProvider();
    if (input.statusOverride) {
      // Pre-resolved failure (e.g. user lookup miss): log without sending.
      return SmsLog.create({
        userId: input.userId,
        phone: input.phone,
        message: input.message,
        template: input.template,
        channel: SmsChannel.SMS,
        provider: provider.name,
        status: input.statusOverride,
        error: input.error,
        triggeredBy: input.triggeredBy,
        meta: input.meta,
      });
    }

    let outcome: SmsSendResult;
    try {
      outcome = await provider.send(input.phone || '', input.message);
    } catch (error: any) {
      outcome = {
        providerId: `${provider.name}-${Date.now()}`,
        status: SmsStatus.FAILED,
        provider: provider.name,
        error: error?.message,
      };
    }

    return SmsLog.create({
      userId: input.userId,
      phone: input.phone,
      message: input.message,
      template: input.template,
      channel: SmsChannel.SMS,
      provider: outcome.provider,
      status: outcome.status,
      providerId: outcome.providerId,
      error: outcome.error,
      triggeredBy: input.triggeredBy,
      meta: input.meta,
    });
  }

  /** Read-only user lookup by every phone formatting variant. Never throws. */
  private async resolveUserByPhone(phone: string) {
    try {
      const user: any = await User.findOne({
        phone: { $in: phoneSearchVariants(phone) },
        isActive: true,
      })
        .select('_id phone notificationPreferences')
        .lean();
      if (!user) return null;
      return {
        id: user._id as string,
        phone: user.phone as string,
        smsOptedOut: user.notificationPreferences?.sms === false,
      };
    } catch (error: any) {
      logger.warn({ error: error?.message }, 'SMS user lookup failed; continuing without user link');
      return null;
    }
  }
}

/** Shared instance. Other modules (payments, finance, parcel, ...) send via:
 *   import { smsService } from '@modules/sms/services/sms.service.js';
 *   await smsService.sendTemplate('+8801XXXXXXXXX', 'otp', { otp: code });
 */
export const smsService = new SmsService();
