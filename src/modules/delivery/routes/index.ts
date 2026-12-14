import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { authenticate, authorize, requirePermission } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { SYSTEM_PERMISSIONS } from '@core/constants/index.js';
import { DeliveryController } from '../controllers/delivery.controller.js';
import { DeliveryService } from '../services/delivery.service.js';
import { sendSuccess } from '@core/utils/response.js';
import { ok, paginated, idParam, paginationQuery, str, num, bool } from '@core/utils/swagger.js';

const controller = new DeliveryController();
const deliveryService = new DeliveryService();

const scanResultSchema = {
  type: 'object',
  properties: {
    scanValid: bool(),
    trackingNumber: str(),
    parcelId: str(),
    assignmentId: str(),
    recipientName: str(),
    recipientPhone: str(),
    recipientAddress: str(),
    recipientDistrict: str(),
    codAmount: num(),
    weight: num(),
    otpVerified: bool(),
    distanceMeters: num('Distance from rider to delivery location in meters'),
    geoVerified: bool(),
    delivered: bool(),
    phase: str('Scan phase: out_for_delivery | delivery_ready | delivered'),
    deliveryLocation: str('Comma separated delivery coordinates (lat,lng)'),
    message: str(),
    assignment: { type: 'object', additionalProperties: true },
  },
};

export async function deliveryRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.post('/scan', {
    schema: {
      tags: ['Deliveries'],
      summary: 'Scan delivery barcode',
      description: 'Rider scans a parcel barcode at the hub (marks it out for delivery) and again at the customer door to confirm delivery with photo + GPS location. Delivery confirmation requires a verified recipient OTP. Enforces 500m geo-fence when the parcel has recipient coordinates.',
      body: {
        type: 'object',
        required: ['barcode'],
        properties: {
          barcode: str('Parcel tracking number from the label barcode'),
          otp: str('4-digit OTP received by the recipient (required when confirm=true)'),
          latitude: num('Rider latitude (required when parcel has recipient coordinates)'),
          longitude: num('Rider longitude (required when parcel has recipient coordinates)'),
          signature: str('Recipient signature (base64)'),
          photo: str('Proof of delivery photo (URL or base64 data URL)'),
          note: str('Delivery note'),
          recipientName: str('Name of the person who received the parcel (recorded on the tracking event)'),
          confirm: bool('Set true to confirm delivery on this scan (with photo/location)'),
        },
      },
      response: ok(scanResultSchema),
    },
    preHandler: [authorize(UserRole.RIDER)],
  }, controller.scanBarcode.bind(controller));

  app.post('/assign', {
    schema: {
      tags: ['Deliveries'],
      summary: 'Assign delivery',
      description: 'Assign one or more parcels to a rider for delivery. Only parcels in a hub-ready status (ARRIVED_DESTINATION_HUB / ARRIVED_HUB / SORTED / RIDER_ASSIGNED / FAILED_DELIVERY / ON_HOLD) can be assigned; anything else is rejected with a conflict. When strict rider zone matching is enabled, riders claiming for themselves may only take parcels inside their service area.',
      body: {
        type: 'object',
        required: ['parcelIds', 'riderId'],
        properties: {
          parcelIds: { type: 'array', items: str(), minItems: 1 },
          riderId: str('Rider to assign to'),
        },
      },
      response: ok({ type: 'array', items: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.RIDER), requirePermission(SYSTEM_PERMISSIONS.DELIVERIES_ASSIGN)],
  }, controller.assign.bind(controller));

  app.post('/reassign', {
    schema: {
      tags: ['Deliveries'],
      summary: 'Reassign delivery',
      description: 'Move an active delivery to another rider. Omit riderId to auto-pick the best available rider (workload + district aware).',
      body: {
        type: 'object',
        required: ['assignmentId'],
        properties: {
          assignmentId: str('Delivery assignment ID to reassign'),
          riderId: str('New rider (optional — auto-picked when omitted)'),
        },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR), requirePermission(SYSTEM_PERMISSIONS.DELIVERIES_ASSIGN)],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const data = await deliveryService.reassignDelivery(request.body as any, request.user!);
    sendSuccess(reply, data, 'Delivery reassigned');
  });

  app.post('/auto-assign', {
    schema: {
      tags: ['Deliveries'],
      summary: 'Auto-assign best rider',
      description: 'Automatically assign the best available rider to a parcel held at a hub (workload + district aware). Returns the rider and new assignment, or null.',
      body: {
        type: 'object',
        required: ['parcelId'],
        properties: {
          parcelId: str('Parcel ID'),
          hubId: str('Hub scope (defaults to the parcel currentHubId)'),
        },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR), requirePermission(SYSTEM_PERMISSIONS.DELIVERIES_ASSIGN)],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const data = await deliveryService.autoAssignDelivery(request.body as any, request.user!);
    sendSuccess(reply, data, data ? 'Rider auto-assigned' : 'No available rider found');
  });

  app.post('/:id/start', {
    schema: {
      tags: ['Deliveries'],
      summary: 'Start delivery',
      description: 'Mark a delivery assignment as in transit (rider starts the trip)',
      params: idParam,
      response: ok({ assignment: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(UserRole.RIDER, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.startDelivery.bind(controller));

  app.post('/:id/accept', {
    schema: {
      tags: ['Deliveries'],
      summary: 'Accept delivery assignment',
      description: 'The assigned rider accepts the delivery task (stamps acceptedAt)',
      params: idParam,
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.RIDER)],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const data = await deliveryService.acceptDelivery(id, request.user!);
    sendSuccess(reply, data, 'Delivery accepted');
  });

  app.post('/:id/reject', {
    schema: {
      tags: ['Deliveries'],
      summary: 'Reject delivery assignment',
      description: 'The assigned rider rejects the delivery task with a reason. The parcel returns to the destination-hub queue and (when enabled) the best other rider is tried immediately.',
      params: idParam,
      body: { type: 'object', required: ['reason'], properties: { reason: str('Rejection reason') } },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.RIDER)],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const { reason } = request.body as { reason: string };
    const data = await deliveryService.rejectDelivery(id, { reason }, request.user!);
    sendSuccess(reply, data, 'Delivery rejected');
  });

  app.post('/:id/confirm', {
    schema: {
      tags: ['Deliveries'],
      summary: 'Confirm delivery',
      description: 'Manually confirm a delivery after the recipient OTP has been verified; signature / photo / note are optional proof',
      params: idParam,
      body: {
        type: 'object',
        properties: {
          signature: str('Recipient signature (base64)'),
          photo: str('Proof of delivery photo URL'),
          note: str('Delivery note'),
          recipientName: str('Name of the person who received the parcel (recorded on the tracking event and returned as receivedBy)'),
          overrideOtp: bool('Admin-only: bypass recipient OTP verification (requires overrideReason; audit-logged)'),
          overrideReason: str('Required when overrideOtp is true'),
        },
      },
      response: ok({ assignment: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(UserRole.RIDER, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.confirmDelivery.bind(controller));

  app.post('/:id/fail', {
    schema: {
      tags: ['Deliveries'],
      summary: 'Fail delivery',
      description: 'Mark a delivery as failed with a reason',
      params: idParam,
      body: {
        type: 'object',
        required: ['reason'],
        properties: {
          reason: str('Failure reason (e.g. recipient unavailable)'),
          note: str('Additional notes'),
        },
      },
      response: ok({ assignment: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(UserRole.RIDER, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.failDelivery.bind(controller));

  app.post('/:id/verify-otp', {
    schema: {
      tags: ['Deliveries'],
      summary: 'Verify OTP',
      description: 'Verify the recipient OTP for a delivery assignment',
      params: idParam,
      body: { type: 'object', required: ['otp'], properties: { otp: str('4-digit OTP') } },
      response: ok({ verified: bool() }),
    },
    preHandler: [authorize(UserRole.RIDER, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.verifyOtp.bind(controller));

  app.post('/:id/otp/regenerate', {
    schema: {
      tags: ['Deliveries'],
      summary: 'Regenerate delivery OTP',
      description: 'Issue a fresh recipient OTP for an active delivery (e.g. the earlier SMS was lost or it expired). The new code is re-sent to the recipient phone by SMS; it is never returned in the API response.',
      params: idParam,
      response: ok({ regenerated: bool(), expiresAt: str() }),
    },
    preHandler: [authorize(UserRole.RIDER, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.regenerateOtp.bind(controller));

  app.post('/:id/redeliver', {
    schema: {
      tags: ['Deliveries'],
      summary: 'Schedule redelivery',
      description: 'Reschedule a failed delivery for a new date',
      params: idParam,
      body: {
        type: 'object',
        required: ['scheduledDate'],
        properties: {
          scheduledDate: str('New delivery date (ISO date)'),
          timeSlot: str('Preferred time slot'),
        },
      },
      response: ok({ rescheduled: bool(), newDate: str() }),
    },
    preHandler: [authorize(UserRole.RIDER, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.scheduleRedelivery.bind(controller));

  app.get('/available', {
    schema: {
      tags: ['Deliveries'],
      summary: 'Available deliveries',
      description: 'Paginated list of unassigned parcels that are ready for last-mile delivery. When the rider has a service area configured (zipcode / district), only parcels inside that area are shown; pass ?all=true to see everything.',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          search: str('Search tracking number, recipient name, phone or district'),
          all: str('Set to "true" to bypass the rider service-area filter'),
        },
      },
      response: paginated({
        type: 'object',
        properties: {
          id: str('Parcel ID'),
          trackingNumber: str(),
          recipientName: str(),
          recipientPhone: str(),
          recipientAddress: str(),
          recipientDistrict: str(),
          recipientCity: str(),
          recipientArea: str(),
          weight: num(),
          codAmount: num(),
          status: str(),
          priority: str(),
        },
      }),
    },
    preHandler: [authorize(UserRole.RIDER)],
  }, controller.getAvailableDeliveries.bind(controller));

  app.get('/available/:parcelId', {
    schema: {
      tags: ['Deliveries'],
      summary: 'Available delivery detail',
      description: 'Parcel details for an unassigned delivery the rider can claim. Stale links report the current assignment so the app can explain why it is no longer claimable.',
      params: { type: 'object', required: ['parcelId'], properties: { parcelId: str('Parcel ID') } },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.RIDER)],
  }, controller.getAvailableDeliveryById.bind(controller));

  app.get('/my-deliveries', {
    schema: {
      tags: ['Deliveries'],
      summary: 'My deliveries',
      description: 'Paginated list of deliveries assigned to the authenticated rider',
      query: {
        ...paginationQuery,
        properties: { ...paginationQuery.properties, status: str('Filter by assignment status (ASSIGNED / IN_TRANSIT / DELIVERED / FAILED)') },
      },
      response: paginated({
        type: 'object',
        properties: {
          id: str('Assignment ID'),
          status: str(),
          otpVerified: bool(),
          startedAt: str(),
          deliveredAt: str(),
          parcel: {
            type: 'object',
            properties: {
              trackingNumber: str(),
              recipientName: str(),
              recipientPhone: str(),
              recipientAddress: str(),
              recipientDistrict: str(),
              weight: num(),
              codAmount: num(),
              status: str(),
            },
          },
        },
      }),
    },
    preHandler: [authorize(UserRole.RIDER)],
  }, controller.getRiderDeliveries.bind(controller));

  app.get('/', {
    schema: {
      tags: ['Deliveries'],
      summary: 'Hub deliveries',
      description: 'Paginated list of delivery assignments for riders of a hub (hub roles are auto-scoped)',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          hubId: str('Hub ID (hub roles are auto-scoped to their hub)'),
          status: str('Filter by assignment status (ASSIGNED / IN_TRANSIT / DELIVERED / FAILED)'),
        },
      },
      response: paginated({
        type: 'object',
        properties: {
          id: str('Assignment ID'),
          status: str(),
          otpVerified: bool(),
          startedAt: str(),
          deliveredAt: str(),
          parcel: { type: 'object', additionalProperties: true },
          rider: { type: 'object', additionalProperties: true },
        },
      }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT)],
  }, controller.listByHub.bind(controller));

  app.get('/stats', {
    schema: {
      tags: ['Deliveries'],
      summary: 'Hub delivery stats',
      description: 'Today\'s delivery workload for a hub: assigned, in transit, delivered and failed counts.',
      query: {
        ...paginationQuery,
        properties: { hubId: str('Hub ID (hub roles are auto-scoped to their hub)') },
      },
      response: ok({
        assigned: num(),
        inTransit: num(),
        active: num(),
        deliveredToday: num(),
        failedToday: num(),
        total: num(),
        date: str(),
      }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT)],
  }, controller.statsByHub.bind(controller));

  app.get('/:id', {
    schema: {
      tags: ['Deliveries'],
      summary: 'Get delivery assignment',
      description: 'Get a delivery assignment with parcel, rider and tracking events',
      params: idParam,
      response: ok({
        type: 'object',
        properties: {
          id: str('Assignment ID'),
          status: str(),
          otpVerified: bool(),
          startedAt: str(),
          deliveredAt: str(),
          failedAt: str(),
          parcel: { type: 'object', additionalProperties: true },
          rider: { type: 'object', additionalProperties: true },
          events: { type: 'array', items: { type: 'object', additionalProperties: true } },
        },
      }),
    },
    preHandler: [authorize(UserRole.RIDER, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.MERCHANT, UserRole.MERCHANT_STAFF)],
  }, controller.getById.bind(controller));
}
