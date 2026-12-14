import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { ReturnsController } from '../controllers/returns.controller.js';
import { ok, created, paginated, idParam, paginationQuery, str, num, bool } from '@core/utils/swagger.js';

const controller = new ReturnsController();

const returnSchema = {
  type: 'object',
  properties: {
    id: str('Return request ID'),
    parcelId: str(),
    merchantId: str(),
    reason: str(),
    description: str(),
    status: { type: 'string', enum: ['PENDING', 'APPROVED', 'ASSIGNED', 'COMPLETED', 'CANCELLED', 'REJECTED'] },
    returnAddress: str(),
    returnCity: str(),
    returnDistrict: str(),
    latitude: num(),
    longitude: num(),
    notes: str(),
    assignedTo: str('Rider ID'),
    requestedBy: str('User ID'),
    returnedAt: str(),
    previousStatus: str(),
    returnAction: { type: 'string', enum: ['RESTOCK', 'REFUND', 'DISPOSE'] },
    refundAmount: num(),
    createdAt: str(),
    parcel: { type: 'object', additionalProperties: true },
    merchant: { type: 'object', additionalProperties: true },
    rider: { type: 'object', additionalProperties: true },
  },
};

export async function returnsRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.post('/', {
    schema: {
      tags: ['Returns'],
      summary: 'Create return request',
      description: 'Create a return-to-merchant request for a parcel (merchant / admin)',
      body: {
        type: 'object',
        required: ['parcelId', 'reason'],
        properties: {
          parcelId: str('Parcel ID to return'),
          reason: str('Return reason'),
          description: str(),
          returnAddress: str('Address where the parcel should be returned'),
          returnCity: str(),
          returnDistrict: str(),
          latitude: num('Return location latitude (recommended for geo-fencing)'),
          longitude: num('Return location longitude (recommended for geo-fencing)'),
          notes: str(),
        },
      },
      response: created({ return: returnSchema }),
    },
    preHandler: [authorize(
      UserRole.ADMIN, UserRole.MERCHANT, UserRole.MERCHANT_STAFF, UserRole.CUSTOMER,
    )],
  }, controller.create.bind(controller));

  app.get('/', {
    schema: {
      tags: ['Returns'],
      summary: 'List returns',
      description: 'Paginated list of return requests',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          status: str('Filter by status'),
          merchantId: str(),
          parcelId: str(),
          hubId: str('Filter returns by current hub'),
          search: str('Search by parcel tracking number'),
        },
      },
      response: paginated(returnSchema),
    },
    preHandler: [authorize(
      UserRole.ADMIN, UserRole.MERCHANT, UserRole.MERCHANT_STAFF,
      UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR,
      UserRole.RIDER, UserRole.CUSTOMER,
      UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT,
      UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT,
    )],
  }, controller.list.bind(controller));

  app.get('/:id', {
    schema: {
      tags: ['Returns'],
      summary: 'Get return',
      description: 'Get a return request with parcel, merchant and rider details',
      params: idParam,
      response: ok({ return: returnSchema }),
    },
    preHandler: [authorize(
      UserRole.ADMIN, UserRole.MERCHANT, UserRole.MERCHANT_STAFF,
      UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.RIDER,
      UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT,
      UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT,
    )],
  }, controller.getById.bind(controller));

  app.post('/:id/approve', {
    schema: {
      tags: ['Returns'],
      summary: 'Approve return',
      description: 'Approve a pending return request (admin / hub manager)',
      params: idParam,
      response: ok({ return: returnSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER)],
  }, controller.approve.bind(controller));

  app.post('/:id/assign', {
    schema: {
      tags: ['Returns'],
      summary: 'Assign rider',
      description: 'Assign a rider to collect the return (admin / hub manager)',
      params: idParam,
      body: { type: 'object', required: ['riderId'], properties: { riderId: str('Rider ID') } },
      response: ok({ return: returnSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER)],
  }, controller.assign.bind(controller));

  app.post('/:id/scan', {
    schema: {
      tags: ['Returns'],
      summary: 'Scan return barcode',
      description: 'Rider scans the parcel barcode at the return location. Enforces 500m geo-fence when the return has coordinates.',
      params: idParam,
      body: {
        type: 'object',
        required: ['barcode'],
        properties: {
          barcode: str('Parcel tracking number from the label barcode'),
          latitude: num('Rider latitude (required when return has coordinates)'),
          longitude: num('Rider longitude (required when return has coordinates)'),
        },
      },
      response: ok({
        scanned: bool(),
        trackingNumber: str(),
        status: str('COMPLETED'),
        returnedAt: str(),
        message: str(),
      }),
    },
    preHandler: [authorize(UserRole.RIDER, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.scanBarcode.bind(controller));

  app.post('/:id/cancel', {
    schema: {
      tags: ['Returns'],
      summary: 'Cancel return',
      description: 'Cancel a return request (completed returns cannot be cancelled)',
      params: idParam,
      body: { type: 'object', properties: { notes: str() } },
      response: ok({ return: returnSchema }),
    },
    preHandler: [authorize(
      UserRole.ADMIN, UserRole.MERCHANT, UserRole.MERCHANT_STAFF, UserRole.CUSTOMER,
      UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR,
    )],
  }, controller.cancel.bind(controller));

  app.post('/:id/reject', {
    schema: {
      tags: ['Returns'],
      summary: 'Reject return',
      description: 'Reject a return request (admin / hub manager)',
      params: idParam,
      response: ok({ return: returnSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER)],
  }, controller.reject.bind(controller));

  app.post('/:id/process', {
    schema: {
      tags: ['Returns'],
      summary: 'Process return',
      description: 'Process an approved return: RESTOCK, REFUND or DISPOSE the returned parcel (admin / hub manager)',
      params: idParam,
      body: {
        type: 'object',
        required: ['action'],
        properties: {
          action: { type: 'string', enum: ['RESTOCK', 'REFUND', 'DISPOSE'] },
          refundAmount: num('Refund amount (required for REFUND)'),
          notes: str(),
          proofPhoto: str('Completion proof photo (URL or base64 data URL; uploaded to Cloudinary when configured)'),
          proofSignature: str('Completion proof signature (URL or base64 data URL; uploaded to Cloudinary when configured)'),
        },
      },
      response: ok({
        id: str(),
        parcelId: str(),
        status: str('COMPLETED'),
        action: { type: 'string', enum: ['RESTOCK', 'REFUND', 'DISPOSE'] },
        refundAmount: num(),
        proofPhoto: str(),
        proofSignature: str(),
        returnedAt: str(),
      }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER)],
  }, controller.process.bind(controller));
}
