import { FastifyPluginAsync } from 'fastify';
import { authenticate, authorize, requirePermission } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { SYSTEM_PERMISSIONS } from '@core/constants/index.js';
import { PickupShopController } from '../controllers/pickup-shop.controller.js';
import { ok, paginated, idParam, paginationQuery, str, num } from '@core/utils/swagger.js';

const controller = new PickupShopController();

const VIEW_ROLES = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.SUPPORT_MANAGER,
  UserRole.SUPPORT_AGENT,
  UserRole.PICKUP_SHOP_MANAGER,
  UserRole.PICKUP_SHOP_STAFF,
] as const;

const MANAGE_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN] as const;

const SCAN_ROLES = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.PICKUP_SHOP_MANAGER,
  UserRole.PICKUP_SHOP_STAFF,
] as const;

const shopSchema = {
  type: 'object',
  properties: {
    id: str('Pickup shop ID'),
    code: str('Unique shop code'),
    name: str(),
    legalName: str(),
    contactName: str(),
    contactPhone: str(),
    email: str(),
    address: str(),
    city: str(),
    district: str(),
    division: str(),
    postalCode: str(),
    latitude: num(),
    longitude: num(),
    openingHours: str(),
    capacity: { type: 'integer' },
    maxHoldDays: { type: 'integer' },
    status: { type: 'string', enum: ['ACTIVE', 'PAUSED', 'CLOSED'] },
    stockCount: { type: 'integer' },
    isActive: { type: 'boolean' },
    createdAt: str(),
    updatedAt: str(),
  },
};

const scanSchema = {
  type: 'object',
  properties: {
    id: str(),
    shopId: str(),
    parcelId: str(),
    trackingNumber: str(),
    action: { type: 'string', enum: ['INTAKE', 'COLLECTION', 'RETURN', 'STOCK_COUNT'] },
    scannedBy: str(),
    idVerified: { type: 'boolean' },
    idType: str(),
    idNumberMasked: str(),
    pickupCodeUsed: { type: 'boolean' },
    codAmount: num(),
    notes: str(),
    scannedAt: str(),
  },
};

const listQuery = {
  ...paginationQuery,
  properties: {
    ...paginationQuery.properties,
    status: str('Filter by status'),
    district: str('Filter by district'),
    division: str('Filter by division'),
    city: str('Filter by city'),
    search: str('Search name / code / phone / address'),
  },
};

export const pickupShopRoutes: FastifyPluginAsync = async (app) => {
  // Public counter locator. Must stay unauthenticated so checkout and the
  // public tracking site can show nearby collection points.
  app.get('/nearby', {
    schema: {
      tags: ['Pickup Shops'],
      summary: 'Find nearby pickup shops',
      description: 'Active collection points filtered by district/city or sorted by distance from latitude/longitude.',
      query: {
        type: 'object',
        properties: {
          district: str(),
          division: str(),
          city: str(),
          search: str(),
          latitude: num(),
          longitude: num(),
          limit: { type: 'integer', minimum: 1, maximum: 50 },
        },
      },
      response: ok({ type: 'array', items: shopSchema }),
    },
  }, controller.nearby.bind(controller));

  app.get('/', {
    schema: {
      tags: ['Pickup Shops'],
      summary: 'List pickup shops',
      description: 'Paginated pickup shop directory with live stock counts.',
      query: listQuery,
      response: paginated(shopSchema),
    },
    preHandler: [authenticate, authorize(...VIEW_ROLES), requirePermission(SYSTEM_PERMISSIONS.PICKUP_SHOPS_READ)],
  }, controller.list.bind(controller));

  app.get('/stats', {
    schema: {
      tags: ['Pickup Shops'],
      summary: 'Pickup shop network stats',
      response: ok({
        total: { type: 'integer' },
        active: { type: 'integer' },
        paused: { type: 'integer' },
        closed: { type: 'integer' },
        inStock: { type: 'integer' },
        intakeToday: { type: 'integer' },
        collectionToday: { type: 'integer' },
        codInStock: num(),
      }),
    },
    preHandler: [authenticate, authorize(...VIEW_ROLES), requirePermission(SYSTEM_PERMISSIONS.PICKUP_SHOPS_READ)],
  }, controller.stats.bind(controller));

  app.get('/me', {
    schema: {
      tags: ['Pickup Shops'],
      summary: 'My pickup shop',
      description: 'Shop profile, live stock count, today\'s scans and recent activity.',
      response: ok({ shop: shopSchema, recentScans: { type: 'array', items: scanSchema } }),
    },
    preHandler: [authenticate, authorize(...VIEW_ROLES), requirePermission(SYSTEM_PERMISSIONS.PICKUP_SHOPS_READ)],
  }, controller.me.bind(controller));

  app.put('/me', {
    schema: {
      tags: ['Pickup Shops'],
      summary: 'Update my pickup shop profile',
      response: ok(shopSchema),
    },
    preHandler: [authenticate, authorize(...MANAGE_ROLES, UserRole.PICKUP_SHOP_MANAGER), requirePermission(SYSTEM_PERMISSIONS.PICKUP_SHOPS_MANAGE)],
  }, controller.updateMe.bind(controller));

  app.get('/me/stock', {
    schema: {
      tags: ['Pickup Shops'],
      summary: 'Parcels currently in stock',
      query: {
        ...paginationQuery,
        properties: { ...paginationQuery.properties, search: str('Tracking number / recipient') },
      },
      response: paginated({
        type: 'object',
        properties: {
          id: str(),
          trackingNumber: str(),
          status: str(),
          recipientName: str(),
          recipientPhone: str(),
          recipientAddress: str(),
          recipientCity: str(),
          recipientDistrict: str(),
          codAmount: num(),
          paymentMethod: str(),
          paymentStatus: str(),
          pickupShopStatus: str(),
          pickupShopIntakeAt: str(),
          createdAt: str(),
        },
      }),
    },
    preHandler: [authenticate, authorize(...VIEW_ROLES), requirePermission(SYSTEM_PERMISSIONS.PICKUP_SHOPS_READ)],
  }, controller.stock.bind(controller));

  app.get('/me/scans', {
    schema: {
      tags: ['Pickup Shops'],
      summary: 'My shop scan history',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          action: str('INTAKE | COLLECTION | RETURN | STOCK_COUNT'),
          from: str('ISO date'),
          to: str('ISO date'),
        },
      },
      response: paginated(scanSchema),
    },
    preHandler: [authenticate, authorize(...VIEW_ROLES), requirePermission(SYSTEM_PERMISSIONS.PICKUP_SHOPS_READ)],
  }, controller.scans.bind(controller));

  app.get('/me/collections', {
    schema: {
      tags: ['Pickup Shops'],
      summary: 'Collected parcels',
      query: {
        ...paginationQuery,
        properties: { ...paginationQuery.properties, from: str('ISO date'), to: str('ISO date') },
      },
      response: paginated({
        type: 'object',
        properties: {
          id: str(),
          trackingNumber: str(),
          status: str(),
          recipientName: str(),
          recipientPhone: str(),
          pickupShopStatus: str(),
          pickupShopCollectedAt: str(),
          pickupShopCollectedBy: str(),
          codAmount: num(),
          paymentMethod: str(),
          paymentStatus: str(),
          deliveredAt: str(),
        },
      }),
    },
    preHandler: [authenticate, authorize(...VIEW_ROLES), requirePermission(SYSTEM_PERMISSIONS.PICKUP_SHOPS_READ)],
  }, controller.collections.bind(controller));

  app.post('/me/intake', {
    schema: {
      tags: ['Pickup Shops'],
      summary: 'Scan parcel into the shop',
      description: 'Stores an arriving parcel, issues a 6-digit collection code and notifies the recipient.',
      body: {
        type: 'object',
        required: ['trackingNumber'],
        properties: {
          trackingNumber: str(),
          notes: str(),
          latitude: num(),
          longitude: num(),
        },
      },
      response: ok({
        scan: str(),
        pickupCode: str(),
        parcel: { type: 'object', additionalProperties: true },
      }),
    },
    preHandler: [authenticate, authorize(...SCAN_ROLES), requirePermission(SYSTEM_PERMISSIONS.PICKUP_SHOPS_SCAN)],
  }, controller.intake.bind(controller));

  app.post('/me/collect', {
    schema: {
      tags: ['Pickup Shops'],
      summary: 'Hand a parcel to the recipient',
      description: 'Verifies the pickup code or photo ID, records COD cash, marks the parcel delivered and updates stock.',
      body: {
        type: 'object',
        required: ['trackingNumber'],
        properties: {
          trackingNumber: str(),
          pickupCode: str('6-digit code issued at intake'),
          idType: str('NID / Passport / Driving licence'),
          idNumber: str('Recipient ID number (masked in storage)'),
          codCollected: { type: 'boolean', description: 'Must be true when COD is due' },
          codAmount: num(),
          notes: str(),
          latitude: num(),
          longitude: num(),
        },
      },
      response: ok({
        scan: str(),
        codAmount: num(),
        parcel: { type: 'object', additionalProperties: true },
      }),
    },
    preHandler: [authenticate, authorize(...SCAN_ROLES), requirePermission(SYSTEM_PERMISSIONS.PICKUP_SHOPS_SCAN)],
  }, controller.collect.bind(controller));

  app.get('/me/staff', {
    schema: {
      tags: ['Pickup Shops'],
      summary: 'Shop staff directory',
      response: ok({
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: str(),
            fullName: str(),
            phone: str(),
            email: str(),
            role: str(),
            isActive: { type: 'boolean' },
            lastLoginAt: str(),
            createdAt: str(),
          },
        },
      }),
    },
    preHandler: [authenticate, authorize(...VIEW_ROLES), requirePermission(SYSTEM_PERMISSIONS.PICKUP_SHOPS_READ)],
  }, controller.staff.bind(controller));

  app.get('/:id', {
    schema: {
      tags: ['Pickup Shops'],
      summary: 'Get pickup shop',
      params: idParam,
      response: ok({ shop: shopSchema, recentScans: { type: 'array', items: scanSchema } }),
    },
    preHandler: [authenticate, authorize(...VIEW_ROLES), requirePermission(SYSTEM_PERMISSIONS.PICKUP_SHOPS_READ)],
  }, controller.getById.bind(controller));

  app.post('/', {
    schema: {
      tags: ['Pickup Shops'],
      summary: 'Create pickup shop',
      body: {
        type: 'object',
        required: ['name', 'contactName', 'contactPhone', 'address', 'city', 'district', 'division'],
        properties: {
          code: str('Optional unique code; generated when omitted'),
          name: str(),
          legalName: str(),
          contactName: str(),
          contactPhone: str(),
          email: str(),
          address: str(),
          city: str(),
          district: str(),
          division: str(),
          postalCode: str(),
          latitude: num(),
          longitude: num(),
          openingHours: str(),
          capacity: { type: 'integer' },
          maxHoldDays: { type: 'integer' },
          commissionRate: num(),
          notes: str(),
        },
      },
      response: ok(shopSchema),
    },
    preHandler: [authenticate, authorize(...MANAGE_ROLES), requirePermission(SYSTEM_PERMISSIONS.PICKUP_SHOPS_MANAGE)],
  }, controller.create.bind(controller));

  app.put('/:id', {
    schema: {
      tags: ['Pickup Shops'],
      summary: 'Update pickup shop',
      params: idParam,
      body: { type: 'object', additionalProperties: true },
      response: ok(shopSchema),
    },
    preHandler: [authenticate, authorize(...MANAGE_ROLES, UserRole.PICKUP_SHOP_MANAGER), requirePermission(SYSTEM_PERMISSIONS.PICKUP_SHOPS_MANAGE)],
  }, controller.update.bind(controller));

  app.patch('/:id/status', {
    schema: {
      tags: ['Pickup Shops'],
      summary: 'Activate / pause / close a pickup shop',
      params: idParam,
      body: { type: 'object', required: ['status'], properties: { status: { type: 'string', enum: ['ACTIVE', 'PAUSED', 'CLOSED'] } } },
      response: ok(shopSchema),
    },
    preHandler: [authenticate, authorize(...MANAGE_ROLES), requirePermission(SYSTEM_PERMISSIONS.PICKUP_SHOPS_MANAGE)],
  }, controller.updateStatus.bind(controller));
};
