import { FastifyRequest, FastifyReply } from 'fastify';
import { CustomerService } from '../services/customer.service.js';
import { deliveryPreferenceService } from '../services/delivery-preference.service.js';
import { ParcelService } from '@modules/parcel/services/parcel.service.js';
import { sendSuccess, sendCreated, sendPaginated } from '@core/utils/response.js';

const customerService = new CustomerService();
const parcelService = new ParcelService();

export class CustomerController {
  async createAddress(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await customerService.createAddress(request.user!.id, request.body as any);
    sendCreated(reply, data, 'Address created');
  }
  async listAddresses(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const addresses = await customerService.listAddresses(request.user!.id);
    sendSuccess(reply, addresses);
  }
  async updateAddress(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await customerService.updateAddress(id, request.user!.id, request.body as any);
    sendSuccess(reply, data, 'Address updated');
  }
  async deleteAddress(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    await customerService.deleteAddress(id, request.user!.id);
    sendSuccess(reply, null, 'Address deleted');
  }
  async trackParcel(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { trackingNumber } = request.params as { trackingNumber: string };
    const data = await customerService.trackParcel(trackingNumber, request.user!);
    sendSuccess(reply, data);
  }
  async requestReschedule(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await customerService.requestReschedule(request.body as any, request.user!);
    sendSuccess(reply, data, 'Reschedule requested');
  }
  async requestReturn(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await customerService.requestReturn(request.body as any, request.user!);
    sendSuccess(reply, data, 'Return requested');
  }

  // Parcel management
  async createParcel(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await customerService.createParcel(request.user!.id, request.body as any);
    sendCreated(reply, data, 'Parcel created');
  }
  async listCustomerParcels(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await customerService.listCustomerParcels(request.user!.id, request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }
  async getCustomerParcel(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const parcel = await customerService.getCustomerParcel(id, request.user!.id);
    sendSuccess(reply, parcel);
  }
  async updateCustomerParcel(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await customerService.updateCustomerParcel(id, request.user!.id, request.body as any);
    sendSuccess(reply, data, 'Parcel updated');
  }
  async cancelCustomerParcel(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await customerService.cancelCustomerParcel(id, request.user!);
    sendSuccess(reply, data, 'Parcel cancelled');
  }
  async generateParcelLabel(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const label = await parcelService.generateCustomerLabel(id, request.user!.id);
    sendSuccess(reply, label, 'Label generated');
  }

  // Dashboard
  async getDashboard(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await customerService.getDashboard(request.user!.id);
    sendSuccess(reply, data);
  }

  // Profile methods
  async getProfile(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await customerService.getProfile(request.user!.id);
    sendSuccess(reply, data);
  }
   
  async updateProfile(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await customerService.updateProfile(request.user!.id, request.body as any);
    sendSuccess(reply, data, 'Profile updated');
  }

  async getDeliveryPreference(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await deliveryPreferenceService.get(request.user!.id);
    sendSuccess(reply, data);
  }

  async updateDeliveryPreference(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await deliveryPreferenceService.update(
      request.user!.id,
      request.body as any,
      request.user!,
    );
    sendSuccess(reply, data, 'Delivery preferences updated');
  }
}
