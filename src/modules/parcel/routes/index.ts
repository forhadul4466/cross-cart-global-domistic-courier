import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { ParcelController } from '../controllers/parcel.controller.js';
import {
  createParcelSchema, updateParcelSchema, bulkCreateParcelSchema,
  returnRequestSchema, mergeParcelSchema, splitParcelSchema,
} from '../validators/parcel.validator.js';
import { z } from 'zod';
import { ParcelStatus } from '@core/types/index.js';
import { ok, created, paginated, idParam, paginationQuery, str, int, num, bool, query } from '@core/utils/swagger.js';

const controller = new ParcelController();

const convertSchema = (schema: any) => z.toJSONSchema(schema, { target: 'draft-7', io: 'input' });
const ALL_PARCEL_STATUSES = Object.values(ParcelStatus);

const bulkRowResultSchema = {
  type: 'object',
  properties: {
    row: int('Source row number (file line / array index, header row counted)'),
    ok: bool('Whether the row was booked'),
    trackingNumber: str('Created parcel tracking number'),
    parcel: { type: 'object', additionalProperties: true },
    reason: str('Failure reason (DUPLICATE / INVALID / MISSING_FIELDS)'),
    existingTrackingNumber: str('Tracking number of the already-booked parcel for duplicate rows'),
    message: str('Human-readable failure detail'),
  },
};

const bulkResultSchema = {
  type: 'object',
  properties: {
    created: int('Number of parcels created'),
    failed: int('Number of rows rejected'),
    results: { type: 'array', items: bulkRowResultSchema },
  },
};

// Role sets for the authenticated parcel API. SUPER_ADMIN bypasses all
// authorize() checks; every other role must be listed explicitly.
const PARCEL_WRITERS = [
  UserRole.ADMIN, UserRole.MERCHANT, UserRole.MERCHANT_STAFF,
  UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR,
];
const PARCEL_READERS = [
  ...PARCEL_WRITERS, UserRole.RIDER, UserRole.CUSTOMER,
  UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT,
  UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT,
];
const PARCEL_STAFF = [
  UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR,
  UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT,
  UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT,
];
const parcelWriter = authorize(...PARCEL_WRITERS);
const parcelReader = authorize(...PARCEL_READERS);
const parcelStaff = authorize(...PARCEL_STAFF);
/** Recipients and merchants can both change delivery instructions in flight. */
const deliveryOptionWriter = authorize(...PARCEL_WRITERS, UserRole.CUSTOMER, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT);

const parcelSchema = {
  type: 'object',
  properties: {
    id: str('Parcel ID'),
    merchantId: str('Owning merchant ID'),
    merchantOrderId: str(),
    trackingNumber: str('Public tracking number'),
    status: { type: 'string', enum: ALL_PARCEL_STATUSES },
    senderName: str(),
    senderPhone: str(),
    senderAddress: str(),
    senderLatitude: num(),
    senderLongitude: num(),
    storeId: str('Merchant store used as sender / pickup location'),
    recipientName: str(),
    recipientPhone: str(),
    recipientAltPhone: str(),
    recipientAddress: str(),
    recipientCity: str(),
    recipientDistrict: str(),
    recipientDivision: str(),
    recipientPostalCode: str(),
    recipientUpazila: str(),
    recipientThana: str(),
    recipientArea: str(),
    recipientDivisionId: str(),
    recipientDistrictId: str(),
    recipientUpazilaId: str(),
    recipientThanaId: str(),
    recipientAreaId: str(),
    recipientZoneId: str(),
    recipientZoneCode: str(),
    recipientZoneType: str(),
    recipientLatitude: num(),
    recipientLongitude: num(),
    weight: num('Weight in kg'),
    length: num(),
    width: num(),
    height: num(),
    packageType: { type: 'string', enum: ['DOCUMENT', 'SMALL_BOX', 'MEDIUM_BOX', 'LARGE_BOX', 'CUSTOM'] },
    contents: str(),
    declaredValue: num(),
    codAmount: num(),
    isFragile: bool(),
    isInsured: bool(),
    priority: { type: 'string', enum: ['STANDARD', 'EXPRESS', 'SAME_DAY', 'SCHEDULED'] },
    charges: { type: 'object', additionalProperties: true },
    currentHubId: str(),
    pickupRequestId: str(),
    lockerId: str(),
    lockerMode: { type: 'string', enum: ['NONE', 'ORIGIN_ONLY', 'DESTINATION_ONLY', 'BOTH'] },
    originLockerId: str(),
    destinationLockerId: str(),
    originLockerBookingId: str(),
    destinationLockerBookingId: str(),
    lockerFeePayer: { type: 'string', enum: ['SENDER', 'RECEIVER'] },
    lockerFeeAmount: num(),
    lockerFeeStatus: { type: 'string', enum: ['NOT_REQUIRED', 'PENDING', 'PAID', 'REFUNDED', 'FAILED'] },
    lockerBookings: { type: 'array', items: { type: 'object', additionalProperties: true } },
    lockerDropCodes: { type: 'array', items: { type: 'object', additionalProperties: true } },
    deliveryAssignedTo: str(),
    deliveredAt: str(),
    pickedUpAt: str(),
    returnedAt: str(),
    cancelledAt: str(),
    createdAt: str(),
    updatedAt: str(),
  },
};

const trackingSchema = {
  type: 'object',
  properties: {
    parcel: { type: 'object', additionalProperties: true },
    events: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          status: { type: 'string' },
          label: str(),
          icon: str(),
          location: str(),
          note: str(),
          timestamp: str(),
        },
      },
    },
  },
};

// Public tracking routes (no auth). Registered as a separate top-level plugin
// so the authenticate hook in parcelRoutes does not apply to them.
export async function publicParcelRoutes(app: FastifyInstance): Promise<void> {
  app.get('/tracking/:trackingNumber', {
    schema: {
      tags: ['Parcels'],
      summary: 'Public tracking',
      description: 'Track a parcel by tracking number (no authentication required)',
      params: { type: 'object', required: ['trackingNumber'], properties: { trackingNumber: str('Parcel tracking number') } },
      response: ok(trackingSchema),
    },
  }, controller.getTracking.bind(controller));

  app.get('/tracking/:trackingNumber/timeline', {
    schema: {
      tags: ['Parcels'],
      summary: 'Tracking timeline',
      description: 'Get the human-readable timeline for a parcel (no authentication required)',
      params: { type: 'object', required: ['trackingNumber'], properties: { trackingNumber: str('Parcel tracking number') } },
      response: ok({ type: 'array', items: { type: 'object', additionalProperties: true } }),
    },
  }, controller.getTimeline.bind(controller));

  app.get('/tracking/:trackingNumber/review', {
    schema: {
      tags: ['Parcels'],
      summary: 'Get parcel review',
      description: 'Get existing review for a delivered parcel (no authentication required)',
      params: { type: 'object', required: ['trackingNumber'], properties: { trackingNumber: str('Parcel tracking number') } },
      response: ok({ type: 'object', additionalProperties: true }),
    },
  }, controller.getReview.bind(controller));

  app.post('/tracking/:trackingNumber/review', {
    schema: {
      tags: ['Parcels'],
      summary: 'Submit parcel review',
      description: 'Submit a rider review for a delivered parcel (no authentication required)',
      params: { type: 'object', required: ['trackingNumber'], properties: { trackingNumber: str('Parcel tracking number') } },
      body: {
        type: 'object',
        required: ['rating'],
        properties: {
          rating: { type: 'number', minimum: 1, maximum: 5 },
          comment: str(),
          customerName: str(),
          customerPhone: str(),
        },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
  }, controller.submitReview.bind(controller));
}

export async function parcelRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.post('/', {
    schema: {
      tags: ['Parcels'],
      summary: 'Create parcel',
      description:
        'Register a new parcel for delivery. Payment policy: an explicit choice is always respected — ' +
        'WALLET pays the company charge prepaid from the merchant wallet at booking (insufficient balance blocks the booking); ' +
        'COD (panel default) stays postpaid: the delivery charge + COD fee + VAT are netted from the collected COD at settlement, ' +
        'no wallet balance required. Bookings without a payment method follow the wallet-first automation setting.',
      body: convertSchema(createParcelSchema),
      response: created({ parcel: parcelSchema }),
    },
    preHandler: [parcelWriter],
  }, controller.create.bind(controller));

  app.post('/bulk', {
    schema: {
      tags: ['Parcels'],
      summary: 'Bulk create parcels',
      description: 'Create multiple parcels in one request (max 100). Rows duplicating an existing active merchant order ID — or an order ID earlier in the same batch — are reported per-row (reason DUPLICATE) and skipped; rows failing parcel validation are reported as INVALID.',
      body: convertSchema(bulkCreateParcelSchema),
      response: created(bulkResultSchema),
    },
    preHandler: [parcelWriter],
  }, controller.bulkCreate.bind(controller));

  app.post('/bulk-file', {
    schema: {
      tags: ['Parcels'],
      summary: 'Bulk create parcels from CSV/XLSX file',
      description: 'Upload a .csv or .xlsx file (multipart/form-data, field "file") with parcel rows (max 500 rows / 5MB). Headers are mapped case-insensitively, supporting English and Bangla column names; unknown columns are ignored. Rows are reported per-row with their file row number.',
      consumes: ['multipart/form-data'],
      response: created(bulkResultSchema),
    },
    preHandler: [parcelWriter],
  }, controller.bulkCreateFile.bind(controller));

  app.get('/', {
    schema: {
      tags: ['Parcels'],
      summary: 'List parcels',
      description: 'Paginated list of parcels with filters (merchant/status/date)',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          merchantId: str('Filter by merchant ID'),
          status: { type: 'string', enum: ALL_PARCEL_STATUSES },
          statuses: str('Comma-separated list of statuses to include'),
          fromDate: str('Start date (ISO)'),
          toDate: str('End date (ISO)'),
          search: str('Search by tracking number, recipient name, phone or merchant order ID'),
          hubId: str('Filter by current hub ID'),
          riderId: str('Filter by assigned rider ID'),
          sortBy: { type: 'string', enum: ['createdAt', 'updatedAt', 'recipientDistrict', 'priority', 'status', 'codAmount'] },
          sortOrder: { type: 'string', enum: ['asc', 'desc'] },
        },
      },
      response: paginated(parcelSchema),
    },
    preHandler: [parcelReader],
  }, controller.list.bind(controller));

  app.get('/bulk-template', {
    schema: {
      tags: ['Parcels'],
      summary: 'Bulk import Excel template',
      description: 'Download an .xlsx template with the supported bulk booking columns and an instructions sheet.',
    },
    preHandler: [parcelReader],
  }, controller.downloadBulkTemplate.bind(controller));

  app.get('/my-deliveries', {
    schema: {
      tags: ['Parcels'],
      summary: 'My incoming deliveries',
      description:
        'Parcels where the authenticated user is the receiver, matched by linked account id, phone number or full name. Used by customer and merchant panels/apps.',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          status: { type: 'string', enum: ALL_PARCEL_STATUSES },
          search: str('Tracking number, sender or recipient name'),
        },
      },
      response: paginated({ type: 'object', additionalProperties: true }),
    },
    preHandler: [parcelReader],
  }, controller.myDeliveries.bind(controller));

  app.get('/receiver-history', {
    schema: {
      tags: ['Parcels'],
      summary: 'Receiver identity history',
      description:
        'Aggregated parcel history for a receiver phone: delivered/received, refused, held, failed, recent parcels and risk level. Used by booking forms before creating a parcel.',
      query: {
        type: 'object',
        required: ['phone'],
        properties: {
          phone: str('Receiver phone (11-digit local, +880 or 880 format)'),
          name: str('Optional receiver name for display/matching context'),
          limit: int('Recent history rows (max 25)'),
        },
      },
      response: ok({
        type: 'object',
        properties: {
          phone: str(),
          normalizedPhone: str(),
          name: str(),
          checkedAt: str(),
          summary: { type: 'object', additionalProperties: true },
          recent: { type: 'array', items: { type: 'object', additionalProperties: true } },
        },
      }),
    },
    preHandler: [parcelReader],
  }, controller.receiverHistory.bind(controller));

  app.get('/:id/delivery-options', {
    schema: {
      tags: ['Parcels'],
      summary: 'Get delivery options',
      description: 'Current delivery preference, cut-off, redirect count and nearby pickup shops for the recipient district.',
      params: idParam,
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [parcelReader],
  }, controller.getDeliveryOptions.bind(controller));

  app.put('/:id/delivery-options', {
    schema: {
      tags: ['Parcels'],
      summary: 'Update delivery options',
      description: 'Recipient or merchant sets door / safe place / neighbour / pickup-shop handling and optional delivery window. Locked once out for delivery or at a counter.',
      params: idParam,
      body: {
        type: 'object',
        properties: {
          preference: { type: 'string', enum: ['DOOR', 'SAFE_PLACE', 'NEIGHBOUR', 'PICKUP_SHOP'] },
          safePlaceInstructions: str('Where to leave the parcel (SAFE_PLACE)'),
          preferredNeighbourName: str(),
          preferredNeighbourPhone: str(),
          neighbourConsent: bool('Neighbour agreed to receive the parcel'),
          pickupShopId: str('Selected pickup shop (PICKUP_SHOP)'),
          deliveryWindowStart: str('ISO date/time'),
          deliveryWindowEnd: str('ISO date/time'),
        },
      },
      response: ok({ parcel: parcelSchema }),
    },
    preHandler: [deliveryOptionWriter],
  }, controller.updateDeliveryOptions.bind(controller));

  app.get('/:id/live', {
    schema: {
      tags: ['Parcels'],
      summary: 'Live parcel location',
      description: 'Lightweight polling endpoint for the live parcel map: pickup pin, destination pin, rider GPS and the delivery proof summary.',
      params: idParam,
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [parcelReader],
  }, controller.getLive.bind(controller));

  app.get('/:id', {
    schema: {
      tags: ['Parcels'],
      summary: 'Get parcel',
      description: 'Get a single parcel by id',
      params: idParam,
      response: ok({ parcel: parcelSchema }),
    },
    preHandler: [parcelReader],
  }, controller.getById.bind(controller));

  app.post('/invoices/bulk', {
    schema: {
      tags: ['Parcels'],
      summary: 'Bulk generate booking invoices',
      description: 'Returns a merged printable HTML page (page-break separated) with a booking invoice per parcel, for batch printing.',
      body: { type: 'object', required: ['parcelIds'], properties: { parcelIds: { type: 'array', items: str(), minItems: 1 } } },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [parcelReader],
  }, controller.bulkInvoices.bind(controller));

  app.get('/:id/invoice', {
    schema: {
      tags: ['Parcels'],
      summary: 'Booking invoice',
      description: 'Printable booking invoice for a single parcel (seller, parcel summary, charges). Use ?format=pdf to stream a PDF rendered with pdf-lib.',
      params: idParam,
      query: query({ format: { type: 'string', enum: ['html', 'pdf'] } }),
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [parcelReader],
  }, controller.getInvoice.bind(controller));

  app.get('/:id/timeline', {
    schema: {
      tags: ['Parcels'],
      summary: 'Unified parcel timeline',
      description: 'Movement, rider assignments, COD collection/handover, returns and exceptions in one chronological feed.',
      params: idParam,
      response: ok({
        type: 'array',
        items: { type: 'object', additionalProperties: true },
      }),
    },
    preHandler: [parcelReader],
  }, controller.getParcelTimeline.bind(controller));

  app.get('/:id/activity', {
    schema: {
      tags: ['Parcels'],
      summary: 'Parcel activity feed',
      description: 'Unified activity timeline for a parcel (status events + audit updates such as priority change / edit / cancel)',
      params: idParam,
      response: ok({
        type: 'array',
        items: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: ['tracking', 'audit'] },
            status: str(),
            action: str(),
            label: str(),
            icon: str(),
            description: str(),
            location: str(),
            createdAt: str(),
          },
        },
      }),
    },
    preHandler: [parcelReader],
  }, controller.getActivity.bind(controller));

  app.put('/:id', {
    schema: {
      tags: ['Parcels'],
      summary: 'Update parcel',
      description: 'Update parcel details (recipient info / cod / weight). Weight, dimension or COD edits on a charged parcel re-price it; the recomputed charge and the non-applied wallet delta are returned and noted.',
      params: idParam,
      body: convertSchema(updateParcelSchema),
      response: ok({ parcel: parcelSchema }),
    },
    preHandler: [parcelWriter],
  }, controller.update.bind(controller));

  app.put('/:id/status', {
    schema: {
      tags: ['Parcels'],
      summary: 'Update parcel status',
      description: 'Advance a parcel through the operations workflow statuses (enforced forward-only transitions)',
      params: idParam,
      body: {
        type: 'object',
        required: ['status'],
        properties: {
          status: str('Target parcel status'),
          note: str('Optional note recorded on the tracking event'),
        },
      },
      response: ok({ id: str(), trackingNumber: str(), status: str() }),
    },
    preHandler: [parcelStaff],
  }, controller.updateStatus.bind(controller));

  app.put('/:id/priority', {
    schema: {
      tags: ['Parcels'],
      summary: 'Update parcel priority',
      description: 'Set parcel delivery priority (STANDARD / EXPRESS / SAME_DAY / SCHEDULED)',
      params: idParam,
      body: {
        type: 'object',
        required: ['priority'],
        properties: {
          priority: { type: 'string', enum: ['STANDARD', 'EXPRESS', 'SAME_DAY', 'SCHEDULED'] },
        },
      },
      response: ok({ id: str(), trackingNumber: str(), priority: str() }),
    },
    preHandler: [parcelWriter],
  }, controller.updatePriority.bind(controller));

  app.post('/:id/cancel', {
    schema: {
      tags: ['Parcels'],
      summary: 'Cancel parcel',
      description: 'Cancel a parcel before it is handed over. Terminal statuses (delivered / returned / return leg) can never be cancelled — admins use the status-override endpoint with a reason instead',
      params: idParam,
      response: ok({ parcel: parcelSchema }),
    },
    preHandler: [parcelWriter],
  }, controller.cancel.bind(controller));

  app.post('/:id/return', {
    schema: {
      tags: ['Parcels'],
      summary: 'Request return',
      description: 'Request a return-to-merchant for an undelivered parcel',
      params: idParam,
      body: convertSchema(returnRequestSchema),
      response: ok({ parcel: parcelSchema }),
    },
    preHandler: [parcelWriter],
  }, controller.requestReturn.bind(controller));

  app.post('/:id/label', {
    schema: {
      tags: ['Parcels'],
      summary: 'Generate label',
      description: 'Generate a thermal (4x8cm) printable label with barcode + QR for a parcel',
      params: idParam,
      response: ok({
        html: str('HTML content ready for thermal printing'),
        trackingNumber: str(),
        barcode: str('Barcode data URL'),
        qrCode: str('QR data URL'),
        design: { type: 'object', additionalProperties: true },
        printSettings: { type: 'object', additionalProperties: true },
      }),
    },
    preHandler: [parcelReader],
  }, controller.generateLabel.bind(controller));

  app.post('/labels/bulk', {
    schema: {
      tags: ['Parcels'],
      summary: 'Bulk generate labels',
      description: 'Generate printable labels for multiple parcels at once',
      body: { type: 'object', required: ['parcelIds'], properties: { parcelIds: { type: 'array', items: str(), minItems: 1 } } },
      response: ok({
        count: int('Number of labels generated'),
        labels: { type: 'array', items: { type: 'object', additionalProperties: true } },
      }),
    },
    preHandler: [parcelWriter],
  }, controller.bulkLabels.bind(controller));

  app.get('/:id/pod', {
    schema: {
      tags: ['Parcels'],
      summary: 'Get proof of delivery',
      description: 'Get the POD (signature / photo / timestamp) for a delivered parcel',
      params: idParam,
      response: ok({ pod: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [parcelReader],
  }, controller.getPod.bind(controller));

  app.get('/:id/scans', {
    schema: {
      tags: ['Parcels'],
      summary: 'Get scan history',
      description: 'Get the full scan / status history of a parcel',
      params: idParam,
      response: ok({ type: 'array', items: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [parcelReader],
  }, controller.getScanHistory.bind(controller));

  app.get('/:id/scan-captures', {
    schema: {
      tags: ['Parcels'],
      summary: 'Get scan photos',
      description: 'Photos captured automatically at hub scan points for this parcel (newest first)',
      params: idParam,
      response: ok({ type: 'array', items: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [parcelStaff],
  }, controller.getScanCaptures.bind(controller));

  app.post('/merge', {
    schema: {
      tags: ['Parcels'],
      summary: 'Merge parcels',
      description: 'Merge 2-20 parcels into a single consolidated parcel',
      body: convertSchema(mergeParcelSchema),
      response: ok({
        ...parcelSchema,
        properties: { ...parcelSchema.properties, mergedParcelIds: { type: 'array', items: str() } },
      }),
    },
    preHandler: [parcelWriter],
  }, controller.mergeParcels.bind(controller));

  app.post('/:id/split', {
    schema: {
      tags: ['Parcels'],
      summary: 'Split parcel',
      description: 'Split a parcel into 1-20 child parcels (commissions split by weight, SLA deadlines recomputed)',
      params: idParam,
      body: convertSchema(splitParcelSchema),
      response: created({ type: 'array', items: parcelSchema }),
    },
    preHandler: [parcelWriter],
  }, controller.splitParcel.bind(controller));

  app.get('/stats/delivery', {
    schema: {
      tags: ['Parcels'],
      summary: 'Delivery statistics',
      description: 'Aggregated delivery stats (delivered / failed / on-time)',
      query: query({
        fromDate: str('Start date (ISO)'),
        toDate: str('End date (ISO)'),
        merchantId: str('Filter by merchant ID'),
      }),
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...PARCEL_STAFF, UserRole.MERCHANT, UserRole.MERCHANT_STAFF)],
  }, controller.getDeliveryStats.bind(controller));
}
