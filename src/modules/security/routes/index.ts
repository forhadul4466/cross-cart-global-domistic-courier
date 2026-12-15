import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '@core/errors/index.js';
import { sendCreated, sendPaginated, sendSuccess } from '@core/utils/response.js';
import { UserRole, AuthUser } from '@core/types/index.js';
import { AuditLog, LoginHistory, Session } from '@dbmodels/models/index.js';
import { BackgroundJob, BackupRecord, SystemErrorLog } from '@dbmodels/enterprise.models.js';
import { healthCheck, livenessCheck, readinessCheck } from '@core/monitoring/health.js';
import { isQueueInfrastructureReady, QueueName } from '@infra/queue/job-queue.js';
import { newNumber, pageParams, pagedMeta } from '@core/utils/scope.js';

const ADMIN_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN] as const;
const SECURITY_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.SUPPORT_MANAGER, UserRole.FINANCE_MANAGER] as const;

function view(doc: any) {
  return { ...doc, id: doc._id };
}

function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = /pass(word)?|token|secret|hash|otp|recovery|totp/i.test(k) ? '[redacted]' : redact(v);
    }
    return out;
  }
  return value;
}

function parseDetails(raw: unknown): unknown {
  if (raw == null || raw === '') return null;
  if (typeof raw !== 'string') return redact(raw);
  try {
    return redact(JSON.parse(raw));
  } catch {
    return raw;
  }
}

function csvCell(value: unknown): string {
  const text = value == null ? '' : typeof value === 'string' ? value : JSON.stringify(value);
  return `"${String(text).replace(/"/g, '""')}"`;
}

// ---------------------------------------------------------------------------
// Health aliases: /health/live, /health/ready (+ /api/v1/health/*)
// ---------------------------------------------------------------------------
export async function healthAliasRoutes(app: FastifyInstance): Promise<void> {
  app.get('/live', {
    schema: { tags: ['Health'], summary: 'Liveness check' },
  }, async (_request, reply) => {
    const alive = await livenessCheck();
    reply.code(alive ? 200 : 503).send({ status: alive ? 'alive' : 'unavailable', timestamp: new Date().toISOString() });
  });

  app.get('/ready', {
    schema: { tags: ['Health'], summary: 'Readiness check (database + Redis)' },
  }, async (_request, reply) => {
    const ready = await readinessCheck();
    reply.code(ready ? 200 : 503).send({
      status: ready ? 'ready' : 'not_ready',
      timestamp: new Date().toISOString(),
      checks: ready ? undefined : await healthCheck(),
    });
  });

}

// ---------------------------------------------------------------------------
// Audit detail + export (registered under /api/v1/audit)
// ---------------------------------------------------------------------------
export async function auditExtensionRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.get('/export', {
    schema: { tags: ['Audit'], summary: 'Export audit logs as CSV' },
    preHandler: [authorize(...ADMIN_ROLES, UserRole.FINANCE_MANAGER, UserRole.SUPPORT_MANAGER)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const filter: Record<string, any> = {};
    if (query.action) filter.action = query.action;
    if (query.actorId) filter.actorId = query.actorId;
    if (query.resourceType) filter.resourceType = query.resourceType;
    if (query.resourceId) filter.resourceId = query.resourceId;
    if (query.from || query.to) {
      filter.createdAt = {};
      if (query.from) filter.createdAt.$gte = new Date(query.from);
      if (query.to) filter.createdAt.$lte = new Date(query.to);
    }
    const limit = Math.min(10000, Math.max(1, Number(query.limit) || 5000));
    const rows = await AuditLog.find(filter).sort({ createdAt: -1 }).limit(limit).lean() as any[];
    const header = ['id', 'createdAt', 'action', 'actorId', 'actorRole', 'resourceType', 'resourceId', 'ipAddress', 'details'];
    const lines = [header.join(',')];
    for (const row of rows) {
      lines.push([
        row._id,
        row.createdAt ? new Date(row.createdAt).toISOString() : '',
        row.action,
        row.actorId,
        row.actorRole,
        row.resourceType,
        row.resourceId,
        row.ipAddress,
        parseDetails(row.details),
      ].map(csvCell).join(','));
    }
    reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="audit-export-${Date.now()}.csv"`)
      .send(lines.join('\n'));
  });

  app.get('/:id', {
    schema: { tags: ['Audit'], summary: 'Audit log details' },
    preHandler: [authorize(...ADMIN_ROLES, UserRole.FINANCE_MANAGER, UserRole.SUPPORT_MANAGER)],
  }, async (request, reply) => {
    const log = await AuditLog.findById((request.params as any).id).lean() as any;
    if (!log) throw new NotFoundError('Audit log not found');
    sendSuccess(reply, { ...view(log), details: parseDetails(log.details) });
  });
}

// ---------------------------------------------------------------------------
// Security endpoints (/api/v1/security)
// ---------------------------------------------------------------------------
export async function securityRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.get('/events', {
    schema: { tags: ['Security'], summary: 'Security and authorization events' },
    preHandler: [authorize(...SECURITY_ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = {
      $or: [
        { resourceType: 'authorization' },
        { resourceType: 'auth' },
        { action: { $in: ['LOGIN', 'LOGOUT', 'PERMISSION_ASSIGNED', 'PERMISSION_REMOVED', 'ROLE_CHANGED', 'USER_DELETED'] } },
      ],
    };
    if (query.type) filter.action = String(query.type).toUpperCase();
    if (query.actorId) filter.actorId = query.actorId;
    if (query.severity) filter['details'] = { $regex: `"severity":"${String(query.severity).toUpperCase()}"`, $options: 'i' };
    if (query.from || query.to) {
      filter.createdAt = {};
      if (query.from) filter.createdAt.$gte = new Date(query.from);
      if (query.to) filter.createdAt.$lte = new Date(query.to);
    }
    const [rows, total] = await Promise.all([
      AuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      AuditLog.countDocuments(filter),
    ]);
    const events = rows.map((row: any) => {
      const details = parseDetails(row.details) as any;
      const denied = row.resourceType === 'authorization';
      return {
        id: row._id,
        type: denied ? 'AUTHORIZATION_DENIED' : row.action,
        severity: denied ? 'MEDIUM' : String(row.action).includes('DELETE') ? 'HIGH' : 'LOW',
        actorId: row.actorId,
        actorRole: row.actorRole,
        resource: `${row.resourceType}:${row.resourceId}`,
        resourceType: row.resourceType,
        resourceId: row.resourceId,
        ipAddress: row.ipAddress,
        userAgent: row.userAgent,
        description: denied
          ? `Access denied (${details?.reason || 'forbidden'}) on ${row.resourceId}`
          : `${row.action} by ${row.actorRole}`,
        details,
        createdAt: row.createdAt,
      };
    });
    sendPaginated(reply, events, pagedMeta(total, page, limit));
  });

  app.get('/login-attempts', {
    schema: { tags: ['Security'], summary: 'Login attempt history' },
    preHandler: [authorize(...SECURITY_ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = {};
    if (query.userId) filter.userId = query.userId;
    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.ip) filter.ipAddress = query.ip;
    if (query.from || query.to) {
      filter.loginAt = {};
      if (query.from) filter.loginAt.$gte = new Date(query.from);
      if (query.to) filter.loginAt.$lte = new Date(query.to);
    }
    const [rows, total] = await Promise.all([
      LoginHistory.find(filter).sort({ loginAt: -1 }).skip(skip).limit(limit).lean(),
      LoginHistory.countDocuments(filter),
    ]);
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit));
  });

  app.post('/sessions/revoke-all', {
    schema: { tags: ['Security'], summary: 'Revoke all active sessions for a user (or self)' },
    preHandler: [authorize(...ADMIN_ROLES, UserRole.MERCHANT, UserRole.MERCHANT_STAFF, UserRole.CUSTOMER, UserRole.RIDER, UserRole.HUB_MANAGER, UserRole.FINANCE_MANAGER, UserRole.SUPPORT_MANAGER)],
  }, async (request, reply) => {
    const actor = request.user as AuthUser;
    const body = (request.body || {}) as any;
    const global = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN].includes(actor.role as any);
    let userId = String(body.userId || actor.id);
    if (!global && userId !== String(actor.id)) throw new ForbiddenError('Only administrators can revoke sessions for another user');
    if (!global && actor.organizationId) {
      const { User } = await import('@dbmodels/models/index.js');
      const target = await User.findById(userId).select('organizationId').lean() as any;
      if (!target || String(target.organizationId || '') !== String(actor.organizationId)) {
        throw new ForbiddenError('User is outside your organization scope');
      }
    }
    if (userId === 'self') userId = String(actor.id);
    const result = await Session.updateMany({ userId, isActive: true }, { $set: { isActive: false } });
    sendSuccess(reply, { userId, sessionsRevoked: result.modifiedCount ?? result.matchedCount ?? 0 }, 'All sessions revoked');
  });
}

// ---------------------------------------------------------------------------
// Backups (/api/v1/backups)
// ---------------------------------------------------------------------------
export async function backupRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.get('/', {
    schema: { tags: ['Backups'], summary: 'List backup history' },
    preHandler: [authorize(...ADMIN_ROLES, UserRole.OPERATIONS_MANAGER)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = {};
    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.type) filter.type = String(query.type).toUpperCase();
    const [rows, total] = await Promise.all([
      BackupRecord.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      BackupRecord.countDocuments(filter),
    ]);
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit));
  });

  app.post('/', {
    schema: { tags: ['Backups'], summary: 'Request a backup' },
    preHandler: [authorize(...ADMIN_ROLES, UserRole.OPERATIONS_MANAGER)],
  }, async (request, reply) => {
    const body = (request.body || {}) as any;
    const type = body.type ? String(body.type).toUpperCase() : 'FULL';
    if (!['FULL', 'INCREMENTAL', 'DATABASE', 'UPLOADS'].includes(type)) throw new BadRequestError('type must be FULL, INCREMENTAL, DATABASE or UPLOADS');
    const backup = await BackupRecord.create({
      backupNumber: newNumber('BKP'),
      type,
      status: 'REQUESTED',
      requestedBy: request.user!.id,
      note: body.note,
      metadata: {
        source: 'api-request',
        note: 'Backup request queued. Configure the deployment backup worker/cron to process requested backups.',
        ...(body.metadata || {}),
      },
    });
    sendCreated(reply, view(backup.toObject()), 'Backup requested');
  });
}

// ---------------------------------------------------------------------------
// Jobs (/api/v1/jobs)
// ---------------------------------------------------------------------------
export async function jobRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.get('/', {
    schema: { tags: ['Jobs'], summary: 'List background jobs' },
    preHandler: [authorize(...ADMIN_ROLES, UserRole.OPERATIONS_MANAGER)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = {};
    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.queue) filter.queue = query.queue;
    if (query.jobName) filter.jobName = query.jobName;
    const [rows, total, summaryAgg] = await Promise.all([
      BackgroundJob.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      BackgroundJob.countDocuments(filter),
      BackgroundJob.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    ]);
    const summary: Record<string, number> = {};
    for (const r of summaryAgg as any[]) summary[r._id] = r.count;
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit), 'Success', { summary });
  });

  app.get('/:id', {
    schema: { tags: ['Jobs'], summary: 'Get background job details' },
    preHandler: [authorize(...ADMIN_ROLES, UserRole.OPERATIONS_MANAGER)],
  }, async (request, reply) => {
    const job = await BackgroundJob.findById((request.params as any).id).lean();
    if (!job) throw new NotFoundError('Background job not found');
    sendSuccess(reply, view(job));
  });

  app.post('/:id/retry', {
    schema: { tags: ['Jobs'], summary: 'Retry a failed background job' },
    preHandler: [authorize(...ADMIN_ROLES, UserRole.OPERATIONS_MANAGER)],
  }, async (request, reply) => {
    const job = await BackgroundJob.findById((request.params as any).id).lean() as any;
    if (!job) throw new NotFoundError('Background job not found');
    if (!['FAILED', 'CANCELLED'].includes(String(job.status))) {
      throw new BadRequestError('Only FAILED or CANCELLED jobs can be retried');
    }
    const updated = await BackgroundJob.findByIdAndUpdate(
      job._id,
      {
        $set: {
          status: 'QUEUED',
          attempts: 0,
          availableAt: new Date(),
          lastError: null,
          failedAt: null,
          startedAt: null,
          completedAt: null,
          result: null,
        },
      },
      { new: true },
    ).lean();
    sendSuccess(reply, { ...view(updated), retried: true }, 'Background job queued for retry');
  });
}

// ---------------------------------------------------------------------------
// System queues + error logs (/api/v1/system)
// ---------------------------------------------------------------------------
export async function systemOpsRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.get('/queues', {
    schema: { tags: ['System'], summary: 'Queue monitoring' },
    preHandler: [authorize(...ADMIN_ROLES, UserRole.OPERATIONS_MANAGER)],
  }, async (_request, reply) => {
    const agg = await BackgroundJob.aggregate([
      { $group: { _id: { queue: '$queue', status: '$status' }, count: { $sum: 1 } } },
      { $sort: { '_id.queue': 1 } },
    ]);
    const queues: Record<string, Record<string, number>> = {};
    for (const row of agg as any[]) {
      const queue = row._id.queue;
      if (!queues[queue]) queues[queue] = {};
      queues[queue][row._id.status] = row.count;
    }
    const counts = await BackgroundJob.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]);
    sendSuccess(reply, {
      redisQueueReady: isQueueInfrastructureReady(),
      knownQueues: Object.values(QueueName),
      queues,
      totals: Object.fromEntries((counts as any[]).map((r) => [r._id, r.count])),
      note: isQueueInfrastructureReady() ? 'BullMQ Redis queues are active' : 'Redis not ready; jobs run inline',
      generatedAt: new Date(),
    });
  });

  app.get('/errors', {
    schema: { tags: ['System'], summary: 'System error logs' },
    preHandler: [authorize(...ADMIN_ROLES, UserRole.OPERATIONS_MANAGER, UserRole.SUPPORT_MANAGER)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = {};
    if (query.resolved !== undefined && query.resolved !== '') filter.resolved = query.resolved === true || query.resolved === 'true';
    if (query.statusCode) filter.statusCode = Number(query.statusCode);
    if (query.from || query.to) {
      filter.createdAt = {};
      if (query.from) filter.createdAt.$gte = new Date(query.from);
      if (query.to) filter.createdAt.$lte = new Date(query.to);
    }
    const [rows, total, unresolved] = await Promise.all([
      SystemErrorLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      SystemErrorLog.countDocuments(filter),
      SystemErrorLog.countDocuments({ resolved: false }),
    ]);
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit), 'Success', { summary: { unresolved } });
  });

  app.patch('/errors/:id/resolve', {
    schema: { tags: ['System'], summary: 'Mark a system error as resolved' },
    preHandler: [authorize(...ADMIN_ROLES, UserRole.OPERATIONS_MANAGER)],
  }, async (request, reply) => {
    const updated = await SystemErrorLog.findByIdAndUpdate(
      (request.params as any).id,
      { $set: { resolved: true, resolvedBy: request.user!.id, resolvedAt: new Date() } },
      { new: true },
    ).lean();
    if (!updated) throw new NotFoundError('System error log not found');
    sendSuccess(reply, view(updated), 'System error marked resolved');
  });
}
