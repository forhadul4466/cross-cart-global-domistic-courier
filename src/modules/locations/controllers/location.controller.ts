import { FastifyRequest, FastifyReply } from 'fastify';
import { locationService } from '../services/location.service.js';
import { AddressService } from '@modules/address/services/address.service.js';
import { sendSuccess, sendPaginated } from '@core/utils/response.js';

const addressService = new AddressService();

export class LocationController {
  // Public dropdowns
  async getAll(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await locationService.getAll();
    sendSuccess(reply, data);
  }
  async searchAddress(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const query = request.query as any;
    const data = await addressService.searchAddress(String(query.q || query.query || ''), query.limit);
    sendSuccess(reply, data);
  }
  async getDivisions(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await locationService.listDivisions();
    sendSuccess(reply, data);
  }
  async getDistricts(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { divisionId } = request.query as any;
    const data = await locationService.listDistricts(divisionId);
    sendSuccess(reply, data);
  }
  async getUpazilas(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { districtId } = request.query as any;
    const data = await locationService.listUpazilas(districtId);
    sendSuccess(reply, data);
  }
  async getThanas(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { upazilaId } = request.query as any;
    const data = await locationService.listThanas(upazilaId);
    sendSuccess(reply, data);
  }
  async getAreas(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { upazilaId } = request.query as any;
    const data = await locationService.listAreas(upazilaId);
    sendSuccess(reply, data);
  }
  async getPostalCodes(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await locationService.listPostalCodes(request.query as any);
    sendSuccess(reply, data);
  }

  // Admin CRUD
  async createDivision(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await locationService.createDivision(request.body as any);
    sendSuccess(reply, data, 'Division created');
  }
  async updateDivision(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as any;
    const data = await locationService.updateDivision(id, request.body as any);
    sendSuccess(reply, data, 'Division updated');
  }
  async deleteDivision(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as any;
    const data = await locationService.deleteDivision(id);
    sendSuccess(reply, data, 'Division deleted');
  }

  async createDistrict(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await locationService.createDistrict(request.body as any);
    sendSuccess(reply, data, 'District created');
  }
  async updateDistrict(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as any;
    const data = await locationService.updateDistrict(id, request.body as any);
    sendSuccess(reply, data, 'District updated');
  }
  async deleteDistrict(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as any;
    const data = await locationService.deleteDistrict(id);
    sendSuccess(reply, data, 'District deleted');
  }

  async createUpazila(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await locationService.createUpazila(request.body as any);
    sendSuccess(reply, data, 'Upazila created');
  }
  async updateUpazila(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as any;
    const data = await locationService.updateUpazila(id, request.body as any);
    sendSuccess(reply, data, 'Upazila updated');
  }
  async deleteUpazila(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as any;
    const data = await locationService.deleteUpazila(id);
    sendSuccess(reply, data, 'Upazila deleted');
  }

  async createThana(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await locationService.createThana(request.body as any);
    sendSuccess(reply, data, 'Thana created');
  }
  async updateThana(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as any;
    const data = await locationService.updateThana(id, request.body as any);
    sendSuccess(reply, data, 'Thana updated');
  }
  async deleteThana(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as any;
    const data = await locationService.deleteThana(id);
    sendSuccess(reply, data, 'Thana deleted');
  }

  async createArea(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await locationService.createArea(request.body as any);
    sendSuccess(reply, data, 'Area created');
  }
  async updateArea(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as any;
    const data = await locationService.updateArea(id, request.body as any);
    sendSuccess(reply, data, 'Area updated');
  }
  async deleteArea(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as any;
    const data = await locationService.deleteArea(id);
    sendSuccess(reply, data, 'Area deleted');
  }

  async createPostalCode(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await locationService.createPostalCode(request.body as any);
    sendSuccess(reply, data, 'Postal code created');
  }
  async updatePostalCode(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as any;
    const data = await locationService.updatePostalCode(id, request.body as any);
    sendSuccess(reply, data, 'Postal code updated');
  }
  async deletePostalCode(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as any;
    const data = await locationService.deletePostalCode(id);
    sendSuccess(reply, data, 'Postal code deleted');
  }
}
export const locationController = new LocationController();
