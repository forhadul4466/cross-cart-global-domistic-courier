import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { ClaimsController } from '../controllers/claims.controller.js';
import { ok, created, paginated, idParam, paginationQuery, str, num } from '@core/utils/swagger.js';

const controller = new ClaimsController();

const READ_ROLES = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.SUPPORT_MANAGER,
  UserRole.SUPPORT_AGENT,
  UserRole.FINANCE_MANAGER,
  UserRole.FINANCE_AGENT,
  UserRole.CUSTOMER,
  UserRole.MERCHANT,
  UserRole.MERCHANT_STAFF,
  UserRole.HUB_MANAGER,
  UserRole.HUB_OPERATOR,
  UserRole.RIDER,
] as const;

const CREATE_ROLES = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.SUPPORT_MANAGER,
  UserRole.SUPPORT_AGENT,
  UserRole.CUSTOMER,
  UserRole.MERCHANT,
  UserRole.MERCHANT_STAFF,
] as const;

const claimSchema = {
  type: 'object',
  properties: {
    id: str('Claim ID'),
    claimNumber: str(),
    parcelId: str(),
    merchantId: str(),
    customerId: str(),
    riderId: str(),
    hubId: str(),
    claimantRole: str(),
    type: { type: 'string', enum: ['LOST', 'DAMAGED', 'MISSING_ITEM', 'DELAY', 'COD_DISPUTE', 'OTHER'] },
    status: { type: 'string', enum: ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'SETTLED', 'CANCELLED'] },
    description: str(),
    evidenceUrls: { type: 'array', items: str() },
    claimedAmount: num(),
    approvedAmount: num(),
    resolutionNote: str(),
    payoutReference: str(),
    reviewedAt: str(),
    decidedAt: str(),
    settledAt: str(),
    timeline: { type: 'array', items: { type: 'object', additionalProperties: true } },
    parcel: { type: 'object', nullable: true, additionalProperties: true },
    merchant: { type: 'object', nullable: true, additionalProperties: true },
    createdAt: str(),
    updatedAt: str(),
  },
};

export async function claimsRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.post('/', {
    schema: {
      tags: ['Claims'],
      summary: 'Submit a parcel claim',
      description: 'Customers and merchants can claim for a lost, damaged, delayed or COD-disputed parcel. Evidence accepts uploaded URLs or base64 data URLs.',
      body: {
        type: 'object',
        required: ['parcelId', 'type', 'description'],
        properties: {
          parcelId: str('Parcel ID'),
          type: { type: 'string', enum: ['LOST', 'DAMAGED', 'MISSING_ITEM', 'DELAY', 'COD_DISPUTE', 'OTHER'] },
          description: str('What happened'),
          evidenceUrls: { type: 'array', items: str(), maxItems: 10 },
          claimedAmount: num('Amount claimed in BDT'),
        },
      },
      response: created({ claim: claimSchema }),
    },
    preHandler: [authorize(...CREATE_ROLES)],
  }, controller.create.bind(controller));

  app.get('/stats', {
    schema: {
      tags: ['Claims'],
      summary: 'Claim statistics',
      description: 'Claim counts, amounts and breakdowns scoped to the caller',
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...READ_ROLES)],
  }, controller.stats.bind(controller));

  app.get('/', {
    schema: {
      tags: ['Claims'],
      summary: 'List claims',
      description: 'Paginated claims. Customers see their own submissions, merchants see their parcels, support/finance see everything.',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          status: str('Filter by status'),
          type: str('Filter by claim type'),
          parcelId: str(),
          merchantId: str('Staff only'),
          search: str('Claim number or parcel tracking number'),
        },
      },
      response: paginated(claimSchema),
    },
    preHandler: [authorize(...READ_ROLES)],
  }, controller.list.bind(controller));

  app.get('/:id', {
    schema: {
      tags: ['Claims'],
      summary: 'Get claim',
      description: 'Claim detail with parcel, merchant and timeline',
      params: idParam,
      response: ok({ claim: claimSchema }),
    },
    preHandler: [authorize(...READ_ROLES)],
  }, controller.getById.bind(controller));

  app.post('/:id/review', {
    schema: {
      tags: ['Claims'],
      summary: 'Start claim review',
      description: 'Move a submitted claim to UNDER_REVIEW and record a note',
      params: idParam,
      body: { type: 'object', properties: { note: str() } },
      response: ok({ claim: claimSchema }),
    },
    preHandler: [authorize(
      UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT,
    )],
  }, controller.review.bind(controller));

  app.post('/:id/decide', {
    schema: {
      tags: ['Claims'],
      summary: 'Approve or reject a claim',
      description: 'Records the decision and approved amount. The claimant is notified.',
      params: idParam,
      body: {
        type: 'object',
        required: ['status'],
        properties: {
          status: { type: 'string', enum: ['APPROVED', 'REJECTED'] },
          approvedAmount: num('Approved amount in BDT (cannot exceed the claimed amount)'),
          resolutionNote: str(),
        },
      },
      response: ok({ claim: claimSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_MANAGER)],
  }, controller.decide.bind(controller));

  app.post('/:id/settle', {
    schema: {
      tags: ['Claims'],
      summary: 'Settle an approved claim',
      description: 'Finance marks the payout as settled and stores the payout reference',
      params: idParam,
      body: { type: 'object', properties: { payoutReference: str('Payout / transaction reference') } },
      response: ok({ claim: claimSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.settle.bind(controller));

  app.post('/:id/cancel', {
    schema: {
      tags: ['Claims'],
      summary: 'Cancel a claim',
      description: 'The claimant can cancel while the claim is submitted or under review',
      params: idParam,
      response: ok({ claim: claimSchema }),
    },
    preHandler: [authorize(...CREATE_ROLES)],
  }, controller.cancel.bind(controller));
}
