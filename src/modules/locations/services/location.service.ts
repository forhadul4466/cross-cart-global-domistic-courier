import { Division, District, Upazila, Thana, Area, PostalCode } from '@dbmodels/models/index.js';
import { parsePagination } from '@core/utils/helpers.js';
import { AddressService } from '@modules/address/services/address.service.js';

/**
 * The legacy location CRUD used to write the same geo collections as the
 * address module with none of its safeguards (no duplicate-code checks, hard
 * deletes that orphaned parcels/merchants referencing the row, and no cache
 * invalidation). Every write now delegates to the address module's service,
 * which validates codes, soft-deletes with cascade and invalidates the
 * address hierarchy cache (Redis + in-process) on every write.
 */
const addressService = new AddressService();

export class LocationService {
  // Divisions
  async listDivisions() {
    const items = await Division.find({ isActive: { $ne: false } }).sort({ name: 1 }).lean();
    return items.map((d: any) => ({ ...d, id: d._id }));
  }
  async createDivision(data: any) {
    return addressService.createDivision(data);
  }
  async updateDivision(id: string, data: any) {
    return addressService.updateDivision(id, data);
  }
  async deleteDivision(id: string) {
    // Soft-delete + cascade deactivation via the address module.
    return addressService.deleteDivision(id);
  }

  // Districts
  async listDistricts(divisionId?: string) {
    const filter: any = { isActive: { $ne: false } };
    if (divisionId) filter.divisionId = divisionId;
    const items = await District.find(filter).sort({ name: 1 }).lean();
    return items.map((d: any) => ({ ...d, id: d._id }));
  }
  async createDistrict(data: any) {
    return addressService.createDistrict(data);
  }
  async updateDistrict(id: string, data: any) {
    return addressService.updateDistrict(id, data);
  }
  async deleteDistrict(id: string) {
    return addressService.deleteDistrict(id);
  }

  // Upazilas
  async listUpazilas(districtId?: string) {
    const filter: any = { isActive: { $ne: false } };
    if (districtId) filter.districtId = districtId;
    const items = await Upazila.find(filter).sort({ name: 1 }).lean();
    return items.map((d: any) => ({ ...d, id: d._id }));
  }
  async createUpazila(data: any) {
    return addressService.createUpazila(data);
  }
  async updateUpazila(id: string, data: any) {
    return addressService.updateUpazila(id, data);
  }
  async deleteUpazila(id: string) {
    return addressService.deleteUpazila(id);
  }

  // Thanas
  async listThanas(upazilaId?: string) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const filter: any = { isActive: { $ne: false } } as any;
    if (upazilaId) filter.upazilaId = upazilaId;
    const items = await Thana.find(filter).sort({ name: 1 }).lean();
    return items.map((d: any) => ({ ...d, id: d._id }));
  }
  async createThana(data: any) {
    // Keep the legacy convenience defaults (Bangla name + generated code)
    // before handing the write to the address module's validator.
    const fallbackCode = String(data.name || '')
      .substring(0, 10).toUpperCase().replace(/[^A-Z]/g, '')
      || Date.now().toString(36).toUpperCase();
    return addressService.createThana({
      ...data,
      nameBn: data.nameBn || data.name,
      code: data.code || fallbackCode,
    });
  }
  async updateThana(id: string, data: any) {
    return addressService.updateThana(id, data);
  }
  async deleteThana(id: string) {
    return addressService.deleteThana(id);
  }

  // Areas
  // async listAreas(upazilaId?: string) {
  //   const filter: any = { isActive: { $ne: false } };
  //   const id = upazilaId || (arguments[1] as any)?.thanaId;
  //   if (id) filter.thanaId = id;
  //   const items = await Area.find(filter).sort({ name: 1 }).lean();
  //   return items.map((d: any) => ({ ...d, id: d._id }));
  // }

async listAreas(thanaId?: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const filter: any = {
    isActive: { $ne: false },
  } as any;

  if (thanaId) {
    filter.thanaId = thanaId;
  }

  const items = await Area.find(filter)
    .sort({ name: 1 })
    .lean();

  return items.map((d: any) => ({
    ...d,
    id: d._id,
  }));
}



  async createArea(data: any) {
    // Legacy callers may pass upazilaId where they mean thanaId; keep that
    // alias working, then delegate to the address module (code uniqueness +
    // cache invalidation).
    const payload: any = { ...data };
    if (!payload.thanaId && payload.upazilaId) payload.thanaId = payload.upazilaId;
    return addressService.createArea(payload);
  }
  async updateArea(id: string, data: any) {
    const payload: any = { ...data };
    if (payload.upazilaId && !payload.thanaId) payload.thanaId = payload.upazilaId;
    return addressService.updateArea(id, payload);
  }
  async deleteArea(id: string) {
    return addressService.deleteArea(id);
  }

  // Postal codes
  async listPostalCodes(query: any) {
    const filter: any = { isActive: { $ne: false } };
    if (query.areaId) filter.areaId = query.areaId;
    if (query.upazilaId || query.thanaId) filter.thanaId = query.upazilaId || query.thanaId;
    if (query.districtId) filter.districtId = query.districtId;
    if (query.divisionId) filter.divisionId = query.divisionId;
    const items = await PostalCode.find(filter).sort({ code: 1 }).lean();
    return items.map((d: any) => ({ ...d, id: d._id }));
  }
  async createPostalCode(data: any) {
    return addressService.createPostalCode(data);
  }
  async updatePostalCode(id: string, data: any) {
    return addressService.updatePostalCode(id, data);
  }
  async deletePostalCode(id: string) {
    return addressService.deletePostalCode(id);
  }

  async getAll() {
    const [divisions, districts, upazilas, thanas, areas, postalCodes] = await Promise.all([
      this.listDivisions(),
      this.listDistricts(),
      this.listUpazilas(),
      this.listThanas(),
      this.listAreas(),
      this.listPostalCodes({}),
    ]);
    return { divisions, districts, upazilas, thanas, areas, postalCodes };
  }
}
export const locationService = new LocationService();
