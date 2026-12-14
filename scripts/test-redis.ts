import 'dotenv/config';
import Redis from 'ioredis';
import { config } from '../src/config/index.js';

/**
 * Standalone Redis connection test.
 *
 * Uses the exact connection string the application builds (Upstash TLS/TCP
 * derived from UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN, otherwise
 * REDIS_URL). Runs PING, then a safe SET/GET/DEL round-trip under a unique
 * throw-away key, and never prints credentials.
 */
function redact(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.password) parsed.password = '***';
    return parsed.toString();
  } catch {
    return '<invalid url>';
  }
}

async function main(): Promise<void> {
  const url = config.redis.url;
  const target = redact(url);
  console.log(`Redis target: ${target}`);

  const redis = new Redis(url, {
    lazyConnect: true,
    connectTimeout: 10_000,
    maxRetriesPerRequest: 2,
    retryStrategy: () => null,
  });

  try {
    await redis.connect();

    const ping = await redis.ping();
    console.log(`PING -> ${ping}`);
    if (ping !== 'PONG') throw new Error(`Unexpected PING reply: ${ping}`);

    const key = `crosscart:redis-test:${Date.now()}`;
    const value = `ok-${Math.random().toString(36).slice(2)}`;

    await redis.set(key, value, 'EX', 60);
    const read = await redis.get(key);
    console.log(`SET/GET -> ${read === value ? 'match' : `mismatch (${read})`}`);
    if (read !== value) throw new Error('SET/GET verification failed');

    const deleted = await redis.del(key);
    console.log(`DEL -> ${deleted}`);
    if (deleted !== 1) throw new Error('DEL verification failed');

    console.log('Redis connection test: PASSED');
  } finally {
    redis.disconnect();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Redis connection test: FAILED - ${message}`);
  process.exit(1);
});
