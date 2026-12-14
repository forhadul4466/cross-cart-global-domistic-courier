import { parsePagination } from '@core/utils/helpers.js';
import { Notification, NotificationTemplate, User } from '@dbmodels/models/index.js';
import { enqueue, QueueName } from '@infra/queue/job-queue.js';
import { eventBus } from '@infra/event-bus/event-bus.js';
import { NotFoundError, BadRequestError } from '@core/errors/index.js';

export interface NotificationPreferences {
  email: boolean;
  sms: boolean;
  push: boolean;
  whatsapp: boolean;
  language: 'en' | 'bn';
  quietHours: { enabled: boolean; start?: string; end?: string };
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  email: true,
  sms: true,
  push: true,
  whatsapp: true,
  language: 'en',
  quietHours: { enabled: false },
};

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export class NotificationService {
  async getPreferences(userId: string): Promise<NotificationPreferences> {
    const user: any = await User.findById(userId).select('notificationPreferences language').lean();
    if (!user) throw new NotFoundError('User not found');
    const prefs = user.notificationPreferences || {};
    return {
      email: prefs.email !== false,
      sms: prefs.sms !== false,
      push: prefs.push !== false,
      whatsapp: prefs.whatsapp !== false,
      language: user.language === 'bn' ? 'bn' : 'en',
      quietHours: {
        enabled: prefs.quietHours?.enabled === true,
        ...(prefs.quietHours?.start ? { start: prefs.quietHours.start } : {}),
        ...(prefs.quietHours?.end ? { end: prefs.quietHours.end } : {}),
      },
    };
  }

  async updatePreferences(userId: string, data: Record<string, any>): Promise<NotificationPreferences> {
    const user = await User.findById(userId).select('_id').lean();
    if (!user) throw new NotFoundError('User not found');

    const patch: Record<string, any> = {};
    for (const channel of ['email', 'sms', 'push', 'whatsapp'] as const) {
      if (data?.[channel] !== undefined) {
        if (typeof data[channel] !== 'boolean') {
          throw new BadRequestError(`${channel} preference must be a boolean`);
        }
        patch[`notificationPreferences.${channel}`] = data[channel];
      }
    }

    if (data?.language !== undefined) {
      if (!['en', 'bn'].includes(String(data.language))) {
        throw new BadRequestError('language must be en or bn');
      }
      patch.language = data.language;
    }

    if (data?.quietHours !== undefined) {
      if (!data.quietHours || typeof data.quietHours !== 'object' || Array.isArray(data.quietHours)) {
        throw new BadRequestError('quietHours must be an object');
      }
      const { enabled, start, end } = data.quietHours;
      if (enabled !== undefined) {
        if (typeof enabled !== 'boolean') throw new BadRequestError('quietHours.enabled must be a boolean');
        patch['notificationPreferences.quietHours.enabled'] = enabled;
      }
      for (const [field, value] of [['start', start], ['end', end]] as const) {
        if (value !== undefined) {
          if (value !== null && (typeof value !== 'string' || !TIME_PATTERN.test(value))) {
            throw new BadRequestError(`quietHours.${field} must be HH:mm`);
          }
          patch[`notificationPreferences.quietHours.${field}`] = value ?? undefined;
        }
      }
    }

    if (Object.keys(patch).length === 0) {
      throw new BadRequestError('No valid notification preferences provided');
    }

    await User.findByIdAndUpdate(userId, { $set: patch }, { runValidators: true });
    return this.getPreferences(userId);
  }

  async send(data: { userId: string; type: string; title: string; body: string; data?: Record<string, unknown> }) {
    const doc = await Notification.create({
      userId: data.userId,
      type: data.type,
      title: data.title,
      body: data.body,
      data: data.data,
      channel: data.type.toLowerCase(),
      status: 'PENDING',
    });
    const notification = { ...(doc as any).toObject(), id: (doc as any)._id };

    await enqueue(QueueName.NOTIFICATION, {
      notificationId: notification.id,
      userId: data.userId,
      type: data.type,
      title: data.title,
      body: data.body,
    });

    // Push notifications are delivered by FCM/APNs, but web panels keep a
    // socket open. Announce the notification so the rider panel can show a
    // toast and play its sound immediately instead of waiting for the next
    // unread-count poll.
    eventBus.publish({
      eventName: 'notification.created',
      aggregateId: String(notification.id),
      aggregateType: 'notification',
      payload: {
        userId: data.userId,
        title: data.title,
        body: data.body,
        type: data.type,
        data: data.data,
      },
      occurredAt: new Date(),
    });

    return notification;
  }

  async sendBulk(data: {
    userIds: string[];
    type: string;
    title: string;
    body: string;
    data?: Record<string, unknown>;
  }) {
    const notifications = await Promise.all(
      data.userIds.map(async (userId) => {
        const doc = await Notification.create({
          userId,
          type: data.type,
          title: data.title,
          body: data.body,
          data: data.data,
          channel: data.type.toLowerCase(),
          status: 'PENDING',
        });
        return { ...(doc as any).toObject(), id: (doc as any)._id };
      }),
    );

    for (const n of notifications) {
      await enqueue(QueueName.NOTIFICATION, {
        notificationId: n.id,
        userId: n.userId,
        type: data.type,
        title: data.title,
        body: data.body,
      });
    }

    return notifications;
  }

  async list(userId: string, query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { userId };

    if (query.type) filter.type = query.type;
    if (query.status) filter.status = query.status;

    const [data, total] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Notification.countDocuments(filter),
    ]);

    return {
      data: data.map((d: any) => ({ ...d, id: d._id })),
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

  async markRead(id: string, userId: string) {
    await Notification.findOneAndUpdate({ _id: id, userId }, { $set: { status: 'READ', readAt: new Date() } });
  }

  async markAllRead(userId: string) {
    await Notification.updateMany(
      { userId, status: { $ne: 'READ' } },
      { $set: { status: 'READ', readAt: new Date() } },
    );
  }

  async getUnreadCount(userId: string) {
    return Notification.countDocuments({ userId, status: { $ne: 'READ' } });
  }

  async getTemplates() {
    const data = await NotificationTemplate.find({ isActive: true }).lean();
    return data.map((d: any) => ({ ...d, id: d._id }));
  }

  async listTemplates() {
    const data = await NotificationTemplate.find().sort({ createdAt: -1 }).lean();
    return data.map((d: any) => ({ ...d, id: d._id }));
  }

  async createTemplate(data: {
    code: string;
    name: string;
    type: string;
    subject?: string;
    template: string;
    variables?: string[];
    isActive?: boolean;
  }) {
    const existing = await NotificationTemplate.findOne({ code: data.code }).lean();
    if (existing) throw new BadRequestError(`Template with code "${data.code}" already exists`);

    const doc = await NotificationTemplate.create({
      code: data.code,
      name: data.name,
      type: data.type,
      subject: data.subject,
      template: data.template,
      variables: data.variables || [],
      isActive: data.isActive ?? true,
    });
    return { ...(doc as any).toObject(), id: (doc as any)._id };
  }

  async updateTemplate(id: string, data: Partial<{
    code: string;
    name: string;
    type: string;
    subject?: string;
    template: string;
    variables?: string[];
    isActive?: boolean;
  }>) {
    const existing = await NotificationTemplate.findById(id).lean();
    if (!existing) throw new NotFoundError('Template not found');

    if (data.code && data.code !== existing.code) {
      const dup = await NotificationTemplate.findOne({ code: data.code, _id: { $ne: id } }).lean();
      if (dup) throw new BadRequestError(`Template with code "${data.code}" already exists`);
    }

    const updated = await NotificationTemplate.findByIdAndUpdate(id, { $set: data }, { returnDocument: 'after' }).lean();
    return { ...updated, id: (updated as any)._id };
  }

  async deleteTemplate(id: string) {
    const existing = await NotificationTemplate.findById(id).lean();
    if (!existing) throw new NotFoundError('Template not found');
    await NotificationTemplate.findByIdAndDelete(id);
  }

  // ============================================
  // ACTUAL PROVIDER METHODS
  // ============================================

  /**
   * Send notification via actual provider (Nodemailer, Twilio, etc.).
   * Falls back to console if credentials not configured.
   */
  async sendViaProvider(data: {
    channel: 'sms' | 'email' | 'whatsapp' | 'push';
    to: string;
    type: string;
    variables?: Record<string, string>;
  }): Promise<{ success: boolean; provider: string; messageId?: string; error?: string }> {
    const { channel, to, type, variables = {} } = data;

    try {
      switch (channel) {
        case 'email': {
          const { NodemailerEmailProvider } = await import('../providers/notification-providers.js');
          const provider = new NodemailerEmailProvider();
          const result = await provider.sendNotification(to, type, variables);
          return { success: result.success, provider: result.provider, messageId: result.messageId, error: result.error };
        }
        case 'sms': {
          const { TwilioSmsProvider } = await import('../providers/notification-providers.js');
          const provider = new TwilioSmsProvider();
          const result = await provider.sendNotification(to, type, variables);
          return { success: result.success, provider: result.provider, messageId: result.messageId, error: result.error };
        }
        case 'whatsapp': {
          const { MetaWhatsAppProvider } = await import('../providers/notification-providers.js');
          const provider = new MetaWhatsAppProvider();
          const result = await provider.send(to, type, variables);
          return { success: result.success, provider: result.provider, messageId: result.messageId, error: result.error };
        }
        case 'push': {
          const { FcmPushProvider } = await import('../providers/notification-providers.js');
          const provider = new FcmPushProvider();
          const result = await provider.send(data.to, type, variables.body || '', {});
          return { success: result.success, provider: result.provider, messageId: result.messageId, error: result.error };
        }
        default:
          return { success: false, provider: 'unknown', error: `Unknown channel: ${channel}` };
      }
    } catch (error: any) {
      return { success: false, provider: channel, error: error.message };
    }
  }
}
