import { FastifyRequest, FastifyReply } from 'fastify';
import { AddressService } from '../services/address.service.js';
import { sendSuccess, sendPaginated, sendCreated } from '@core/utils/response.js';
import { BadRequestError } from '@core/errors/index.js';
import {
  listAreasQuerySchema,
  resolveAddressBulkSchema,
  resolveAddressSchema,
  searchAddressQuerySchema,
  suggestAddressQuerySchema,
} from '../validators/index.js';

const service = new AddressService();

export class AddressController {
  /** Admin-only: every hierarchy row in one response. */
  async listAllForAdmin(_req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.listAllForAdmin();
    sendSuccess(reply, data);
  }

  // Divisions
  async listDivisions(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { data, meta } = await service.listDivisions(req.query as any);
    sendPaginated(reply, data, meta);
  }
  async getDivision(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.getDivision((req.params as any).id);
    sendSuccess(reply, data);
  }
  async createDivision(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.createDivision(req.body as any);
    sendCreated(reply, data, 'Division created');
  }
  async updateDivision(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.updateDivision((req.params as any).id, req.body as any);
    sendSuccess(reply, data, 'Division updated');
  }

  // Districts
  async listDistricts(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { data, meta } = await service.listDistricts(req.query as any);
    sendPaginated(reply, data, meta);
  }
  async createDistrict(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.createDistrict(req.body as any);
    sendCreated(reply, data, 'District created');
  }
  async updateDistrict(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.updateDistrict((req.params as any).id, req.body as any);
    sendSuccess(reply, data, 'District updated');
  }

  // Upazilas
  async listUpazilas(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { data, meta } = await service.listUpazilas(req.query as any);
    sendPaginated(reply, data, meta);
  }
  async createUpazila(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.createUpazila(req.body as any);
    sendCreated(reply, data, 'Upazila created');
  }
  async updateUpazila(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.updateUpazila((req.params as any).id, req.body as any);
    sendSuccess(reply, data, 'Upazila updated');
  }

  // Thanas
  async listThanas(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { data, meta } = await service.listThanas(req.query as any);
    sendPaginated(reply, data, meta);
  }
  async createThana(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.createThana(req.body as any);
    sendCreated(reply, data, 'Thana created');
  }
  async updateThana(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.updateThana((req.params as any).id, req.body as any);
    sendSuccess(reply, data, 'Thana updated');
  }

  // Areas
  async listAreas(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const parsed = listAreasQuerySchema.safeParse(req.query ?? {});
    if (!parsed.success) {
      throw new BadRequestError(parsed.error.issues[0]?.message || 'Invalid area filters');
    }
    const { data, meta } = await service.listAreas(parsed.data);
    sendPaginated(reply, data, meta);
  }
  async getArea(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.getAreaById((req.params as any).id);
    sendSuccess(reply, data);
  }
  async createArea(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.createArea(req.body as any);
    sendCreated(reply, data, 'Area created');
  }
  async updateArea(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.updateArea((req.params as any).id, req.body as any);
    sendSuccess(reply, data, 'Area updated');
  }

  // Postal
  async lookupPostal(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.lookupPostal((req.params as any).code);
    sendSuccess(reply, data);
  }
  async listPostalCodes(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { data, meta } = await service.listPostalCodes(req.query as any);
    sendPaginated(reply, data, meta);
  }
  async createPostalCode(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.createPostalCode(req.body as any);
    sendCreated(reply, data, 'Postal code created');
  }
  async updatePostalCode(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.updatePostalCode((req.params as any).id, req.body as any);
    sendSuccess(reply, data, 'Postal code updated');
  }

  // Deletes (soft — rows are deactivated, never removed)
  async deleteDivision(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.deleteDivision((req.params as any).id);
    sendSuccess(reply, data, 'Division deleted');
  }
  async deleteDistrict(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.deleteDistrict((req.params as any).id);
    sendSuccess(reply, data, 'District deleted');
  }
  async deleteUpazila(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.deleteUpazila((req.params as any).id);
    sendSuccess(reply, data, 'Upazila deleted');
  }
  async deleteThana(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.deleteThana((req.params as any).id);
    sendSuccess(reply, data, 'Thana deleted');
  }
  async deleteArea(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.deleteArea((req.params as any).id);
    sendSuccess(reply, data, 'Area deleted');
  }
  async deletePostalCode(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.deletePostalCode((req.params as any).id);
    sendSuccess(reply, data, 'Postal code deleted');
  }

  // Hierarchy + zone resolve
  async getHierarchy(_req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.getHierarchy();
    sendSuccess(reply, data);
  }
  async searchAddress(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const raw = req.query as any;
    const parsed = searchAddressQuerySchema.safeParse({
      q: raw.q ?? raw.query ?? '',
      limit: raw.limit,
    });
    // Short queries intentionally return an empty list instead of an error.
    if (!parsed.success) {
      sendSuccess(reply, []);
      return;
    }
    const data = await service.searchAddress(parsed.data.q, parsed.data.limit);
    sendSuccess(reply, data);
  }

  /** Unified autocomplete response for mobile and web address fields. */
  async suggestAddress(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const parsed = suggestAddressQuerySchema.safeParse(req.query ?? {});
    if (!parsed.success) {
      sendSuccess(reply, {
        query: '',
        normalizedQuery: '',
        source: 'none',
        count: 0,
        suggestions: [],
      });
      return;
    }
    const { deliveryAvailable, geocoding, ...filters } = parsed.data;
    const data = await service.suggestAddress(parsed.data.q, {
      ...filters,
      deliveryAvailable: deliveryAvailable === undefined ? undefined : deliveryAvailable === 'true',
      geocoding: geocoding === 'true',
    });
    sendSuccess(reply, data);
  }

  /** Resolve a complete typed address into verified delivery areas. */
  async resolveAddress(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const parsed = resolveAddressSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw new BadRequestError(parsed.error.issues[0]?.message || 'Invalid address');
    }
    const data = await service.resolveAddress(parsed.data.address, parsed.data.hints || {}, {
      limit: parsed.data.limit,
      useGeocoding: parsed.data.geocoding !== false,
    });
    sendSuccess(reply, data);
  }

  /** Bulk resolve (CSV / Excel import preview). */
  async resolveAddressBulk(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const parsed = resolveAddressBulkSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw new BadRequestError(parsed.error.issues[0]?.message || 'Invalid address list');
    }
    const data = await service.resolveAddressBulk(parsed.data.addresses);
    sendSuccess(reply, data);
  }
  async resolveZone(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.resolveZoneForAddress(req.body as any);
    sendSuccess(reply, data);
  }

  // Zones
  async listZones(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { data, meta } = await service.listZones(req.query as any);
    sendPaginated(reply, data, meta);
  }
  async createZone(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.createZone(req.body as any);
    sendCreated(reply, data, 'Zone created');
  }
  async updateZone(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.updateZone((req.params as any).id, req.body as any);
    sendSuccess(reply, data, 'Zone updated');
  }
  async deleteZone(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.deleteZone((req.params as any).id);
    sendSuccess(reply, data, 'Zone deactivated');
  }

  // Service points
  async listServicePoints(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { data, meta } = await service.listServicePoints(req.query as any);
    sendPaginated(reply, data, meta);
  }
  async createServicePoint(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.createServicePoint(req.body as any);
    sendCreated(reply, data, 'Service point created');
  }
  async updateServicePoint(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.updateServicePoint((req.params as any).id, req.body as any);
    sendSuccess(reply, data, 'Service point updated');
  }
  async deleteServicePoint(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.deleteServicePoint((req.params as any).id);
    sendSuccess(reply, data, 'Service point deactivated');
  }
  async nearbyServicePoints(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const q = req.query as any;
    const lat = Number(q.lat);
    const lng = Number(q.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      throw new BadRequestError('lat and lng must be valid coordinates');
    }
    const radiusKm = Math.min(100, Math.max(0.5, Number(q.radiusKm) || 10));
    const limit = Math.min(100, Math.max(1, Number(q.limit) || 20));
    const data = await service.nearbyServicePoints(lat, lng, radiusKm, limit);
    sendSuccess(reply, data);
  }

  // Holidays
  async listHolidays(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { data, meta } = await service.listHolidays(req.query as any);
    sendPaginated(reply, data, meta);
  }
  async createHoliday(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.createHoliday(req.body as any);
    sendCreated(reply, data, 'Holiday created');
  }
  async updateHoliday(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.updateHoliday((req.params as any).id, req.body as any);
    sendSuccess(reply, data, 'Holiday updated');
  }
  async deleteHoliday(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.deleteHoliday((req.params as any).id);
    sendSuccess(reply, data, 'Holiday deactivated');
  }

  // Working hours
  async listWorkingHours(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { data, meta } = await service.listWorkingHours(req.query as any);
    sendPaginated(reply, data, meta);
  }
  async createWorkingHours(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.createWorkingHours(req.body as any);
    sendCreated(reply, data, 'Working hours config created');
  }
  async updateWorkingHours(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.updateWorkingHours((req.params as any).id, req.body as any);
    sendSuccess(reply, data, 'Working hours config updated');
  }
  async deleteWorkingHours(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.deleteWorkingHours((req.params as any).id);
    sendSuccess(reply, data, 'Working hours config deactivated');
  }
}