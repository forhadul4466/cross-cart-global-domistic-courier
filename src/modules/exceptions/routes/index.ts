import { FastifyPluginAsync } from 'fastify';
import { authenticate, authorize, requirePermission } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { SYSTEM_PERMISSIONS } from '@core/constants/index.js';
import { ExceptionController } from '../controllers/exception.controller.js';
import { ok, paginated, idParam, paginationQuery, str } from '@core/utils/swagger.js';

const controller = new ExceptionController();

/**
 * Exceptions are an operations-oversight surface: read for hub/support staff,
 * triage (assign/resolve/dismiss) for managers and admins.
 */
const VIEW_ROLES = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.HUB_MANAGER,
  UserRole.HUB_OPERATOR,
  UserRole.SUPPORT_MANAGER,
  UserRole.SUPPORT_AGENT,
] as const;

const RESOLVE_ROLES = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.HUB_MANAGER,
  UserRole.HUB_OPERATOR,
  UserRole.SUPPORT_MANAGER,
] as const;

const exceptionSchema = {
  type: 'object',
  properties: {
    id: str('Exception ID'),
    type: { type: 'string', enum: ['MISSING_PARCEL', 'DUPLICATE_SCAN', 'WRONG_HUB_SCAN', 'DELAYED_SHIPMENT', 'MANIFEST_MISMATCH', 'FAILED_TRANSFER', 'COD_MISMATCH', 'SORTING_ERROR', 'NEGATIVE_FEEDBACK', 'OTHER'] },
    severity: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] },
    status: { type: 'string', enum: ['OPEN', 'ASSIGNED', 'RESOLVED', 'DISMISSED'] },
    description: str(),
    parcelId: str('Related parcel ID'),
    pickupId: str('Related pickup request ID'),
    manifestId: str('Related manifest ID'),
    hubId: str('Hub where the exception was detected'),
    riderId: str('Related rider ID'),
    merchantId: str('Related merchant ID'),
    details: { type: 'object', additionalProperties: true },
    detectedBy: str('User ID who triggered detection'),
    assignedTo: str('Assigned user ID'),
    assignedAt: str(),
    resolvedBy: str(),
    resolvedAt: str(),
    resolutionNote: str(),
    dismissedBy: str(),
    dismissedAt: str(),
    dismissReason: str(),
    createdAt: str(),
    updatedAt: str(),
  },
};

export const exceptionRoutes: FastifyPluginAsync = async (app) => {
  app.addHook('preHandler', authenticate);

  app.get('/', {
    schema: {
      tags: ['Exceptions'],
      summary: 'List operation exceptions',
      description: 'Paginated queue of operational exceptions (missing parcels, duplicate scans, wrong-hub scans, COD mismatches, ...)',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          type: str('Filter by exception type'),
          status: str('Filter by status'),
          hubId: str('Filter by hub'),
          severity: str('Filter by severity'),
        },
      },
      response: paginated(exceptionSchema),
    },
    preHandler: [authorize(...VIEW_ROLES), requirePermission(SYSTEM_PERMISSIONS.EXCEPTIONS_VIEW)],
  }, controller.list.bind(controller));

  // Stats must be registered BEFORE /:id so Fastify does not treat "stats" as an id.
  app.get('/stats', {
    schema: {
      tags: ['Exceptions'],
      summary: 'Exception stats',
      description: 'Counts by type/status plus the number of open CRITICAL exceptions',
      query: { type: 'object', properties: { hubId: str('Scope stats to one hub') } },
      response: ok({
        byType: { type: 'object', additionalProperties: true },
        byStatus: { type: 'object', additionalProperties: true },
        openCritical: { type: 'integer' },
        total: { type: 'integer' },
      }),
    },
    preHandler: [authorize(...VIEW_ROLES), requirePermission(SYSTEM_PERMISSIONS.EXCEPTIONS_VIEW)],
  }, controller.getStats.bind(controller));

  app.get('/:id', {
    schema: {
      tags: ['Exceptions'],
      summary: 'Get exception',
      description: 'Single exception with parcel/merchant/hub/rider context',
      params: idParam,
      response: ok({ exception: exceptionSchema }),
    },
    preHandler: [authorize(...VIEW_ROLES), requirePermission(SYSTEM_PERMISSIONS.EXCEPTIONS_VIEW)],
  }, controller.getById.bind(controller));

  app.post('/:id/assign', {
    schema: {
      tags: ['Exceptions'],
      summary: 'Assign exception',
      description: 'Assign an OPEN exception to a user for follow-up',
      params: idParam,
      body: { type: 'object', required: ['userId'], properties: { userId: str('User ID to assign') } },
      response: ok({ exception: exceptionSchema }),
    },
    preHandler: [authorize(...RESOLVE_ROLES), requirePermission(SYSTEM_PERMISSIONS.EXCEPTIONS_RESOLVE)],
  }, controller.assign.bind(controller));

  app.post('/:id/resolve', {
    schema: {
      tags: ['Exceptions'],
      summary: 'Resolve exception',
      description: 'Mark an exception RESOLVED with a mandatory resolution note',
      params: idParam,
      body: { type: 'object', required: ['resolutionNote'], properties: { resolutionNote: str('How the exception was resolved') } },
      response: ok({ exception: exceptionSchema }),
    },
    preHandler: [authorize(...RESOLVE_ROLES), requirePermission(SYSTEM_PERMISSIONS.EXCEPTIONS_RESOLVE)],
  }, controller.resolve.bind(controller));

  app.post('/:id/dismiss', {
    schema: {
      tags: ['Exceptions'],
      summary: 'Dismiss exception',
      description: 'Mark an exception DISMISSED with a mandatory reason',
      params: idParam,
      body: { type: 'object', required: ['reason'], properties: { reason: str('Why the exception is dismissed') } },
      response: ok({ exception: exceptionSchema }),
    },
    preHandler: [authorize(...RESOLVE_ROLES), requirePermission(SYSTEM_PERMISSIONS.EXCEPTIONS_RESOLVE)],
  }, controller.dismiss.bind(controller));
};
