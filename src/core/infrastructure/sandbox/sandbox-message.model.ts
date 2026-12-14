import { randomUUID } from 'crypto';
import mongoose, { Document, Schema } from 'mongoose';
import { resolveSandboxRetentionDays } from './integration-mode.js';

export const SANDBOX_CHANNELS = ['sms', 'email', 'whatsapp', 'push'] as const;
export type SandboxChannel = (typeof SANDBOX_CHANNELS)[number];

export interface ISandboxMessage extends Document<any> {
  _id: string;
  channel: SandboxChannel;
  to: string;
  subject?: string;
  body: string;
  meta?: Record<string, unknown>;
  createdAt: Date;
}

const SANDBOX_TTL_INDEX_NAME = 'sandbox_messages_createdAt_ttl';
const SECONDS_PER_DAY = 86_400;

const SandboxMessageSchema = new Schema<ISandboxMessage>(
  {
    _id: { type: String, default: () => randomUUID() },
    channel: { type: String, enum: SANDBOX_CHANNELS, required: true },
    to: { type: String, default: '' },
    subject: String,
    body: { type: String, default: '' },
    meta: Schema.Types.Mixed,
    createdAt: { type: Date, default: () => new Date() },
  },
  { collection: 'sandbox_messages', versionKey: false },
);

// The TTL applies to this collection only. No other model may declare an
// expireAfterSeconds index, so business documents can never expire here.
SandboxMessageSchema.index(
  { createdAt: 1 },
  { name: SANDBOX_TTL_INDEX_NAME, expireAfterSeconds: resolveSandboxRetentionDays() * SECONDS_PER_DAY },
);
SandboxMessageSchema.index({ channel: 1, createdAt: -1 });

export const SandboxMessage = mongoose.model<ISandboxMessage>('SandboxMessage', SandboxMessageSchema);

/**
 * MongoDB keeps the old expiry when an index with the same name already exists,
 * so a changed SANDBOX_OUTBOX_RETENTION_DAYS is applied in place with collMod.
 */
export async function syncSandboxOutboxTtl(): Promise<void> {
  const expireAfterSeconds = resolveSandboxRetentionDays() * SECONDS_PER_DAY;
  const indexes: Array<{ name?: string; expireAfterSeconds?: number }> = await SandboxMessage.collection
    .indexes()
    .catch(() => []);
  const current = indexes.find((index) => index.name === SANDBOX_TTL_INDEX_NAME);
  if (!current || current.expireAfterSeconds === expireAfterSeconds) return;
  const db = SandboxMessage.db.db;
  if (!db) return;
  await db.command({
    collMod: 'sandbox_messages',
    index: { keyPattern: { createdAt: 1 }, expireAfterSeconds },
  });
}
