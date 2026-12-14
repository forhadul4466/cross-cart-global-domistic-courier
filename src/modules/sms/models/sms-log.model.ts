import mongoose, { Document, Schema } from 'mongoose';

/**
 * Lifecycle of a message handled by the SMS module.
 * - SENT: provider accepted the message.
 * - FAILED: provider rejected/errored or the recipient could not be resolved.
 * - SKIPPED: not attempted (e.g. user opted out of SMS notifications).
 * There is no QUEUED state: sends are synchronous by design (low volume,
 * transactional traffic). Bulk campaigns would need a queue first.
 */
export const SmsStatus = {
  SENT: 'SENT',
  FAILED: 'FAILED',
  SKIPPED: 'SKIPPED',
} as const;

export const SmsChannel = {
  SMS: 'SMS',
  PUSH: 'PUSH',
} as const;

export interface ISmsLog extends Document<any> {
  _id: string;
  /** Resolved platform user, when the phone number matched one. */
  userId?: string;
  /** E.164-ish recipient for SMS; empty for device-push log rows. */
  phone?: string;
  message: string;
  /** Template key (otp / booking_update / cod_settlement / ...) when used. */
  template?: string;
  channel: string;
  /** Concrete provider that handled the send: http-sms, twilio, console-fallback. */
  provider: string;
  status: string;
  /** Provider-side message id, when it returned one. */
  providerId?: string;
  error?: string;
  /** Human id of the actor that triggered the send, for audit trails. */
  triggeredBy?: string;
  sentAt: Date;
  meta?: any;
}

const SmsLogSchema = new Schema<ISmsLog>(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    userId: { type: String },
    phone: String,
    message: { type: String, required: true },
    template: String,
    channel: { type: String, enum: Object.values(SmsChannel), default: SmsChannel.SMS },
    provider: { type: String, required: true },
    status: { type: String, enum: Object.values(SmsStatus), required: true },
    providerId: String,
    error: String,
    triggeredBy: String,
    sentAt: { type: Date, default: Date.now },
    meta: Schema.Types.Mixed,
  },
  { timestamps: true, collection: 'sms_logs' },
);
SmsLogSchema.index({ phone: 1, sentAt: -1 });
SmsLogSchema.index({ status: 1, sentAt: -1 });
SmsLogSchema.index({ userId: 1, sentAt: -1 });
SmsLogSchema.index({ channel: 1, sentAt: -1 });
export const SmsLog = mongoose.model<ISmsLog>('SmsLog', SmsLogSchema);
