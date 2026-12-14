import { FastifyRequest, FastifyReply } from 'fastify';

/**
 * Expose the request correlation id to the client.
 *
 * Fastify already assigns a unique `request.id` per request (used by the
 * structured access logger in `request-logger.ts`). Here we simply mirror it
 * onto the `X-Request-Id` response header so clients and load balancers can
 * correlate a failing response with the server-side log line.
 */
export async function requestContext(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  reply.header('X-Request-Id', request.id);
}
