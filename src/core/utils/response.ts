import { FastifyReply } from 'fastify';
import { ApiResponse } from '@core/types/index.js';

export function sendSuccess<T>(
  reply: FastifyReply,
  data: T,
  message = 'Success',
  statusCode = 200,
): void {
  const response: ApiResponse<T> = {
    success: true,
    message,
    data,
    timestamp: new Date().toISOString(),
    requestId: reply.getHeader('X-Request-Id') as string,
  };
  reply.status(statusCode).send(response);
}

export function sendCreated<T>(reply: FastifyReply, data: T, message = 'Created successfully'): void {
  sendSuccess(reply, data, message, 201);
}

export function sendNoContent(reply: FastifyReply): void {
  reply.status(204).send();
}

export function sendPaginated<T>(
  reply: FastifyReply,
  data: T[],
  meta: { total: number; page: number; limit: number; totalPages: number; hasNext: boolean; hasPrev: boolean },
  message = 'Success',
  extra?: Record<string, unknown>,
): void {
  const response = {
    success: true,
    message,
    data,
    meta,
    ...(extra || {}),
    timestamp: new Date().toISOString(),
    requestId: reply.getHeader('X-Request-Id') as string,
  };
  reply.status(200).send(response);
}
