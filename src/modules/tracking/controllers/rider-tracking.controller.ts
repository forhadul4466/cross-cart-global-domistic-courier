import { FastifyReply, FastifyRequest } from 'fastify';
import { ZodType } from 'zod';
import { AuthUser } from '@core/types/index.js';
import { BadRequestError, ValidationError } from '@core/errors/index.js';
import { sendCreated, sendPaginated, sendSuccess } from '@core/utils/response.js';
import { riderTrackingService } from '../services/rider-tracking.service.js';
import {
  activeRidersQuerySchema,
  latestTrackingQuerySchema,
  locationPayloadSchema,
  sessionsQuerySchema,
  startTrackingSchema,
  stopTrackingSchema,
  trackingActionSchema,
  trackingHistoryQuerySchema,
  type ActiveRidersQuery,
  type LocationPayload,
  type SessionsQuery,
  type StartTrackingInput,
  type StopTrackingInput,
  type TrackingHistoryQuery,
} from '../validators/tracking.validator.js';

function parseInput<T>(schema: ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value ?? {});
  if (!parsed.success) {
    const errors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join('.') || 'request';
      if (!errors[key]) errors[key] = [];
      errors[key].push(issue.message);
    }
    throw new ValidationError(errors);
  }
  return parsed.data;
}

export class RiderTrackingController {
  async start(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const input = parseInput<StartTrackingInput>(startTrackingSchema, request.body);
    const actor = request.user as AuthUser;
    const result = await riderTrackingService.startSession(actor.id, input);
    if (result.created) sendCreated(reply, result, 'Tracking shift started');
    else sendSuccess(reply, result, 'Tracking shift already active');
  }

  async stop(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const input = parseInput<StopTrackingInput>(stopTrackingSchema, request.body);
    const actor = request.user as AuthUser;
    const result = await riderTrackingService.stopSession(actor.id, input);
    sendSuccess(reply, result, result.stopped ? 'Tracking shift stopped' : 'No active tracking shift');
  }

  async breakShift(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const input = parseInput<{ reason?: string }>(trackingActionSchema, request.body);
    const actor = request.user as AuthUser;
    const result = await riderTrackingService.breakSession(actor.id, input.reason);
    sendSuccess(reply, result, 'Tracking paused for break');
  }

  async resumeShift(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    parseInput<{ reason?: string }>(trackingActionSchema, request.body);
    const actor = request.user as AuthUser;
    const result = await riderTrackingService.resumeSession(actor.id);
    sendSuccess(reply, result, 'Tracking resumed');
  }

  async location(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const input = parseInput<LocationPayload>(locationPayloadSchema, request.body);
    const actor = request.user as AuthUser;
    const result = await riderTrackingService.recordLocation(actor.id, input, 'HTTP', {
      requireActiveSession: true,
    });
    sendSuccess(reply, result, result.duplicate ? 'Location already recorded' : 'Location recorded');
  }

  async latest(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const query = parseInput<{ riderId?: string; shiftId?: string }>(
      latestTrackingQuerySchema,
      request.query,
    );
    const actor = request.user as AuthUser;
    const result = await riderTrackingService.getLatest(actor, query);
    sendSuccess(reply, result);
  }

  async history(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const query = parseInput<TrackingHistoryQuery>(trackingHistoryQuerySchema, request.query);
    const actor = request.user as AuthUser;
    const result = await riderTrackingService.getHistory(actor, query);
    const meta = result.meta;
    sendPaginated(reply, result.data, {
      total: meta.total,
      page: meta.page,
      limit: meta.limit,
      totalPages: meta.totalPages,
      hasNext: meta.hasNext,
      hasPrev: meta.hasPrev,
    });
  }

  async sessions(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const query = parseInput<SessionsQuery>(sessionsQuerySchema, request.query);
    const actor = request.user as AuthUser;
    const result = await riderTrackingService.listSessions(actor, query);
    const meta = result.meta;
    sendPaginated(reply, result.data, {
      total: meta.total,
      page: meta.page,
      limit: meta.limit,
      totalPages: meta.totalPages,
      hasNext: meta.hasNext,
      hasPrev: meta.hasPrev,
    });
  }

  async activeRiders(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const query = parseInput<ActiveRidersQuery>(activeRidersQuerySchema, request.query);
    const actor = request.user as AuthUser;
    const result = await riderTrackingService.getActiveRiders(actor, query);
    const meta = result.meta;
    sendPaginated(
      reply,
      result.data,
      {
        total: meta.total,
        page: meta.page,
        limit: meta.limit,
        totalPages: meta.totalPages,
        hasNext: meta.hasNext,
        hasPrev: meta.hasPrev,
      },
      'Active riders',
      {
        summary: result.summary,
        filters: result.filters,
        staleAfterSeconds: result.staleAfterSeconds,
      },
    );
  }

  async adminHistory(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const params = request.params as { riderId?: string };
    if (!params.riderId) throw new BadRequestError('riderId is required');
    const query = parseInput<TrackingHistoryQuery>(trackingHistoryQuerySchema, {
      ...(request.query as any),
      riderId: params.riderId,
    });
    const actor = request.user as AuthUser;
    const result = await riderTrackingService.getHistory(actor, query);
    const meta = result.meta;
    sendPaginated(reply, result.data, {
      total: meta.total,
      page: meta.page,
      limit: meta.limit,
      totalPages: meta.totalPages,
      hasNext: meta.hasNext,
      hasPrev: meta.hasPrev,
    });
  }

  async adminSessions(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const params = request.params as { riderId?: string };
    const query = parseInput<SessionsQuery>(sessionsQuerySchema, {
      ...(request.query as any),
      ...(params.riderId ? { riderId: params.riderId } : {}),
    });
    const actor = request.user as AuthUser;
    const result = await riderTrackingService.listSessions(actor, query);
    const meta = result.meta;
    sendPaginated(reply, result.data, {
      total: meta.total,
      page: meta.page,
      limit: meta.limit,
      totalPages: meta.totalPages,
      hasNext: meta.hasNext,
      hasPrev: meta.hasPrev,
    });
  }

  async sessionRoute(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const actor = request.user as AuthUser;
    const result = await riderTrackingService.getSessionRoute(actor, id);
    sendSuccess(reply, result);
  }
}

export const riderTrackingController = new RiderTrackingController();
