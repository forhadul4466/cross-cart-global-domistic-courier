import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { AudiencePricingController } from '../controllers/audience-pricing.controller.js';
import { ok, created, paginated, idParam, paginationQuery, str, num, bool, int } from '@core/utils/swagger.js';

const controller = new AudiencePricingController();

// Everyone who may VIEW audience pricing rules.
const PRICING_VIEWERS = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.SUPPORT_MANAGER,
  UserRole.SUPPORT_AGENT,
  UserRole.FINANCE_MANAGER,
  UserRole.FINANCE_AGENT,
];

// Staff who may CREATE / UPDATE / DELETE / bulk-edit rules.
const PRICING_WRITERS = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.SUPPORT_MANAGER,
  UserRole.FINANCE_MANAGER,
];

const audienceRuleSchema = {
  type: 'object',
  properties: {
    id: str('Rule ID'),
    audience: { type: 'string', enum: ['CUSTOMER', 'MERCHANT', 'HUB_BOOKING'] },
    name: str('Rule name'),
    description: str(),
    scope: { type: 'string', enum: ['GLOBAL', 'ZONE', 'MERCHANT', 'HUB', 'CUSTOMER_SPECIFIC'] },
    scopeId: str('merchantId / hubId / userId / zone'),
    zones: { type: 'array', items: str() },
    serviceType: { type: 'string', enum: ['STANDARD', 'EXPRESS', 'SAME_DAY', 'NEXT_DAY', 'ECONOMY'] },
    weightMin: num('Weight bracket start (kg)'),
    weightMax: num('Weight bracket end (kg)'),
    basePrice: num('Base price (৳)'),
    perKgRate: num('Per kg rate (৳)'),
    perKmRate: num('Per km rate (৳)'),
    codFeePct: num('COD fee percent'),
    codFeeMin: num('Minimum COD fee (৳)'),
    codFeeMax: num('Maximum COD fee (৳)'),
    pickupFee: num('Pickup fee (৳)'),
    deliveryFee: num('Delivery fee (৳)'),
    remoteSurcharge: num('Remote area surcharge (৳)'),
    fuelSurcharge: num('Fuel surcharge (৳)'),
    minCharge: num('Minimum charge (৳)'),
    maxCharge: num('Maximum charge (৳)'),
    vatPct: num('VAT percent'),
    discountPct: num('Discount percent'),
    priority: int('Lower number = matched first'),
    isActive: bool(),
    effectiveFrom: str('ISO date the rule starts applying'),
    effectiveTo: str('ISO date the rule stops applying'),
    createdBy: str(),
    updatedBy: str(),
    createdAt: str(),
    updatedAt: str(),
  },
};

const body = (required: string[]) => ({
  type: 'object',
  required,
  properties: {
    audience: { type: 'string', enum: ['CUSTOMER', 'MERCHANT', 'HUB_BOOKING'] },
    name: str(),
    description: str(),
    scope: { type: 'string', enum: ['GLOBAL', 'ZONE', 'MERCHANT', 'HUB', 'CUSTOMER_SPECIFIC'] },
    scopeId: str(),
    zones: { type: 'array', items: str() },
    serviceType: { type: 'string', enum: ['STANDARD', 'EXPRESS', 'SAME_DAY', 'NEXT_DAY', 'ECONOMY'] },
    weightMin: num(),
    weightMax: num(),
    basePrice: num(),
    perKgRate: num(),
    perKmRate: num(),
    codFeePct: num(),
    codFeeMin: num(),
    codFeeMax: num(),
    pickupFee: num(),
    deliveryFee: num(),
    remoteSurcharge: num(),
    fuelSurcharge: num(),
    minCharge: num(),
    maxCharge: num(),
    vatPct: num(),
    discountPct: num(),
    priority: int(),
    isActive: bool(),
    effectiveFrom: str(),
    effectiveTo: str(),
  },
});

const quoteQuery = {
  type: 'object',
  required: ['audience', 'weight'],
  properties: {
    audience: { type: 'string', enum: ['CUSTOMER', 'MERCHANT', 'HUB_BOOKING'] },
    merchantId: str(),
    hubId: str(),
    userId: str(),
    zone: str('Destination zone name'),
    weight: num('Billable weight (kg)'),
    length: num('Length (cm)'),
    width: num('Width (cm)'),
    height: num('Height (cm)'),
    distance: num('Distance (km)'),
    codAmount: num('COD amount (৳)'),
    serviceType: { type: 'string', enum: ['STANDARD', 'EXPRESS', 'SAME_DAY', 'NEXT_DAY', 'ECONOMY'] },
  },
};

const quoteSchema = {
  type: 'object',
  properties: {
    audience: str(),
    billableWeight: num(),
    actualWeight: num(),
    volumetricWeight: num(),
    basePrice: num(),
    weightCharge: num(),
    distanceCharge: num(),
    pickupFee: num(),
    deliveryFee: num(),
    remoteSurcharge: num(),
    fuelSurcharge: num(),
    discountAmount: num(),
    deliveryCharge: num(),
    codFee: num(),
    vatAmount: num(),
    totalCharge: num(),
    appliedRule: { type: 'object', additionalProperties: true },
    fallback: bool('True when no rule matched and the built-in default was used'),
    serviceMultiplier: num(),
  },
};

export async function audiencePricingRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  // Read access: admin + finance + support (all agent levels)
  app.get('/rules', {
    schema: {
      tags: ['Pricing'],
      summary: 'List audience pricing rules',
      description:
        'Paginated pricing rules filtered by audience (CUSTOMER / MERCHANT / HUB_BOOKING), scope, zone and service type',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          audience: str('CUSTOMER | MERCHANT | HUB_BOOKING'),
          scope: str('GLOBAL | ZONE | MERCHANT | HUB | CUSTOMER_SPECIFIC'),
          serviceType: str('STANDARD | EXPRESS | SAME_DAY | NEXT_DAY | ECONOMY'),
          isActive: str('true | false'),
          search: str('Search by rule name'),
        },
      },
      response: paginated(audienceRuleSchema),
    },
    preHandler: [authorize(...PRICING_VIEWERS)],
  }, controller.list.bind(controller));

  // Any authenticated user can get a price quote (customer portal rates page,
  // merchant quote calculator, hub panel).
  app.get('/rules/quote', {
    schema: {
      tags: ['Pricing'],
      summary: 'Price quote',
      description: 'Calculate a price for any audience using the unified quote engine',
      query: quoteQuery,
      response: ok(quoteSchema),
    },
  }, controller.quote.bind(controller));

  app.get('/rules/:id', {
    schema: {
      tags: ['Pricing'],
      summary: 'Get pricing rule',
      params: idParam,
      response: ok(audienceRuleSchema),
    },
    preHandler: [authorize(...PRICING_VIEWERS)],
  }, controller.getById.bind(controller));

  app.post('/rules', {
    schema: {
      tags: ['Pricing'],
      summary: 'Create pricing rule',
      description: 'Create a customer / merchant / hub-booking pricing rule (admin, support manager, finance manager)',
      body: body(['audience', 'name', 'basePrice']),
      response: created(audienceRuleSchema),
    },
    preHandler: [authorize(...PRICING_WRITERS)],
  }, controller.create.bind(controller));

  app.put('/rules/:id', {
    schema: {
      tags: ['Pricing'],
      summary: 'Update pricing rule',
      params: idParam,
      body: body([]),
      response: ok(audienceRuleSchema),
    },
    preHandler: [authorize(...PRICING_WRITERS)],
  }, controller.update.bind(controller));

  app.patch('/rules/:id/status', {
    schema: {
      tags: ['Pricing'],
      summary: 'Toggle pricing rule',
      params: idParam,
      body: { type: 'object', properties: { isActive: bool() }, required: ['isActive'] },
      response: ok(audienceRuleSchema),
    },
    preHandler: [authorize(...PRICING_WRITERS)],
  }, controller.toggle.bind(controller));

  app.delete('/rules/:id', {
    schema: {
      tags: ['Pricing'],
      summary: 'Delete pricing rule',
      params: idParam,
      response: ok(audienceRuleSchema),
    },
    preHandler: [authorize(...PRICING_WRITERS)],
  }, controller.remove.bind(controller));

  app.post('/rules/:id/duplicate', {
    schema: {
      tags: ['Pricing'],
      summary: 'Duplicate pricing rule',
      description: 'Copy an existing rule as an inactive draft (easy configuration)',
      params: idParam,
      response: created(audienceRuleSchema),
    },
    preHandler: [authorize(...PRICING_WRITERS)],
  }, controller.duplicate.bind(controller));

  app.post('/rules/bulk-update', {
    schema: {
      tags: ['Pricing'],
      summary: 'Bulk update pricing rules',
      description: 'Toggle status or change priority for many rules at once',
      body: {
        type: 'object',
        required: ['ids'],
        properties: {
          ids: { type: 'array', items: str() },
          isActive: bool(),
          priority: int(),
        },
      },
      response: ok({ matched: int(), modified: int() }),
    },
    preHandler: [authorize(...PRICING_WRITERS)],
  }, controller.bulkUpdate.bind(controller));

  app.post('/rules/preview', {
    schema: {
      tags: ['Pricing'],
      summary: 'Preview price',
      description: 'Test a price before/without saving a rule — same engine as live quotes',
      body: {
        type: 'object',
        required: ['audience', 'weight'],
        properties: quoteQuery.properties,
      },
      response: ok(quoteSchema),
    },
    preHandler: [authorize(...PRICING_VIEWERS)],
  }, controller.preview.bind(controller));
}
