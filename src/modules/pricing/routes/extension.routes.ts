import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { BadRequestError, ConflictError, NotFoundError } from '@core/errors/index.js';
import { sendCreated, sendPaginated, sendSuccess } from '@core/utils/response.js';
import { UserRole } from '@core/types/index.js';
import { PricingHistory, PricingSurcharge, PricingZone } from '@dbmodels/enterprise.models.js';
import { pageParams, pagedMeta } from '@core/utils/scope.js';

const READ_ROLES = [
  UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT,
  UserRole.OPERATIONS_MANAGER, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT,
] as const;
const MANAGE_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.OPERATIONS_MANAGER] as const;

function view(doc: any) {
  return { ...doc, id: doc._id };
}

async function recordHistory(ruleType: string, ruleId: string, action: string, before: any, after: any, actorId: string, note?: string) {
  await PricingHistory.create({
    ruleType,
    ruleId,
    action,
    before: before ? { ...before } : undefined,
    after: after ? { ...after } : undefined,
    changedBy: actorId,
    note,
  });
}

function regex(value: string) {
  return new RegExp(String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
}

export async function pricingExtensionRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  // ---- Zones --------------------------------------------------------------
  app.get('/zones', {
    schema: { tags: ['Pricing'], summary: 'List pricing zones' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = {};
    if (query.type) filter.type = String(query.type).toUpperCase();
    if (query.isActive !== undefined && query.isActive !== '') filter.isActive = query.isActive === true || query.isActive === 'true';
    if (query.search) filter.$or = [{ name: regex(query.search) }, { code: regex(query.search) }];
    const [rows, total] = await Promise.all([
      PricingZone.find(filter).sort({ priority: -1, name: 1 }).skip(skip).limit(limit).lean(),
      PricingZone.countDocuments(filter),
    ]);
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit));
  });

  app.post('/zones', {
    schema: { tags: ['Pricing'], summary: 'Create pricing zone' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const body = (request.body || {}) as any;
    if (!body.name || !body.code) throw new BadRequestError('name and code are required');
    if (body.baseRate === undefined || !Number.isFinite(Number(body.baseRate))) throw new BadRequestError('baseRate is required');
    const code = String(body.code).trim().toUpperCase();
    if (await PricingZone.findOne({ code }).lean()) throw new ConflictError('Pricing zone code already exists');
    const zone = await PricingZone.create({
      code,
      name: String(body.name).trim(),
      type: body.type ? String(body.type).toUpperCase() : 'ZONE',
      coverage: body.coverage,
      baseRate: Number(body.baseRate),
      perKgRate: Number(body.perKgRate) || 0,
      codFeePercent: Number(body.codFeePercent) || 0,
      minCharge: body.minCharge !== undefined ? Number(body.minCharge) : undefined,
      priority: Number(body.priority) || 0,
      isActive: body.isActive !== false,
      effectiveFrom: body.effectiveFrom ? new Date(body.effectiveFrom) : undefined,
      effectiveTo: body.effectiveTo ? new Date(body.effectiveTo) : undefined,
      metadata: body.metadata,
      createdBy: request.user!.id,
    });
    const doc = zone.toObject();
    await recordHistory('ZONE', String((zone as any)._id), 'CREATE', null, doc, request.user!.id);
    sendCreated(reply, view(doc), 'Pricing zone created');
  });

  app.get('/zones/:id', {
    schema: { tags: ['Pricing'], summary: 'Get pricing zone' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const zone = await PricingZone.findById((request.params as any).id).lean();
    if (!zone) throw new NotFoundError('Pricing zone not found');
    sendSuccess(reply, view(zone));
  });

  app.put('/zones/:id', {
    schema: { tags: ['Pricing'], summary: 'Update pricing zone' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const zone = await PricingZone.findById((request.params as any).id).lean();
    if (!zone) throw new NotFoundError('Pricing zone not found');
    const body = (request.body || {}) as any;
    const update: Record<string, any> = {};
    for (const field of ['name', 'coverage', 'baseRate', 'perKgRate', 'codFeePercent', 'minCharge', 'priority', 'isActive', 'metadata']) {
      if (body[field] !== undefined) update[field] = body[field];
    }
    for (const field of ['baseRate', 'perKgRate', 'codFeePercent', 'minCharge', 'priority']) {
      if (update[field] !== undefined) update[field] = Number(update[field]);
    }
    if (body.type) update.type = String(body.type).toUpperCase();
    if (body.effectiveFrom !== undefined) update.effectiveFrom = body.effectiveFrom ? new Date(body.effectiveFrom) : null;
    if (body.effectiveTo !== undefined) update.effectiveTo = body.effectiveTo ? new Date(body.effectiveTo) : null;
    const updated = await PricingZone.findByIdAndUpdate((zone as any)._id, { $set: update }, { new: true }).lean();
    await recordHistory('ZONE', String((zone as any)._id), 'UPDATE', zone, updated, request.user!.id);
    sendSuccess(reply, view(updated), 'Pricing zone updated');
  });

  app.patch('/zones/:id/status', {
    schema: { tags: ['Pricing'], summary: 'Activate or deactivate a pricing zone' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const zone = await PricingZone.findById((request.params as any).id).lean();
    if (!zone) throw new NotFoundError('Pricing zone not found');
    const isActive = (request.body as any)?.isActive;
    if (typeof isActive !== 'boolean') throw new BadRequestError('isActive boolean is required');
    const updated = await PricingZone.findByIdAndUpdate((zone as any)._id, { $set: { isActive } }, { new: true }).lean();
    await recordHistory('ZONE', String((zone as any)._id), isActive ? 'ACTIVATE' : 'DEACTIVATE', zone, updated, request.user!.id);
    sendSuccess(reply, view(updated), 'Pricing zone status updated');
  });

  app.delete('/zones/:id', {
    schema: { tags: ['Pricing'], summary: 'Deactivate a pricing zone' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const zone = await PricingZone.findById((request.params as any).id).lean();
    if (!zone) throw new NotFoundError('Pricing zone not found');
    const updated = await PricingZone.findByIdAndUpdate((zone as any)._id, { $set: { isActive: false } }, { new: true }).lean();
    await recordHistory('ZONE', String((zone as any)._id), 'DEACTIVATE', zone, updated, request.user!.id, 'Soft deactivated');
    sendSuccess(reply, view(updated), 'Pricing zone deactivated');
  });

  // ---- Surcharges ---------------------------------------------------------
  app.get('/surcharges', {
    schema: { tags: ['Pricing'], summary: 'List pricing surcharges' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = {};
    if (query.type) filter.type = String(query.type).toUpperCase();
    if (query.isActive !== undefined && query.isActive !== '') filter.isActive = query.isActive === true || query.isActive === 'true';
    if (query.search) filter.$or = [{ name: regex(query.search) }, { code: regex(query.search) }];
    const [rows, total] = await Promise.all([
      PricingSurcharge.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      PricingSurcharge.countDocuments(filter),
    ]);
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit));
  });

  app.post('/surcharges', {
    schema: { tags: ['Pricing'], summary: 'Create pricing surcharge' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const body = (request.body || {}) as any;
    if (!body.name || !body.code) throw new BadRequestError('name and code are required');
    if (body.amount === undefined || !Number.isFinite(Number(body.amount))) throw new BadRequestError('amount is required');
    const code = String(body.code).trim().toUpperCase();
    if (await PricingSurcharge.findOne({ code }).lean()) throw new ConflictError('Surcharge code already exists');
    const surcharge = await PricingSurcharge.create({
      code,
      name: String(body.name).trim(),
      type: body.type ? String(body.type).toUpperCase() : 'OTHER',
      amountType: (body.amountType ? String(body.amountType).toUpperCase() : 'FIXED') as 'FIXED' | 'PERCENT',
      amount: Number(body.amount),
      conditions: body.conditions,
      isActive: body.isActive !== false,
      effectiveFrom: body.effectiveFrom ? new Date(body.effectiveFrom) : undefined,
      effectiveTo: body.effectiveTo ? new Date(body.effectiveTo) : undefined,
      createdBy: request.user!.id,
    });
    const doc = surcharge.toObject();
    await recordHistory('SURCHARGE', String((surcharge as any)._id), 'CREATE', null, doc, request.user!.id);
    sendCreated(reply, view(doc), 'Surcharge created');
  });

  app.get('/surcharges/:id', {
    schema: { tags: ['Pricing'], summary: 'Get pricing surcharge' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const surcharge = await PricingSurcharge.findById((request.params as any).id).lean();
    if (!surcharge) throw new NotFoundError('Surcharge not found');
    sendSuccess(reply, view(surcharge));
  });

  app.put('/surcharges/:id', {
    schema: { tags: ['Pricing'], summary: 'Update pricing surcharge' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const surcharge = await PricingSurcharge.findById((request.params as any).id).lean();
    if (!surcharge) throw new NotFoundError('Surcharge not found');
    const body = (request.body || {}) as any;
    const update: Record<string, any> = {};
    for (const field of ['name', 'amount', 'conditions', 'isActive']) {
      if (body[field] !== undefined) update[field] = body[field];
    }
    if (body.amount !== undefined) update.amount = Number(body.amount);
    if (body.type) update.type = String(body.type).toUpperCase();
    if (body.amountType) update.amountType = String(body.amountType).toUpperCase();
    if (body.effectiveFrom !== undefined) update.effectiveFrom = body.effectiveFrom ? new Date(body.effectiveFrom) : null;
    if (body.effectiveTo !== undefined) update.effectiveTo = body.effectiveTo ? new Date(body.effectiveTo) : null;
    const updated = await PricingSurcharge.findByIdAndUpdate((surcharge as any)._id, { $set: update }, { new: true }).lean();
    await recordHistory('SURCHARGE', String((surcharge as any)._id), 'UPDATE', surcharge, updated, request.user!.id);
    sendSuccess(reply, view(updated), 'Surcharge updated');
  });

  app.patch('/surcharges/:id/status', {
    schema: { tags: ['Pricing'], summary: 'Activate or deactivate a surcharge' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const surcharge = await PricingSurcharge.findById((request.params as any).id).lean();
    if (!surcharge) throw new NotFoundError('Surcharge not found');
    const isActive = (request.body as any)?.isActive;
    if (typeof isActive !== 'boolean') throw new BadRequestError('isActive boolean is required');
    const updated = await PricingSurcharge.findByIdAndUpdate((surcharge as any)._id, { $set: { isActive } }, { new: true }).lean();
    await recordHistory('SURCHARGE', String((surcharge as any)._id), isActive ? 'ACTIVATE' : 'DEACTIVATE', surcharge, updated, request.user!.id);
    sendSuccess(reply, view(updated), 'Surcharge status updated');
  });

  app.delete('/surcharges/:id', {
    schema: { tags: ['Pricing'], summary: 'Deactivate a surcharge' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const surcharge = await PricingSurcharge.findById((request.params as any).id).lean();
    if (!surcharge) throw new NotFoundError('Surcharge not found');
    const updated = await PricingSurcharge.findByIdAndUpdate((surcharge as any)._id, { $set: { isActive: false } }, { new: true }).lean();
    await recordHistory('SURCHARGE', String((surcharge as any)._id), 'DEACTIVATE', surcharge, updated, request.user!.id, 'Soft deactivated');
    sendSuccess(reply, view(updated), 'Surcharge deactivated');
  });

  // ---- History ------------------------------------------------------------
  app.get('/history', {
    schema: { tags: ['Pricing'], summary: 'Pricing change history' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = {};
    if (query.ruleType) filter.ruleType = String(query.ruleType).toUpperCase();
    if (query.ruleId) filter.ruleId = query.ruleId;
    if (query.action) filter.action = String(query.action).toUpperCase();
    if (query.from || query.to) {
      filter.createdAt = {};
      if (query.from) filter.createdAt.$gte = new Date(query.from);
      if (query.to) filter.createdAt.$lte = new Date(query.to);
    }
    const [rows, total] = await Promise.all([
      PricingHistory.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      PricingHistory.countDocuments(filter),
    ]);
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit));
  });
}
