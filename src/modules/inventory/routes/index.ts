import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { BadRequestError, ConflictError, NotFoundError } from '@core/errors/index.js';
import { sendCreated, sendPaginated, sendSuccess } from '@core/utils/response.js';
import { UserRole } from '@core/types/index.js';
import {
  InventoryAdjustment,
  InventoryItem,
  InventoryReconciliation,
} from '@dbmodels/enterprise.models.js';
import { newNumber, pageParams, pagedMeta, todayKey } from '@core/utils/scope.js';

const READ_ROLES = [
  UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.FRANCHISE_ADMIN,
  UserRole.BRANCH_MANAGER, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.OPERATIONS_MANAGER,
  UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT,
] as const;
const MANAGE_ROLES = [
  UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.FRANCHISE_ADMIN,
  UserRole.BRANCH_MANAGER, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.OPERATIONS_MANAGER,
] as const;
const RECON_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.OPERATIONS_MANAGER, UserRole.HUB_MANAGER, UserRole.BRANCH_MANAGER, UserRole.FINANCE_MANAGER] as const;

function view(doc: any) {
  return { ...doc, id: doc._id };
}

function regex(value: string) {
  return new RegExp(String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
}

function inventoryScope(user: any): Record<string, any> {
  const filter: Record<string, any> = {};
  if (user.branchId) filter.branchId = user.branchId;
  else if (user.hubId) filter.hubId = user.hubId;
  return filter;
}

export async function inventoryRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.get('/', {
    schema: { tags: ['Inventory'], summary: 'List inventory items' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = { ...inventoryScope(request.user) };
    if (query.hubId) filter.hubId = query.hubId;
    if (query.branchId) filter.branchId = query.branchId;
    if (query.category) filter.category = query.category;
    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.lowStock === true || query.lowStock === 'true') {
      filter.$expr = { $lte: ['$quantity', '$reorderLevel'] };
    }
    if (query.search) filter.$or = [{ name: regex(query.search) }, { sku: regex(query.search) }, { location: regex(query.search) }];
    const [rows, total, lowStock] = await Promise.all([
      InventoryItem.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      InventoryItem.countDocuments(filter),
      InventoryItem.countDocuments({ $expr: { $lte: ['$quantity', '$reorderLevel'] }, status: 'ACTIVE' }),
    ]);
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit), 'Success', { summary: { lowStockItems: lowStock } });
  });

  app.post('/', {
    schema: { tags: ['Inventory'], summary: 'Create inventory item' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const body = (request.body || {}) as any;
    if (!body.sku || !body.name) throw new BadRequestError('sku and name are required');
    const sku = String(body.sku).trim().toUpperCase();
    if (await InventoryItem.findOne({ sku }).lean()) throw new ConflictError('Inventory SKU already exists');
    const quantity = body.quantity !== undefined ? Number(body.quantity) : 0;
    if (!Number.isFinite(quantity) || quantity < 0) throw new BadRequestError('quantity must be a non-negative number');
    const actor = request.user!;
    const item = await InventoryItem.create({
      sku,
      name: String(body.name).trim(),
      category: body.category ? String(body.category).toUpperCase() : 'PACKAGING',
      unit: body.unit || 'PIECE',
      quantity,
      reservedQuantity: Number(body.reservedQuantity) || 0,
      reorderLevel: Number(body.reorderLevel) || 0,
      unitCost: Number(body.unitCost) || 0,
      hubId: body.hubId || actor.hubId,
      branchId: body.branchId || actor.branchId,
      location: body.location,
      status: 'ACTIVE',
      notes: body.notes,
      createdBy: actor.id,
    });
    sendCreated(reply, view(item.toObject()), 'Inventory item created');
  });

  // Static sub-routes must be registered before /:id.
  app.get('/adjustments', {
    schema: { tags: ['Inventory'], summary: 'List inventory adjustments' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = {};
    if (query.itemId) filter.itemId = query.itemId;
    if (query.type) filter.type = String(query.type).toUpperCase();
    if (query.from || query.to) {
      filter.createdAt = {};
      if (query.from) filter.createdAt.$gte = new Date(query.from);
      if (query.to) filter.createdAt.$lte = new Date(query.to);
    }
    const [rows, total] = await Promise.all([
      InventoryAdjustment.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      InventoryAdjustment.countDocuments(filter),
    ]);
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit));
  });

  app.post('/adjustments', {
    schema: { tags: ['Inventory'], summary: 'Adjust inventory quantity' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const body = (request.body || {}) as any;
    if (!body.itemId) throw new BadRequestError('itemId is required');
    if (!body.reason) throw new BadRequestError('reason is required');
    const type = body.type ? String(body.type).toUpperCase() : 'ADJUSTMENT';
    if (!['IN', 'OUT', 'ADJUSTMENT', 'DAMAGE', 'RETURN'].includes(type)) {
      throw new BadRequestError('type must be IN, OUT, ADJUSTMENT, DAMAGE or RETURN');
    }
    const item = await InventoryItem.findById(body.itemId).lean() as any;
    if (!item) throw new NotFoundError('Inventory item not found');
    const quantity = Number(body.quantity);
    const previousQuantity = Number(item.quantity || 0);
    let newQuantity: number;
    if (type === 'ADJUSTMENT' && body.newQuantity !== undefined) {
      newQuantity = Number(body.newQuantity);
    } else {
      if (!Number.isFinite(quantity) || quantity <= 0) throw new BadRequestError('quantity must be greater than 0');
      newQuantity = ['IN', 'RETURN'].includes(type) ? previousQuantity + quantity : ['OUT', 'DAMAGE'].includes(type) ? previousQuantity - quantity : previousQuantity + quantity;
    }
    if (!Number.isFinite(newQuantity) || newQuantity < 0) throw new BadRequestError('Adjustment would make stock negative');
    const updated = await InventoryItem.findByIdAndUpdate(item._id, { $set: { quantity: newQuantity } }, { new: true }).lean();
    const adjustment = await InventoryAdjustment.create({
      adjustmentNumber: newNumber('INVADJ'),
      itemId: item._id,
      type,
      quantity: type === 'ADJUSTMENT' && body.newQuantity !== undefined ? newQuantity - previousQuantity : quantity,
      previousQuantity,
      newQuantity,
      reason: String(body.reason),
      reference: body.reference,
      adjustedBy: request.user!.id,
    });
    sendCreated(reply, { ...view(adjustment.toObject()), item: view(updated) }, 'Inventory adjusted');
  });

  app.get('/reconciliation', {
    schema: { tags: ['Inventory'], summary: 'List inventory reconciliations' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const filter: Record<string, any> = {};
    if (query.hubId) filter.hubId = query.hubId;
    if (query.branchId) filter.branchId = query.branchId;
    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.date) filter.date = String(query.date);
    const [rows, total] = await Promise.all([
      InventoryReconciliation.find(filter).sort({ date: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
      InventoryReconciliation.countDocuments(filter),
    ]);
    sendPaginated(reply, rows.map(view), pagedMeta(total, page, limit));
  });

  app.post('/reconciliation', {
    schema: { tags: ['Inventory'], summary: 'Record physical inventory reconciliation' },
    preHandler: [authorize(...RECON_ROLES)],
  }, async (request, reply) => {
    const body = (request.body || {}) as any;
    const actor = request.user!;
    const hubId = body.hubId || actor.hubId;
    const branchId = body.branchId || actor.branchId;
    const date = body.date ? String(body.date) : todayKey();
    let counts: Array<{ itemId: string; countedQuantity: number }> = Array.isArray(body.counts) ? body.counts : [];
    const scopeFilter: Record<string, any> = {};
    if (hubId) scopeFilter.hubId = hubId;
    if (branchId) scopeFilter.branchId = branchId;
    const items: any[] = [];
    if (counts.length === 0) {
      const existing = await InventoryItem.find({ ...scopeFilter, status: 'ACTIVE' }).lean() as any[];
      counts = existing.map((i) => ({ itemId: String(i._id), countedQuantity: Number(body.countedQuantity ?? i.quantity ?? 0) }));
    }
    const itemIds = counts.map((c) => String(c.itemId));
    const found = await InventoryItem.find({ _id: { $in: itemIds } }).lean() as any[];
    if (found.length !== new Set(itemIds).size) throw new NotFoundError('One or more inventory items were not found');
    const itemMap = new Map(found.map((i) => [String(i._id), i]));
    let totalDifference = 0;
    let discrepancy = false;
    for (const count of counts) {
      const item = itemMap.get(String(count.itemId));
      if (!item) throw new NotFoundError(`Inventory item ${count.itemId} not found`);
      const systemQuantity = Number(item.quantity || 0);
      const countedQuantity = Number(count.countedQuantity);
      if (!Number.isFinite(countedQuantity) || countedQuantity < 0) throw new BadRequestError('countedQuantity must be a non-negative number');
      const difference = countedQuantity - systemQuantity;
      if (difference !== 0) discrepancy = true;
      totalDifference += Math.abs(difference);
      items.push({ itemId: String(item._id), sku: item.sku, systemQuantity, countedQuantity, difference });
      if (body.apply === true && difference !== 0) {
        await InventoryItem.updateOne({ _id: item._id }, { $set: { quantity: countedQuantity } });
        await InventoryAdjustment.create({
          adjustmentNumber: newNumber('INVADJ'),
          itemId: item._id,
          type: 'ADJUSTMENT',
          quantity: difference,
          previousQuantity: systemQuantity,
          newQuantity: countedQuantity,
          reason: `Inventory reconciliation ${date}`,
          reference: body.notes,
          adjustedBy: actor.id,
        });
      }
    }
    const record = await InventoryReconciliation.create({
      date,
      hubId,
      branchId,
      status: discrepancy ? 'DISCREPANCY' : 'VERIFIED',
      items,
      totalDifference,
      notes: body.notes,
      countedBy: actor.id,
    });
    sendCreated(reply, view(record.toObject()), 'Inventory reconciliation recorded');
  });

  app.get('/:id', {
    schema: { tags: ['Inventory'], summary: 'Get inventory item' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const item = await InventoryItem.findById((request.params as any).id).lean();
    if (!item) throw new NotFoundError('Inventory item not found');
    const adjustments = await InventoryAdjustment.find({ itemId: (item as any)._id }).sort({ createdAt: -1 }).limit(50).lean();
    sendSuccess(reply, {
      ...view(item),
      adjustments: adjustments.map(view),
      lowStock: Number((item as any).quantity || 0) <= Number((item as any).reorderLevel || 0),
    });
  });

  app.put('/:id', {
    schema: { tags: ['Inventory'], summary: 'Update inventory item' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const item = await InventoryItem.findById((request.params as any).id).lean();
    if (!item) throw new NotFoundError('Inventory item not found');
    const body = (request.body || {}) as any;
    const update: Record<string, any> = {};
    for (const field of ['name', 'category', 'unit', 'reorderLevel', 'unitCost', 'hubId', 'branchId', 'location', 'status', 'notes', 'reservedQuantity']) {
      if (body[field] !== undefined) update[field] = body[field];
    }
    if (update.category) update.category = String(update.category).toUpperCase();
    if (update.status) update.status = String(update.status).toUpperCase();
    for (const field of ['reorderLevel', 'unitCost', 'reservedQuantity']) {
      if (update[field] !== undefined) update[field] = Number(update[field]);
    }
    const updated = await InventoryItem.findByIdAndUpdate((item as any)._id, { $set: update }, { new: true }).lean();
    sendSuccess(reply, view(updated), 'Inventory item updated');
  });

  app.delete('/:id', {
    schema: { tags: ['Inventory'], summary: 'Deactivate inventory item (soft delete)' },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, async (request, reply) => {
    const item = await InventoryItem.findById((request.params as any).id).lean();
    if (!item) throw new NotFoundError('Inventory item not found');
    const updated = await InventoryItem.findByIdAndUpdate((item as any)._id, { $set: { status: 'INACTIVE' } }, { new: true }).lean();
    sendSuccess(reply, view(updated), 'Inventory item deactivated');
  });
}
