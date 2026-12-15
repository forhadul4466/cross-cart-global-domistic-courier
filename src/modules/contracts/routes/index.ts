import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { ContractsController } from '../controllers/contracts.controller.js';
import { ok, created, paginated, idParam, paginationQuery, str, num, bool } from '@core/utils/swagger.js';

const controller = new ContractsController();

const READ_ROLES = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.FINANCE_MANAGER,
  UserRole.FINANCE_AGENT,
  UserRole.SUPPORT_MANAGER,
] as const;

const WRITE_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] as const;

const CRM_ROLES = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.SUPPORT_MANAGER,
  UserRole.SUPPORT_AGENT,
] as const;

const contractSchema = {
  type: 'object',
  properties: {
    id: str('Contract ID'),
    contractNumber: str(),
    merchantId: str(),
    title: str(),
    status: { type: 'string', enum: ['DRAFT', 'PENDING_SIGNATURE', 'ACTIVE', 'EXPIRED', 'TERMINATED'] },
    startDate: str(),
    endDate: str(),
    autoRenew: bool(),
    paymentTerms: { type: 'string', enum: ['PREPAID', 'NET_7', 'NET_15', 'NET_30', 'NET_45', 'NET_60'] },
    creditLimit: num(),
    billingCycle: { type: 'string', enum: ['WEEKLY', 'MONTHLY'] },
    volumeCommitment: num(),
    discountPct: num(),
    rateCardId: str(),
    documentUrl: str(),
    notes: str(),
    signedAt: str(),
    terminatedAt: str(),
    terminationReason: str(),
    merchant: { type: 'object', nullable: true, additionalProperties: true },
    rateCard: { type: 'object', nullable: true, additionalProperties: true },
    createdAt: str(),
    updatedAt: str(),
  },
};

const contractBody = {
  type: 'object',
  required: ['merchantId', 'title'],
  properties: {
    merchantId: str(),
    contractNumber: str('Optional; generated when omitted'),
    title: str(),
    status: { type: 'string', enum: ['DRAFT', 'PENDING_SIGNATURE', 'ACTIVE', 'EXPIRED', 'TERMINATED'] },
    startDate: str(),
    endDate: str(),
    autoRenew: bool(),
    paymentTerms: { type: 'string', enum: ['PREPAID', 'NET_7', 'NET_15', 'NET_30', 'NET_45', 'NET_60'] },
    creditLimit: num(),
    billingCycle: { type: 'string', enum: ['WEEKLY', 'MONTHLY'] },
    volumeCommitment: num(),
    discountPct: num(),
    rateCardId: str(),
    documentUrl: str(),
    notes: str(),
  },
};

const rateCardRuleSchema = {
  type: 'object',
  required: ['zoneType', 'weightMin', 'weightMax', 'basePrice'],
  properties: {
    zoneType: { type: 'string', enum: ['LOCAL', 'IN_CITY', 'IN_DIVISION', 'OUT_OF_DIVISION'] },
    weightMin: num(),
    weightMax: num(),
    basePrice: num(),
    additionalWeightPrice: num(),
    codFeePct: num(),
    priority: num(),
  },
};

const rateCardSchema = {
  type: 'object',
  properties: {
    id: str(),
    name: str(),
    description: str(),
    status: { type: 'string', enum: ['DRAFT', 'ACTIVE', 'ARCHIVED'] },
    effectiveFrom: str(),
    effectiveTo: str(),
    currency: str(),
    discountPct: num(),
    minCharge: num(),
    totalRules: num(),
    rules: { type: 'array', items: rateCardRuleSchema },
    createdAt: str(),
    updatedAt: str(),
  },
};

const rateCardBody = {
  type: 'object',
  required: ['name'],
  properties: {
    name: str(),
    description: str(),
    status: { type: 'string', enum: ['DRAFT', 'ACTIVE', 'ARCHIVED'] },
    effectiveFrom: str(),
    effectiveTo: str(),
    currency: str(),
    discountPct: num(),
    minCharge: num(),
    rules: { type: 'array', items: rateCardRuleSchema },
  },
};

const crmSchema = {
  type: 'object',
  properties: {
    id: str(),
    merchantId: str(),
    type: { type: 'string', enum: ['CALL', 'EMAIL', 'MEETING', 'NOTE', 'COMPLAINT', 'FOLLOW_UP'] },
    subject: str(),
    body: str(),
    outcome: str(),
    contactName: str(),
    contactPhone: str(),
    followUpAt: str(),
    createdAt: str(),
    updatedAt: str(),
  },
};

const crmBody = {
  type: 'object',
  required: ['subject'],
  properties: {
    type: { type: 'string', enum: ['CALL', 'EMAIL', 'MEETING', 'NOTE', 'COMPLAINT', 'FOLLOW_UP'] },
    subject: str(),
    body: str(),
    outcome: str(),
    contactName: str(),
    contactPhone: str(),
    followUpAt: str(),
  },
};

export async function contractsRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  // ---------------------------------------------------------- merchant self-service

  app.get('/me/contracts', {
    schema: {
      tags: ['Contracts'],
      summary: 'My contracts',
      description: 'List the signed-in merchant’s contracts',
      query: paginationQuery,
      response: paginated(contractSchema),
    },
    preHandler: [authorize(UserRole.MERCHANT)],
  }, controller.myContracts.bind(controller));

  app.get('/me/credit', {
    schema: {
      tags: ['Contracts'],
      summary: 'My credit position',
      description: 'Credit limit, exposure, available credit and contract terms for the signed-in merchant',
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.MERCHANT)],
  }, controller.myCredit.bind(controller));

  // ---------------------------------------------------------------- contracts

  app.get('/stats', {
    schema: {
      tags: ['Contracts'],
      summary: 'Contract and credit statistics',
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...READ_ROLES)],
  }, controller.stats.bind(controller));

  app.get('/', {
    schema: {
      tags: ['Contracts'],
      summary: 'List merchant contracts',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          merchantId: str(),
          status: str(),
          paymentTerms: str(),
          search: str(),
          expiringDays: num(),
        },
      },
      response: paginated(contractSchema),
    },
    preHandler: [authorize(...READ_ROLES)],
  }, controller.list.bind(controller));

  app.post('/', {
    schema: {
      tags: ['Contracts'],
      summary: 'Create a merchant contract',
      description: 'Commercial terms, credit limit, payment terms and optional rate-card assignment',
      body: contractBody,
      response: created({ contract: contractSchema, credit: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(...WRITE_ROLES)],
  }, controller.create.bind(controller));

  app.get('/:id', {
    schema: {
      tags: ['Contracts'],
      summary: 'Get a contract',
      params: idParam,
      response: ok({ contract: contractSchema, credit: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(...READ_ROLES)],
  }, controller.getById.bind(controller));

  app.put('/:id', {
    schema: {
      tags: ['Contracts'],
      summary: 'Update a contract',
      params: idParam,
      body: { ...contractBody, required: [] },
      response: ok({ contract: contractSchema, credit: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(...WRITE_ROLES)],
  }, controller.update.bind(controller));

  app.patch('/:id/status', {
    schema: {
      tags: ['Contracts'],
      summary: 'Change contract status',
      params: idParam,
      body: {
        type: 'object',
        required: ['status'],
        properties: {
          status: { type: 'string', enum: ['DRAFT', 'PENDING_SIGNATURE', 'ACTIVE', 'EXPIRED', 'TERMINATED'] },
          reason: str(),
        },
      },
      response: ok({ contract: contractSchema, credit: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(...WRITE_ROLES)],
  }, controller.changeStatus.bind(controller));

  app.post('/:id/renew', {
    schema: {
      tags: ['Contracts'],
      summary: 'Renew or extend a contract',
      params: idParam,
      body: {
        type: 'object',
        required: ['endDate'],
        properties: {
          startDate: str(),
          endDate: str(),
          creditLimit: num(),
          paymentTerms: { type: 'string', enum: ['PREPAID', 'NET_7', 'NET_15', 'NET_30', 'NET_45', 'NET_60'] },
        },
      },
      response: ok({ contract: contractSchema, credit: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(...WRITE_ROLES)],
  }, controller.renew.bind(controller));

  // --------------------------------------------------------------- rate cards

  app.get('/rate-cards', {
    schema: {
      tags: ['Contracts'],
      summary: 'List rate cards',
      query: {
        ...paginationQuery,
        properties: { ...paginationQuery.properties, status: str(), search: str() },
      },
      response: paginated(rateCardSchema),
    },
    preHandler: [authorize(...READ_ROLES)],
  }, controller.listRateCards.bind(controller));

  app.post('/rate-cards', {
    schema: {
      tags: ['Contracts'],
      summary: 'Create a rate card',
      body: rateCardBody,
      response: created({ rateCard: rateCardSchema }),
    },
    preHandler: [authorize(...WRITE_ROLES)],
  }, controller.createRateCard.bind(controller));

  app.get('/rate-cards/:id', {
    schema: {
      tags: ['Contracts'],
      summary: 'Get a rate card',
      params: idParam,
      response: ok({ rateCard: rateCardSchema }),
    },
    preHandler: [authorize(...READ_ROLES)],
  }, controller.getRateCard.bind(controller));

  app.put('/rate-cards/:id', {
    schema: {
      tags: ['Contracts'],
      summary: 'Update a rate card',
      params: idParam,
      body: { ...rateCardBody, required: [] },
      response: ok({ rateCard: rateCardSchema }),
    },
    preHandler: [authorize(...WRITE_ROLES)],
  }, controller.updateRateCard.bind(controller));

  app.post('/rate-cards/:id/archive', {
    schema: {
      tags: ['Contracts'],
      summary: 'Archive a rate card',
      params: idParam,
      response: ok({ rateCard: rateCardSchema }),
    },
    preHandler: [authorize(...WRITE_ROLES)],
  }, controller.archiveRateCard.bind(controller));

  app.post('/rate-cards/:id/duplicate', {
    schema: {
      tags: ['Contracts'],
      summary: 'Duplicate a rate card',
      params: idParam,
      response: created({ rateCard: rateCardSchema }),
    },
    preHandler: [authorize(...WRITE_ROLES)],
  }, controller.duplicateRateCard.bind(controller));

  // ---------------------------------------------------------- credit control

  app.get('/merchants/:merchantId/credit', {
    schema: {
      tags: ['Contracts'],
      summary: 'Merchant credit position',
      params: { type: 'object', required: ['merchantId'], properties: { merchantId: str() } },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...READ_ROLES)],
  }, controller.credit.bind(controller));

  app.put('/merchants/:merchantId/credit-hold', {
    schema: {
      tags: ['Contracts'],
      summary: 'Place or clear a credit hold',
      params: { type: 'object', required: ['merchantId'], properties: { merchantId: str() } },
      body: {
        type: 'object',
        properties: { hold: bool(), reason: str() },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...WRITE_ROLES)],
  }, controller.setCreditHold.bind(controller));

  // ------------------------------------------------------------------- CRM

  app.get('/merchants/:merchantId/crm', {
    schema: {
      tags: ['Contracts'],
      summary: 'Merchant CRM timeline',
      params: { type: 'object', required: ['merchantId'], properties: { merchantId: str() } },
      query: {
        ...paginationQuery,
        properties: { ...paginationQuery.properties, type: str(), followUp: str() },
      },
      response: paginated(crmSchema),
    },
    preHandler: [authorize(...CRM_ROLES)],
  }, controller.listCrm.bind(controller));

  app.post('/merchants/:merchantId/crm', {
    schema: {
      tags: ['Contracts'],
      summary: 'Record a CRM activity',
      params: { type: 'object', required: ['merchantId'], properties: { merchantId: str() } },
      body: crmBody,
      response: created(crmSchema),
    },
    preHandler: [authorize(...CRM_ROLES)],
  }, controller.createCrm.bind(controller));

  app.patch('/crm/:id', {
    schema: {
      tags: ['Contracts'],
      summary: 'Update a CRM activity',
      params: idParam,
      body: { ...crmBody, required: [] },
      response: ok(crmSchema),
    },
    preHandler: [authorize(...CRM_ROLES)],
  }, controller.updateCrm.bind(controller));

  app.delete('/crm/:id', {
    schema: {
      tags: ['Contracts'],
      summary: 'Delete a CRM activity',
      params: idParam,
      response: ok(),
    },
    preHandler: [authorize(...CRM_ROLES)],
  }, controller.deleteCrm.bind(controller));
}
