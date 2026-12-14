/**
 * Immediate access revocation for closed accounts.
 *
 * Access tokens are stateless and live for 15 minutes, so deleting an account
 * would otherwise leave the current token usable until it expires. Closed user
 * ids are kept in memory and, when Redis is available, in a shared key with a
 * one-hour TTL (longer than any access token). The authentication middleware
 * rejects them on every instance that shares the Redis deployment; without
 * Redis the in-memory set still protects the process that handled the closure.
 */
import { getRedis } from '@infra/cache/redis.js';

const revokedUntil = new Map<string, number>();
const DEFAULT_RETENTION_MS = 60 * 60 * 1000;
const KEY_PREFIX = 'auth:revoked:user:';

function key(userId: string): string {
  return `${KEY_PREFIX}${userId}`;
}

export async function revokeUserAccess(userId: string, ttlMs = DEFAULT_RETENTION_MS): Promise<void> {
  if (!userId) return;
  const expiresAt = Date.now() + ttlMs;
  revokedUntil.set(userId, expiresAt);

  const redis = getRedis();
  if (redis.status === 'ready') {
    try {
      await redis.setex(key(userId), Math.ceil(ttlMs / 1000), String(expiresAt));
    } catch {
      // Redis is optional; the in-memory set is the fallback.
    }
  }
}

export async function isUserAccessRevoked(userId: string): Promise<boolean> {
  if (!userId) return false;

  const local = revokedUntil.get(userId);
  if (local) {
    if (local > Date.now()) return true;
    revokedUntil.delete(userId);
  }

  const redis = getRedis();
  if (redis.status !== 'ready') return false;

  try {
    const stored = await redis.get(key(userId));
    if (!stored) return false;
    const expiresAt = Number(stored);
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return false;
    revokedUntil.set(userId, expiresAt);
    return true;
  } catch {
    return false;
  }
}
