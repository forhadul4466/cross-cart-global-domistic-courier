import { AuditLog } from '@dbmodels/models/index.js';
import { AuditAction } from '@core/types/index.js';
import { logger } from '@infra/logger/logger.js';

interface AuditEntry {
  action: AuditAction;
  actorId: string;
  actorRole: string;
  resourceType: string;
  resourceId: string;
  details?: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
  correlationId?: string;
  geoLocation?: string;
}

export class AuditService {
  async record(entry: AuditEntry): Promise<void> {
    try {
      await AuditLog.create({
        action: entry.action,
        actorId: entry.actorId,
        actorRole: entry.actorRole || 'UNKNOWN',
        resourceType: entry.resourceType,
        resourceId: entry.resourceId,
        details: entry.details ? JSON.stringify(entry.details) : null,
        ipAddress: entry.ipAddress,
        userAgent: entry.userAgent,
        correlationId: entry.correlationId,
        geoLocation: entry.geoLocation,
      } as any);
    } catch (error) {
      logger.error({ error, entry }, 'Failed to record audit log');
    }
  }

  async query(params: {
    actorId?: string;
    action?: AuditAction;
    resourceType?: string;
    resourceId?: string;
    hubId?: string;
    fromDate?: Date;
    toDate?: Date;
    page?: number;
    limit?: number;
  }) {
    const { actorId, action, resourceType, resourceId, hubId, fromDate, toDate, page = 1, limit = 50 } = params;
    const filter: Record<string, any> = {};

    if (actorId) filter.actorId = actorId;
    if (action) filter.action = action;
    if (resourceType) filter.resourceType = resourceType;
    if (resourceId) filter.resourceId = resourceId;
    // Hub trail: hub actions were written with resourceType 'hub' + resourceId
    // = hubId, while parcel/manifest-level rows carry the hub in
    // details.hubId (serialized JSON). Match both so a hub filter surfaces
    // every operation related to the hub, not just hub-level rows.
    if (hubId) {
      filter.$or = [
        { resourceType: 'hub', resourceId: hubId },
        { details: { $regex: `"hubId":"${String(hubId)}"`, $options: 'i' } },
      ];
    }
    if (fromDate || toDate) {
      filter.createdAt = {};
      if (fromDate) (filter.createdAt as any).$gte = fromDate;
      if (toDate) (filter.createdAt as any).$lte = toDate;
    }

    const [data, total] = await Promise.all([
      AuditLog.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      AuditLog.countDocuments(filter),
    ]);

    return {
      data: data.map((d: any) => ({ ...d, id: d._id })),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNext: page * limit < total,
        hasPrev: page > 1,
      },
    };
  }
}

export const auditService = new AuditService();
