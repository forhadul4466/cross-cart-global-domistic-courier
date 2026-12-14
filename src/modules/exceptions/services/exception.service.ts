import { OperationException } from '@dbmodels/models/index.js';
import { AuthUser, UserRole } from '@core/types/index.js';
import { eventBus } from '@core/infrastructure/event-bus/event-bus.js';
import { auditService } from '@core/audit/audit.service.js';
import { BadRequestError, NotFoundError } from '@core/errors/index.js';
import { parsePagination } from '@core/utils/helpers.js';

export type ExceptionSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface RecordExceptionInput {
  type: string;
  severity?: ExceptionSeverity;
  description: string;
  parcelId?: string;
  pickupId?: string;
  manifestId?: string;
  hubId?: string;
  riderId?: string;
  merchantId?: string;
  details?: Record<string, unknown>;
  detectedBy?: string;
}

export interface ExceptionFilters {
  type?: string;
  status?: string;
  hubId?: string;
  severity?: string;
  page?: number;
  limit?: number;
}

/** Audit actions for exceptions (AuditAction enum has no dedicated members yet). */
export const EXCEPTION_AUDIT_ACTIONS = {
  ASSIGNED: 'EXCEPTION_ASSIGNED',
  RESOLVED: 'EXCEPTION_RESOLVED',
  DISMISSED: 'EXCEPTION_DISMISSED',
} as const;

/**
 * Dedup key for recordException: at most one OPEN exception per
 * (type, anchor) so repeated scans / repeated verifications bump the same
 * row instead of flooding the queue. Every anchor present in the input
 * (parcel, manifest, hub or rider) is part of the key: a bare
 * (type, OPEN) match would absorb another hub's or another rider's
 * exception of the same type.
 */
export function exceptionDedupeFilter(input: { type: string; parcelId?: string; manifestId?: string; hubId?: string; riderId?: string }): Record<string, any> {
  const filter: Record<string, any> = { type: input.type, status: 'OPEN' };
  if (input.manifestId) filter.manifestId = input.manifestId;
  if (input.parcelId) filter.parcelId = input.parcelId;
  if (input.hubId) filter.hubId = input.hubId;
  if (input.riderId) filter.riderId = input.riderId;
  return filter;
}

export class ExceptionService {
  /**
   * Record (or bump) an operational exception. When an OPEN exception with the
   * same type and same parcel/manifest anchor already exists, merge details
   * into it (counting occurrences, keeping the earliest createdAt) and return
   * the existing doc instead of creating a duplicate.
   */
  async recordException(input: RecordExceptionInput): Promise<any> {
    const existing = await OperationException.findOne(exceptionDedupeFilter(input)).lean();

    if (existing) {
      const priorDetails = (existing as any).details || {};
      const occurrences = Number(priorDetails.occurrences || 1) + 1;
      const details = {
        ...priorDetails,
        ...(input.details || {}),
        occurrences,
        lastSeenAt: new Date(),
      };
      return OperationException.findByIdAndUpdate(
        existing._id,
        { $set: { description: input.description, severity: input.severity || (existing as any).severity, details } },
        { new: true },
      ).lean();
    }

    const [doc] = await OperationException.create([{
      type: input.type,
      severity: input.severity,
      description: input.description,
      parcelId: input.parcelId,
      pickupId: input.pickupId,
      manifestId: input.manifestId,
      hubId: input.hubId,
      riderId: input.riderId,
      merchantId: input.merchantId,
      details: input.details,
      detectedBy: input.detectedBy,
    }] as any[]);
    const exception = (doc as any).toObject();

    eventBus.publish({
      eventName: 'exception.created',
      aggregateId: exception._id,
      aggregateType: 'operation_exception',
      payload: { exception },
      occurredAt: new Date(),
    });

    return exception;
  }

  /** Paginated exception list; hub-scoped staff only see their own hub. */
  async list(filters: ExceptionFilters, actor?: AuthUser) {
    const { page, limit, skip } = parsePagination(filters as Record<string, any>);
    const filter: Record<string, any> = {};
    if (filters.type) filter.type = filters.type;
    if (filters.status) filter.status = filters.status;
    if (filters.hubId) filter.hubId = filters.hubId;
    if (filters.severity) filter.severity = filters.severity;
    if (actor?.hubId && [UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role)) {
      filter.hubId = actor.hubId;
    }

    const [data, total] = await Promise.all([
      OperationException.find(filter)
        .sort({ createdAt: -1 }).skip(skip).limit(limit)
        .populate('parcelId', 'trackingNumber status')
        .populate('merchantId', 'companyName phone')
        .populate('hubId', 'name code')
        .populate('manifestId', 'manifestNumber status')
        .populate('riderId', 'name phone')
        .lean(),
      OperationException.countDocuments(filter),
    ]);

    return {
      data: data.map((e: any) => ({ ...e, id: e._id })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  /** OPEN → ASSIGNED, with audit + event so supervisors see the handoff. */
  async assign(id: string, userId: string, actor: AuthUser) {
    const exception = await OperationException.findById(id).lean();
    if (!exception) throw new NotFoundError('Exception not found');
    if ((exception as any).status !== 'OPEN') {
      throw new BadRequestError('Only open exceptions can be assigned');
    }

    const updated = await OperationException.findByIdAndUpdate(
      id,
      { $set: { status: 'ASSIGNED', assignedTo: userId, assignedAt: new Date() } },
      { new: true },
    ).lean();

    await auditService.record({
      action: EXCEPTION_AUDIT_ACTIONS.ASSIGNED as any,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'operation_exception',
      resourceId: id,
      details: { assignedTo: userId, type: (exception as any).type, severity: (exception as any).severity },
    });

    eventBus.publish({
      eventName: 'exception.assigned',
      aggregateId: id,
      aggregateType: 'operation_exception',
      payload: { exception: updated },
      occurredAt: new Date(),
    });

    return updated;
  }

  /** OPEN/ASSIGNED → RESOLVED with a mandatory resolution note. */
  async resolve(id: string, resolutionNote: string, actor: AuthUser) {
    const exception = await OperationException.findById(id).lean();
    if (!exception) throw new NotFoundError('Exception not found');
    if (!['OPEN', 'ASSIGNED'].includes((exception as any).status)) {
      throw new BadRequestError('Only open or assigned exceptions can be resolved');
    }

    const updated = await OperationException.findByIdAndUpdate(
      id,
      { $set: { status: 'RESOLVED', resolutionNote, resolvedBy: actor.id, resolvedAt: new Date() } },
      { new: true },
    ).lean();

    await auditService.record({
      action: EXCEPTION_AUDIT_ACTIONS.RESOLVED as any,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'operation_exception',
      resourceId: id,
      details: { resolutionNote, type: (exception as any).type },
    });

    return updated;
  }

  /** OPEN/ASSIGNED → DISMISSED with a mandatory reason. */
  async dismiss(id: string, reason: string, actor: AuthUser) {
    const exception = await OperationException.findById(id).lean();
    if (!exception) throw new NotFoundError('Exception not found');
    if (!['OPEN', 'ASSIGNED'].includes((exception as any).status)) {
      throw new BadRequestError('Only open or assigned exceptions can be dismissed');
    }

    const updated = await OperationException.findByIdAndUpdate(
      id,
      { $set: { status: 'DISMISSED', dismissReason: reason, dismissedBy: actor.id, dismissedAt: new Date() } },
      { new: true },
    ).lean();

    await auditService.record({
      action: EXCEPTION_AUDIT_ACTIONS.DISMISSED as any,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'operation_exception',
      resourceId: id,
      details: { dismissReason: reason, type: (exception as any).type },
    });

    return updated;
  }

  /** Dashboard counts by type/status plus the open-critical headline number. */
  async stats(hubId?: string) {
    const match: Record<string, any> = hubId ? { hubId } : {};

    const [byType, byStatus, openCritical] = await Promise.all([
      OperationException.aggregate([{ $match: match }, { $group: { _id: '$type', count: { $sum: 1 } } }]),
      OperationException.aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
      OperationException.countDocuments({ ...match, status: 'OPEN', severity: 'CRITICAL' }),
    ]);

    const byTypeMap: Record<string, number> = {};
    for (const row of byType as any[]) byTypeMap[row._id] = row.count;
    const byStatusMap: Record<string, number> = {};
    for (const row of byStatus as any[]) byStatusMap[row._id] = row.count;

    return {
      byType: byTypeMap,
      byStatus: byStatusMap,
      openCritical,
      total: (byStatus as any[]).reduce((sum, row) => sum + row.count, 0),
    };
  }

  async getById(id: string) {
    const exception = await OperationException.findById(id)
      .populate('parcelId', 'trackingNumber status')
      .populate('merchantId', 'companyName phone')
      .populate('hubId', 'name code')
      .populate('manifestId', 'manifestNumber status')
      .populate('riderId', 'name phone')
      .lean();
    if (!exception) throw new NotFoundError('Exception not found');
    return { ...exception, id: (exception as any)._id };
  }
}

export const exceptionService = new ExceptionService();

/**
 * Standalone convenience export — other modules (e.g. the SLA monitor) record
 * exceptions directly without needing the full service object.
 */
export async function recordException(input: RecordExceptionInput): Promise<any> {
  return exceptionService.recordException(input);
}
