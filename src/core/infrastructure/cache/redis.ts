import Redis, { type RedisOptions } from 'ioredis';
import { config } from '@config/index.js';
import pino from 'pino';

const logger = pino({ name: 'redis' });

let client: Redis | null = null;

export interface RedisClient {
  status: string;
  connect(): Promise<void>;
  quit(): Promise<void>;
  ping(): Promise<string>;
  get(key: string): Promise<string | null>;
  setex(key: string, seconds: number, value: string): Promise<void>;
  del(...keys: string[]): Promise<number>;
  keys(pattern: string): Promise<string[]>;
  incr(key: string): Promise<number>;
  pexpire(key: string, milliseconds: number): Promise<number>;
  pttl(key: string): Promise<number>;
}

function createClient(): Redis {
  const baseOptions: RedisOptions = {
    retryStrategy: (times: number) => Math.min(times * 50, 2000),
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    enableOfflineQueue: false,
    keepAlive: 60000,
    lazyConnect: true,
  };

  const url = config.redis.url;
  const isUrl = url.startsWith('redis://') || url.startsWith('rediss://');

  const redis = isUrl
    ? new Redis(url, baseOptions)
    : new Redis({
        ...baseOptions,
        host: config.redis.host,
        port: config.redis.port,
        password: config.redis.password,
      });

  redis.on('connect', () => {
    logger.info('Redis connected');
  });

  redis.on('ready', () => {
    logger.info('Redis ready');
  });

  redis.on('reconnecting', () => {
    logger.warn('Redis reconnecting');
  });

  redis.on('error', (error) => {
    logger.error({ error: error.message }, 'Redis error');
  });

  redis.on('close', () => {
    logger.warn('Redis connection closed');
  });

  return redis;
}

function getClient(): Redis {
  if (!client) {
    client = createClient();
  }
  return client;
}

async function safe<T>(fallback: T, run: (redis: Redis) => Promise<T>): Promise<T> {
  const redis = getClient();
  if (redis.status !== 'ready') {
    return fallback;
  }
  try {
    return await run(redis);
  } catch (error: any) {
    logger.warn({ error: error.message }, 'Redis command failed, using fallback');
    return fallback;
  }
}

const redisClient: RedisClient = {
  get status() {
    return getClient().status;
  },

  connect: () => getClient().connect(),

  quit: async () => {
    const current = client;
    client = null;
    if (current) {
      await current.quit().catch(() => current.disconnect());
    }
  },

  ping: () => {
    const redis = getClient();
    if (redis.status !== 'ready') {
      return Promise.reject(new Error('Redis not connected'));
    }
    return redis.ping();
  },

  get: (key) => safe<string | null>(null, (redis) => redis.get(key)),

  setex: (key, seconds, value) =>
    safe<void>(undefined, async (redis) => {
      await redis.setex(key, seconds, value);
    }),

  del: (...keys) => safe<number>(0, (redis) => redis.del(...keys)),

  keys: (pattern) => safe<string[]>([], (redis) => redis.keys(pattern)),

  // Fail-open by design: when Redis is unavailable `incr` resolves to 1 so
  // the caller treats the request as the first in a fresh window and allows
  // it. Acceptable here because the only prospective consumer is dead code;
  // a real rate limiter must fail CLOSED instead. Fastify's @fastify/rate-limit
  // (used by the app) enforces the actual limits.
  incr: (key) => safe<number>(1, (redis) => redis.incr(key)),

  pexpire: (key, milliseconds) => safe<number>(1, (redis) => redis.pexpire(key, milliseconds)),

  pttl: (key) => safe<number>(60000, (redis) => redis.pttl(key)),
};

export function getRedis(): RedisClient {
  return redisClient;
}

export async function connectRedis(): Promise<void> {
  try {
    await Promise.race([
      getRedis().connect(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('redis connect timeout')), 4000)),
    ]);
    logger.info('Redis connected successfully');
  } catch (error: any) {
    logger.warn({ error: error.message }, 'Redis not available, continuing with in-memory cache and inline jobs');
    // Stop background reconnect attempts so a missing Redis never spams logs.
    await getRedis().quit().catch(() => undefined);
  }
}

/**
 * Attempt to (re)connect Redis after an outage or an optional-Redis startup.
 * Returns true when the connection became ready. Safe to call repeatedly; the
 * scheduler applies exponential backoff so an absent Redis cannot spam logs.
 */
export async function reconnectRedis(timeoutMs = 4000): Promise<boolean> {
  if (getRedis().status === 'ready') return true;

  // A previous failed attempt leaves a disconnected client behind. Drop it so
  // ioredis starts from a clean state (and does not accumulate error listeners).
  await getRedis().quit().catch(() => undefined);

  try {
    await Promise.race([
      getRedis().connect(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('redis reconnect timeout')), timeoutMs)),
    ]);
    const ready = getRedis().status === 'ready';
    if (ready) logger.info('Redis reconnected');
    else {
      await getRedis().quit().catch(() => undefined);
    }
    return ready;
  } catch (error: any) {
    logger.warn({ error: error.message }, 'Redis reconnect failed; running in fallback mode');
    await getRedis().quit().catch(() => undefined);
    return false;
  }
}

export async function disconnectRedis(): Promise<void> {
  await getRedis().quit();
  logger.info('Redis disconnected');
}

export async function setCache(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  await getRedis().setex(key, ttlSeconds, JSON.stringify(value));
}

export async function getCache<T>(key: string): Promise<T | null> {
  const data = await getRedis().get(key);
  if (!data) return null;
  return JSON.parse(data) as T;
}

export async function deleteCache(key: string): Promise<void> {
  await getRedis().del(key);
}

export async function invalidateCachePattern(pattern: string): Promise<void> {
  const keys = await getRedis().keys(pattern);
  if (keys.length > 0) {
    await getRedis().del(...keys);
  }
}
