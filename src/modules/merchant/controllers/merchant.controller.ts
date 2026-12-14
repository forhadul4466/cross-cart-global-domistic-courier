import { FastifyRequest, FastifyReply } from 'fastify';
import { MerchantService } from '../services/merchant.service.js';
import { sendSuccess, sendCreated, sendPaginated } from '@core/utils/response.js';
import { BadRequestError, ForbiddenError } from '@core/errors/index.js';
import { UserRole } from '@core/types/index.js';

const merchantService = new MerchantService();

export class MerchantController {
  async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await merchantService.list(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  async lookup(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await merchantService.lookup(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  async getById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const merchant = await merchantService.getById(id);
    sendSuccess(reply, merchant);
  }

  async getMyProfile(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const merchant = await merchantService.getById(request.user!.merchantId!);
    sendSuccess(reply, merchant);
  }

  async updateMyProfile(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    if (!request.user!.merchantId) throw new BadRequestError('No merchant profile linked to this account');
    const merchant = await merchantService.updateMyProfile(
      request.user!.merchantId,
      request.body as any,
      request.user!,
    );
    sendSuccess(reply, merchant, 'Merchant profile updated');
  }

  async getMyWallet(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const wallet = await merchantService.getMyWallet(request.user!.merchantId!);
    sendSuccess(reply, wallet);
  }

  async getHealth(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const user = request.user!;
    if ([UserRole.MERCHANT, UserRole.MERCHANT_STAFF].includes(user.role) && String(user.merchantId) !== String(id)) {
      throw new ForbiddenError('Access denied to this merchant');
    }
    const health = await merchantService.getHealth(id);
    sendSuccess(reply, health);
  }

  async create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const merchant = await merchantService.create(request.body as any, request.user!);
    sendCreated(reply, merchant, 'Merchant registered');
  }

  async update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const merchant = await merchantService.update(id, request.body as any, request.user!);
    sendSuccess(reply, merchant, 'Merchant updated');
  }

  async remove(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const result = await merchantService.remove(id);
    sendSuccess(reply, result, 'Merchant deleted');
  }

  async verify(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const merchant = await merchantService.verify(id, request.user!);
    sendSuccess(reply, merchant, 'Merchant verified');
  }

  async reject(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const merchant = await merchantService.reject(id, request.body as any, request.user!);
    sendSuccess(reply, merchant, 'Merchant verification rejected');
  }

  async getPricing(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const pricing = await merchantService.getPricing(id);
    sendSuccess(reply, pricing);
  }

  async setPricing(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await merchantService.setPricing(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Pricing rules updated');
  }

  async quotePricing(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await merchantService.quotePricing(id, request.query as any);
    sendSuccess(reply, data);
  }

  async getApiKeys(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const keys = await merchantService.getApiKeys(id);
    sendSuccess(reply, keys);
  }

  async createApiKey(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const key = await merchantService.createApiKey(id, request.body as any, request.user!);
    sendCreated(reply, key, 'API key created');
  }

  async revokeApiKey(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id, keyId } = request.params as { id: string; keyId: string };
    await merchantService.revokeApiKey(id, keyId);
    sendSuccess(reply, null, 'API key revoked');
  }

  async getWebhooks(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const webhooks = await merchantService.getWebhooks(id);
    sendSuccess(reply, webhooks);
  }

  async createWebhook(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const webhook = await merchantService.createWebhook(id, request.body as any, request.user!);
    sendCreated(reply, webhook, 'Webhook created');
  }

  async updateWebhook(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id, webhookId } = request.params as { id: string; webhookId: string };
    const webhook = await merchantService.updateWebhook(id, webhookId, request.body as any);
    sendSuccess(reply, webhook, 'Webhook updated');
  }

  async getWallet(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const wallet = await merchantService.getWallet(id);
    sendSuccess(reply, wallet);
  }

  async getSettlements(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const result = await merchantService.getSettlements(id, request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  async getInvoices(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const result = await merchantService.getInvoices(id, request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  async uploadDocument(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    let documentType = '';
    let buffer: Buffer | null = null;
    let mimetype = '';
    let originalname = '';
    const parts = request.parts();
    for await (const part of parts) {
      if (part.type === 'field') {
        if (part.fieldname === 'documentType') documentType = String(part.value);
      } else if (part.type === 'file') {
        buffer = await part.toBuffer();
        mimetype = part.mimetype;
        originalname = part.filename || '';
      }
    }
    if (!buffer || buffer.length === 0) {
      throw new BadRequestError('No file uploaded');
    }
    const doc = await merchantService.uploadDocument(id, { documentType, buffer, mimetype, originalname }, request.user!);
    sendCreated(reply, doc, 'Document uploaded');
  }

  async getLabelDesign(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const design = await merchantService.getLabelDesign(id);
    sendSuccess(reply, design);
  }

  async updateLabelDesign(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const design = await merchantService.updateLabelDesign(id, request.body as any, request.user!);
    sendSuccess(reply, design, 'Label design updated');
  }

  async getDashboard(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await merchantService.getDashboard(id, request.query as any);
    sendSuccess(reply, data);
  }

  async getEarningsSummary(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await merchantService.getEarningsSummary(id);
    sendSuccess(reply, data);
  }

  async getAddresses(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const addresses = await merchantService.getAddresses(id);
    sendSuccess(reply, addresses);
  }

  async createAddress(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const address = await merchantService.createAddress(id, request.body as any);
    sendCreated(reply, address, 'Address added');
  }

  async updateAddress(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id, addressId } = request.params as { id: string; addressId: string };
    const address = await merchantService.updateAddress(id, addressId, request.body as any);
    sendSuccess(reply, address, 'Address updated');
  }

  async deleteAddress(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id, addressId } = request.params as { id: string; addressId: string };
    await merchantService.deleteAddress(id, addressId);
    sendSuccess(reply, null, 'Address deleted');
  }

  async setDefaultAddress(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id, addressId } = request.params as { id: string; addressId: string };
    await merchantService.setDefaultAddress(id, addressId);
    sendSuccess(reply, null, 'Default address set');
  }

  // ===== Recipient address book =====
  async listAddressBook(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await merchantService.listAddressBook(this.requireMerchant(request), request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  async createAddressBookEntry(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const entry = await merchantService.createAddressBookEntry(this.requireMerchant(request), request.body as any);
    sendCreated(reply, entry, 'Address book entry added');
  }

  async updateAddressBookEntry(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { addressId } = request.params as { addressId: string };
    const entry = await merchantService.updateAddressBookEntry(
      this.requireMerchant(request),
      addressId,
      request.body as any,
    );
    sendSuccess(reply, entry, 'Address book entry updated');
  }

  async deleteAddressBookEntry(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { addressId } = request.params as { addressId: string };
    await merchantService.deleteAddressBookEntry(this.requireMerchant(request), addressId);
    sendSuccess(reply, null, 'Address book entry deleted');
  }

  async setDefaultAddressBookEntry(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { addressId } = request.params as { addressId: string };
    await merchantService.setDefaultAddressBookEntry(this.requireMerchant(request), addressId);
    sendSuccess(reply, null, 'Default address book entry set');
  }

  async markAddressBookEntryUsed(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { addressId } = request.params as { addressId: string };
    const entry = await merchantService.markAddressBookEntryUsed(this.requireMerchant(request), addressId);
    sendSuccess(reply, entry, 'Address book usage recorded');
  }

  // ===== End-of-day handover manifest =====
  async getEndOfDayManifest(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const manifest = await merchantService.getEndOfDayManifest(this.requireMerchant(request), request.query as any);
    sendSuccess(reply, manifest);
  }

  async exportEndOfDayManifestCsv(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const manifest = await merchantService.getEndOfDayManifest(this.requireMerchant(request), request.query as any);
    const escape = (value: any) => {
      const text = value == null ? '' : String(value);
      return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    const header = [
      'Tracking Number', 'Merchant Order ID', 'Recipient', 'Phone', 'Address', 'City', 'District',
      'Weight (kg)', 'COD Amount', 'Delivery Charge', 'Payment', 'Status', 'Store', 'Created At',
    ];
    const rows = manifest.parcels.map((parcel: any) => [
      parcel.trackingNumber,
      parcel.merchantOrderId,
      parcel.recipientName,
      parcel.recipientPhone,
      parcel.recipientAddress,
      parcel.recipientCity,
      parcel.recipientDistrict,
      parcel.weight,
      parcel.codAmount,
      parcel.totalCharge ?? parcel.deliveryCharge,
      parcel.paymentMethod,
      parcel.status,
      parcel.storeName,
      parcel.createdAt ? new Date(parcel.createdAt).toISOString() : '',
    ]);
    const csv = [header, ...rows].map((row) => row.map(escape).join(',')).join('\r\n');
    reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="eod-manifest-${manifest.date}.csv"`)
      .send(`\uFEFF${csv}`);
  }

  // ===== Stores =====
  private requireMerchant(request: FastifyRequest): string {
    const merchantId = request.user?.merchantId;
    if (!merchantId) throw new BadRequestError('No merchant profile linked to this account');
    return merchantId;
  }

  async getStores(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const stores = await merchantService.listStores(this.requireMerchant(request));
    sendSuccess(reply, stores);
  }

  async createStore(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const store = await merchantService.createStore(this.requireMerchant(request), request.body as any);
    sendCreated(reply, store, 'Store added');
  }

  async updateStore(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { storeId } = request.params as { storeId: string };
    const store = await merchantService.updateStore(this.requireMerchant(request), storeId, request.body as any);
    sendSuccess(reply, store, 'Store updated');
  }

  async deleteStore(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { storeId } = request.params as { storeId: string };
    await merchantService.deleteStore(this.requireMerchant(request), storeId);
    sendSuccess(reply, null, 'Store deleted');
  }

  async setDefaultStore(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { storeId } = request.params as { storeId: string };
    await merchantService.setDefaultStore(this.requireMerchant(request), storeId);
    sendSuccess(reply, null, 'Default store set');
  }

  async getWebhookDeliveries(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id, webhookId } = request.params as { id: string; webhookId: string };
    const result = await merchantService.getWebhookDeliveries(id, webhookId, request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  // ===== Staff =====
  async listStaff(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const staff = await merchantService.listStaff(this.requireMerchant(request));
    sendSuccess(reply, staff);
  }

  async createStaff(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const staff = await merchantService.createStaff(
      this.requireMerchant(request),
      request.body as any,
      request.user!,
    );
    sendCreated(reply, staff, 'Staff member created');
  }

  async updateStaff(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { staffId } = request.params as { staffId: string };
    const staff = await merchantService.updateStaff(
      this.requireMerchant(request),
      staffId,
      request.body as any,
      request.user!,
    );
    sendSuccess(reply, staff, 'Staff member updated');
  }

  async deleteStaff(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { staffId } = request.params as { staffId: string };
    await merchantService.deleteStaff(this.requireMerchant(request), staffId, request.user!);
    sendSuccess(reply, null, 'Staff member deactivated');
  }

  async deleteWebhook(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id, webhookId } = request.params as { id: string; webhookId: string };
    await merchantService.deleteWebhook(id, webhookId);
    sendSuccess(reply, null, 'Webhook deleted');
  }

  async replayWebhookDelivery(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id, webhookId, deliveryId } = request.params as {
      id: string;
      webhookId: string;
      deliveryId: string;
    };
    const delivery = await merchantService.replayWebhookDelivery(id, webhookId, deliveryId);
    sendCreated(reply, delivery, 'Webhook delivery replayed');
  }
}
