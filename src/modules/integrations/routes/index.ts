import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { z } from 'zod';
import { IntegrationsController } from '../controllers/integrations.controller.js';
import { ok, created } from '@core/utils/swagger.js';

/**
 * Integrations routes (mounted at /api/v1/integrations in src/index.ts).
 *
 * Auth pattern (identical to the other modules): `authenticate` is registered
 * as a preHandler hook on the whole plugin; per-route `authorize(...)` lists
 * the allowed roles (SUPER_ADMIN has an implicit bypass), and merchant-level
 * ownership is enforced again inside the services for defense in depth.
 */

const controller = new IntegrationsController();

const merchantOnly = authorize(UserRole.MERCHANT, UserRole.MERCHANT_STAFF);
// Connection owner endpoints may also be reached by platform admins.
const connectionOwner = authorize(UserRole.MERCHANT, UserRole.MERCHANT_STAFF, UserRole.ADMIN);
const adminOnly = authorize(UserRole.ADMIN);
const courierStaff = authorize(UserRole.MERCHANT, UserRole.MERCHANT_STAFF, UserRole.ADMIN);

// Shopify connection body: persistent Admin API access token.
const shopifyConnectSchema = z.object({
  storeUrl: z.string().min(4).max(255),
  accessToken: z.string().min(8).max(255),
  webhookSecret: z.string().max(255).optional(),
});

// WooCommerce connection body: REST v3 consumer key/secret pair.
const wooConnectSchema = z.object({
  storeUrl: z.string().min(4).max(255),
  consumerKey: z.string().min(8).max(255),
  consumerSecret: z.string().min(8).max(255),
  webhookSecret: z.string().max(255).optional(),
});

const convertSchema = (schema: any) => z.toJSONSchema(schema, { target: 'draft-7', io: 'input' });

export async function integrationsRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  // ---- storefront connections ------------------------------------------

  app.post('/shopify/connect', {
    preHandler: [merchantOnly],
    schema: {
      tags: ['Integrations'],
      summary: 'Connect a Shopify store',
      description: 'Save Shopify Admin API credentials for order import (merchant scoped)',
      body: convertSchema(shopifyConnectSchema),
      response: created(),
    },
  }, controller.connectShopify.bind(controller));

  app.post('/woocommerce/connect', {
    preHandler: [merchantOnly],
    schema: {
      tags: ['Integrations'],
      summary: 'Connect a WooCommerce store',
      description: 'Save WooCommerce REST v3 consumer credentials for order import (merchant scoped)',
      body: convertSchema(wooConnectSchema),
      response: created(),
    },
  }, controller.connectWooCommerce.bind(controller));

  app.get('/', {
    preHandler: [merchantOnly],
    schema: {
      tags: ['Integrations'],
      summary: 'List own integrations',
      description: 'The calling merchant\'s storefront connections',
      response: ok({ type: 'array', items: { type: 'object', additionalProperties: true } }),
    },
  }, controller.list.bind(controller));

  // Admin listing must be registered BEFORE /:id so Fastify does not treat
  // "admin" as a connection id.
  app.get('/admin', {
    preHandler: [adminOnly],
    schema: {
      tags: ['Integrations'],
      summary: 'List all integrations (admin)',
      description: 'Paginated list of every storefront connection (ADMIN / SUPER_ADMIN)',
      query: {
        type: 'object',
        properties: {
          page: { type: 'number' },
          limit: { type: 'number' },
          provider: { type: 'string' },
          merchantId: { type: 'string' },
          status: { type: 'string' },
        },
      },
      response: ok(),
    },
  }, controller.adminList.bind(controller));

  app.get('/:id', {
    preHandler: [connectionOwner],
    schema: {
      tags: ['Integrations'],
      summary: 'Get integration connection',
      response: ok(),
    },
  }, controller.getById.bind(controller));

  app.delete('/:id', {
    preHandler: [connectionOwner],
    schema: {
      tags: ['Integrations'],
      summary: 'Delete integration connection',
      response: ok(),
    },
  }, controller.remove.bind(controller));

  app.post('/:id/sync', {
    preHandler: [connectionOwner],
    schema: {
      tags: ['Integrations'],
      summary: 'Trigger a manual sync',
      description: 'Import storefront orders created/updated since the last sync (also invoked by cron)',
      response: ok(),
    },
  }, controller.sync.bind(controller));

  app.get('/:id/sync-logs', {
    preHandler: [connectionOwner],
    schema: {
      tags: ['Integrations'],
      summary: 'Sync logs',
      description: 'Paginated per-order sync results for a connection',
      query: {
        type: 'object',
        properties: {
          page: { type: 'number' },
          limit: { type: 'number' },
          status: { type: 'string' },
        },
      },
      response: ok(),
    },
  }, controller.syncLogs.bind(controller));

  // ---- courier partner bookings ----------------------------------------

  app.get('/couriers/providers', {
    schema: {
      tags: ['Integrations'],
      summary: 'Courier provider configuration matrix',
      response: ok(),
    },
  }, controller.courierProviders.bind(controller));

  // Static routes before /couriers/:provider/... are fine here because the
  // paths differ in depth, but "links" is named explicitly to stay readable.
  app.get('/couriers/links', {
    preHandler: [courierStaff],
    schema: {
      tags: ['Integrations'],
      summary: 'Courier booking links',
      description: 'List ParcelCourierLink records for a parcel (ownership enforced)',
      query: {
        type: 'object',
        required: ['parcelId'],
        properties: {
          parcelId: { type: 'string' },
          provider: { type: 'string' },
          page: { type: 'number' },
          limit: { type: 'number' },
        },
      },
      response: ok(),
    },
  }, controller.courierLinks.bind(controller));

  app.post('/couriers/:provider/book', {
    preHandler: [courierStaff],
    schema: {
      tags: ['Integrations'],
      summary: 'Book a parcel with a courier partner',
      description: 'Create a consignment with PATHAO / STEADFAST / REDX for the given parcel',
      params: {
        type: 'object',
        required: ['provider'],
        properties: { provider: { type: 'string' } },
      },
      body: {
        type: 'object',
        required: ['parcelId'],
        properties: { parcelId: { type: 'string' } },
      },
      response: created(),
    },
  }, controller.bookCourier.bind(controller));

  app.post('/couriers/:provider/status', {
    preHandler: [courierStaff],
    schema: {
      tags: ['Integrations'],
      summary: 'Refresh courier status',
      description: 'Query the courier partner for the parcel consignment status',
      params: {
        type: 'object',
        required: ['provider'],
        properties: { provider: { type: 'string' } },
      },
      body: {
        type: 'object',
        required: ['parcelId'],
        properties: { parcelId: { type: 'string' } },
      },
      response: ok(),
    },
  }, controller.courierStatus.bind(controller));
}
