import { FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { pickupShopService } from '../services/pickup-shop.service.js';
import { sendSuccess, sendPaginated, sendCreated } from '@core/utils/response.js';
import { zodValidationError } from '@core/utils/validation.js';
import { AuthUser } from '@core/types/index.js';

const shopBody = z.object({
  code: z.string().min(2).max(40).optional(),
  name: z.string().min(2).max(160),
  legalName: z.string().max(160).optional(),
  contactName: z.string().min(2).max(120),
  contactPhone: z.string().min(6).max(24),
  email: z.string().email().optional().or(z.literal('')),
  address: z.string().min(5).max(400),
  city: z.string().min(1).max(80),
  district: z.string().min(1).max(80),
  division: z.string().min(1).max(80),
  postalCode: z.string().max(12).optional(),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
  deliveryArea: z.record(z.string(), z.any()).optional(),
  openingHours: z.string().max(200).optional(),
  holidays: z.array(z.object({ date: z.string(), reason: z.string().optional() })).max(60).optional(),
  capacity: z.coerce.number().int().min(1).max(10000).optional(),
  maxHoldDays: z.coerce.number().int().min(1).max(60).optional(),
  commissionRate: z.coerce.number().min(0).max(100).optional(),
  notes: z.string().max(1000).optional(),
});

const shopUpdateBody = shopBody.partial().extend({
  status: z.enum(['ACTIVE', 'PAUSED', 'CLOSED']).optional(),
  isActive: z.boolean().optional(),
});

const statusBody = z.object({ status: z.enum(['ACTIVE', 'PAUSED', 'CLOSED']) });

const scanBody = z.object({
  trackingNumber: z.string().min(3).max(80),
  notes: z.string().max(500).optional(),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
});

const collectBody = scanBody.extend({
  pickupCode: z.string().min(4).max(12).optional(),
  idType: z.string().max(40).optional(),
  idNumber: z.string().min(3).max(40).optional(),
  codCollected: z.boolean().optional(),
  codAmount: z.coerce.number().min(0).optional(),
});

function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) throw zodValidationError(result.error);
  return result.data;
}

export class PickupShopController {
  async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await pickupShopService.list(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  async nearby(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await pickupShopService.nearby(request.query as any);
    sendSuccess(reply, data);
  }

  async stats(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    sendSuccess(reply, await pickupShopService.stats());
  }

  async getById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(reply, await pickupShopService.getById(id, request.user! as AuthUser));
  }

  async create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = parseBody(shopBody, request.body);
    const shop = await pickupShopService.create(data as any, request.user! as AuthUser);
    sendCreated(reply, shop, 'Pickup shop created');
  }

  async update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = parseBody(shopUpdateBody, request.body);
    const shop = await pickupShopService.update(id, data, request.user! as AuthUser);
    sendSuccess(reply, shop, 'Pickup shop updated');
  }

  async updateStatus(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const { status } = parseBody(statusBody, request.body);
    const shop = await pickupShopService.updateStatus(id, status, request.user! as AuthUser);
    sendSuccess(reply, shop, 'Pickup shop status updated');
  }

  async me(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    sendSuccess(reply, await pickupShopService.me(request.user! as AuthUser));
  }

  async updateMe(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const actor = request.user! as AuthUser;
    if (!actor.pickupShopId) {
      sendSuccess(reply, null);
      return;
    }
    const data = parseBody(shopUpdateBody, request.body);
    const shop = await pickupShopService.update(String(actor.pickupShopId), data, actor);
    sendSuccess(reply, shop, 'Shop profile updated');
  }

  async stock(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await pickupShopService.listStock(request.query as any, request.user! as AuthUser);
    sendPaginated(reply, result.data, result.meta);
  }

  async scans(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await pickupShopService.listScans(request.query as any, request.user! as AuthUser);
    sendPaginated(reply, result.data, result.meta);
  }

  async collections(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await pickupShopService.listCollections(request.query as any, request.user! as AuthUser);
    sendPaginated(reply, result.data, result.meta);
  }

  async intake(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = parseBody(scanBody, request.body);
    const result = await pickupShopService.scanIntake(data, request.user! as AuthUser);
    sendSuccess(reply, result, 'Parcel received at pickup shop');
  }

  async collect(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = parseBody(collectBody, request.body);
    const result = await pickupShopService.scanCollect(data, request.user! as AuthUser);
    sendSuccess(reply, result, 'Parcel collected by recipient');
  }

  async staff(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await pickupShopService.listStaff(request.user! as AuthUser);
    sendSuccess(reply, data);
  }
}
