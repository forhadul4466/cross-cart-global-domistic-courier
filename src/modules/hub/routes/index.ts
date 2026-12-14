import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { HubController } from '../controllers/hub.controller.js';
import { ok, created, paginated, idParam, paginationQuery, query, str, num, int, bool, params, deliveryArea } from '@core/utils/swagger.js';

const controller = new HubController();

const hubSchema = {
  type: 'object',
  properties: {
    id: str('Hub ID'),
    name: str(),
    code: str('Short hub code'),
    type: { type: 'string', enum: ['NATIONAL_HUB', 'REGIONAL_HUB', 'DELIVERY_STATION'] },
    address: str(),
    city: str(),
    district: str(),
    division: str(),
    latitude: num(),
    longitude: num(),
    postalCode: str(),
    deliveryArea,
    phone: str('Hub contact phone'),
    email: str('Hub contact email'),
    capacity: int('Max parcels the hub can hold'),
    totalInbound: int(),
    totalOutbound: int(),
    managerId: str(),
    isActive: bool(),
    createdAt: str(),
  },
};

const manifestSchema = {
  type: 'object',
  properties: {
    id: str('Manifest ID'),
    manifestNumber: str(),
    sourceHubId: str(),
    destinationHubId: str(),
    status: { type: 'string', enum: ['CREATED', 'DISPATCHED', 'RECEIVED', 'VERIFIED'] },
    totalParcels: int(),
    totalWeight: num('Total weight of all parcel items (grams or the shipment unit)'),
    notes: str('Operator notes captured at dispatch / receive'),
    vehicleInfo: str('Vehicle / transport description'),
    driverInfo: str('Driver / courier name and phone'),
    dispatchedAt: str(),
    receivedAt: str(),
    verifiedAt: str(),
    createdAt: str(),
    sourceHub: { type: 'object', additionalProperties: true },
    destinationHub: { type: 'object', additionalProperties: true },
    parcels: { type: 'array', items: { type: 'object', additionalProperties: true } },
  },
};

const scanSchema = {
  type: 'object',
  properties: {
    id: str('Scan ID'),
    parcelId: str(),
    scanType: str(),
    scannedBy: str(),
    hubId: str(),
    location: str(),
    latitude: num(),
    longitude: num(),
    photo: str('Scan evidence photo'),
    createdAt: str(),
    parcel: { type: 'object', additionalProperties: true },
  },
};

const statsSchema = {
  type: 'object',
  additionalProperties: true,
};

export async function hubRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.post('/', {
    schema: {
      tags: ['Hubs'],
      summary: 'Create hub',
      description: 'Create a new hub / delivery station (admin)',
      body: {
        type: 'object',
        required: ['name', 'code', 'type', 'phone', 'address', 'city', 'district', 'division'],
        properties: {
          name: str(),
          code: str('Unique hub code'),
          type: { type: 'string', enum: ['NATIONAL_HUB', 'REGIONAL_HUB', 'DELIVERY_STATION'] },
          address: str(),
          city: str(),
          district: str(),
          division: str(),
          postalCode: str('Postal code'),
          deliveryArea,
          phone: str('Hub contact phone'),
          email: str('Hub contact email'),
          capacity: int('Max parcels the hub can hold'),
          latitude: num(),
          longitude: num(),
          managerId: str('Hub manager user ID'),
          isActive: bool('Whether the hub is active'),
        },
      },
      response: created({ hub: hubSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.create.bind(controller));

  app.get('/', {
    schema: {
      tags: ['Hubs'],
      summary: 'List hubs',
      description: 'Paginated list of hubs',
      query: {
        ...paginationQuery,
        properties: { ...paginationQuery.properties, type: str('Filter by hub type'), city: str() },
      },
      response: paginated(hubSchema),
    },
    preHandler: [authorize(
      UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR,
      UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT,
      UserRole.MERCHANT, UserRole.MERCHANT_STAFF, UserRole.CUSTOMER, UserRole.RIDER,
    )],
  }, controller.list.bind(controller));

  app.get('/transfer-destinations', {
    schema: {
      tags: ['Hubs'],
      summary: 'Manifest destination hubs',
      description: 'Active hubs (excluding the caller hub) usable as a manifest destination. The general hub list is scoped to the caller\'s own hub for hub staff, so the Create Manifest destination dropdown uses this dedicated view.',
      query: query({ excludeHubId: str('Hub to exclude (defaults to the caller\'s hub for hub staff)') }),
      response: ok({ hubs: { type: 'array', items: hubSchema } }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.listTransferDestinations.bind(controller));

  app.get('/:id', {
    schema: {
      tags: ['Hubs'],
      summary: 'Get hub',
      description: 'Get a single hub with current inventory',
      params: idParam,
      response: ok({ hub: hubSchema }),
    },
    preHandler: [authorize(
      UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR,
      UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT,
    )],
  }, controller.getById.bind(controller));

  app.put('/:id', {
    schema: {
      tags: ['Hubs'],
      summary: 'Update hub',
      description: 'Update hub details (admin)',
      params: idParam,
      body: {
        type: 'object',
        properties: {
          name: str(),
          type: { type: 'string', enum: ['NATIONAL_HUB', 'REGIONAL_HUB', 'DELIVERY_STATION'] },
          address: str(),
          city: str(),
          district: str(),
          division: str(),
          postalCode: str('Postal code'),
          deliveryArea,
          phone: str('Hub contact phone'),
          email: str('Hub contact email'),
          capacity: int('Max parcels the hub can hold'),
          latitude: num(),
          longitude: num(),
          managerId: str(),
          isActive: bool(),
        },
      },
      response: ok({ hub: hubSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.update.bind(controller));

  app.delete('/:id', {
    schema: {
      tags: ['Hubs'],
      summary: 'Delete hub',
      description: 'Soft-delete a hub (admin)',
      params: idParam,
      response: ok(),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.remove.bind(controller));

  app.post('/:id/scan/inbound', {
    schema: {
      tags: ['Hubs'],
      summary: 'Scan inbound parcels',
      description: 'Register one or more parcels as arrived at this hub',
      params: idParam,
      body: { type: 'object', required: ['parcelIds'], properties: { parcelIds: { type: 'array', items: str(), minItems: 1 }, photo: str('Compressed scan photo (data URL or URL)'), latitude: num(), longitude: num() } },
      response: ok({ scanned: int('Number of parcels scanned'), hub: str() }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.scanInbound.bind(controller));

  app.post('/:id/scan/outbound', {
    schema: {
      tags: ['Hubs'],
      summary: 'Scan outbound parcels',
      description: 'Register one or more parcels as dispatched from this hub',
      params: idParam,
      body: {
        type: 'object',
        required: ['parcelIds'],
        properties: {
          parcelIds: { type: 'array', items: str(), minItems: 1 },
          destinationHubId: str('Optional destination hub for the dispatched parcels'),
          photo: str('Compressed scan photo (data URL or URL)'),
          latitude: num(),
          longitude: num(),
        },
      },
      response: ok({ scanned: int('Number of parcels scanned'), hub: str() }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.scanOutbound.bind(controller));

  app.post('/:id/scan-captures', {
    schema: {
      tags: ['Hubs'],
      summary: 'Save an automatic parcel scan photo',
      description: 'Store the photo the hub camera captured when a parcel QR/barcode was decoded. Does not change parcel status or dispatch the parcel. Idempotent per scanEventId; one capture per parcel per hub within SCAN_CAPTURE_COOLDOWN_SECONDS.',
      params: idParam,
      body: {
        type: 'object',
        required: ['scanEventId', 'photo'],
        properties: {
          scanEventId: str('Client-generated id for this scan event'),
          photo: str('JPEG, PNG or WebP data URL'),
          parcelId: str('Parcel id (or pass trackingNumber)'),
          trackingNumber: str('Parcel tracking number (or pass parcelId)'),
          latitude: num(),
          longitude: num(),
        },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.createScanCapture.bind(controller));

  app.get('/:id/scan-captures', {
    schema: {
      tags: ['Hubs'],
      summary: 'List automatic parcel scan photos',
      description: 'Latest scan photo per requested parcel at this hub',
      params: idParam,
      query: {
        type: 'object',
        properties: { parcelIds: str('Comma-separated parcel ids (max 50)') },
      },
      response: ok({ type: 'array', items: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.listScanCaptures.bind(controller));

  app.get('/:id/inventory', {
    schema: {
      tags: ['Hubs'],
      summary: 'Hub inventory',
      description: 'Get parcels currently held at the hub',
      params: idParam,
      response: ok({
        total: int(),
        parcels: { type: 'array', items: { type: 'object', additionalProperties: true } },
      }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT)],
  }, controller.getInventory.bind(controller));

  app.get('/:id/stats', {
    schema: {
      tags: ['Hubs'],
      summary: 'Hub dashboard stats',
      description: 'Live KPIs for the hub dashboard: on-hand, today inbound/outbound, by-status breakdown, weekly volume, recent scans',
      params: idParam,
      response: ok({ stats: statsSchema }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT)],
  }, controller.getStats.bind(controller));

  app.get('/:id/scans', {
    schema: {
      tags: ['Hubs'],
      summary: 'Hub scan history',
      description: 'Paginated scan history for a hub, optionally filtered by scanType',
      params: idParam,
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          scanType: str('Filter by scan type (INBOUND/OUTBOUND/SORTED/RETURN_SCAN/DELIVERY_SCAN/PICKUP_SCAN)'),
        },
      },
      response: paginated(scanSchema),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT)],
  }, controller.getScans.bind(controller));

  app.post('/:id/parcels/sort', {
    schema: {
      tags: ['Hubs'],
      summary: 'Sort parcels',
      description: 'Mark one or more parcels at this hub as sorted',
      params: idParam,
      body: { type: 'object', required: ['parcelIds'], properties: { parcelIds: { type: 'array', items: str(), minItems: 1 }, photo: str('Compressed scan photo (data URL or URL)'), latitude: num(), longitude: num() } },
      response: ok({
        sorted: int('Number of parcels sorted'),
        hub: str(),
        skipped: {
          type: 'array',
          items: { type: 'object', properties: { parcelId: str(), reason: str() } },
        },
      }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.sortParcels.bind(controller));

  app.get('/:id/cod-summary', {
    schema: {
      tags: ['Hubs'],
      summary: 'Hub COD summary',
      description: 'COD collection summary for riders of this hub, pending deposits and COD held at the hub',
      params: idParam,
      response: ok({
        hub: { type: 'object', additionalProperties: true },
        riderCount: int(),
        totalCodCollected: num(),
        totalDeposited: num(),
        outstanding: num(),
        pendingParcelCount: int(),
        pendingAtHub: num(),
        pendingAtHubCount: int(),
        recentDeposits: { type: 'array', items: { type: 'object', additionalProperties: true } },
      }),
    },
    preHandler: [authorize(
      UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR,
      UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT,
    )],
  }, controller.getCodSummary.bind(controller));

  // Manifest routes
  app.get('/manifests', {
    schema: {
      tags: ['Hubs'],
      summary: 'List manifests',
      description: 'Paginated list of manifests with source/destination hub and status filters',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          sourceHubId: str('Filter by source hub ID'),
          destinationHubId: str('Filter by destination hub ID'),
          status: { type: 'string', enum: ['CREATED', 'DISPATCHED', 'RECEIVED', 'VERIFIED'] },
          search: str('Search manifest number / vehicle info / notes'),
          fromDate: str('Created from (ISO date)'),
          toDate: str('Created to (ISO date)'),
        },
      },
      response: paginated(manifestSchema),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT)],
  }, controller.listManifests.bind(controller));

  app.post('/:id/manifests', {
    schema: {
      tags: ['Hubs'],
      summary: 'Create manifest',
      description: 'Create a transfer manifest for a batch of parcels from this hub to a destination hub',
      params: idParam,
      body: {
        type: 'object',
        required: ['destinationHubId', 'parcelIds'],
        properties: {
          destinationHubId: str('Destination hub ID'),
          parcelIds: { type: 'array', items: str(), minItems: 1 },
          vehicleInfo: str('Vehicle / transport description (e.g. truck registration)'),
          driverInfo: str('Driver / courier name and phone'),
          notes: str('Operator notes kept with the manifest'),
        },
      },
      response: created({ manifest: manifestSchema }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.createManifest.bind(controller));

  app.get('/manifests/:manifestId', {
    schema: {
      tags: ['Hubs'],
      summary: 'Get manifest',
      description: 'Get a manifest with its parcel list',
      params: params({ manifestId: str('Manifest ID') }, ['manifestId']),
      response: ok({ manifest: manifestSchema }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT)],
  }, controller.getManifest.bind(controller));

  app.post('/manifests/:manifestId/dispatch', {
    schema: {
      tags: ['Hubs'],
      summary: 'Dispatch manifest',
      description: 'Mark a manifest as dispatched with vehicle & driver info',
      params: params({ manifestId: str('Manifest ID') }, ['manifestId']),
      body: {
        type: 'object',
        properties: {
          vehicleInfo: { anyOf: [{ type: 'object', additionalProperties: true }, { type: 'string' }] },
          driverInfo: { anyOf: [{ type: 'object', additionalProperties: true }, { type: 'string' }] },
          notes: str(),
        },
      },
      response: ok({ manifest: manifestSchema }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.dispatchManifest.bind(controller));

  app.post('/manifests/:manifestId/receive', {
    schema: {
      tags: ['Hubs'],
      summary: 'Receive manifest',
      description: 'Mark a dispatched manifest as received at the destination hub',
      params: params({ manifestId: str('Manifest ID') }, ['manifestId']),
      body: { type: 'object', properties: { notes: str() } },
      response: ok({ manifest: manifestSchema }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.receiveManifest.bind(controller));

  app.post('/manifests/:manifestId/verify', {
    schema: {
      tags: ['Hubs'],
      summary: 'Verify manifest',
      description: 'Verify a received manifest (count / condition check). The response carries the reconciliation detail (missing / excess tracking numbers) so mismatches can be acted on immediately.',
      params: params({ manifestId: str('Manifest ID') }, ['manifestId']),
      response: ok({
        manifest: manifestSchema,
        reconciliation: {
          type: 'object',
          properties: {
            expected: { type: 'integer' },
            received: { type: 'integer' },
            missingParcels: { type: 'array', items: str('Tracking number that did not arrive') },
            excessParcels: { type: 'array', items: str('Tracking number that arrived but is not on the manifest') },
          },
        },
      }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.verifyManifest.bind(controller));
}
