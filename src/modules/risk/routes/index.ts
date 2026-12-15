import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { BadRequestError, ConflictError, NotFoundError } from '@core/errors/index.js';
import { sendCreated, sendPaginated, sendSuccess } from '@core/utils/response.js';
import { UserRole } from '@core/types/index.js';
import { Merchant, Parcel } from '@dbmodels/models/index.js';
import { FraudAlert, FraudRule, SlaRule, SlaViolation } from '@dbmodels/enterprise.models.js';
import { newNumber, pageParams, pagedMeta } from '@core/utils/scope.js';

const READ_ROLES = [
  UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.OPERATIONS_MANAGER,
  UserRole.FRANCHISE_ADMIN, UserRole.BRANCH_MANAGER, UserRole.HUB_MANAGER, UserRole.FINANCE_MANAGER,
  UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT,
] as const;
const MANAGE_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.OPERATIONS_MANAGER] as const;

function view(doc: any) {
  return { ...doc, id: doc._id };
}

function regex(value: string) {
  return new RegExp(String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
}

function round2(n: number) {
  return Math.round(Number(n || 0) * 100) / 100;
}

function parcelMetricMinutes(parcel: any, metric: string, now: number): number | null {
  const created = new Date(parcel.createdAt).getTime();
  if (!Number.isFinite(created)) return null;
  const delivered = parcel.deliveredAt ? new Date(parcel.deliveredAt).getTime() : null;
  const picked = parcel.pickedUpAt ? new Date(parcel.pickedUpAt).getTime() : null;
  if (metric === 'PICKUP_TIME') {
    const end = picked || delivered || (['PICKED_UP', 'DELIVERED'].includes(String(parcel.status)) ? now : null);
    return end ? (end - created) / 60000 : null;
  }
  if (metric === 'TRANSIT_TIME') {
    const start = picked || created;
    const end = delivered || now;
    return (end - start) / 60000;
  }
  if (metric === 'ATTEMPT_COUNT') {
    return Number(parcel.deliveryAttempts ?? parcel.attemptCount ?? 0);
  }
  // DELIVERY_TIME — active parcels use now so overdue ones surface immediately.
  const end = delivered || now;
  return (end - created) / 60000;
}

async function refreshSlaViolations(rule: any): Promise<{ evaluated: number; violations: number; totalMinutes: number }> {
  const filter: Record<string, any> = {};
  if (rule.priority) filter.priority = String(rule.priority).toUpperCase();
  if (rule.fromDistrict) filter.recipientDistrict = rule.fromDistrict;
  if (rule.toDistrict) filter.recipientDistrict = rule.toDistrict;
  // ATTEMPT_COUNT needs delivered/failed parcels; time-based rules apply to
  // every parcel that is already closed OR still open and past the target.
  const parcels = await Parcel.find(filter)
    .select('trackingNumber status priority createdAt deliveredAt pickedUpAt deliveryAttempts attemptCount')
    .sort({ createdAt: -1 })
    .limit(1000)
    .lean() as any[];
  const now = Date.now();
  let evaluated = 0;
  let violations = 0;
  let totalMinutes = 0;
  for (const parcel of parcels) {
    const actual = parcelMetricMinutes(parcel, String(rule.metric), now);
    if (actual === null) continue;
    evaluated += 1;
    totalMinutes += actual;
    if (actual > Number(rule.targetMinutes)) {
      violations += 1;
      await SlaViolation.updateOne(
        { ruleId: String(rule._id), parcelId: String(parcel._id) },
        {
          $set: {
            trackingNumber: parcel.trackingNumber,
            metric: rule.metric,
            targetMinutes: rule.targetMinutes,
            actualMinutes: round2(actual),
            overdueMinutes: round2(actual - Number(rule.targetMinutes)),
          },
          $setOnInsert: { status: 'OPEN', detectedAt: new Date() },
        },
        { upsert: true },
      );
    }
  }
  return { evaluated, violations, totalMinutes };
}

export async function slaRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.get('/rules', {
    schema: { tags: ['SLA'], summary: 'List SLA rules' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = {};
    if (query.metric) filter.metric = String(query.metric).toUpperCase();
    if (query.isActive !== undefined && query.isActive !== '') filter.isActive = query.isActive === true || query.isActive === 'true';
    if (query.search) filter.$or = [{ name: regex(query.search) }, { code: regex(query.search) }];
    const [rows, total] = await Promise.all([
      SlaRule.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      SlaRule.countDocuments(filter),
    ]);
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit));
  });

  app.post('/rules', {
    schema: { tags: ['SLA'], summary: 'Create SLA rule' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const body = (request.body || {}) as any;
    if (!body.name || !body.code) throw new BadRequestError('name and code are required');
    if (!Number.isFinite(Number(body.targetMinutes)) || Number(body.targetMinutes) <= 0) throw new BadRequestError('targetMinutes must be greater than 0');
    const code = String(body.code).trim().toUpperCase();
    if (await SlaRule.findOne({ code }).lean()) throw new ConflictError('SLA rule code already exists');
    const rule = await SlaRule.create({
      code,
      name: String(body.name).trim(),
      metric: body.metric ? String(body.metric).toUpperCase() : 'DELIVERY_TIME',
      targetMinutes: Number(body.targetMinutes),
      priority: body.priority ? String(body.priority).toUpperCase() : undefined,
      serviceType: body.serviceType,
      fromDistrict: body.fromDistrict,
      toDistrict: body.toDistrict,
      isActive: body.isActive !== false,
      notes: body.notes,
      createdBy: request.user!.id,
    });
    sendCreated(reply, view(rule.toObject()), 'SLA rule created');
  });

  app.get('/rules/:id', {
    schema: { tags: ['SLA'], summary: 'Get SLA rule' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const rule = await SlaRule.findById((request.params as any).id).lean();
    if (!rule) throw new NotFoundError('SLA rule not found');
    sendSuccess(reply, view(rule));
  });

  app.put('/rules/:id', {
    schema: { tags: ['SLA'], summary: 'Update SLA rule' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const rule = await SlaRule.findById((request.params as any).id).lean();
    if (!rule) throw new NotFoundError('SLA rule not found');
    const body = (request.body || {}) as any;
    const update: Record<string, any> = {};
    for (const field of ['name', 'targetMinutes', 'priority', 'serviceType', 'fromDistrict', 'toDistrict', 'isActive', 'notes']) {
      if (body[field] !== undefined) update[field] = body[field];
    }
    if (update.targetMinutes !== undefined) {
      update.targetMinutes = Number(update.targetMinutes);
      if (!Number.isFinite(update.targetMinutes) || update.targetMinutes <= 0) throw new BadRequestError('targetMinutes must be greater than 0');
    }
    if (body.metric) update.metric = String(body.metric).toUpperCase();
    if (body.priority) update.priority = String(body.priority).toUpperCase();
    const updated = await SlaRule.findByIdAndUpdate((rule as any)._id, { $set: update }, { new: true }).lean();
    sendSuccess(reply, view(updated), 'SLA rule updated');
  });

  app.delete('/rules/:id', {
    schema: { tags: ['SLA'], summary: 'Delete SLA rule' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const rule = await SlaRule.findById((request.params as any).id).lean();
    if (!rule) throw new NotFoundError('SLA rule not found');
    await SlaRule.deleteOne({ _id: (rule as any)._id });
    sendSuccess(reply, { id: (rule as any)._id, deleted: true }, 'SLA rule deleted');
  });

  app.get('/violations', {
    schema: { tags: ['SLA'], summary: 'List SLA violations (refreshes open rules)' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const rules = await SlaRule.find({ isActive: true }).lean();
    for (const rule of rules as any[]) {
      await refreshSlaViolations(rule);
    }
    const filter: Record<string, any> = {};
    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.ruleId) filter.ruleId = query.ruleId;
    if (query.parcelId) filter.parcelId = query.parcelId;
    if (query.metric) filter.metric = String(query.metric).toUpperCase();
    if (query.from || query.to) {
      filter.detectedAt = {};
      if (query.from) filter.detectedAt.$gte = new Date(query.from);
      if (query.to) filter.detectedAt.$lte = new Date(query.to);
    }
    const [rows, total] = await Promise.all([
      SlaViolation.find(filter).sort({ overdueMinutes: -1, detectedAt: -1 }).skip(skip).limit(limit).lean(),
      SlaViolation.countDocuments(filter),
    ]);
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit));
  });

  app.patch('/violations/:id/status', {
    schema: { tags: ['SLA'], summary: 'Update SLA violation status' },
    preHandler: [authorize(...MANAGE_ROLES, UserRole.SUPPORT_MANAGER)],
  }, async (request, reply) => {
    const status = String((request.body as any)?.status || '').toUpperCase();
    if (!['OPEN', 'ACKNOWLEDGED', 'RESOLVED', 'WAIVED'].includes(status)) {
      throw new BadRequestError('status must be OPEN, ACKNOWLEDGED, RESOLVED or WAIVED');
    }
    const updated = await SlaViolation.findByIdAndUpdate(
      (request.params as any).id,
      { $set: { status, ...(status === 'RESOLVED' || status === 'WAIVED' ? { resolvedAt: new Date() } : {}), ...(request.body as any)?.notes ? { notes: (request.body as any).notes } : {} } },
      { new: true },
    ).lean();
    if (!updated) throw new NotFoundError('SLA violation not found');
    sendSuccess(reply, view(updated), 'SLA violation updated');
  });

  app.get('/reports', {
    schema: { tags: ['SLA'], summary: 'SLA compliance report' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (_request, reply) => {
    const rules = await SlaRule.find({ isActive: true }).lean() as any[];
    const report: any[] = [];
    for (const rule of rules) {
      const stats = await refreshSlaViolations(rule);
      const open = await SlaViolation.countDocuments({ ruleId: String(rule._id), status: { $in: ['OPEN', 'ACKNOWLEDGED'] } });
      const totalViolations = await SlaViolation.countDocuments({ ruleId: String(rule._id) });
      report.push({
        ruleId: rule._id,
        code: rule.code,
        name: rule.name,
        metric: rule.metric,
        targetMinutes: rule.targetMinutes,
        parcelsEvaluated: stats.evaluated,
        violations: totalViolations,
        openViolations: open,
        complianceRate: stats.evaluated ? round2(((stats.evaluated - stats.violations) / stats.evaluated) * 100) : 100,
        averageActualMinutes: stats.evaluated ? round2(stats.totalMinutes / stats.evaluated) : 0,
      });
    }
    sendSuccess(reply, { generatedAt: new Date(), rules: report, totals: { rules: report.length, violations: report.reduce((s, r) => s + r.violations, 0), openViolations: report.reduce((s, r) => s + r.openViolations, 0) } });
  });
}

export async function fraudRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.get('/rules', {
    schema: { tags: ['Fraud'], summary: 'List fraud detection rules' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = {};
    if (query.type) filter.type = String(query.type).toUpperCase();
    if (query.isActive !== undefined && query.isActive !== '') filter.isActive = query.isActive === true || query.isActive === 'true';
    if (query.search) filter.$or = [{ name: regex(query.search) }, { code: regex(query.search) }];
    const [rows, total] = await Promise.all([
      FraudRule.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      FraudRule.countDocuments(filter),
    ]);
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit));
  });

  app.post('/rules', {
    schema: { tags: ['Fraud'], summary: 'Create fraud rule' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const body = (request.body || {}) as any;
    if (!body.name || !body.code) throw new BadRequestError('name and code are required');
    const code = String(body.code).trim().toUpperCase();
    if (await FraudRule.findOne({ code }).lean()) throw new ConflictError('Fraud rule code already exists');
    const rule = await FraudRule.create({
      code,
      name: String(body.name).trim(),
      type: body.type ? String(body.type).toUpperCase() : 'CUSTOM',
      threshold: body.threshold !== undefined ? Number(body.threshold) : undefined,
      windowMinutes: body.windowMinutes !== undefined ? Number(body.windowMinutes) : undefined,
      conditions: body.conditions,
      severity: body.severity ? String(body.severity).toUpperCase() : 'MEDIUM',
      isActive: body.isActive !== false,
      notes: body.notes,
      createdBy: request.user!.id,
    });
    sendCreated(reply, view(rule.toObject()), 'Fraud rule created');
  });

  app.put('/rules/:id', {
    schema: { tags: ['Fraud'], summary: 'Update fraud rule' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const rule = await FraudRule.findById((request.params as any).id).lean();
    if (!rule) throw new NotFoundError('Fraud rule not found');
    const body = (request.body || {}) as any;
    const update: Record<string, any> = {};
    for (const field of ['name', 'threshold', 'windowMinutes', 'conditions', 'severity', 'isActive', 'notes']) {
      if (body[field] !== undefined) update[field] = body[field];
    }
    if (body.type) update.type = String(body.type).toUpperCase();
    if (body.severity) update.severity = String(body.severity).toUpperCase();
    const updated = await FraudRule.findByIdAndUpdate((rule as any)._id, { $set: update }, { new: true }).lean();
    sendSuccess(reply, view(updated), 'Fraud rule updated');
  });

  app.delete('/rules/:id', {
    schema: { tags: ['Fraud'], summary: 'Delete fraud rule' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const rule = await FraudRule.findById((request.params as any).id).lean();
    if (!rule) throw new NotFoundError('Fraud rule not found');
    await FraudRule.deleteOne({ _id: (rule as any)._id });
    sendSuccess(reply, { id: (rule as any)._id, deleted: true }, 'Fraud rule deleted');
  });

  app.get('/alerts', {
    schema: { tags: ['Fraud'], summary: 'List fraud alerts' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = {};
    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.severity) filter.severity = String(query.severity).toUpperCase();
    if (query.merchantId) filter.merchantId = query.merchantId;
    if (query.ruleId) filter.ruleId = query.ruleId;
    if (query.from || query.to) {
      filter.detectedAt = {};
      if (query.from) filter.detectedAt.$gte = new Date(query.from);
      if (query.to) filter.detectedAt.$lte = new Date(query.to);
    }
    const [rows, total] = await Promise.all([
      FraudAlert.find(filter).sort({ detectedAt: -1 }).skip(skip).limit(limit).lean(),
      FraudAlert.countDocuments(filter),
    ]);
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit));
  });

  app.post('/check', {
    schema: { tags: ['Fraud'], summary: 'Evaluate booking data against active fraud rules' },
    preHandler: [authorize(...READ_ROLES, UserRole.MERCHANT, UserRole.MERCHANT_STAFF)],
  }, async (request, reply) => {
    const body = (request.body || {}) as any;
    const rules = await FraudRule.find({ isActive: true }).lean() as any[];
    const triggered: any[] = [];
    const context = {
      codAmount: Number(body.codAmount) || 0,
      weight: Number(body.weight) || 0,
      phone: body.phone ? String(body.phone) : undefined,
      merchantId: body.merchantId,
      userId: body.userId,
      parcelId: body.parcelId,
      orderId: body.orderId || body.merchantOrderId,
    };
    for (const rule of rules) {
      const conditions = rule.conditions || {};
      let hit = false;
      let detail = '';
      if (rule.type === 'MAX_COD' && context.codAmount > Number(rule.threshold || 0)) {
        hit = true;
        detail = `COD amount ${context.codAmount} exceeds threshold ${rule.threshold}`;
      } else if (rule.type === 'MAX_WEIGHT' && context.weight > Number(rule.threshold || 0)) {
        hit = true;
        detail = `Weight ${context.weight}kg exceeds threshold ${rule.threshold}`;
      } else if (rule.type === 'HIGH_FREQUENCY') {
        const threshold = Number(rule.threshold || conditions.count || 0);
        let count = Number(body.orderCount) || 0;
        if (!count && context.merchantId) {
          const windowMinutes = Number(rule.windowMinutes || 60);
          count = await Parcel.countDocuments({ merchantId: context.merchantId, createdAt: { $gte: new Date(Date.now() - windowMinutes * 60000) } });
        }
        if (threshold > 0 && count > threshold) {
          hit = true;
          detail = `${count} orders inside ${Number(rule.windowMinutes || 60)} minutes exceeds threshold ${threshold}`;
        }
      } else if (rule.type === 'BLACKLIST_PHONE') {
        const phones = (conditions.phones || []).map(String);
        if (context.phone && (phones.includes(context.phone) || (conditions.regex && new RegExp(conditions.regex).test(context.phone)))) {
          hit = true;
          detail = `Phone ${context.phone} is blacklisted`;
        }
      } else if (rule.type === 'DUPLICATE_ORDER') {
        const threshold = Number(rule.threshold || 1);
        if (context.merchantId && context.orderId) {
          const count = await Parcel.countDocuments({ merchantId: context.merchantId, merchantOrderId: context.orderId });
          if (count >= threshold) {
            hit = true;
            detail = `Order ${context.orderId} already exists ${count} time(s)`;
          }
        }
      } else if (rule.type === 'MISMATCH_ADDRESS') {
        if (conditions.mismatch === true || (conditions.expectedDistrict && body.recipientDistrict && String(conditions.expectedDistrict) !== String(body.recipientDistrict))) {
          hit = true;
          detail = 'Address mismatch detected';
        }
      } else if (rule.type === 'CUSTOM') {
        const field = conditions.field;
        const op = conditions.operator || 'gte';
        const value = Number((context as any)[field] ?? body[field]);
        const limit = Number(conditions.value ?? rule.threshold ?? 0);
        if (Number.isFinite(value) && (op === 'gte' ? value >= limit : op === 'gt' ? value > limit : op === 'eq' ? value === limit : false)) {
          hit = true;
          detail = `${field} ${op} ${limit}`;
        }
      }
      if (hit) {
        const alert = await FraudAlert.create({
          alertNumber: newNumber('FRD'),
          ruleId: String(rule._id),
          ruleCode: rule.code,
          severity: rule.severity,
          status: 'OPEN',
          merchantId: context.merchantId,
          userId: context.userId,
          parcelId: context.parcelId,
          title: rule.name,
          description: detail,
          details: { ...context, ruleType: rule.type, detail },
          detectedAt: new Date(),
        });
        triggered.push(view(alert.toObject()));
      }
    }
    sendSuccess(reply, { checked: rules.length, triggeredCount: triggered.length, alerts: triggered }, triggered.length ? 'Fraud rules triggered' : 'No fraud rules triggered');
  });

  app.post('/:id/investigate', {
    schema: { tags: ['Fraud'], summary: 'Investigate or resolve a fraud alert' },
    preHandler: [authorize(...MANAGE_ROLES, UserRole.SUPPORT_MANAGER, UserRole.FINANCE_MANAGER)],
  }, async (request, reply) => {
    const alert = await FraudAlert.findById((request.params as any).id).lean();
    if (!alert) throw new NotFoundError('Fraud alert not found');
    const body = (request.body || {}) as any;
    let status = body.status ? String(body.status).toUpperCase() : undefined;
    const resolution = body.resolution ? String(body.resolution).toUpperCase() : undefined;
    if (!status) {
      if (resolution === 'FALSE_POSITIVE' || resolution === 'DISMISSED') status = 'DISMISSED';
      else if (resolution === 'CONFIRMED' || resolution === 'FRAUD') status = 'CONFIRMED';
      else status = 'INVESTIGATING';
    }
    if (!['INVESTIGATING', 'CONFIRMED', 'DISMISSED'].includes(status)) {
      throw new BadRequestError('status must be INVESTIGATING, CONFIRMED or DISMISSED');
    }
    const updated = await FraudAlert.findByIdAndUpdate(
      (alert as any)._id,
      {
        $set: {
          status,
          investigatedBy: request.user!.id,
          investigatedAt: new Date(),
          ...(body.note || body.resolutionNote ? { resolutionNote: body.note || body.resolutionNote } : {}),
          ...(resolution ? { resolution } : {}),
        },
      },
      { new: true },
    ).lean();
    sendSuccess(reply, view(updated), 'Fraud alert updated');
  });
}
