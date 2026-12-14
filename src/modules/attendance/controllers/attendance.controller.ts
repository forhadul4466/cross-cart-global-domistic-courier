import { FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { attendanceService } from '../services/attendance.service.js';
import { sendCreated, sendPaginated, sendSuccess } from '@core/utils/response.js';
import { zodValidationError } from '@core/utils/validation.js';
import { AuthUser } from '@core/types/index.js';

const attendanceBody = z.object({
  date: z.string().optional(),
  location: z.string().max(255).optional(),
  notes: z.string().max(1000).optional(),
});

/** Validate a request body against a zod schema or fail with a 400/422. */
function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body ?? {});
  if (!result.success) throw zodValidationError(result.error);
  return result.data;
}

export class AttendanceController {
  async getMine(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await attendanceService.getMine(
      request.user! as AuthUser,
      request.query as any,
    );
    sendPaginated(reply, result.data, result.meta);
  }

  async getMySummary(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const summary = await attendanceService.getMySummary(
      request.user! as AuthUser,
      request.query as any,
    );
    sendSuccess(reply, summary);
  }

  async checkIn(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const body = parseBody(attendanceBody, request.body);
    const record = await attendanceService.checkIn(request.user! as AuthUser, body);
    sendCreated(reply, record, 'Checked in');
  }

  async checkOut(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const body = parseBody(attendanceBody, request.body);
    const record = await attendanceService.checkOut(request.user! as AuthUser, body);
    sendSuccess(reply, record, 'Checked out');
  }

  async getOverview(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await attendanceService.getOverview(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  async getUserAttendance(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { userId } = request.params as { userId: string };
    const result = await attendanceService.getUserAttendance(userId, request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  async getUserSummary(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { userId } = request.params as { userId: string };
    const summary = await attendanceService.getUserSummary(userId, request.query as any);
    sendSuccess(reply, summary);
  }
}
