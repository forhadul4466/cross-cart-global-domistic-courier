import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { PricingGovernanceController } from '../controllers/pricing-governance.controller.js';
import { ok, created, paginated, idParam, paginationQuery, str, num, int } from '@core/utils/swagger.js';

const controller = new PricingGovernanceController();

const READ_ROLES = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.FINANCE_MANAGER,
  UserRole.FINANCE_AGENT,
  UserRole.OPERATIONS_MANAGER,
  UserRole.SUPPORT_MANAGER,
] as const;

const MANAGE_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] as const;

const REQUEST_ROLES = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.FINANCE_MANAGER,
  UserRole.FINANCE_AGENT,
  UserRole.OPERATIONS_MANAGER,
] as const;

const looseObject = { type: 'object', additionalProperties: true } as const;
const looseList = paginated({ type: 'object', additionalProperties: true });

const promotionBody = {
  type: 'object',
  required: ['code', 'name', 'type'],
  properties: {
    code: str('Unique code, 3-32 characters A-Z 0-9 _ -'),
    name: str(),
    description: str(),
    type: { type: 'string', enum: ['PERCENTAGE', 'FIXED', 'FREE_DELIVERY'] },
    value: num(),
    appliesTo: { type: 'string', enum: ['DELIVERY_CHARGE', 'COD_FEE'] },
    audience: { type: 'string', enum: ['ALL', 'CUSTOMER', 'MERCHANT'] },
    merchantId: str('Restrict to one merchant'),
    zoneTypes: { type: 'array', items: { type: 'string', enum: ['LOCAL', 'IN_CITY', 'IN_DIVISION', 'OUT_OF_DIVISION'] } },
    serviceTypes: { type: 'array', items: str() },
    minOrderValue: num(),
    maxDiscount: num(),
    startsAt: str(),
    endsAt: str(),
    totalUsageLimit: int(),
    perMerchantLimit: int(),
    status: { type: 'string', enum: ['DRAFT', 'ACTIVE', 'PAUSED', 'EXPIRED'] },
  },
};

const ruleSchema = {
  type: 'object',
  required: ['zoneType', 'weightMin', 'weightMax', 'basePrice'],
  properties: {
    zoneType: { type: 'string', enum: ['LOCAL', 'IN_CITY', 'IN_DIVISION', 'OUT_OF_DIVISION'] },
    weightMin: num(),
    weightMax: num(),
    basePrice: num(),
    additionalWeightPrice: num(),
    codFeePct: num(),
    priority: int(),
  },
};

const changeBody = {
  type: 'object',
  required: ['merchantId', 'rules'],
  properties: {
    merchantId: str(),
    rules: { type: 'array', items: ruleSchema, minItems: 1 },
    reason: str('Why the price list should change'),
  },
};

export async function pricingGovernanceRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  // ---- Promotions ---------------------------------------------------------
  app.get('/promotions', {
    schema: {
      tags: ['Pricing Governance'],
      summary: 'List promotions',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          status: str('DRAFT | ACTIVE | PAUSED | EXPIRED'),
          type: str('PERCENTAGE | FIXED | FREE_DELIVERY'),
          merchantId: str(),
          search: str('Code or name'),
        },
      },
      response: looseList,
    },
    preHandler: [authorize(...READ_ROLES)],
  }, controller.listPromotions.bind(controller));

  app.post('/promotions', {
    schema: {
      tags: ['Pricing Governance'],
      summary: 'Create promotion',
      body: promotionBody,
      response: created(looseObject),
    },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, controller.createPromotion.bind(controller));

  app.post('/promotions/validate', {
    schema: {
      tags: ['Pricing Governance'],
      summary: 'Validate a promotion code against a quote',
      body: {
        type: 'object',
        required: ['code'],
        properties: {
          code: str(),
          audience: { type: 'string', enum: ['CUSTOMER', 'MERCHANT', 'SYSTEM'] },
          merchantId: str(),
          customerId: str(),
          zoneType: str(),
          serviceType: str(),
          deliveryCharge: num(),
          codFee: num(),
          orderValue: num(),
        },
      },
      response: ok(looseObject),
    },
  }, controller.validatePromotion.bind(controller));

  app.get('/promotions/:id', {
    schema: {
      tags: ['Pricing Governance'],
      summary: 'Get promotion',
      params: idParam,
      response: ok(looseObject),
    },
    preHandler: [authorize(...READ_ROLES)],
  }, controller.getPromotion.bind(controller));

  app.put('/promotions/:id', {
    schema: {
      tags: ['Pricing Governance'],
      summary: 'Update promotion',
      params: idParam,
      body: { ...promotionBody, required: [] },
      response: ok(looseObject),
    },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, controller.updatePromotion.bind(controller));

  app.patch('/promotions/:id/status', {
    schema: {
      tags: ['Pricing Governance'],
      summary: 'Change promotion status',
      params: idParam,
      body: {
        type: 'object',
        required: ['status'],
        properties: { status: { type: 'string', enum: ['DRAFT', 'ACTIVE', 'PAUSED', 'EXPIRED'] } },
      },
      response: ok(looseObject),
    },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, controller.changePromotionStatus.bind(controller));

  app.get('/promotions/:id/redemptions', {
    schema: {
      tags: ['Pricing Governance'],
      summary: 'List promotion redemptions',
      params: idParam,
      query: paginationQuery,
      response: looseList,
    },
    preHandler: [authorize(...READ_ROLES)],
  }, controller.listRedemptions.bind(controller));

  // ---- Manual price change approval --------------------------------------
  app.get('/pricing-changes', {
    schema: {
      tags: ['Pricing Governance'],
      summary: 'List manual pricing change requests',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          merchantId: str(),
          status: str('PENDING | APPROVED | REJECTED | WITHDRAWN'),
          requestedBy: str(),
        },
      },
      response: looseList,
    },
    preHandler: [authorize(...READ_ROLES)],
  }, controller.listChanges.bind(controller));

  app.post('/pricing-changes', {
    schema: {
      tags: ['Pricing Governance'],
      summary: 'Submit a manual pricing change for approval',
      body: changeBody,
      response: created(looseObject),
    },
    preHandler: [authorize(...REQUEST_ROLES)],
  }, controller.createChange.bind(controller));

  app.get('/pricing-changes/:id', {
    schema: {
      tags: ['Pricing Governance'],
      summary: 'Get a pricing change request',
      params: idParam,
      response: ok(looseObject),
    },
    preHandler: [authorize(...READ_ROLES)],
  }, controller.getChange.bind(controller));

  app.post('/pricing-changes/:id/approve', {
    schema: {
      tags: ['Pricing Governance'],
      summary: 'Approve and apply a pricing change',
      params: idParam,
      body: {
        type: 'object',
        properties: { reviewNote: str() },
      },
      response: ok(looseObject),
    },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, controller.approveChange.bind(controller));

  app.post('/pricing-changes/:id/reject', {
    schema: {
      tags: ['Pricing Governance'],
      summary: 'Reject a pricing change',
      params: idParam,
      body: {
        type: 'object',
        required: ['reviewNote'],
        properties: { reviewNote: str('Reason shown to the requester') },
      },
      response: ok(looseObject),
    },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, controller.rejectChange.bind(controller));

  app.post('/pricing-changes/:id/withdraw', {
    schema: {
      tags: ['Pricing Governance'],
      summary: 'Withdraw a pending pricing change',
      params: idParam,
      body: {
        type: 'object',
        properties: { reviewNote: str() },
      },
      response: ok(looseObject),
    },
    preHandler: [authorize(...REQUEST_ROLES)],
  }, controller.withdrawChange.bind(controller));

  // ---- Price versions -----------------------------------------------------
  app.get('/merchants/:merchantId/pricing/versions', {
    schema: {
      tags: ['Pricing Governance'],
      summary: 'List manual price-list versions for a merchant',
      query: paginationQuery,
      // Custom shape: data + meta + merchant.
    },
    preHandler: [authorize(...READ_ROLES)],
  }, controller.listVersions.bind(controller));

  app.get('/pricing-versions/:id', {
    schema: {
      tags: ['Pricing Governance'],
      summary: 'Get a price-list version',
      params: idParam,
      response: ok(looseObject),
    },
    preHandler: [authorize(...READ_ROLES)],
  }, controller.getVersion.bind(controller));

  app.post('/pricing-versions/:id/restore', {
    schema: {
      tags: ['Pricing Governance'],
      summary: 'Restore a price-list version',
      params: idParam,
      response: ok(looseObject),
    },
    preHandler: [authorize(...MANAGE_ROLES)],
  }, controller.restoreVersion.bind(controller));
}
