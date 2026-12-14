import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { CustomerController } from '../controllers/customer.controller.js';
import { SupportService } from '@modules/support/services/support.service.js';
import { ReturnsController } from '@modules/returns/controllers/returns.controller.js';
import { sendSuccess, sendCreated, sendPaginated } from '@core/utils/response.js';
import { ok, created, idParam, paginationQuery, paginated, str, num, int, bool, deliveryArea } from '@core/utils/swagger.js';

const controller = new CustomerController();
const supportService = new SupportService();
const returnsController = new ReturnsController();

const addressSchema = {
  type: 'object',
  properties: {
    id: str('Address ID'),
    label: str('e.g. Home / Office'),
    fullName: str(),
    phone: str(),
    alternatePhone: str(),
    address: str(),
    city: str(),
    district: str(),
    division: str(),
    postalCode: str(),
    latitude: num(),
    longitude: num(),
    googleMapsLink: str(),
    deliveryArea,
    isDefault: bool(),
  },
};

export async function customerRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);
  app.addHook('preHandler', authorize(UserRole.CUSTOMER));

  // Persistent recipient delivery preferences
  app.get('/delivery-preferences', {
    schema: {
      tags: ['Customers'],
      summary: 'Get delivery preferences',
      description: 'Safe place, neighbour, preferred pickup shop, notification channels and language defaults.',
      response: ok({ type: 'object', additionalProperties: true }),
    },
  }, controller.getDeliveryPreference.bind(controller));

  app.put('/delivery-preferences', {
    schema: {
      tags: ['Customers'],
      summary: 'Update delivery preferences',
      body: {
        type: 'object',
        properties: {
          preference: { type: 'string', enum: ['DOOR', 'SAFE_PLACE', 'NEIGHBOUR', 'PICKUP_SHOP'] },
          safePlaceInstructions: str(),
          propertyPhotoUrl: str(),
          preferredNeighbourName: str(),
          preferredNeighbourPhone: str(),
          neighbourConsent: bool(),
          preferredPickupShopId: str(),
          defaultInstructions: str(),
          avoidTimeSlots: { type: 'array', items: str() },
          notifications: {
            type: 'object',
            properties: { push: bool(), sms: bool(), email: bool(), whatsapp: bool() },
          },
          language: { type: 'string', enum: ['en', 'bn'] },
        },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
  }, controller.updateDeliveryPreference.bind(controller));

  // Address management
  app.post('/addresses', {
    schema: {
      tags: ['Customers'],
      summary: 'Create address',
      description: 'Add a saved address to the authenticated customer account',
      body: {
        type: 'object',
        properties: {
          label: str(),
          fullName: str('Recipient full name'),
          phone: str(),
          alternatePhone: str(),
          address: str(),
          city: str(),
          district: str(),
          division: str(),
          postalCode: str(),
          latitude: num(),
          longitude: num(),
          googleMapsLink: str(),
          deliveryArea,
          isDefault: bool('Set as default address'),
        },
      },
      response: created({ address: addressSchema }),
    },
  }, controller.createAddress.bind(controller));

  app.get('/addresses', {
    schema: {
      tags: ['Customers'],
      summary: 'List addresses',
      description: 'List all saved addresses of the authenticated customer',
      response: ok({ type: 'array', items: addressSchema }),
    },
  }, controller.listAddresses.bind(controller));

  app.put('/addresses/:id', {
    schema: {
      tags: ['Customers'],
      summary: 'Update address',
      description: 'Update a saved address',
      params: idParam,
      body: {
        type: 'object',
        properties: {
          label: str(),
          fullName: str(),
          phone: str(),
          alternatePhone: str(),
          address: str(),
          city: str(),
          district: str(),
          division: str(),
          postalCode: str(),
          latitude: num(),
          longitude: num(),
          googleMapsLink: str(),
          deliveryArea,
          isDefault: bool(),
        },
      },
      response: ok({ address: addressSchema }),
    },
  }, controller.updateAddress.bind(controller));

  app.delete('/addresses/:id', {
    schema: {
      tags: ['Customers'],
      summary: 'Delete address',
      description: 'Delete a saved address',
      params: idParam,
      response: ok(),
    },
  }, controller.deleteAddress.bind(controller));

  // Parcel management (customer-specific)
  app.post('/parcels', {
    schema: {
      tags: ['Customers'],
      summary: 'Create parcel',
      description: 'Create a delivery request as a customer (sender defaults to the account)',
      body: {
        type: 'object',
        required: ['recipientName', 'recipientPhone', 'recipientAddress', 'recipientDistrict', 'weight'],
        properties: {
          senderName: str(),
          senderPhone: str(),
          senderAddress: str(),
          senderCity: str(),
          senderDistrict: str(),
          senderAreaId: str(),
          senderLatitude: num(),
          senderLongitude: num(),
          recipientName: str(),
          recipientPhone: str(),
          recipientUserId: str('Optional linked receiver account id; resolved automatically from phone when omitted'),
          recipientAddress: str(),
          recipientCity: str(),
          recipientDistrict: str(),
          recipientDivision: str(),
          recipientPostalCode: str('Verified 4-digit postal code'),
          recipientAreaId: str('Bangladesh area id (from /address/suggest) for zone pricing'),
          recipientThanaId: str('Verified thana id'),
          recipientUpazilaId: str('Verified upazila id'),
          recipientDistrictId: str('Verified district id'),
          recipientDivisionId: str('Verified division id'),
          recipientZoneId: str('Resolved delivery zone id'),
          recipientLatitude: num('Delivery latitude for geo-fenced routing'),
          recipientLongitude: num('Delivery longitude for geo-fenced routing'),
          receiverConfirmed: bool('The booking user confirmed the receiver identity/history card'),
          weight: num('Weight in kg'),
          length: num('Length in cm (optional, for volumetric weight)'),
          width: num('Width in cm'),
          height: num('Height in cm'),
          zone: str('Destination zone name (optional)'),
          distance: num('Distance in km (optional)'),
          packageType: { type: 'string', enum: ['DOCUMENT', 'SMALL_BOX', 'MEDIUM_BOX', 'LARGE_BOX', 'CUSTOM'] },
          priority: { type: 'string', enum: ['STANDARD', 'EXPRESS', 'SAME_DAY', 'SCHEDULED'] },
          codAmount: num(),
          paymentMethod: { type: 'string', enum: ['COD', 'WALLET'], description: 'WALLET pays the charge from the customer wallet' },
          deliveryChargePaymentMethod: { type: 'string', enum: ['WALLET', 'CASH'], description: 'CASH is collected by the pickup rider; WALLET is debited at booking' },
          contents: str(),
          deliveryNote: str(),
          originLockerId: str(),
          destinationLockerId: str(),
          lockerSize: { type: 'string', enum: ['SMALL', 'MEDIUM', 'LARGE', 'XLARGE'] },
          lockerFeePayer: { type: 'string', enum: ['SENDER', 'RECEIVER'] },
        },
      },
      response: created({ parcel: { type: 'object', additionalProperties: true } }),
    },
  }, controller.createParcel.bind(controller));

  app.get('/parcels', {
    schema: {
      tags: ['Customers'],
      summary: 'My parcels',
      description: 'Paginated list of parcels related to the authenticated customer (sent or received)',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          status: str('Filter by status'),
          search: str('Search tracking number or recipient name'),
        },
      },
      response: paginated({ type: 'object', additionalProperties: true }),
    },
  }, controller.listCustomerParcels.bind(controller));

  app.get('/parcels/:id', {
    schema: {
      tags: ['Customers'],
      summary: 'Get parcel',
      description: 'Get one of the customer own parcels',
      params: idParam,
      response: ok({ parcel: { type: 'object', additionalProperties: true } }),
    },
  }, controller.getCustomerParcel.bind(controller));

  app.put('/parcels/:id', {
    schema: {
      tags: ['Customers'],
      summary: 'Update parcel',
      description: 'Update a customer parcel (e.g. recipient details)',
      params: idParam,
      body: {
        type: 'object',
        properties: {
          recipientName: str(),
          recipientPhone: str(),
          recipientAddress: str(),
          recipientCity: str(),
          recipientDistrict: str(),
          weight: num(),
          contents: str(),
          deliveryNote: str(),
        },
      },
      response: ok({ parcel: { type: 'object', additionalProperties: true } }),
    },
  }, controller.updateCustomerParcel.bind(controller));

  app.post('/parcels/:id/label', {
    schema: {
      tags: ['Customers'],
      summary: 'Generate parcel label',
      description: 'Generate a printable thermal label (barcode + QR) for the customer own parcel',
      params: idParam,
      response: ok({ label: { type: 'object', additionalProperties: true } }),
    },
  }, controller.generateParcelLabel.bind(controller));

  app.post('/parcels/:id/cancel', {
    schema: {
      tags: ['Customers'],
      summary: 'Cancel parcel',
      description: 'Cancel a customer own parcel (only before pickup; prepaid wallet charges are refunded)',
      params: idParam,
      response: ok({ parcel: { type: 'object', additionalProperties: true } }),
    },
  }, controller.cancelCustomerParcel.bind(controller));

  // Tracking & Requests
  app.get('/track/:trackingNumber', {
    schema: {
      tags: ['Customers'],
      summary: 'Track parcel',
      description: 'Track a parcel by tracking number',
      params: { type: 'object', required: ['trackingNumber'], properties: { trackingNumber: str() } },
      response: ok({ type: 'object', additionalProperties: true }),
    },
  }, controller.trackParcel.bind(controller));

  app.post('/reschedule', {
    schema: {
      tags: ['Customers'],
      summary: 'Request reschedule',
      description: 'Request a delivery reschedule for a parcel',
      body: {
        type: 'object',
        required: ['parcelId', 'newDate'],
        properties: {
          parcelId: str(),
          newDate: str('New expected delivery date (ISO)'),
          reason: str(),
        },
      },
      response: ok({ rescheduled: bool(), newDate: str() }),
    },
  }, controller.requestReschedule.bind(controller));

  app.post('/return-request', {
    schema: {
      tags: ['Customers'],
      summary: 'Request return',
      description: 'Customer requests a return-to-merchant for a delivered/failed parcel',
      body: {
        type: 'object',
        required: ['parcelId', 'reason'],
        properties: { parcelId: str(), reason: str() },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
  }, controller.requestReturn.bind(controller));

  // My return requests (customer-scoped in the returns service)
  app.get('/return-requests', {
    schema: {
      tags: ['Customers'],
      summary: 'My return requests',
      description: 'List return requests raised by the authenticated customer',
      query: {
        ...paginationQuery,
        properties: { ...paginationQuery.properties, status: str('Filter by return status') },
      },
      response: paginated({ type: 'object', additionalProperties: true }),
    },
  }, returnsController.list.bind(returnsController));

  // Dashboard
  app.get('/dashboard', {
    schema: {
      tags: ['Customers'],
      summary: 'Customer dashboard',
      description: 'Dashboard summary: counts of in-transit, delivered, pending parcels',
      response: ok({
        totalParcels: int(),
        inTransit: int(),
        delivered: int(),
        pending: int(),
        recentParcels: { type: 'array', items: { type: 'object', additionalProperties: true } },
        recentActivity: { type: 'array', items: { type: 'object', additionalProperties: true } },
      }),
    },
  }, controller.getDashboard.bind(controller));

  // Profile
  app.get('/profile', {
    schema: {
      tags: ['Customers'],
      summary: 'Get profile',
      description: 'Get the customer profile of the authenticated user',
      response: ok({ profile: { type: 'object', additionalProperties: true } }),
    },
  }, controller.getProfile.bind(controller));

  app.put('/profile', {
    schema: {
      tags: ['Customers'],
      summary: 'Update profile',
      description: 'Update the customer profile',
      body: {
        type: 'object',
        properties: {
          fullName: str(),
          phone: str(),
          email: str(),
          avatar: str(),
          avatarUrl: str(),
          address: str(),
          city: str(),
          district: str(),
          division: str(),
          postalCode: str(),
        },
      },
      response: ok({ profile: { type: 'object', additionalProperties: true } }),
    },
  }, controller.updateProfile.bind(controller));

  // Support tickets
  app.get('/support/tickets', {
    schema: {
      tags: ['Customers'],
      summary: 'My support tickets',
      description: 'List support tickets of the authenticated customer',
      response: ok({ type: 'array', items: { type: 'object', additionalProperties: true } }),
    },
  }, async (request, reply) => {
    const result = await supportService.listTickets(request.query as any, request.user!);
    sendSuccess(reply, result.data);
  });

  app.post('/support/tickets', {
    schema: {
      tags: ['Customers'],
      summary: 'Create support ticket',
      description: 'Open a new support ticket as a customer',
      body: {
        type: 'object',
        required: ['subject', 'description'],
        properties: {
          subject: str(),
          description: str(),
          category: str('e.g. DELIVERY / BILLING / OTHER'),
          parcelId: str('Related parcel ID'),
          priority: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] },
        },
      },
      response: created({ ticket: { type: 'object', additionalProperties: true } }),
    },
  }, async (request, reply) => {
    const ticket = await supportService.createTicket(request.body as any, request.user!);
    sendCreated(reply, ticket, 'Ticket created');
  });
}
