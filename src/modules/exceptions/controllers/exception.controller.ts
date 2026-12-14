import { FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { exceptionService } from '../services/exception.service.js';
import { sendSuccess, sendPaginated } from '@core/utils/response.js';
import { zodValidationError } from '@core/utils/validation.js';
import { BadRequestError } from '@core/errors/index.js';
import { AuthUser } from '@core/types/index.js';

const assignBody = z.object({ userId: z.string().min(1) });
const resolveBody = z.object({ resolutionNote: z.string().min(1) });
const dismissBody = z.object({ reason: z.string().min(1) });

/** Validate a request body against a zod schema or fail with a 400/422. */
function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) throw zodValidationError(result.error);
  return result.data;
}

export class ExceptionController {
  async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await exceptionService.list(request.query as any, request.user);
    sendPaginated(reply, result.data, result.meta);
  }

  async getStats(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { hubId } = request.query as { hubId?: string };
    const stats = await exceptionService.stats(hubId);
    sendSuccess(reply, stats);
  }

  async getById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const exception = await exceptionService.getById(id);
    sendSuccess(reply, exception);
  }

  async assign(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const { userId } = parseBody(assignBody, request.body);
    const exception = await exceptionService.assign(id, userId, request.user! as AuthUser);
    sendSuccess(reply, exception, 'Exception assigned');
  }

  async resolve(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const { resolutionNote } = parseBody(resolveBody, request.body);
    if (!resolutionNote || !resolutionNote.trim()) {
      throw new BadRequestError('resolutionNote is required');
    }
    const exception = await exceptionService.resolve(id, resolutionNote.trim(), request.user! as AuthUser);
    sendSuccess(reply, exception, 'Exception resolved');
  }

  async dismiss(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const { reason } = parseBody(dismissBody, request.body);
    if (!reason || !reason.trim()) {
      throw new BadRequestError('reason is required');
    }
    const exception = await exceptionService.dismiss(id, reason.trim(), request.user! as AuthUser);
    sendSuccess(reply, exception, 'Exception dismissed');
  }
}
