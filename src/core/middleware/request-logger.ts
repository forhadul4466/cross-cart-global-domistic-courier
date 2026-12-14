import { FastifyRequest, FastifyReply } from 'fastify';
import { logger } from '@infra/logger/logger.js';

/**
 * pino-style request logging for Fastify (the Fastify equivalent of pino-http).
 *
 * Fastify does not use the Express `pino-http` package; instead it exposes
 * `onRequest` / `onResponse` hooks that we bind to the shared pino logger.
 * This middleware:
 *   - captures a start timestamp on every request,
 *   - logs a structured line when the response completes,
 *   - records an `X-Response-Time` header (milliseconds),
 *   - escalates to `warn` for slow requests and `error` for 5xx responses.
 *
 * Health-check endpoints (`/health`, `/ready`, `/live`) are logged at `debug`
 * to keep production logs readable.
 */

const SLOW_REQUEST_MS = 1000;
const HEALTHY_PATHS = new Set(['/health', '/ready', '/live', '/api/v1/health']);

declare module 'fastify' {
  interface FastifyRequest {
    startTime?: bigint;
  }
}

/** onRequest hook — stamp the monotonic start time. */
export async function requestStart(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  request.startTime = process.hrtime.bigint();
}

/** Compute elapsed milliseconds since `requestStart`. */
export function elapsedMs(request: FastifyRequest): number {
  if (!request.startTime) return 0;
  return Number(process.hrtime.bigint() - request.startTime) / 1e6;
}

/**
 * onResponse hook — emit the structured access log.
 * Registered via `app.addHook('onResponse', responseLogger)`.
 */
export async function responseLogger(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const durationMs = Number(elapsedMs(request).toFixed(2));
  const statusCode = reply.statusCode;
  const url = request.url;

  const payload = {
    requestId: request.id,
    method: request.method,
    url,
    statusCode,
    durationMs,
    ip: request.ip,
    userAgent: request.headers['user-agent'],
    userId: (request as any).user?.id,
    contentLength: reply.getHeader('content-length'),
  };

  // Health checks: debug-level noise reduction.
  if (HEALTHY_PATHS.has(url.split('?')[0])) {
    logger.debug(payload, 'request completed');
    return;
  }

  if (statusCode >= 500) {
    logger.error(payload, 'request failed');
    return;
  }

  if (durationMs >= SLOW_REQUEST_MS) {
    logger.warn({ ...payload, slow: true }, 'slow request');
    return;
  }

  logger.info(payload, 'request completed');
}

/**
 * onSend hook — attach the `X-Response-Time` header before the payload is sent.
 * Registered via `app.addHook('onSend', responseTimeHeader)`.
 */
export async function responseTimeHeader(request: FastifyRequest, reply: FastifyReply, payload: unknown) {
  const durationMs = Number(elapsedMs(request).toFixed(2));
  reply.header('X-Response-Time', `${durationMs}ms`);
  return payload;
}
