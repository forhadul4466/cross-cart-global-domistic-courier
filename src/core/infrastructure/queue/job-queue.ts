import { Queue, Worker, Job } from 'bullmq';
import { config } from '@config/index.js';
import { getRedis } from '@infra/cache/redis.js';
import pino from 'pino';

const logger = pino({ name: 'job-queue' });

function redisConnection(): Record<string, any> {
  const base = {
    maxRetriesPerRequest: null,
    retryStrategy: (times: number) => Math.min(times * 50, 2000),
  };

  const url = config.redis.url;
  if (url.startsWith('redis://') || url.startsWith('rediss://')) {
    const parsed = new URL(url);
    return {
      ...base,
      host: parsed.hostname || 'localhost',
      port: parsed.port ? parseInt(parsed.port, 10) : 6379,
      username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
      password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
      db: parsed.pathname && parsed.pathname.length > 1 ? parseInt(parsed.pathname.slice(1), 10) : 0,
      // Upstash (and any managed Redis) requires TLS; the `rediss://` scheme is
      // lost when the URL is decomposed into host/port, so re-apply it here.
      ...(parsed.protocol === 'rediss:' ? { tls: {} } : {}),
    };
  }

  return {
    ...base,
    host: config.redis.host,
    port: config.redis.port,
    password: config.redis.password,
  };
}

export enum QueueName {
  NOTIFICATION = 'notification',
  PARCEL_PROCESSING = 'parcel-processing',
  TRACKING_UPDATE = 'tracking-update',
  SETTLEMENT = 'settlement',
  REPORT_GENERATION = 'report-generation',
  AUDIT_LOG = 'audit-log',
  EMAIL = 'email',
  SMS = 'sms',
  WHATSAPP = 'whatsapp',
  BULK_IMPORT = 'bulk-import',
  LABEL_GENERATION = 'label-generation',
  WEBHOOK_DELIVERY = 'webhook-delivery',
}

const QUEUE_ADD_TIMEOUT_MS = 3000;

const queues = new Map<QueueName, Queue>();
const inlineProcessors = new Map<QueueName, (data: any) => Promise<void>>();

/**
 * Register a processor that runs IN-PROCESS when Redis is unavailable.
 * This keeps the platform fully functional without Redis (spec: Redis/BullMQ
 * must never be a hard requirement).
 */
export function setInlineProcessor(name: QueueName, processor: (data: any) => Promise<void>): void {
  inlineProcessors.set(name, processor);
}

export function isQueueInfrastructureReady(): boolean {
  return getRedis().status === 'ready';
}

function getQueue(name: QueueName): Queue | null {
  if (!isQueueInfrastructureReady()) return null;
  const existing = queues.get(name);
  if (existing) return existing;
  try {
    const queue = new Queue(name, {
      connection: redisConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: { age: 3600 * 24, count: 1000 },
        removeOnFail: { age: 3600 * 24 * 7 },
      },
    });
    // Prevent unhandled 'error' events from crashing the process.
    queue.on('error', (error: Error) => {
      logger.warn({ queue: name, error: error.message }, 'Queue error (will fall back to inline processing)');
      queues.delete(name);
    });
    queues.set(name, queue);
    logger.info({ queue: name }, 'Queue created');
    return queue;
  } catch (error: any) {
    logger.warn({ queue: name, error: error.message }, 'Queue creation failed, using inline processing');
    return null;
  }
}

/** @deprecated Prefer enqueue(). Kept for backwards compatibility. */
export function createQueue(name: QueueName): { add: (jobName: string, data: any, opts?: any) => Promise<void> } {
  return {
    add: async (jobName: string, data: any, opts?: any) => {
      await enqueue(name, data, opts);
    },
  };
}

async function runInline(name: QueueName, data: any): Promise<void> {
  const processor = inlineProcessors.get(name);
  if (!processor) {
    logger.warn({ queue: name }, 'No inline processor registered; job dropped');
    return;
  }
  await processor(data);
}

/**
 * Enqueue a job. Routes to BullMQ when Redis is ready, otherwise executes
 * the registered inline processor immediately. Never hangs: queue.add is
 * raced against a short timeout.
 */
export async function enqueue(name: QueueName, data: any, opts?: { delay?: number }): Promise<'queued' | 'inline'> {
  const queue = getQueue(name);
  if (!queue) {
    await runInline(name, data);
    return 'inline';
  }

  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      queue.add(name, data, opts),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('queue add timeout')), QUEUE_ADD_TIMEOUT_MS);
      }),
    ]);
    return 'queued';
  } catch (error: any) {
    logger.warn({ queue: name, error: error.message }, 'Enqueue failed, processing inline');
    queues.delete(name);
    await runInline(name, data);
    return 'inline';
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function createWorker(
  name: QueueName,
  processor: (job: Job) => Promise<void>,
  concurrency = 5,
): Worker | null {
  if (!isQueueInfrastructureReady()) {
    logger.info({ queue: name }, 'Redis not ready; worker not started (inline mode active)');
    return null;
  }
  try {
    const worker = new Worker(name, processor, {
      connection: redisConnection(),
      concurrency,
    });
    worker.on('failed', (job: Job | undefined, error: Error) => {
      logger.warn({ queue: name, jobId: job?.id, error: error.message }, 'Job failed');
    });
    worker.on('error', (error: Error) => {
      logger.warn({ queue: name, error: error.message }, 'Worker error');
    });
    return worker;
  } catch (error: any) {
    logger.warn({ queue: name, error: error.message }, 'Worker creation failed');
    return null;
  }
}

export async function closeQueues(): Promise<void> {
  for (const queue of queues.values()) {
    await queue.close().catch(() => undefined);
  }
  queues.clear();
}
