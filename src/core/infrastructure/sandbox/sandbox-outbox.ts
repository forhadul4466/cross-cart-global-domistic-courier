import { logger } from '@infra/logger/logger.js';
import { SandboxMessage, type SandboxChannel } from './sandbox-message.model.js';

export const SANDBOX_BODY_MAX_BYTES = 4096;
const TO_MAX_LENGTH = 320;
const SUBJECT_MAX_LENGTH = 300;
const META_VALUE_MAX_LENGTH = 500;
const SECRET_KEY_PATTERN = /token|secret|passw|api[-_]?key|auth|credential|private/i;

export interface SandboxMessageInput {
  channel: SandboxChannel;
  to: string;
  subject?: string;
  body: string;
  meta?: Record<string, unknown>;
}

export type SandboxCaptureResult = { ok: true; providerId: string } | { ok: false; error: string };

export function truncateToBytes(value: string, maxBytes = SANDBOX_BODY_MAX_BYTES): { text: string; truncated: boolean } {
  if (Buffer.byteLength(value, 'utf8') <= maxBytes) return { text: value, truncated: false };
  const text = Buffer.from(value, 'utf8').subarray(0, maxBytes).toString('utf8').replace(/\uFFFD+$/, '');
  return { text, truncated: true };
}

/** Keeps flat, non-secret values only. Keys that look like credentials are dropped. */
export function sanitizeSandboxMeta(
  meta: Record<string, unknown> = {},
): Record<string, string | number | boolean | null> {
  const safe: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(meta)) {
    if (SECRET_KEY_PATTERN.test(key)) continue;
    if (typeof value === 'string') safe[key] = value.slice(0, META_VALUE_MAX_LENGTH);
    else if (typeof value === 'number' || typeof value === 'boolean' || value === null) safe[key] = value;
  }
  return safe;
}

/**
 * Writes exactly one sandbox_messages document and returns a `sandbox-` provider id.
 * Never throws: a failed write is reported through `ok: false`.
 */
export async function captureSandboxMessage(input: SandboxMessageInput): Promise<SandboxCaptureResult> {
  try {
    const body = truncateToBytes(input.body);
    const doc = await SandboxMessage.create({
      channel: input.channel,
      to: input.to.slice(0, TO_MAX_LENGTH),
      ...(input.subject !== undefined ? { subject: input.subject.slice(0, SUBJECT_MAX_LENGTH) } : {}),
      body: body.text,
      meta: { ...sanitizeSandboxMeta(input.meta), ...(body.truncated ? { bodyTruncated: true } : {}) },
    });
    logger.info({ channel: input.channel, messageId: String(doc._id) }, 'Message captured in sandbox outbox');
    return { ok: true, providerId: `sandbox-${String(doc._id)}` };
  } catch (error: any) {
    logger.error({ channel: input.channel, error: error?.message }, 'Sandbox outbox write failed');
    return { ok: false, error: error?.message || 'Sandbox outbox write failed' };
  }
}
