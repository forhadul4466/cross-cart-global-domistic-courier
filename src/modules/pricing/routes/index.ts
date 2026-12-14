import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { PricingController } from '../controllers/pricing.controller.js';
import { ok, created, paginated, idParam, paginationQuery, str, num, int, bool, query } from '@core/utils/swagger.js';

const controller = new PricingController();

const pricingRuleSchema = {
  type: 'object',
  properties: {
    id: str('Pricing rule ID'),
    name: str('Rule name'),
    type: { type: 'string', enum: ['WEIGHT', 'DISTANCE', 'COD', 'VALUE', 'ZONE'] },
    baseRate: num('Base rate'),
    perUnitRate: num('Per unit rate'),
    minCharge: num('Minimum charge'),
    maxCharge: num('Maximum charge'),
    zones: { type: 'array', items: str() },
    isActive: bool(),
    priority: int(),
    description: str(),
    createdAt: str(),
    updatedAt: str(),
  },
};

const quoteQuery = query({
  weight: num('Parcel weight (kg)'),
  distance: num('Delivery distance (km)'),
  codAmount: num('Cash on delivery amount'),
  declaredValue: num('Declared value'),
  zone: str('Zone name'),
});

const quoteSchema = {
  type: 'object',
  properties: {
    weight: num(),
    distance: num(),
    codAmount: num(),
    declaredValue: num(),
    zone: str(),
    weightCharge: num(),
    distanceCharge: num(),
    deliveryCharge: num(),
    codFee: num(),
    vatAmount: num(),
    totalCharge: num(),
    appliedRules: { type: 'object', additionalProperties: true },
  },
};

const body = (required: string[]) => ({
  type: 'object',
  required,
  properties: {
    name: str(),
    type: { type: 'string', enum: ['WEIGHT', 'DISTANCE', 'COD', 'VALUE', 'ZONE'] },
    baseRate: num(),
    perUnitRate: num(),
    minCharge: num(),
    maxCharge: num(),
    zones: { type: 'array', items: str() },
    isActive: bool(),
    priority: int(),
    description: str(),
  },
});

export async function pricingRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.get('/', {
    schema: {
      tags: ['Pricing'],
      summary: 'List pricing rules',
      description: 'Paginated list of global delivery pricing rules (admin)',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          type: str('Filter by rule type'),
          isActive: str('Filter by active status'),
          search: str('Search by rule name'),
        },
      },
      response: paginated(pricingRuleSchema),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.list.bind(controller));

  app.get('/quote', {
    schema: {
      tags: ['Pricing'],
      summary: 'Quote pricing',
      description: 'Calculate delivery cost from global pricing rules',
      query: quoteQuery,
      response: ok(quoteSchema),
    },
  }, controller.quote.bind(controller));

  app.get('/:id', {
    schema: {
      tags: ['Pricing'],
      summary: 'Get pricing rule',
      params: idParam,
      response: ok(pricingRuleSchema),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.getById.bind(controller));

  app.post('/', {
    schema: {
      tags: ['Pricing'],
      summary: 'Create pricing rule',
      description: 'Create a new global pricing rule (admin)',
      body: body(['name', 'type', 'baseRate']),
      response: created(pricingRuleSchema),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.create.bind(controller));

  app.put('/:id', {
    schema: {
      tags: ['Pricing'],
      summary: 'Update pricing rule',
      params: idParam,
      body: body([]),
      response: ok(pricingRuleSchema),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.update.bind(controller));

  app.patch('/:id/status', {
    schema: {
      tags: ['Pricing'],
      summary: 'Toggle pricing rule status',
      params: idParam,
      body: { type: 'object', properties: { isActive: bool() }, required: ['isActive'] },
      response: ok(pricingRuleSchema),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.toggle.bind(controller));

  app.delete('/:id', {
    schema: {
      tags: ['Pricing'],
      summary: 'Delete pricing rule',
      params: idParam,
      response: ok(pricingRuleSchema),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.remove.bind(controller));
}
