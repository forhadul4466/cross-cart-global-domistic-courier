import { FastifyInstance } from 'fastify';
import { randomBytes } from 'node:crypto';
import { authenticate, authorize, sha256Hex } from '@core/middleware/auth.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@core/errors/index.js';
import { sendCreated, sendPaginated, sendSuccess } from '@core/utils/response.js';
import { UserRole, AuthUser } from '@core/types/index.js';
import { ApiKey, Webhook, WebhookDelivery } from '@dbmodels/models/index.js';
import { pageParams, pagedMeta } from '@core/utils/scope.js';

const ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.MERCHANT, UserRole.MERCHANT_STAFF] as const;
const ADMIN_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN] as const;

function isMerchantActor(user: AuthUser) {
  return user.role === UserRole.MERCHANT || user.role === UserRole.MERCHANT_STAFF;
}

function merchantScope(user: AuthUser, requested?: string): string | undefined {
  if (isMerchantActor(user)) {
    if (!user.merchantId) throw new ForbiddenError('Merchant account is not linked to a merchant profile');
    if (requested && String(requested) !== String(user.merchantId)) throw new ForbiddenError('Cannot access another merchant\'s developer settings');
    return String(user.merchantId);
  }
  return requested ? String(requested) : undefined;
}

function validateUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function keyView(doc: any, plaintext?: string) {
  return {
    id: doc._id,
    merchantId: doc.merchantId,
    label: doc.label,
    permissions: doc.permissions || [],
    lastUsedAt: doc.lastUsedAt || null,
    expiresAt: doc.expiresAt || null,
    isActive: doc.isActive,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    ...(plaintext ? { key: plaintext } : {}),
  };
}

function webhookView(doc: any, includeSecret = false) {
  const { secret, ...rest } = doc || {};
  return { ...rest, id: doc._id, ...(includeSecret ? { secret } : {}) };
}

export async function developerRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  // ---- API keys -----------------------------------------------------------
  app.get('/api-keys', {
    schema: { tags: ['Developer'], summary: 'List API keys' },
    preHandler: [authorize(...ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const merchantId = merchantScope(request.user as AuthUser, query.merchantId);
    const filter: Record<string, any> = {};
    if (merchantId) filter.merchantId = merchantId;
    if (query.isActive !== undefined && query.isActive !== '') filter.isActive = query.isActive === true || query.isActive === 'true';
    const [rows, total] = await Promise.all([
      ApiKey.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      ApiKey.countDocuments(filter),
    ]);
    sendPaginated(reply, rows.map((r: any) => keyView(r)), pagedMeta(total, page, limit));
  });

  app.post('/api-keys', {
    schema: { tags: ['Developer'], summary: 'Create a merchant API key (shown once)' },
    preHandler: [authorize(...ROLES)],
  }, async (request, reply) => {
    const body = (request.body || {}) as any;
    const merchantId = merchantScope(request.user as AuthUser, body.merchantId);
    if (!merchantId) throw new BadRequestError('merchantId is required');
    if (!body.label) throw new BadRequestError('label is required');
    const rawKey = `cc_${randomBytes(24).toString('hex')}`;
    const keyDoc = await ApiKey.create({
      merchantId,
      keyHash: sha256Hex(rawKey),
      label: String(body.label),
      permissions: Array.isArray(body.permissions) ? body.permissions.map(String) : body.permissions ? [String(body.permissions)] : ['*'],
      expiresAt: body.expiresAt ? new Date(body.expiresAt) : undefined,
      isActive: true,
    });
    sendCreated(reply, keyView(keyDoc.toObject(), rawKey), 'API key created — copy it now; it will not be shown again');
  });

  app.delete('/api-keys/:id', {
    schema: { tags: ['Developer'], summary: 'Revoke an API key' },
    preHandler: [authorize(...ROLES)],
  }, async (request, reply) => {
    const key = await ApiKey.findById((request.params as any).id).lean() as any;
    if (!key) throw new NotFoundError('API key not found');
    const merchantId = merchantScope(request.user as AuthUser, key.merchantId);
    if (merchantId && String(merchantId) !== String(key.merchantId)) throw new ForbiddenError('API key belongs to another merchant');
    const updated = await ApiKey.findByIdAndUpdate(key._id, { $set: { isActive: false } }, { new: true }).lean();
    sendSuccess(reply, keyView(updated), 'API key revoked');
  });

  // ---- Webhooks -----------------------------------------------------------
  app.get('/webhooks', {
    schema: { tags: ['Developer'], summary: 'List webhooks' },
    preHandler: [authorize(...ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const merchantId = merchantScope(request.user as AuthUser, query.merchantId);
    const filter: Record<string, any> = {};
    if (merchantId) filter.merchantId = merchantId;
    if (query.isActive !== undefined && query.isActive !== '') filter.isActive = query.isActive === true || query.isActive === 'true';
    const [rows, total] = await Promise.all([
      Webhook.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Webhook.countDocuments(filter),
    ]);
    sendPaginated(reply, rows.map((r: any) => webhookView(r)), pagedMeta(total, page, limit));
  });

  app.post('/webhooks', {
    schema: { tags: ['Developer'], summary: 'Create a webhook endpoint' },
    preHandler: [authorize(...ROLES)],
  }, async (request, reply) => {
    const body = (request.body || {}) as any;
    const merchantId = merchantScope(request.user as AuthUser, body.merchantId);
    if (!merchantId) throw new BadRequestError('merchantId is required');
    if (!body.url || !validateUrl(String(body.url))) throw new BadRequestError('A valid http(s) url is required');
    const events = Array.isArray(body.events) ? body.events.map(String) : body.events ? [String(body.events)] : ['*'];
    if (events.length === 0) throw new BadRequestError('At least one event subscription is required');
    const secret = body.secret ? String(body.secret) : `whsec_${randomBytes(24).toString('hex')}`;
    const hook = await Webhook.create({
      merchantId,
      url: String(body.url),
      secret,
      events,
      retryCount: body.retryCount !== undefined ? Number(body.retryCount) : 3,
      timeoutMs: body.timeoutMs !== undefined ? Number(body.timeoutMs) : 5000,
      isActive: body.isActive !== false,
    });
    sendCreated(reply, webhookView(hook.toObject(), true), 'Webhook created');
  });

  app.get('/webhooks/:id', {
    schema: { tags: ['Developer'], summary: 'Get webhook details' },
    preHandler: [authorize(...ROLES)],
  }, async (request, reply) => {
    const hook = await Webhook.findById((request.params as any).id).lean() as any;
    if (!hook) throw new NotFoundError('Webhook not found');
    const merchantId = merchantScope(request.user as AuthUser, hook.merchantId);
    if (merchantId && String(merchantId) !== String(hook.merchantId)) throw new ForbiddenError('Webhook belongs to another merchant');
    const recentDeliveries = await WebhookDelivery.find({ webhookId: hook._id }).sort({ createdAt: -1 }).limit(20).lean();
    sendSuccess(reply, { ...webhookView(hook), recentDeliveries: recentDeliveries.map((d: any) => ({ ...d, id: d._id })) });
  });

  app.put('/webhooks/:id', {
    schema: { tags: ['Developer'], summary: 'Update a webhook' },
    preHandler: [authorize(...ROLES)],
  }, async (request, reply) => {
    const hook = await Webhook.findById((request.params as any).id).lean() as any;
    if (!hook) throw new NotFoundError('Webhook not found');
    const merchantId = merchantScope(request.user as AuthUser, hook.merchantId);
    if (merchantId && String(merchantId) !== String(hook.merchantId)) throw new ForbiddenError('Webhook belongs to another merchant');
    const body = (request.body || {}) as any;
    const update: Record<string, any> = {};
    if (body.url !== undefined) {
      if (!validateUrl(String(body.url))) throw new BadRequestError('A valid http(s) url is required');
      update.url = String(body.url);
    }
    if (body.events !== undefined) update.events = Array.isArray(body.events) ? body.events.map(String) : [String(body.events)];
    if (body.isActive !== undefined) update.isActive = Boolean(body.isActive);
    if (body.retryCount !== undefined) update.retryCount = Number(body.retryCount);
    if (body.timeoutMs !== undefined) update.timeoutMs = Number(body.timeoutMs);
    const updated = await Webhook.findByIdAndUpdate(hook._id, { $set: update }, { new: true }).lean();
    sendSuccess(reply, webhookView(updated), 'Webhook updated');
  });

  app.delete('/webhooks/:id', {
    schema: { tags: ['Developer'], summary: 'Delete a webhook' },
    preHandler: [authorize(...ROLES)],
  }, async (request, reply) => {
    const hook = await Webhook.findById((request.params as any).id).lean() as any;
    if (!hook) throw new NotFoundError('Webhook not found');
    const merchantId = merchantScope(request.user as AuthUser, hook.merchantId);
    if (merchantId && String(merchantId) !== String(hook.merchantId)) throw new ForbiddenError('Webhook belongs to another merchant');
    await Webhook.deleteOne({ _id: hook._id });
    sendSuccess(reply, { id: hook._id, deleted: true }, 'Webhook deleted');
  });

  // ---- Developer logs -----------------------------------------------------
  app.get('/logs', {
    schema: { tags: ['Developer'], summary: 'Webhook delivery logs' },
    preHandler: [authorize(...ROLES)],
  }, async (request, reply) => {
    const query = (request.query || {}) as any;
    const { page, limit, skip } = pageParams(query);
    const merchantId = merchantScope(request.user as AuthUser, query.merchantId);
    const filter: Record<string, any> = {};
    if (query.webhookId) filter.webhookId = query.webhookId;
    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.event) filter.event = query.event;
    if (query.from || query.to) {
      filter.createdAt = {};
      if (query.from) filter.createdAt.$gte = new Date(query.from);
      if (query.to) filter.createdAt.$lte = new Date(query.to);
    }
    if (merchantId) {
      const hooks = await Webhook.find({ merchantId }).select('_id').lean();
      const allowed = hooks.map((h: any) => String(h._id));
      filter.webhookId = query.webhookId ? (allowed.includes(String(query.webhookId)) ? query.webhookId : '__none__') : { $in: allowed };
    }
    const [rows, total] = await Promise.all([
      WebhookDelivery.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      WebhookDelivery.countDocuments(filter),
    ]);
    sendPaginated(reply, rows.map((r: any) => ({ ...r, id: r._id })), pagedMeta(total, page, limit));
  });
}
