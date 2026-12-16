import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { ForbiddenError } from '@core/errors/index.js';
import { MerchantController } from '../controllers/merchant.controller.js';
import {
  createMerchantSchema, updateMerchantSchema, updateMerchantProfileSchema, pricingRuleSchema,
  createApiKeySchema, createWebhookSchema,
} from '../validators/merchant.validator.js';
import { ok, created, paginated, idParam, paginationQuery, str, int, num, bool, params, query, deliveryArea } from '@core/utils/swagger.js';

const controller = new MerchantController();

const convertSchema = (schema: any) => z.toJSONSchema(schema, { target: 'draft-7', io: 'input' });

/** Merchant owner (not staff) — used by owner-managed resources: stores, staff, API keys. */
const merchantOwnerOnly = authorize(UserRole.MERCHANT);

/** Merchant owner or staff — shared operational data such as the recipient address book. */
const merchantTeam = authorize(UserRole.MERCHANT, UserRole.MERCHANT_STAFF);

const merchantOwner = async (request: FastifyRequest, reply: FastifyReply) => {
  if (!request.user) throw new ForbiddenError('Unauthorized');
  const { id } = request.params as { id: string };
  if (request.user.role === UserRole.SUPER_ADMIN || request.user.role === UserRole.ADMIN) return;
  if (request.user.merchantId && request.user.merchantId === id) return;
  throw new ForbiddenError('Access denied to this merchant');
};

/**
 * Owner-only guard for merchant credentials (API keys + webhooks). Merchant
 * staff are rejected outright like `merchantOwnerOnly`, but the :id param is
 * still re-checked (as `merchantOwner` does) so one merchant owner can never
 * manage another merchant's credentials. Admins keep operational access for
 * incident response.
 */
const merchantOwnerOnlyScoped = async (request: FastifyRequest, reply: FastifyReply) => {
  if (!request.user) throw new ForbiddenError('Unauthorized');
  const { id } = request.params as { id: string };
  if (request.user.role === UserRole.SUPER_ADMIN || request.user.role === UserRole.ADMIN) return;
  if (request.user.role === UserRole.MERCHANT && request.user.merchantId && request.user.merchantId === id) return;
  throw new ForbiddenError('Only the merchant owner can manage API keys and webhooks');
};

const merchantSchema = {
  type: 'object',
  properties: {
    id: str('Merchant ID'),
    companyName: str(),
    tradeName: str(),
    businessType: str(),
    registrationNumber: str(),
    taxId: str(),
    website: str(),
    email: str(),
    phone: str(),
    alternatePhone: str(),
    logo: str(),
    address: str(),
    city: str(),
    district: str(),
    division: str(),
    postalCode: str(),
    googleMapsLink: str(),
    latitude: num(),
    longitude: num(),
    deliveryArea,
    verificationStatus: { type: 'string', enum: ['PENDING', 'VERIFIED', 'REJECTED', 'SUSPENDED'] },
    verifiedAt: str(),
    verifiedBy: str(),
    rejectionReason: str(),
    isActive: bool(),
    codEnabled: bool(),
    codLimit: num(),
    isVerified: bool(),
    status: { type: 'string', enum: ['PENDING', 'ACTIVE', 'SUSPENDED', 'BLOCKED'] },
    createdAt: str(),
    updatedAt: str(),
  },
};

const storeSchemaSwagger = {
  type: 'object',
  properties: {
    id: str('Store ID'),
    merchantId: str(),
    name: str('Store name'),
    contactName: str(),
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
    isActive: bool(),
  },
};

const pricingRuleSchemaSwagger = {
  type: 'object',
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

const labelDesignSchema = {
  type: 'object',
  properties: {
    widthCm: num('Label width in centimeters'),
    heightCm: num('Label height in centimeters'),
    fontSize: num('Base font size in points'),
    logoUrl: str('Logo image URL'),
    headerText: str('Text shown at the top of the label'),
    footerText: str('Text shown at the bottom of the label'),
    showMerchantName: bool(),
    showTrackingNumber: bool(),
    showBarcode: bool(),
    showQrCode: bool(),
    showRecipientName: bool(),
    showRecipientPhone: bool(),
    showRecipientAddress: bool(),
    showSenderName: bool(),
    showWeight: bool(),
    showCodAmount: bool(),
    showPackageType: bool(),
  },
};

export async function merchantRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  // Admin routes
  app.get('/', {
    schema: {
      tags: ['Merchants'],
      summary: 'List merchants',
      description: 'Paginated list of merchants (admin)',
      query: paginationQuery,
      response: paginated(merchantSchema),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.list.bind(controller));

  app.get('/lookup', {
    schema: {
      tags: ['Merchants'],
      summary: 'Merchant lookup',
      description: 'Lightweight merchant list for pickers (operations and finance staff)',
      query: paginationQuery,
      response: paginated({ type: 'object', properties: { id: str(), companyName: str(), tradeName: str(), phone: str(), isActive: bool(), verificationStatus: str() } }),
    },
    preHandler: [authorize(
      UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR,
      UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT,
    )],
  }, controller.lookup.bind(controller));

  app.get('/:id', {
    schema: {
      tags: ['Merchants'],
      summary: 'Get merchant',
      description: 'Get a single merchant by id',
      params: idParam,
      response: ok({ merchant: merchantSchema }),
    },
    preHandler: [merchantOwner],
  }, controller.getById.bind(controller));

  app.post('/', {
    schema: {
      tags: ['Merchants'],
      summary: 'Create merchant',
      description: 'Register a new merchant (admin)',
      body: convertSchema(createMerchantSchema),
      response: created({ merchant: merchantSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.create.bind(controller));

  app.put('/:id', {
    schema: {
      tags: ['Merchants'],
      summary: 'Update merchant',
      description: 'Update merchant details (admin)',
      params: idParam,
      body: convertSchema(updateMerchantSchema),
      response: ok({ merchant: merchantSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.update.bind(controller));

  app.patch('/:id/verify', {
    schema: {
      tags: ['Merchants'],
      summary: 'Verify merchant',
      description: 'Approve / verify a merchant (admin)',
      params: idParam,
      response: ok({ merchant: merchantSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.verify.bind(controller));

  app.patch('/:id/reject', {
    schema: {
      tags: ['Merchants'],
      summary: 'Reject merchant verification',
      description: 'Reject a merchant KYC / verification with an optional reason (admin)',
      params: idParam,
      body: { type: 'object', additionalProperties: false, properties: { reason: { type: 'string', maxLength: 500 } } },
      response: ok({ merchant: merchantSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.reject.bind(controller));

  app.delete('/:id', {
    schema: {
      tags: ['Merchants'],
      summary: 'Delete merchant',
      description: 'Soft-delete a merchant and deactivate their account (admin)',
      params: idParam,
      response: ok(),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.remove.bind(controller));

  // Merchant self-service
  app.get('/me/profile', {
    schema: {
      tags: ['Merchants'],
      summary: 'My merchant profile',
      description: 'Get the profile of the merchant associated with the authenticated user',
      response: ok({ merchant: merchantSchema }),
    },
  }, controller.getMyProfile.bind(controller));

  app.put('/me/profile', {
    schema: {
      tags: ['Merchants'],
      summary: 'Update my merchant profile',
      description: 'Update the business profile of the authenticated merchant',
      body: convertSchema(updateMerchantProfileSchema),
      response: ok({ merchant: merchantSchema }),
    },
    preHandler: [authorize(UserRole.MERCHANT)],
  }, controller.updateMyProfile.bind(controller));

  app.get('/wallet/me', {
    schema: {
      tags: ['Merchants'],
      summary: 'My wallet balance',
      description: 'Wallet summary (balance / pending / charges) for the authenticated merchant portal',
      response: ok({
        balance: num(),
        pendingBalance: num(),
        totalCharges: num(),
        lastTransactionAt: { type: ['string', 'null'], nullable: true },
        hasWallet: bool(),
      }),
    },
  }, controller.getMyWallet.bind(controller));

  // ===== Merchant stores (pickup / sender locations) =====
  app.get('/me/stores', {
    schema: {
      tags: ['Merchants'],
      summary: 'List my stores',
      description: 'List the stores (pickup / sender locations) of the authenticated merchant',
      response: ok({ type: 'array', items: storeSchemaSwagger }),
    },
  }, controller.getStores.bind(controller));

  app.post('/me/stores', {
    schema: {
      tags: ['Merchants'],
      summary: 'Create store',
      description: 'Add a store / pickup location for the authenticated merchant',
      body: {
        type: 'object',
        required: ['name', 'phone', 'address', 'city', 'district', 'division'],
        properties: {
          name: str('Store name e.g. Main Outlet'),
          contactName: str(),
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
      response: created({ store: storeSchemaSwagger }),
    },
    preHandler: [merchantOwnerOnly],
  }, controller.createStore.bind(controller));

  app.put('/me/stores/:storeId', {
    schema: {
      tags: ['Merchants'],
      summary: 'Update store',
      description: 'Update one of the authenticated merchant stores',
      params: params({ storeId: str('Store ID') }, ['storeId']),
      body: {
        type: 'object',
        properties: {
          name: str(), contactName: str(), phone: str(), alternatePhone: str(),
          address: str(), city: str(), district: str(), division: str(), postalCode: str(),
          latitude: num(), longitude: num(), googleMapsLink: str(), deliveryArea, isDefault: bool(),
        },
      },
      response: ok({ store: storeSchemaSwagger }),
    },
    preHandler: [merchantOwnerOnly],
  }, controller.updateStore.bind(controller));

  app.patch('/me/stores/:storeId/default', {
    schema: {
      tags: ['Merchants'],
      summary: 'Set default store',
      description: 'Mark one of the merchant stores as the default pickup location',
      params: params({ storeId: str('Store ID') }, ['storeId']),
      response: ok(),
    },
    preHandler: [merchantOwnerOnly],
  }, controller.setDefaultStore.bind(controller));

  app.delete('/me/stores/:storeId', {
    schema: {
      tags: ['Merchants'],
      summary: 'Delete store',
      description: 'Remove a store from the authenticated merchant',
      params: params({ storeId: str('Store ID') }, ['storeId']),
      response: ok(),
    },
    preHandler: [merchantOwnerOnly],
  }, controller.deleteStore.bind(controller));

  // ===== Merchant staff (owner-managed sub-accounts) =====

  app.get('/me/staff', {
    schema: {
      tags: ['Merchants'],
      summary: 'List staff',
      description: 'List sub-accounts (MERCHANT_STAFF) belonging to the authenticated merchant',
      response: ok({ type: 'array', items: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [merchantOwnerOnly],
  }, controller.listStaff.bind(controller));

  app.post('/me/staff', {
    schema: {
      tags: ['Merchants'],
      summary: 'Create staff',
      description: 'Create a merchant staff sub-account with optional scoped permissions',
      body: {
        type: 'object',
        required: ['fullName', 'phone', 'password'],
        additionalProperties: false,
        properties: {
          fullName: str(),
          phone: str(),
          email: str(),
          password: str('Minimum 8 characters'),
          permissions: { type: 'array', items: str() },
        },
      },
      response: created({ staff: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [merchantOwnerOnly],
  }, controller.createStaff.bind(controller));

  app.put('/me/staff/:staffId', {
    schema: {
      tags: ['Merchants'],
      summary: 'Update staff',
      description: 'Update a merchant staff member (name, email, password, active flag, permissions)',
      params: params({ staffId: str('Staff user ID') }, ['staffId']),
      body: {
        type: 'object',
        additionalProperties: false,
        properties: {
          fullName: str(),
          email: str(),
          password: str('Minimum 8 characters'),
          isActive: bool(),
          permissions: { type: 'array', items: str() },
        },
      },
      response: ok({ staff: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [merchantOwnerOnly],
  }, controller.updateStaff.bind(controller));

  app.delete('/me/staff/:staffId', {
    schema: {
      tags: ['Merchants'],
      summary: 'Deactivate staff',
      description: 'Deactivate a merchant staff member and revoke their sessions/permissions',
      params: params({ staffId: str('Staff user ID') }, ['staffId']),
      response: ok(),
    },
    preHandler: [merchantOwnerOnly],
  }, controller.deleteStaff.bind(controller));

  // Pricing
  app.get('/:id/pricing', {
    schema: {
      tags: ['Merchants'],
      summary: 'Get pricing rules',
      description: 'Get all pricing rules for a merchant',
      params: idParam,
      response: ok({ type: 'array', items: pricingRuleSchemaSwagger }),
    },
    preHandler: [merchantOwner],
  }, controller.getPricing.bind(controller));

  app.get('/:id/pricing/quote', {
    schema: {
      tags: ['Merchants'],
      summary: 'Quote pricing',
      description: 'Calculate delivery cost for a parcel based on merchant pricing rules',
      params: idParam,
      query: query({
        weight: num('Weight in kg'),
        codAmount: num('COD amount (optional)'),
        length: num('Length in cm (optional, for volumetric weight)'),
        width: num('Width in cm (optional)'),
        height: num('Height in cm (optional)'),
        promotionCode: str('Optional promotion code'),
      }),
      response: ok({
        weight: num(),
        length: num(),
        width: num(),
        height: num(),
        volumeWeight: num(),
        effectiveWeight: num(),
        codAmount: num(),
        deliveryCharge: num(),
        codFee: num(),
        vatAmount: num(),
        totalCharge: num(),
        rule: pricingRuleSchemaSwagger,
      }),
    },
    preHandler: [merchantOwner],
  }, controller.quotePricing.bind(controller));

  app.put('/:id/pricing', {
    schema: {
      tags: ['Merchants'],
      summary: 'Set pricing rules',
      description: 'Replace all pricing rules for a merchant (admin)',
      params: idParam,
      body: { type: 'array', items: convertSchema(pricingRuleSchema) },
      response: ok({ type: 'array', items: pricingRuleSchemaSwagger }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.setPricing.bind(controller));

  // API Keys (merchant owner only — staff never see or manage credentials)
  app.get('/:id/api-keys', {
    schema: {
      tags: ['Merchants'],
      summary: 'List API keys',
      description: 'List API key metadata for a merchant (owner/admin only; the secret is never returned)',
      params: idParam,
      response: ok({ type: 'array', items: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [merchantOwnerOnlyScoped],
  }, controller.getApiKeys.bind(controller));

  app.post('/:id/api-keys', {
    schema: {
      tags: ['Merchants'],
      summary: 'Create API key',
      description: 'Create a new API key for a merchant (owner/admin only). The plaintext key is returned once in this response and is stored only as a hash',
      params: idParam,
      body: convertSchema(createApiKeySchema),
      response: created({ apiKey: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [merchantOwnerOnlyScoped],
  }, controller.createApiKey.bind(controller));

  app.delete('/:id/api-keys/:keyId', {
    schema: {
      tags: ['Merchants'],
      summary: 'Revoke API key',
      description: 'Revoke (invalidate) an API key (owner/admin only)',
      params: params({ id: str(), keyId: str('API key ID') }, ['id', 'keyId']),
      response: ok(),
    },
    preHandler: [merchantOwnerOnlyScoped],
  }, controller.revokeApiKey.bind(controller));

  // Webhooks (merchant owner only — staff never manage webhook endpoints)
  app.get('/:id/webhooks', {
    schema: {
      tags: ['Merchants'],
      summary: 'List webhooks',
      description: 'List registered webhooks for a merchant (owner/admin only)',
      params: idParam,
      response: ok({ type: 'array', items: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [merchantOwnerOnlyScoped],
  }, controller.getWebhooks.bind(controller));

  app.post('/:id/webhooks', {
    schema: {
      tags: ['Merchants'],
      summary: 'Create webhook',
      description: 'Register a webhook endpoint for a merchant (owner/admin only)',
      params: idParam,
      body: convertSchema(createWebhookSchema),
      response: created({ webhook: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [merchantOwnerOnlyScoped],
  }, controller.createWebhook.bind(controller));

  app.put('/:id/webhooks/:webhookId', {
    schema: {
      tags: ['Merchants'],
      summary: 'Update webhook',
      description: 'Update an existing webhook, e.g. URL or events (owner/admin only)',
      params: params({ id: str(), webhookId: str('Webhook ID') }, ['id', 'webhookId']),
      body: {
        type: 'object',
        properties: {
          url: str('New webhook URL'),
          events: { type: 'array', items: str() },
          isActive: bool(),
        },
      },
      response: ok({ webhook: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [merchantOwnerOnlyScoped],
  }, controller.updateWebhook.bind(controller));

  // Finance
  app.get('/:id/wallet', {
    schema: {
      tags: ['Merchants'],
      summary: 'Get wallet',
      description: 'Get the wallet balance of a merchant',
      params: idParam,
      response: ok({ wallet: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [merchantOwner],
  }, controller.getWallet.bind(controller));

  app.get('/:id/settlements', {
    schema: {
      tags: ['Merchants'],
      summary: 'List settlements',
      description: 'Paginated list of settlements for a merchant',
      params: idParam,
      query: paginationQuery,
      response: paginated({ type: 'object', additionalProperties: true }),
    },
    preHandler: [merchantOwner],
  }, controller.getSettlements.bind(controller));

  app.get('/:id/invoices', {
    schema: {
      tags: ['Merchants'],
      summary: 'List invoices',
      description: 'Paginated list of invoices for a merchant',
      params: idParam,
      query: paginationQuery,
      response: paginated({ type: 'object', additionalProperties: true }),
    },
    preHandler: [merchantOwner],
  }, controller.getInvoices.bind(controller));

  // Documents
  app.post('/:id/documents', {
    schema: {
      tags: ['Merchants'],
      summary: 'Upload document',
      description: 'Upload a verification document for a merchant (multipart/form-data, fields: documentType + file)',
      params: idParam,
      consumes: ['multipart/form-data'],
      response: created({ document: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [merchantOwner],
  }, controller.uploadDocument.bind(controller));

  // Label design (thermal print 4x8cm)
  app.get('/:id/label-design', {
    schema: {
      tags: ['Merchants'],
      summary: 'Get label design',
      description: 'Get the custom thermal label design of a merchant',
      params: idParam,
      response: ok({ labelDesign: labelDesignSchema }),
    },
    preHandler: [merchantOwner],
  }, controller.getLabelDesign.bind(controller));

  app.put('/:id/label-design', {
    schema: {
      tags: ['Merchants'],
      summary: 'Update label design',
      description: 'Customize the thermal label design (4x8cm) used for parcel printing',
      params: idParam,
      body: labelDesignSchema,
      response: ok({ labelDesign: labelDesignSchema }),
    },
    preHandler: [merchantOwner],
  }, controller.updateLabelDesign.bind(controller));

  // Merchant dashboard
  app.get('/:id/dashboard', {
    schema: {
      tags: ['Merchants'],
      summary: 'Merchant dashboard',
      description: 'Dashboard overview stats, status breakdown, volume trend and recent parcels for a merchant',
      params: idParam,
      response: ok({
        overview: { type: 'object', additionalProperties: true },
        statusBreakdown: { type: 'array', items: { type: 'object', additionalProperties: true } },
        volumeTrend: { type: 'array', items: { type: 'object', additionalProperties: true } },
        recentParcels: { type: 'array', items: { type: 'object', additionalProperties: true } },
      }),
    },
    preHandler: [merchantOwner],
  }, controller.getDashboard.bind(controller));

  app.get('/:id/health', {
    schema: {
      tags: ['Merchants'],
      summary: 'Merchant operational health',
      description: 'COD aging buckets, return/success rate, SLA breaches, average delivery time and settlement exposure.',
      params: idParam,
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [merchantOwner],
  }, controller.getHealth.bind(controller));

  // Merchant earnings summary
  app.get('/:id/earnings/summary', {
    schema: {
      tags: ['Merchants'],
      summary: 'Merchant earnings summary',
      description: 'Earnings overview, charge breakdown and monthly trend for a merchant',
      params: idParam,
      response: ok({
        wallet: { type: 'object', additionalProperties: true },
        summary: { type: 'object', additionalProperties: true },
        breakdown: { type: 'object', additionalProperties: true },
        monthly: { type: 'array', items: { type: 'object', additionalProperties: true } },
      }),
    },
    preHandler: [merchantOwner],
  }, controller.getEarningsSummary.bind(controller));

  // Saved addresses (return / pickup addresses)
  app.get('/:id/addresses', {
    schema: {
      tags: ['Merchants'],
      summary: 'List saved addresses',
      description: 'Saved return / pickup addresses for a merchant',
      params: idParam,
      response: ok({ type: 'array', items: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [merchantOwner],
  }, controller.getAddresses.bind(controller));

  app.post('/:id/addresses', {
    schema: {
      tags: ['Merchants'],
      summary: 'Add saved address',
      description: 'Add a return / pickup address for a merchant',
      params: idParam,
      body: {
        type: 'object',
        required: ['fullName', 'phone', 'address', 'city', 'district', 'division'],
        properties: {
          label: str('Address label e.g. Office, Warehouse'),
          fullName: str('Contact name'),
          phone: str('Contact phone'),
          alternatePhone: str(),
          address: str(),
          city: str(),
          district: str(),
          division: str(),
          postalCode: str(),
          deliveryArea,
          isDefault: bool(),
        },
      },
      response: created({ address: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [merchantOwner],
  }, controller.createAddress.bind(controller));

  app.put('/:id/addresses/:addressId', {
    schema: {
      tags: ['Merchants'],
      summary: 'Update saved address',
      description: 'Update a saved return / pickup address',
      params: params({ id: str(), addressId: str('Address ID') }, ['id', 'addressId']),
      body: {
        type: 'object',
        properties: {
          label: str(), fullName: str(), phone: str(), alternatePhone: str(),
          address: str(), city: str(), district: str(), division: str(),
          postalCode: str(), deliveryArea, isDefault: bool(),
        },
      },
      response: ok({ address: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [merchantOwner],
  }, controller.updateAddress.bind(controller));

  app.patch('/:id/addresses/:addressId/default', {
    schema: {
      tags: ['Merchants'],
      summary: 'Set default address',
      description: 'Mark a saved address as the default return address',
      params: params({ id: str(), addressId: str('Address ID') }, ['id', 'addressId']),
      response: ok(),
    },
    preHandler: [merchantOwner],
  }, controller.setDefaultAddress.bind(controller));

  app.delete('/:id/addresses/:addressId', {
    schema: {
      tags: ['Merchants'],
      summary: 'Delete saved address',
      description: 'Delete a saved return / pickup address',
      params: params({ id: str(), addressId: str('Address ID') }, ['id', 'addressId']),
      response: ok(),
    },
    preHandler: [merchantOwner],
  }, controller.deleteAddress.bind(controller));

  // ===== Recipient address book (owner + staff) =====
  const addressBookSchema = {
    type: 'object',
    properties: {
      id: str(),
      merchantId: str(),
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
      isActive: bool(),
      usageCount: int(),
      lastUsedAt: str(),
      createdAt: str(),
      updatedAt: str(),
    },
  };

  const addressBookBody = {
    type: 'object',
    required: ['fullName', 'phone', 'address', 'city', 'district', 'division'],
    properties: {
      label: str('Address label e.g. Home, Office'),
      fullName: str('Recipient name'),
      phone: str('Recipient phone'),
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

  app.get('/me/address-book', {
    schema: {
      tags: ['Merchants'],
      summary: 'List recipient address book',
      description: 'Saved recipient addresses of the authenticated merchant, searchable by name, phone, label or address',
      query: {
        type: 'object',
        properties: {
          page: int(), limit: int(), search: str(), district: str(),
        },
      },
      response: paginated(addressBookSchema),
    },
    preHandler: [merchantTeam],
  }, controller.listAddressBook.bind(controller));

  app.post('/me/address-book', {
    schema: {
      tags: ['Merchants'],
      summary: 'Add recipient address book entry',
      description: 'Save a recipient address for quick parcel booking. The first entry becomes the default.',
      body: addressBookBody,
      response: created({ address: addressBookSchema }),
    },
    preHandler: [merchantTeam],
  }, controller.createAddressBookEntry.bind(controller));

  app.put('/me/address-book/:addressId', {
    schema: {
      tags: ['Merchants'],
      summary: 'Update recipient address book entry',
      description: 'Update a saved recipient address',
      params: params({ addressId: str('Address book entry ID') }, ['addressId']),
      body: {
        type: 'object',
        properties: {
          label: str(), fullName: str(), phone: str(), alternatePhone: str(),
          address: str(), city: str(), district: str(), division: str(), postalCode: str(),
          latitude: num(), longitude: num(), googleMapsLink: str(), deliveryArea, isDefault: bool(),
        },
      },
      response: ok({ address: addressBookSchema }),
    },
    preHandler: [merchantTeam],
  }, controller.updateAddressBookEntry.bind(controller));

  app.delete('/me/address-book/:addressId', {
    schema: {
      tags: ['Merchants'],
      summary: 'Delete recipient address book entry',
      description: 'Soft-delete a saved recipient address',
      params: params({ addressId: str('Address book entry ID') }, ['addressId']),
      response: ok(),
    },
    preHandler: [merchantTeam],
  }, controller.deleteAddressBookEntry.bind(controller));

  app.patch('/me/address-book/:addressId/default', {
    schema: {
      tags: ['Merchants'],
      summary: 'Set default recipient address',
      description: 'Mark a saved recipient address as the default for new bookings',
      params: params({ addressId: str('Address book entry ID') }, ['addressId']),
      response: ok(),
    },
    preHandler: [merchantTeam],
  }, controller.setDefaultAddressBookEntry.bind(controller));

  app.post('/me/address-book/:addressId/used', {
    schema: {
      tags: ['Merchants'],
      summary: 'Record address book usage',
      description: 'Increment the usage counter when an address is used to create a parcel',
      params: params({ addressId: str('Address book entry ID') }, ['addressId']),
      response: ok({ address: addressBookSchema }),
    },
    preHandler: [merchantTeam],
  }, controller.markAddressBookEntryUsed.bind(controller));

  // ===== End-of-day handover manifest =====
  const eodManifestQuery = {
    type: 'object',
    properties: {
      date: str('Manifest day in Asia/Dhaka (YYYY-MM-DD). Defaults to today.'),
      storeId: str('Filter to one merchant store'),
      status: str('Filter to one parcel status'),
    },
  };

  app.get('/me/manifests/eod', {
    schema: {
      tags: ['Merchants'],
      summary: 'End-of-day handover manifest',
      description: 'Parcels booked by the merchant on a Dhaka calendar day, with COD/charge totals and status breakdown',
      query: eodManifestQuery,
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [merchantTeam],
  }, controller.getEndOfDayManifest.bind(controller));

  app.get('/me/manifests/eod.csv', {
    schema: {
      tags: ['Merchants'],
      summary: 'Export end-of-day handover manifest',
      description: 'Download the end-of-day handover manifest as CSV',
      query: eodManifestQuery,
    },
    preHandler: [merchantTeam],
  }, controller.exportEndOfDayManifestCsv.bind(controller));

  app.delete('/:id/webhooks/:webhookId', {
    schema: {
      tags: ['Merchants'],
      summary: 'Delete webhook',
      description: 'Delete a merchant webhook and its delivery history (owner/admin only)',
      params: params({ id: str(), webhookId: str('Webhook ID') }, ['id', 'webhookId']),
      response: ok(),
    },
    preHandler: [merchantOwnerOnlyScoped],
  }, controller.deleteWebhook.bind(controller));

  // Webhook delivery logs
  app.get('/:id/webhooks/:webhookId/deliveries', {
    schema: {
      tags: ['Merchants'],
      summary: 'Webhook delivery log',
      description: 'Paginated delivery attempts for a merchant webhook (owner/admin only)',
      params: params({ id: str(), webhookId: str('Webhook ID') }, ['id', 'webhookId']),
      query: paginationQuery,
      response: paginated({ type: 'object', additionalProperties: true }),
    },
    preHandler: [merchantOwnerOnlyScoped],
  }, controller.getWebhookDeliveries.bind(controller));

  app.post('/:id/webhooks/:webhookId/deliveries/:deliveryId/replay', {
    schema: {
      tags: ['Merchants'],
      summary: 'Replay webhook delivery',
      description: 'Re-send a historical webhook delivery as a new delivery attempt (owner/admin only)',
      params: params(
        { id: str(), webhookId: str('Webhook ID'), deliveryId: str('Delivery ID') },
        ['id', 'webhookId', 'deliveryId'],
      ),
      response: created({ delivery: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [merchantOwnerOnlyScoped],
  }, controller.replayWebhookDelivery.bind(controller));
}
