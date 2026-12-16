import Redis, { type RedisOptions } from 'ioredis';
import { createAdapter } from '@socket.io/redis-adapter';
import type { Server } from 'socket.io';
import { config } from '@config/index.js';
import { logger } from '../logger/logger.js';

let pubClient: Redis | null = null;
let subClient: Redis | null = null;

export function shouldUseSocketRedisAdapter(): boolean {
  const raw = String(process.env.SOCKET_REDIS_ADAPTER ?? '').trim().toLowerCase();
  return ['1', 'true', 'yes', 'on', 'required'].includes(raw);
}

function clientOptions(): RedisOptions {
  return {
    lazyConnect: true,
    maxRetriesPerRequest: 2,
    enableOfflineQueue: false,
    enableReadyCheck: true,
    retryStrategy: (times) => Math.min(times * 250, 5000),
  };
}

function createClient(): Redis {
  const url = config.redis.url;
  const isUrl = url.startsWith('redis://') || url.startsWith('rediss://');
  const client = isUrl
    ? new Redis(url, clientOptions())
    : new Redis({
        ...clientOptions(),
        host: config.redis.host,
        port: config.redis.port,
        password: config.redis.password,
      });
  client.on('error', (error) => {
    logger.warn({ err: error.message }, 'Socket.IO Redis adapter client error');
  });
  return client;
}

/**
 * Optional Socket.IO Redis adapter for horizontally scaled API replicas.
 * Enabled with SOCKET_REDIS_ADAPTER=true. In single-replica or Redis-less
 * deployments the in-memory adapter remains in use and startup is unaffected.
 */
export async function attachSocketRedisAdapter(io: Server): Promise<boolean> {
  if (!shouldUseSocketRedisAdapter()) return false;
  try {
    await detachSocketRedisAdapter();
    pubClient = createClient();
    subClient = createClient();
    await Promise.all([pubClient.connect(), subClient.connect()]);
    io.adapter(createAdapter(pubClient, subClient));
    logger.info('Socket.IO Redis adapter enabled');
    return true;
  } catch (error: any) {
    logger.warn({ err: error?.message }, 'Socket.IO Redis adapter unavailable; using in-memory adapter');
    await detachSocketRedisAdapter();
    return false;
  }
}

export async function detachSocketRedisAdapter(): Promise<void> {
  const pub = pubClient;
  const sub = subClient;
  pubClient = null;
  subClient = null;
  await Promise.all([
    pub ? pub.quit().catch(() => pub.disconnect()) : Promise.resolve(),
    sub ? sub.quit().catch(() => sub.disconnect()) : Promise.resolve(),
  ]);
}
