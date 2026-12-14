import { Division, District, Upazila, Thana, Area, PostalCode, Zone, ServicePoint, Holiday, WorkingHoursConfig } from '@dbmodels/models/index.js';
import { NotFoundError, BadRequestError } from '@core/errors/index.js';
import { parsePagination, escapeRegex } from '@core/utils/helpers.js';
import { getRedis } from '@infra/cache/redis.js';
import {
  AddressAreaRecord,
  AddressHints,
  addressTokens,
  decideAddressMatch,
  distinctiveTokens,
  extractPostalCodes,
  findNearestArea,
  formatBreadcrumb,
  normalizeAddress,
  normalizePostalCode,
  rankAddressCandidates,
  RankedAddressCandidate,
} from './address-matcher.js';
import { GeocodingError, getGeocodingProvider } from './geocoding.service.js';

export interface ResolvedDeliveryArea extends AddressAreaRecord {
  /** Flat ids/names keep the existing API shape used by the panels. */
  areaId: string;
  areaName: string;
  areaNameBn?: string;
  thanaId: string;
  thanaName: string;
  thanaNameBn?: string;
  upazilaId: string;
  upazilaName: string;
  upazilaNameBn?: string;
  districtId: string;
  districtName: string;
  districtNameBn?: string;
  divisionId: string;
  divisionName: string;
  divisionNameBn?: string;
  label: string;
  breadcrumb: string;
  postalCode: string | null;
  postOffice?: string | null;
  zone: any | null;
  zoneId: string | null;
  zoneCode: string | null;
  zoneType: string | null;
  /** Present on resolution candidates (not on plain area listings). */
  score?: number;
  confidence?: number;
  matchedOn?: string;
  exactAreaMatch?: boolean;
}

export interface AddressResolution {
  status: 'confident' | 'ambiguous' | 'not_found';
  confident: boolean;
  query: string;
  normalizedAddress: string;
  postalCode: string | null;
  invalidPostalCode: boolean;
  match: ResolvedDeliveryArea | null;
  candidates: ResolvedDeliveryArea[];
  source: 'local' | 'geocoding' | 'none';
  geocodingError?: string;
  margin: number;
}


function toDto(doc: any) {
  if (!doc) return doc;
  const o = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  return { ...o, id: o._id };
}

function pagedMeta(total: number, page: number, limit: number) {
  return { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 };
}

export class AddressService {
  // The full hierarchy has only a few thousand rows; caching it in-process
  // keeps address resolution fast without making Redis a hard dependency.
  private static INDEX_TTL_MS = 60_000;
  private static RESOLVE_TTL_MS = 5 * 60_000;
  private areaIndex: AddressAreaRecord[] = [];
  private areaIndexAt = 0;
  private postalCodeSet = new Set<string>();
  private zonesCache: { at: number; zones: any[] } | null = null;
  private resolveCache = new Map<string, { at: number; value: AddressResolution }>();

  /** Invalidate cached hierarchy/zone data after an admin write. */
  invalidateAddressCache(): void {
    this.areaIndexAt = 0;
    this.areaIndex = [];
    this.postalCodeSet = new Set();
    this.zonesCache = null;
    this.resolveCache.clear();
  }

  private async getActiveZones(): Promise<any[]> {
    if (this.zonesCache && Date.now() - this.zonesCache.at < AddressService.INDEX_TTL_MS) {
      return this.zonesCache.zones;
    }
    const zones = await Zone.find({ isActive: { $ne: false } }).sort({ priority: 1 }).lean();
    this.zonesCache = { at: Date.now(), zones };
    return zones;
  }

  /**
   * Load every active area with its parent chain once. Returns a flat list so
   * both the scorer and the manual area picker can work on the same shape.
   */
  private async getAreaIndex(): Promise<AddressAreaRecord[]> {
    if (this.areaIndex.length && Date.now() - this.areaIndexAt < AddressService.INDEX_TTL_MS) {
      return this.areaIndex;
    }

    const [areas, thanas, upazilas, districts, divisions, postalRows] = await Promise.all([
      // Inactive areas are kept in the index so the admin picker can show and
      // reactivate them; the scorer and booking flow ignore them explicitly.
      Area.find({}).lean(),
      Thana.find({ isActive: { $ne: false } }).lean(),
      Upazila.find({ isActive: { $ne: false } }).lean(),
      District.find({ isActive: { $ne: false } }).lean(),
      Division.find({ isActive: { $ne: false } }).lean(),
      PostalCode.find({ isActive: { $ne: false } }).select('code areaId').lean(),
    ]);

    const byId = (docs: any[]) => new Map<string, any>(docs.map((doc: any) => [String(doc._id), doc]));
    const thanaMap = byId(thanas);
    const upazilaMap = byId(upazilas);
    const districtMap = byId(districts);
    const divisionMap = byId(divisions);
    const postalByArea = new Map<string, string[]>();
    for (const postal of postalRows as any[]) {
      if (!postal.areaId) continue;
      const key = String(postal.areaId);
      const list = postalByArea.get(key) || [];
      if (!list.includes(String(postal.code))) list.push(String(postal.code));
      postalByArea.set(key, list);
    }

    const records: AddressAreaRecord[] = [];
    for (const area of areas as any[]) {
      const thana = thanaMap.get(String(area.thanaId));
      if (!thana) continue;
      const upazila = upazilaMap.get(String(thana.upazilaId));
      if (!upazila) continue;

      const district = districtMap.get(String(upazila.districtId));
      const division = district ? divisionMap.get(String(district.divisionId)) : undefined;
      const postalCodes = [...new Set([
        ...(Array.isArray(area.postalCodes) ? area.postalCodes.map(String) : []),
        ...(postalByArea.get(String(area._id)) || []),
      ])];

      // A partially seeded hierarchy (for example a districts/divisions
      // collection that was reseeded with a fresh id set) must not hide every
      // area from the picker and the booking flow. Fall back to the closest
      // known ancestor while keeping the ids the area actually references, so
      // existing parcels stay routable until the hierarchy is repaired.
      const districtId = String(district?._id ?? upazila.districtId ?? upazila._id);
      const districtName = district?.name ?? upazila.name;
      const districtNameBn = district?.nameBn ?? upazila.nameBn ?? upazila.name;
      const divisionId = String(division?._id ?? district?.divisionId ?? upazila.districtId ?? upazila._id);
      const divisionName = division?.name ?? district?.name ?? upazila.name;
      const divisionNameBn = division?.nameBn ?? district?.nameBn ?? upazila.nameBn ?? upazila.name;

      records.push({
        id: String(area._id),
        name: area.name,
        nameBn: area.nameBn,
        aliases: Array.isArray(area.aliases) ? area.aliases.filter(Boolean) : [],
        postalCodes,
        latitude: typeof area.latitude === 'number' ? area.latitude : null,
        longitude: typeof area.longitude === 'number' ? area.longitude : null,
        isActive: area.isActive !== false,
        deliveryAvailable: area.deliveryAvailable !== false,
        zoneId: area.zoneId ? String(area.zoneId) : null,
        thana: { id: String(thana._id), name: thana.name, nameBn: thana.nameBn },
        upazila: { id: String(upazila._id), name: upazila.name, nameBn: upazila.nameBn },
        district: { id: districtId, name: districtName, nameBn: districtNameBn },
        division: { id: divisionId, name: divisionName, nameBn: divisionNameBn },
      });
    }

    this.areaIndex = records;
    this.areaIndexAt = Date.now();
    this.postalCodeSet = new Set([
      ...(postalRows as any[]).map((postal) => String(postal.code)),
      ...records.filter((area) => area.isActive !== false).flatMap((area) => area.postalCodes || []),
    ]);
    return records;
  }

  private pickZone(zones: any[], area: AddressAreaRecord): any | null {
    const explicit = area.zoneId
      ? zones.find((zone) => String(zone._id) === String(area.zoneId))
      : null;
    if (explicit) return explicit;
    return zones.find((zone) =>
      (zone.postalCodes || []).some((code: string) => (area.postalCodes || []).includes(String(code))) ||
      (zone.areaIds || []).map(String).includes(String(area.id)) ||
      (zone.thanaIds || []).map(String).includes(String(area.thana.id)) ||
      (zone.upazilaIds || []).map(String).includes(String(area.upazila.id)) ||
      (zone.districtIds || []).map(String).includes(String(area.district.id)) ||
      (zone.divisionIds || []).map(String).includes(String(area.division.id)),
    ) || null;
  }

  private toResolvedArea(area: AddressAreaRecord, zone: any | null, postOffice?: string | null): ResolvedDeliveryArea {
    const postalCode = area.postalCodes?.[0] || null;
    return {
      ...area,
      areaId: area.id,
      areaName: area.name,
      areaNameBn: area.nameBn,
      thanaId: area.thana.id,
      thanaName: area.thana.name,
      thanaNameBn: area.thana.nameBn,
      upazilaId: area.upazila.id,
      upazilaName: area.upazila.name,
      upazilaNameBn: area.upazila.nameBn,
      districtId: area.district.id,
      districtName: area.district.name,
      districtNameBn: area.district.nameBn,
      divisionId: area.division.id,
      divisionName: area.division.name,
      divisionNameBn: area.division.nameBn,
      label: [area.division.name, area.district.name, area.thana.name, area.name].filter(Boolean).join(', '),
      breadcrumb: formatBreadcrumb(area),
      postalCode,
      postOffice: postOffice || null,
      zone,
      zoneId: zone ? String(zone._id) : (area.zoneId ? String(area.zoneId) : null),
      zoneCode: zone?.code || null,
      zoneType: zone?.type || null,
    };
  }

  // ===== Divisions =====
  /**
   * Full admin hierarchy in one response. The Location Management screen needs
   * every row (10k+ postal codes in some datasets), while the public/booking
   * list endpoints stay paginated and capped.
   */
  async listAllForAdmin() {
    const [divisions, districts, upazilas, thanas, areas, postalCodes] = await Promise.all([
      Division.find({}).sort({ sortOrder: 1, name: 1 }).lean(),
      District.find({}).sort({ sortOrder: 1, name: 1 }).lean(),
      Upazila.find({}).sort({ sortOrder: 1, name: 1 }).lean(),
      Thana.find({}).sort({ sortOrder: 1, name: 1 }).lean(),
      Area.find({}).sort({ sortOrder: 1, name: 1 }).lean(),
      PostalCode.find({}).sort({ code: 1 }).lean(),
    ]);
    const withId = (rows: any[]) => rows.map((row) => ({ ...row, id: row._id }));
    return {
      divisions: withId(divisions),
      districts: withId(districts),
      upazilas: withId(upazilas),
      thanas: withId(thanas),
      areas: withId(areas),
      postalCodes: withId(postalCodes),
      counts: {
        divisions: divisions.length,
        districts: districts.length,
        upazilas: upazilas.length,
        thanas: thanas.length,
        areas: areas.length,
        postalCodes: postalCodes.length,
      },
    };
  }

  async listDivisions(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { isActive: { $ne: false } };
    if (query.isActive !== undefined) filter.isActive = query.isActive === 'true' || query.isActive === true;
    if (query.search) {
      const search = escapeRegex(String(query.search));
      filter.$or = [{ name: { $regex: search, $options: 'i' } }, { nameBn: { $regex: search } }, { code: { $regex: search, $options: 'i' } }];
    }
    const [data, total] = await Promise.all([
      Division.find(filter).sort({ sortOrder: 1, name: 1 }).skip(skip).limit(limit).lean(),
      Division.countDocuments(filter),
    ]);
    return { data: data.map((d: any) => ({ ...d, id: d._id })), meta: pagedMeta(total, page, limit) };
  }

  async getDivision(id: string) {
    const doc = await Division.findById(id).lean();
    if (!doc) throw new NotFoundError('Division not found');
    const districts = await District.find({ divisionId: id, isActive: true }).sort({ sortOrder: 1, name: 1 }).lean();
    return { ...(doc as any), id: (doc as any)._id, districts: districts.map((d: any) => ({ ...d, id: d._id })) };
  }

  async createDivision(data: any) {
    const exists = await Division.findOne({ code: String(data.code).toUpperCase() }).lean();
    if (exists) throw new BadRequestError('Division code already exists');
    const doc = await Division.create({ ...data, code: String(data.code).toUpperCase() });
    await getRedis().del('address:hierarchy');
    this.invalidateAddressCache();
    return toDto(doc);
  }

  async updateDivision(id: string, data: any) {
    const doc = await Division.findById(id).lean();
    if (!doc) throw new NotFoundError('Division not found');
    if (data.code) {
      const dup = await Division.findOne({ code: String(data.code).toUpperCase(), _id: { $ne: id } }).lean();
      if (dup) throw new BadRequestError('Division code already exists');
      data.code = String(data.code).toUpperCase();
    }
    const updated = await Division.findByIdAndUpdate(id, { $set: data }, { returnDocument: 'after' }).lean();
    await getRedis().del('address:hierarchy');
    this.invalidateAddressCache();
    return { ...(updated as any), id: (updated as any)._id };
  }

  // ===== Districts =====
  async listDistricts(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { isActive: { $ne: false } };
    if (query.divisionId) filter.divisionId = query.divisionId;
    if (query.isActive !== undefined) filter.isActive = query.isActive === 'true' || query.isActive === true;
    if (query.search) {
      const search = escapeRegex(String(query.search));
      filter.$or = [{ name: { $regex: search, $options: 'i' } }, { nameBn: { $regex: search } }, { code: { $regex: search, $options: 'i' } }];
    }
    const [data, total] = await Promise.all([
      District.find(filter).sort({ sortOrder: 1, name: 1 }).skip(skip).limit(limit).lean(),
      District.countDocuments(filter),
    ]);
    return { data: data.map((d: any) => ({ ...d, id: d._id })), meta: pagedMeta(total, page, limit) };
  }

  async createDistrict(data: any) {
    const division = await Division.findById(data.divisionId).lean();
    if (!division) throw new NotFoundError('Division not found');
    const dup = await District.findOne({ code: String(data.code).toUpperCase() }).lean();
    if (dup) throw new BadRequestError('District code already exists');
    const doc = await District.create({ ...data, code: String(data.code).toUpperCase() });
    await getRedis().del('address:hierarchy');
    this.invalidateAddressCache();
    return toDto(doc);
  }

  async updateDistrict(id: string, data: any) {
    const doc = await District.findById(id).lean();
    if (!doc) throw new NotFoundError('District not found');
    if (data.code) {
      const dup = await District.findOne({ code: String(data.code).toUpperCase(), _id: { $ne: id } }).lean();
      if (dup) throw new BadRequestError('District code already exists');
      data.code = String(data.code).toUpperCase();
    }
    const updated = await District.findByIdAndUpdate(id, { $set: data }, { returnDocument: 'after' }).lean();
    await getRedis().del('address:hierarchy');
    this.invalidateAddressCache();
    return { ...(updated as any), id: (updated as any)._id };
  }

  // ===== Upazilas =====
  async listUpazilas(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { isActive: { $ne: false } };
    if (query.districtId) filter.districtId = query.districtId;
    if (query.isActive !== undefined) filter.isActive = query.isActive === 'true' || query.isActive === true;
    if (query.search) {
      const search = escapeRegex(String(query.search));
      filter.$or = [{ name: { $regex: search, $options: 'i' } }, { nameBn: { $regex: search } }];
    }
    const [data, total] = await Promise.all([
      Upazila.find(filter).sort({ sortOrder: 1, name: 1 }).skip(skip).limit(limit).lean(),
      Upazila.countDocuments(filter),
    ]);
    return { data: data.map((d: any) => ({ ...d, id: d._id })), meta: pagedMeta(total, page, limit) };
  }

  async createUpazila(data: any) {
    const district = await District.findById(data.districtId).lean();
    if (!district) throw new NotFoundError('District not found');
    const dup = await Upazila.findOne({ code: String(data.code).toUpperCase() }).lean();
    if (dup) throw new BadRequestError('Upazila code already exists');
    const doc = await Upazila.create({ ...data, code: String(data.code).toUpperCase() });
    await getRedis().del('address:hierarchy');
    this.invalidateAddressCache();
    return toDto(doc);
  }

  async updateUpazila(id: string, data: any) {
    const doc = await Upazila.findById(id).lean();
    if (!doc) throw new NotFoundError('Upazila not found');
    if (data.code) {
      const dup = await Upazila.findOne({ code: String(data.code).toUpperCase(), _id: { $ne: id } }).lean();
      if (dup) throw new BadRequestError('Upazila code already exists');
      data.code = String(data.code).toUpperCase();
    }
    const updated = await Upazila.findByIdAndUpdate(id, { $set: data }, { returnDocument: 'after' }).lean();
    await getRedis().del('address:hierarchy');
    this.invalidateAddressCache();
    return { ...(updated as any), id: (updated as any)._id };
  }

  // ===== Thanas =====
  async listThanas(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { isActive: { $ne: false } };
    if (query.upazilaId) filter.upazilaId = query.upazilaId;
    if (query.isActive !== undefined) filter.isActive = query.isActive === 'true' || query.isActive === true;
    if (query.search) {
      const search = escapeRegex(String(query.search));
      filter.$or = [{ name: { $regex: search, $options: 'i' } }, { nameBn: { $regex: search } }];
    }
    const [data, total] = await Promise.all([
      Thana.find(filter).sort({ sortOrder: 1, name: 1 }).skip(skip).limit(limit).lean(),
      Thana.countDocuments(filter),
    ]);
    return { data: data.map((d: any) => ({ ...d, id: d._id })), meta: pagedMeta(total, page, limit) };
  }

  async createThana(data: any) {
    const upazila = await Upazila.findById(data.upazilaId).lean();
    if (!upazila) throw new NotFoundError('Upazila not found');
    const dup = await Thana.findOne({ code: String(data.code).toUpperCase() }).lean();
    if (dup) throw new BadRequestError('Thana code already exists');
    const doc = await Thana.create({ ...data, code: String(data.code).toUpperCase() });
    await getRedis().del('address:hierarchy');
    this.invalidateAddressCache();
    return toDto(doc);
  }

  async updateThana(id: string, data: any) {
    const doc = await Thana.findById(id).lean();
    if (!doc) throw new NotFoundError('Thana not found');
    if (data.code) {
      const dup = await Thana.findOne({ code: String(data.code).toUpperCase(), _id: { $ne: id } }).lean();
      if (dup) throw new BadRequestError('Thana code already exists');
      data.code = String(data.code).toUpperCase();
    }
    const updated = await Thana.findByIdAndUpdate(id, { $set: data }, { returnDocument: 'after' }).lean();
    await getRedis().del('address:hierarchy');
    this.invalidateAddressCache();
    return { ...(updated as any), id: (updated as any)._id };
  }

  // ===== Areas =====
  /**
   * Manual area picker / admin listing. Uses the in-process hierarchy index so
   * every row is returned with its full chain, delivery availability and zone,
   * and callers can filter by thana/upazila/district/division/postal code.
   */
  async listAreas(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const index = await this.getAreaIndex();
    const search = normalizeAddress(query.search);
    const availableRaw = query.deliveryAvailable !== undefined ? query.deliveryAvailable : query.available;
    const deliveryFilter = availableRaw !== undefined && availableRaw !== ''
      ? String(availableRaw) === 'true'
      : undefined;
    const activeFilter = query.isActive !== undefined
      ? query.isActive === true || String(query.isActive) === 'true'
      : true;
    const postalCode = query.postalCode ? String(query.postalCode) : '';

    const rows = index.filter((area) => {
      if (query.thanaId && area.thana.id !== String(query.thanaId)) return false;
      if (query.upazilaId && area.upazila.id !== String(query.upazilaId)) return false;
      if (query.districtId && area.district.id !== String(query.districtId)) return false;
      if (query.divisionId && area.division.id !== String(query.divisionId)) return false;
      if (postalCode && !(area.postalCodes || []).includes(postalCode)) return false;
      if (deliveryFilter !== undefined && Boolean(area.deliveryAvailable) !== deliveryFilter) return false;
      if (activeFilter !== undefined && Boolean(area.isActive) !== activeFilter) return false;
      if (search) {
        const haystack = normalizeAddress([
          area.name, area.nameBn, ...(area.aliases || []),
          area.thana.name, area.thana.nameBn,
          area.upazila.name, area.upazila.nameBn,
          area.district.name, area.district.nameBn,
          area.division.name, area.division.nameBn,
          ...(area.postalCodes || []),
        ].filter(Boolean).join(' '));
        if (!haystack.includes(search)) return false;
      }
      return true;
    }).sort((a, b) => a.name.localeCompare(b.name) || a.thana.name.localeCompare(b.thana.name));

    const zones = await this.getActiveZones();
    const data = rows.slice(skip, skip + limit).map((area) => this.toResolvedArea(area, this.pickZone(zones, area)));
    return { data, meta: pagedMeta(rows.length, page, limit) };
  }

  async getAreaById(id: string) {
    if (!id) throw new BadRequestError('Area id is required');
    const index = await this.getAreaIndex();
    const area = index.find((item) => item.id === String(id));
    if (!area) throw new NotFoundError('Area not found');

    const [zones, postals] = await Promise.all([
      this.getActiveZones(),
      PostalCode.find({ areaId: area.id, isActive: { $ne: false } }).lean(),
    ]);
    const resolved = this.toResolvedArea(area, this.pickZone(zones, area), (postals as any[])[0]?.officeName);
    return {
      ...resolved,
      postOffice: (postals as any[])[0]?.officeName || null,
      postOfficeBn: (postals as any[])[0]?.officeNameBn || null,
      postalCodes: (postals as any[]).length
        ? [...new Set((postals as any[]).map((postal) => String(postal.code)))]
        : resolved.postalCodes,
    };
  }

  private normalizeAliases(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    return [...new Set(
      value
        .map((alias) => String(alias ?? '').trim().replace(/\s+/g, ' '))
        .filter((alias) => alias.length >= 2),
    )];
  }

  async createArea(data: any) {
    const thana = await Thana.findById(data.thanaId).lean();
    if (!thana) throw new NotFoundError('Thana not found');
    const dup = await Area.findOne({ code: String(data.code).toUpperCase() }).lean();
    if (dup) throw new BadRequestError('Area code already exists');
    const payload = { ...data, code: String(data.code).toUpperCase() };
    if (payload.aliases !== undefined) payload.aliases = this.normalizeAliases(payload.aliases);
    const doc = await Area.create(payload);
    await getRedis().del('address:hierarchy');
    this.invalidateAddressCache();
    return toDto(doc);
  }

  async updateArea(id: string, data: any) {
    const doc = await Area.findById(id).lean();
    if (!doc) throw new NotFoundError('Area not found');
    if (data.code) {
      const dup = await Area.findOne({ code: String(data.code).toUpperCase(), _id: { $ne: id } }).lean();
      if (dup) throw new BadRequestError('Area code already exists');
      data.code = String(data.code).toUpperCase();
    }
    if (data.aliases !== undefined) data.aliases = this.normalizeAliases(data.aliases);
    const updated = await Area.findByIdAndUpdate(id, { $set: data }, { returnDocument: 'after' }).lean();
    await getRedis().del('address:hierarchy');
    this.invalidateAddressCache();
    return { ...(updated as any), id: (updated as any)._id };
  }


  // ===== Postal codes =====
  async lookupPostal(code: string) {
    const doc = await PostalCode.findOne({ code, isActive: true }).lean();
    if (!doc) throw new NotFoundError('Postal code not found');
    const [area, thana, district, division] = await Promise.all([
      (doc as any).areaId ? Area.findById((doc as any).areaId).lean() : null,
      (doc as any).thanaId ? Thana.findById((doc as any).thanaId).lean() : null,
      (doc as any).districtId ? District.findById((doc as any).districtId).lean() : null,
      (doc as any).divisionId ? Division.findById((doc as any).divisionId).lean() : null,
    ]);
    return {
      ...(doc as any), id: (doc as any)._id,
      area: area ? { ...(area as any), id: (area as any)._id } : null,
      thana: thana ? { ...(thana as any), id: (thana as any)._id } : null,
      district: district ? { ...(district as any), id: (district as any)._id } : null,
      division: division ? { ...(division as any), id: (division as any)._id } : null,
    };
  }

  async listPostalCodes(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { isActive: { $ne: false } };
    if (query.districtId) filter.districtId = query.districtId;
    if (query.thanaId) filter.thanaId = query.thanaId;
    if (query.areaId) filter.areaId = query.areaId;
    if (query.isActive !== undefined) filter.isActive = query.isActive === 'true' || query.isActive === true;
    if (query.search) {
      const search = escapeRegex(String(query.search));
      filter.$or = [{ code: { $regex: search } }, { officeName: { $regex: search, $options: 'i' } }];
    }
    const [data, total] = await Promise.all([
      PostalCode.find(filter).sort({ code: 1 }).skip(skip).limit(limit).lean(),
      PostalCode.countDocuments(filter),
    ]);
    return { data: data.map((d: any) => ({ ...d, id: d._id })), meta: pagedMeta(total, page, limit) };
  }

  async createPostalCode(data: any) {
    const dup = await PostalCode.findOne({ code: data.code }).lean();
    if (dup) throw new BadRequestError('Postal code already exists');
    const doc = await PostalCode.create(data);
    await getRedis().del('address:hierarchy');
    this.invalidateAddressCache();
    return toDto(doc);
  }

  async updatePostalCode(id: string, data: any) {
    const doc = await PostalCode.findById(id).lean();
    if (!doc) throw new NotFoundError('Postal code not found');
    if (data.code) {
      const dup = await PostalCode.findOne({ code: data.code, _id: { $ne: id } }).lean();
      if (dup) throw new BadRequestError('Postal code already exists');
    }
    const updated = await PostalCode.findByIdAndUpdate(id, { $set: data }, { returnDocument: 'after' }).lean();
    await getRedis().del('address:hierarchy');
    this.invalidateAddressCache();
    return { ...(updated as any), id: (updated as any)._id };
  }

  // ===== Deletes =====
  /**
   * Address rows are soft-deleted: parcels, merchants and historical orders
   * keep referencing them, so a hard delete would orphan real data. Deleting
   * deactivates the row (and every descendant) so pickers stop offering the
   * branch while old records stay readable. Admins can reactivate any row with
   * a PATCH (`isActive: true`).
   */
  private async markDeleted(model: any, id: string, label: string) {
    const doc = await model.findById(id).lean();
    if (!doc) throw new NotFoundError(`${label} not found`);
    const updated = await model.findByIdAndUpdate(id, { $set: { isActive: false } }, { returnDocument: 'after' }).lean();
    await getRedis().del('address:hierarchy');
    this.invalidateAddressCache();
    return { ...(updated as any), id: (updated as any)._id };
  }

  async deleteDivision(id: string) {
    if (!(await Division.findById(id).lean())) throw new NotFoundError('Division not found');
    const districtIds = (await District.find({ divisionId: id }).select('_id').lean()).map((d: any) => d._id);
    const upazilaIds = (await Upazila.find({ districtId: { $in: districtIds } }).select('_id').lean()).map((u: any) => u._id);
    const thanaIds = (await Thana.find({ upazilaId: { $in: upazilaIds } }).select('_id').lean()).map((t: any) => t._id);
    const areaIds = (await Area.find({ thanaId: { $in: thanaIds } }).select('_id').lean()).map((a: any) => a._id);

    await Promise.all([
      District.updateMany({ _id: { $in: districtIds } }, { $set: { isActive: false } }),
      Upazila.updateMany({ _id: { $in: upazilaIds } }, { $set: { isActive: false } }),
      Thana.updateMany({ _id: { $in: thanaIds } }, { $set: { isActive: false } }),
      Area.updateMany({ _id: { $in: areaIds } }, { $set: { isActive: false } }),
      PostalCode.updateMany({
        $or: [
          { divisionId: id },
          { districtId: { $in: districtIds } },
          { thanaId: { $in: thanaIds } },
          { areaId: { $in: areaIds } },
        ],
      }, { $set: { isActive: false } }),
    ]);

    return this.markDeleted(Division, id, 'Division');
  }

  async deleteDistrict(id: string) {
    if (!(await District.findById(id).lean())) throw new NotFoundError('District not found');
    const upazilaIds = (await Upazila.find({ districtId: id }).select('_id').lean()).map((u: any) => u._id);
    const thanaIds = (await Thana.find({ upazilaId: { $in: upazilaIds } }).select('_id').lean()).map((t: any) => t._id);
    const areaIds = (await Area.find({ thanaId: { $in: thanaIds } }).select('_id').lean()).map((a: any) => a._id);

    await Promise.all([
      Upazila.updateMany({ _id: { $in: upazilaIds } }, { $set: { isActive: false } }),
      Thana.updateMany({ _id: { $in: thanaIds } }, { $set: { isActive: false } }),
      Area.updateMany({ _id: { $in: areaIds } }, { $set: { isActive: false } }),
      PostalCode.updateMany({
        $or: [
          { districtId: id },
          { thanaId: { $in: thanaIds } },
          { areaId: { $in: areaIds } },
        ],
      }, { $set: { isActive: false } }),
    ]);

    return this.markDeleted(District, id, 'District');
  }

  async deleteUpazila(id: string) {
    if (!(await Upazila.findById(id).lean())) throw new NotFoundError('Upazila not found');
    const thanaIds = (await Thana.find({ upazilaId: id }).select('_id').lean()).map((t: any) => t._id);
    const areaIds = (await Area.find({ thanaId: { $in: thanaIds } }).select('_id').lean()).map((a: any) => a._id);

    await Promise.all([
      Thana.updateMany({ _id: { $in: thanaIds } }, { $set: { isActive: false } }),
      Area.updateMany({ _id: { $in: areaIds } }, { $set: { isActive: false } }),
      PostalCode.updateMany({
        $or: [{ thanaId: { $in: thanaIds } }, { areaId: { $in: areaIds } }],
      }, { $set: { isActive: false } }),
    ]);

    return this.markDeleted(Upazila, id, 'Upazila');
  }

  async deleteThana(id: string) {
    if (!(await Thana.findById(id).lean())) throw new NotFoundError('Thana not found');
    const areaIds = (await Area.find({ thanaId: id }).select('_id').lean()).map((a: any) => a._id);

    await Promise.all([
      Area.updateMany({ _id: { $in: areaIds } }, { $set: { isActive: false } }),
      PostalCode.updateMany({
        $or: [{ thanaId: id }, { areaId: { $in: areaIds } }],
      }, { $set: { isActive: false } }),
    ]);

    return this.markDeleted(Thana, id, 'Thana');
  }

  async deleteArea(id: string) {
    if (!(await Area.findById(id).lean())) throw new NotFoundError('Area not found');
    await PostalCode.updateMany({ areaId: id }, { $set: { isActive: false } });
    return this.markDeleted(Area, id, 'Area');
  }

  async deletePostalCode(id: string) {
    return this.markDeleted(PostalCode, id, 'Postal code');
  }

  // ===== Address resolution (typed address -> verified delivery area) =====
  /**
   * Resolve free text against the configured delivery areas. Only a unique,
   * clearly-leading match is auto-selected; everything else is returned as
   * candidates so the merchant can choose manually.
   */
  async resolveAddress(
    rawAddress: string,
    hints: AddressHints = {},
    options: { limit?: number; useGeocoding?: boolean } = {},
  ): Promise<AddressResolution> {
    const query = String(rawAddress || '').trim();
    const limit = Math.max(1, Math.min(Number(options.limit) || 6, 15));
    const normalizedAddress = normalizeAddress(query);
    const cacheKey = `${normalizedAddress}|${normalizeAddress(hints.divisionName)}|${normalizeAddress(hints.districtName)}|${normalizePostalCode(hints.postalCode) || ''}|${limit}`;
    const cached = this.resolveCache.get(cacheKey);
    if (cached && Date.now() - cached.at < AddressService.RESOLVE_TTL_MS) return cached.value;

    const postals = extractPostalCodes(query);
    const hintPostal = normalizePostalCode(hints.postalCode);
    const postalsToCheck = [...new Set([...postals, ...(hintPostal ? [hintPostal] : [])])];
    const index = await this.getAreaIndex();
    const zones = await this.getActiveZones();
    const invalidPostalCode = postalsToCheck.length > 0
      && postalsToCheck.some((code) => !this.postalCodeSet.has(code));

    const empty = (source: 'local' | 'geocoding' | 'none', geocodingError?: string): AddressResolution => ({
      status: 'not_found',
      confident: false,
      query,
      normalizedAddress,
      postalCode: postals[0] || hintPostal || null,
      invalidPostalCode,
      match: null,
      candidates: [],
      source,
      ...(geocodingError ? { geocodingError } : {}),
      margin: 0,
    });

    if (normalizedAddress.length < 3) {
      const value = empty('none');
      this.cacheResolution(cacheKey, value);
      return value;
    }

    const ranked = rankAddressCandidates(query, index, hints, limit);
    const decision = decideAddressMatch(ranked);
    const toCandidate = (area: AddressAreaRecord, extra: Partial<ResolvedDeliveryArea> = {}) => ({
      ...this.toResolvedArea(area, this.pickZone(zones, area)),
      ...extra,
    });

    const candidates: ResolvedDeliveryArea[] = ranked.map((candidate) => toCandidate(candidate, {
      score: candidate.score,
      confidence: candidate.confidence,
      matchedOn: candidate.matchedOn,
      exactAreaMatch: candidate.exactAreaMatch,
    }));

    let status = decision.status;
    let bestArea: AddressAreaRecord | null = decision.best;
    let source: 'local' | 'geocoding' | 'none' = decision.best ? 'local' : 'none';
    let geocodingError: string | undefined;
    let matchExtra: Partial<ResolvedDeliveryArea> = decision.best
      ? {
        score: decision.best.score,
        confidence: decision.best.confidence,
        matchedOn: decision.best.matchedOn,
        exactAreaMatch: decision.best.exactAreaMatch,
      }
      : {};

    // Optional fallback: geocode the text, then map the coordinates back to our
    // own delivery areas. Never trust the provider's administrative labels.
    if (status === 'not_found' && options.useGeocoding !== false) {
      const provider = getGeocodingProvider();
      if (provider.enabled) {
        try {
          let coordinates: { latitude: number; longitude: number } | null = null;
          if (
            typeof hints.latitude === 'number' && Number.isFinite(hints.latitude) &&
            typeof hints.longitude === 'number' && Number.isFinite(hints.longitude)
          ) {
            coordinates = { latitude: hints.latitude, longitude: hints.longitude };
          } else {
            const geocoded = await provider.geocode(query);
            if (geocoded) coordinates = { latitude: geocoded.latitude, longitude: geocoded.longitude };
          }

          if (coordinates) {
            const nearest = findNearestArea(coordinates.latitude, coordinates.longitude, index, 20);
            if (nearest) {
              source = 'geocoding';
              bestArea = nearest.area;
              status = nearest.distanceKm <= 10 ? 'confident' : 'ambiguous';
              matchExtra = {
                score: Math.max(1, Math.round((20 - nearest.distanceKm) * 5)),
                confidence: nearest.distanceKm <= 10 ? 0.7 : 0.4,
                matchedOn: 'geocoding',
                exactAreaMatch: false,
              };
              const resolved = toCandidate(nearest.area, matchExtra);
              if (!candidates.some((candidate) => candidate.id === resolved.id)) {
                candidates.unshift(resolved);
              }
            }
          }
        } catch (error: any) {
          geocodingError = error instanceof GeocodingError ? error.code : 'PROVIDER_ERROR';
        }
      }
    }

    const match = status === 'confident' && bestArea
      ? toCandidate(bestArea, matchExtra)
      : null;

    const value: AddressResolution = {
      status,
      confident: status === 'confident',
      query,
      normalizedAddress,
      postalCode: match?.postalCode || postals[0] || hintPostal || null,
      invalidPostalCode,
      match,
      candidates,
      source,
      ...(geocodingError ? { geocodingError } : {}),
      margin: decision.margin,
    };
    this.cacheResolution(cacheKey, value);
    return value;
  }

  /** Resolve up to 50 CSV rows in one request (bounded by the validator). */
  async resolveAddressBulk(items: { address: string; hints?: AddressHints }[]): Promise<AddressResolution[]> {
    const results: AddressResolution[] = [];
    for (const item of items) {
      results.push(await this.resolveAddress(item.address, item.hints || {}, { limit: 3 }));
    }
    return results;
  }

  private cacheResolution(key: string, value: AddressResolution): void {
    if (this.resolveCache.size > 500) {
      const oldest = this.resolveCache.keys().next().value;
      if (oldest) this.resolveCache.delete(oldest);
    }
    this.resolveCache.set(key, { at: Date.now(), value });
  }

  /**
   * Booking-time verification used by the parcel service. An explicitly
   * supplied area id is always validated; free-text addresses are only used
   * when the resolver is confident. Returns null for legacy free-text orders.
   */
  async resolveParcelDestination(input: {
    areaId?: string | null;
    thanaId?: string | null;
    upazilaId?: string | null;
    districtId?: string | null;
    divisionId?: string | null;
    postalCode?: string | null;
    address?: string | null;
    hints?: AddressHints;
  }): Promise<ResolvedDeliveryArea | null> {
    if (input.areaId) {
      const area = await this.getAreaById(String(input.areaId));
      if (area.isActive === false) throw new BadRequestError('The selected delivery area is inactive');
      if (area.deliveryAvailable === false) {
        throw new BadRequestError('Delivery is not available for the selected area');
      }
      return area;
    }

    const address = String(input.address || '').trim();
    if (address.length >= 3) {
      const resolution = await this.resolveAddress(address, {
        ...(input.hints || {}),
        postalCode: input.postalCode || input.hints?.postalCode || null,
      });
      if (resolution.status === 'confident' && resolution.match) {
        if (resolution.match.deliveryAvailable === false) {
          throw new BadRequestError(`Delivery is not available for ${resolution.match.breadcrumb}`);
        }
        return resolution.match;
      }
    }

    // Legacy/partial chain: use a unique area only when one is unambiguous.
    if (input.thanaId || input.upazilaId || input.districtId || input.divisionId || input.postalCode) {
      const index = await this.getAreaIndex();
      const matches = index.filter((area) => {
        if (area.isActive === false || area.deliveryAvailable === false) return false;
        if (input.thanaId && area.thana.id !== String(input.thanaId)) return false;
        if (input.upazilaId && area.upazila.id !== String(input.upazilaId)) return false;
        if (input.districtId && area.district.id !== String(input.districtId)) return false;
        if (input.divisionId && area.division.id !== String(input.divisionId)) return false;
        if (input.postalCode && !(area.postalCodes || []).includes(String(input.postalCode))) return false;
        return true;
      });
      if (matches.length === 1) {
        const zones = await this.getActiveZones();
        return this.toResolvedArea(matches[0], this.pickZone(zones, matches[0]));
      }
    }

    return null;
  }

  // ===== Smart address search (public) =====
  async searchAddress(rawQuery: string, rawLimit: number | string = 10) {
    const q = String(rawQuery || '').trim();
    if (q.length < 2) return [];
    const limit = Math.min(Math.max(Number(rawLimit) || 10, 1), 25);

    // Full addresses contain many words; match on the useful tokens instead of
    // requiring the exact phrase. The resolver still does the strict scoring.
    const searchTerms = [...new Set([
      ...distinctiveTokens(q),
      ...extractPostalCodes(q),
    ])].sort((a, b) => b.length - a.length).slice(0, 4);
    if (!searchTerms.length) searchTerms.push(q);

    const nameOr = searchTerms.flatMap((term) => {
      const termRx = escapeRegex(term);
      return [
        { name: { $regex: termRx, $options: 'i' } },
        { nameBn: { $regex: termRx } },
      ];
    });
    const areaOr = searchTerms.flatMap((term) => {
      const termRx = escapeRegex(term);
      return [
        { name: { $regex: termRx, $options: 'i' } },
        { nameBn: { $regex: termRx } },
        { aliases: { $regex: termRx, $options: 'i' } },
        { postalCodes: term },
      ];
    });
    const postalOr = searchTerms.flatMap((term) => {
      const termRx = escapeRegex(term);
      return [
        { code: { $regex: termRx } },
        { officeName: { $regex: termRx, $options: 'i' } },
        { officeNameBn: { $regex: termRx } },
      ];
    });

    const nameFilter = { isActive: { $ne: false }, $or: nameOr };

    const [areas, thanas, upazilas, districts, divisions, postalMatches, allThanas, allUpazilas, allDistricts, allDivisions, zones] = await Promise.all([
      Area.find({ isActive: { $ne: false }, $or: areaOr }).limit(50).lean(),
      Thana.find(nameFilter).limit(20).lean(),
      Upazila.find(nameFilter).limit(20).lean(),
      District.find(nameFilter).limit(20).lean(),
      Division.find(nameFilter).limit(10).lean(),
      PostalCode.find({ isActive: { $ne: false }, $or: postalOr }).limit(20).lean(),
      Thana.find({ isActive: { $ne: false } }).lean(),
      Upazila.find({ isActive: { $ne: false } }).lean(),
      District.find({ isActive: { $ne: false } }).lean(),
      Division.find({ isActive: { $ne: false } }).lean(),
      Zone.find({ isActive: { $ne: false } }).sort({ priority: 1 }).lean(),
    ]);

    const byId = (docs: any[]) => new Map<string, any>(docs.map((d: any) => [String(d._id), d]));
    const thanaMap = byId(allThanas);
    const upazilaMap = byId(allUpazilas);
    const districtMap = byId(allDistricts);
    const divisionMap = byId(allDivisions);

    // Postal matches can point at an area we did not match by name.
    const postalAreaIds = [...new Set(postalMatches.map((p: any) => p.areaId).filter(Boolean).map(String))];
    const extraAreas = postalAreaIds.length
      ? await Area.find({ _id: { $in: postalAreaIds } }).lean()
      : [];
    const areaMap = byId([...areas, ...extraAreas]);

    const resolveChain = (seed: { areaId?: any; thanaId?: any; upazilaId?: any; districtId?: any; divisionId?: any }) => {
      const area = seed.areaId ? areaMap.get(String(seed.areaId)) : undefined;
      let thana = seed.thanaId ? thanaMap.get(String(seed.thanaId)) : undefined;
      if (!thana && area?.thanaId) thana = thanaMap.get(String(area.thanaId));
      let upazila = seed.upazilaId ? upazilaMap.get(String(seed.upazilaId)) : undefined;
      if (!upazila && thana?.upazilaId) upazila = upazilaMap.get(String(thana.upazilaId));
      let district = seed.districtId ? districtMap.get(String(seed.districtId)) : undefined;
      if (!district && upazila?.districtId) district = districtMap.get(String(upazila.districtId));
      let division = seed.divisionId ? divisionMap.get(String(seed.divisionId)) : undefined;
      if (!division && district?.divisionId) division = divisionMap.get(String(district.divisionId));
      return { area, thana, upazila, district, division };
    };

    type Chain = ReturnType<typeof resolveChain>;

    // Collect every id in the matched chains so one postal query covers all of them.
    const chains: Chain[] = [
      ...areas.map((a: any) => resolveChain({ areaId: a._id })),
      ...postalMatches.map((p: any) => resolveChain({ areaId: p.areaId, thanaId: p.thanaId, districtId: p.districtId, divisionId: p.divisionId })),
      ...thanas.map((t: any) => resolveChain({ thanaId: t._id })),
      ...upazilas.map((u: any) => resolveChain({ upazilaId: u._id })),
      ...districts.map((d: any) => resolveChain({ districtId: d._id })),
      ...divisions.map((d: any) => resolveChain({ divisionId: d._id })),
    ];

    const areaIds = new Set<string>();
    const thanaIds = new Set<string>();
    const upazilaIds = new Set<string>();
    const districtIds = new Set<string>();
    const divisionIds = new Set<string>();
    const add = (set: Set<string>, id: any) => { if (id) set.add(String(id)); };
    for (const c of chains) {
      add(areaIds, c.area?._id);
      add(thanaIds, c.thana?._id);
      add(upazilaIds, c.upazila?._id);
      add(districtIds, c.district?._id);
      add(divisionIds, c.division?._id);
    }

    const postalScope: any[] = [];
    if (areaIds.size) postalScope.push({ areaId: { $in: [...areaIds] } });
    if (thanaIds.size) postalScope.push({ thanaId: { $in: [...thanaIds] } });
    if (districtIds.size) postalScope.push({ districtId: { $in: [...districtIds] } });
    if (divisionIds.size) postalScope.push({ divisionId: { $in: [...divisionIds] } });
    const postalDocs = postalScope.length
      ? await PostalCode.find({ isActive: { $ne: false }, $or: postalScope }).lean()
      : [];

    const addPostal = (map: Map<string, string[]>, id: any, code: string) => {
      if (!id) return;
      const key = String(id);
      const list = map.get(key) || [];
      if (!list.includes(code)) list.push(code);
      map.set(key, list);
    };
    const postalByArea = new Map<string, string[]>();
    const postalByThana = new Map<string, string[]>();
    const postalByUpazila = new Map<string, string[]>();
    const postalByDistrict = new Map<string, string[]>();
    const postalByDivision = new Map<string, string[]>();
    for (const p of postalDocs as any[]) {
      const code = String(p.code);
      addPostal(postalByArea, p.areaId, code);
      addPostal(postalByThana, p.thanaId, code);
      addPostal(postalByDistrict, p.districtId, code);
      addPostal(postalByDivision, p.divisionId, code);
      const t = p.thanaId ? thanaMap.get(String(p.thanaId)) : undefined;
      if (t?.upazilaId) addPostal(postalByUpazila, t.upazilaId, code);
    }

    const postalCodesFor = (c: Chain): string[] => {
      const codes = new Set<string>();
      const pull = (map: Map<string, string[]>, id: any) => {
        if (!id) return;
        for (const code of map.get(String(id)) || []) codes.add(code);
      };
      pull(postalByArea, c.area?._id);
      pull(postalByThana, c.thana?._id);
      pull(postalByUpazila, c.upazila?._id);
      pull(postalByDistrict, c.district?._id);
      pull(postalByDivision, c.division?._id);
      return [...codes];
    };

    const rankOf = (name: any, nameBn: any, aliases: string[] = []) => {
      const normalized = normalizeAddress(q);
      const values = [name, nameBn, ...aliases].map((value) => normalizeAddress(value)).filter(Boolean);
      if (values.some((value) => value === normalized)) return 0;
      if (values.some((value) => value.startsWith(normalized) || normalized.startsWith(value))) return 1;
      if (searchTerms.some((term) => values.some((value) => value.includes(normalizeAddress(term))))) return 2;
      return 3;
    };

    const zoneForChain = (c: Chain) => {
      if (c.area?.zoneId) {
        const explicit = (zones as any[]).find((zone) => String(zone._id) === String(c.area.zoneId));
        if (explicit) return explicit;
      }
      return (zones as any[]).find((zone) =>
        (zone.postalCodes || []).some((code: string) => postalCodesFor(c).includes(String(code))) ||
        (c.area && (zone.areaIds || []).map(String).includes(String(c.area._id))) ||
        (c.thana && (zone.thanaIds || []).map(String).includes(String(c.thana._id))) ||
        (c.upazila && (zone.upazilaIds || []).map(String).includes(String(c.upazila._id))) ||
        (c.district && (zone.districtIds || []).map(String).includes(String(c.district._id))) ||
        (c.division && (zone.divisionIds || []).map(String).includes(String(c.division._id))),
      ) || null;
    };

    const results: any[] = [];
    const push = (entity: string, priority: number, rank: number, c: Chain, extra: { postalCode?: string; postOffice?: string } = {}) => {
      const codes = postalCodesFor(c);
      const postalCode = extra.postalCode || codes[0] || null;
      const labelParts = [c.area?.name, c.thana?.name, c.upazila?.name, c.district?.name, c.division?.name].filter(Boolean);
      const idParts = [c.area?._id, c.thana?._id, c.upazila?._id, c.district?._id, c.division?._id].filter(Boolean);
      const zone = zoneForChain(c);
      results.push({
        id: `${entity}:${idParts.join(':')}`,
        matchedOn: entity,
        label: labelParts.join(', '),
        breadcrumb: [c.division?.name, c.district?.name, c.thana?.name, c.area?.name]
          .filter(Boolean)
          .filter((part, index, all) => index === 0 || part !== all[index - 1])
          .join(' > '),
        _priority: priority,
        _rank: rank,
        areaId: c.area?._id || null,
        areaName: c.area?.name || null,
        areaNameBn: c.area?.nameBn || null,
        areaAliases: c.area?.aliases || [],
        thanaId: c.thana?._id || null,
        thanaName: c.thana?.name || null,
        thanaNameBn: c.thana?.nameBn || null,
        upazilaId: c.upazila?._id || null,
        upazilaName: c.upazila?.name || null,
        upazilaNameBn: c.upazila?.nameBn || null,
        districtId: c.district?._id || null,
        districtName: c.district?.name || null,
        districtNameBn: c.district?.nameBn || null,
        divisionId: c.division?._id || null,
        divisionName: c.division?.name || null,
        divisionNameBn: c.division?.nameBn || null,
        postalCode,
        postalCodes: codes,
        postOffice: extra.postOffice || null,
        deliveryAvailable: c.area ? c.area.deliveryAvailable !== false : true,
        isActive: c.area ? c.area.isActive !== false : true,
        zoneId: zone ? String(zone._id) : (c.area?.zoneId ? String(c.area.zoneId) : null),
        zoneCode: zone?.code || null,
        zoneType: zone?.type || null,
        latitude: c.area?.latitude ?? c.thana?.latitude ?? c.upazila?.latitude ?? c.district?.latitude ?? c.division?.latitude ?? null,
        longitude: c.area?.longitude ?? c.thana?.longitude ?? c.upazila?.longitude ?? c.district?.longitude ?? c.division?.longitude ?? null,
      });
    };

    for (const a of areas as any[]) push('area', 0, rankOf(a.name, a.nameBn, a.aliases), resolveChain({ areaId: a._id }));
    for (const p of postalMatches as any[]) {
      push(
        'postal',
        1,
        searchTerms.some((term) => String(p.code).startsWith(normalizeAddress(term))) ? 0 : 2,
        resolveChain({ areaId: p.areaId, thanaId: p.thanaId, districtId: p.districtId, divisionId: p.divisionId }),
        { postalCode: String(p.code), postOffice: p.officeName },
      );
    }
    for (const t of thanas as any[]) push('thana', 2, rankOf(t.name, t.nameBn), resolveChain({ thanaId: t._id }));
    for (const u of upazilas as any[]) push('upazila', 3, rankOf(u.name, u.nameBn), resolveChain({ upazilaId: u._id }));
    for (const d of districts as any[]) push('district', 4, rankOf(d.name, d.nameBn), resolveChain({ districtId: d._id }));
    for (const d of divisions as any[]) push('division', 5, rankOf(d.name, d.nameBn), resolveChain({ divisionId: d._id }));

    const seen = new Set<string>();
    return results
      .sort((a: any, b: any) => a._priority - b._priority || a._rank - b._rank || String(a.label).localeCompare(String(b.label)))
      .filter((item: any) => {
        const key = [item.areaId, item.thanaId, item.upazilaId, item.districtId, item.divisionId].filter(Boolean).join('|');
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, limit)
      .map(({ _priority, _rank, ...item }: any) => item);
  }

  /**
   * Autocomplete used by mobile and web booking forms.
   *
   * Wraps the existing hierarchy search with optional district/thana/area
   * filters, delivery-availability filtering and a single, opt-in geocoding
   * fallback. The response is intentionally small and stable so clients do not
   * need to understand the resolver's internal scoring.
   */
  async suggestAddress(
    rawQuery: string,
    filters: {
      limit?: number;
      divisionId?: string;
      districtId?: string;
      upazilaId?: string;
      thanaId?: string;
      areaId?: string;
      postalCode?: string;
      deliveryAvailable?: boolean;
      geocoding?: boolean;
    } = {},
  ) {
    const query = String(rawQuery || '').trim();
    const normalizedQuery = normalizeAddress(query);
    const limit = Math.min(Math.max(Number(filters.limit) || 8, 1), 25);
    const empty = {
      query,
      normalizedQuery,
      source: 'none' as const,
      count: 0,
      suggestions: [] as any[],
    };
    if (query.length < 2) return empty;

    const matches = (row: any) => {
      if (filters.divisionId && String(row.divisionId ?? '') !== String(filters.divisionId)) return false;
      if (filters.districtId && String(row.districtId ?? '') !== String(filters.districtId)) return false;
      if (filters.upazilaId && String(row.upazilaId ?? '') !== String(filters.upazilaId)) return false;
      if (filters.thanaId && String(row.thanaId ?? '') !== String(filters.thanaId)) return false;
      if (filters.areaId && String(row.areaId ?? '') !== String(filters.areaId)) return false;
      if (filters.postalCode) {
        const codes = [row.postalCode, ...(Array.isArray(row.postalCodes) ? row.postalCodes : [])]
          .filter(Boolean)
          .map(String);
        if (!codes.includes(String(filters.postalCode))) return false;
      }
      if (filters.deliveryAvailable === true && row.deliveryAvailable === false) return false;
      if (filters.deliveryAvailable === false && row.deliveryAvailable !== false) return false;
      return true;
    };

    // Fetch the full suggestion window before applying filters so a narrow
    // district/thana filter does not hide valid matches behind unrelated rows.
    const searchResults = await this.searchAddress(query, 25);
    let source: 'local' | 'geocoding' | 'none' = 'local';
    let suggestions = (Array.isArray(searchResults) ? searchResults : [])
      .filter(matches)
      .map((row: any) => ({ ...row, source: 'local' }));

    if (suggestions.length === 0 && filters.geocoding) {
      const resolution = await this.resolveAddress(query, {}, { limit, useGeocoding: true });
      const pool = [resolution.match, ...(resolution.candidates || [])].filter(Boolean) as any[];
      suggestions = pool.map((candidate: any) => ({
        id: String(candidate.id ?? candidate.areaId ?? ''),
        matchedOn: candidate.matchedOn || 'area',
        label: candidate.label,
        breadcrumb: candidate.breadcrumb,
        areaId: candidate.areaId ?? null,
        areaName: candidate.areaName ?? null,
        areaNameBn: candidate.areaNameBn ?? null,
        thanaId: candidate.thanaId ?? null,
        thanaName: candidate.thanaName ?? null,
        thanaNameBn: candidate.thanaNameBn ?? null,
        upazilaId: candidate.upazilaId ?? null,
        upazilaName: candidate.upazilaName ?? null,
        upazilaNameBn: candidate.upazilaNameBn ?? null,
        districtId: candidate.districtId ?? null,
        districtName: candidate.districtName ?? null,
        districtNameBn: candidate.districtNameBn ?? null,
        divisionId: candidate.divisionId ?? null,
        divisionName: candidate.divisionName ?? null,
        divisionNameBn: candidate.divisionNameBn ?? null,
        postalCode: candidate.postalCode ?? null,
        postalCodes: candidate.postalCodes ?? [],
        postOffice: candidate.postOffice ?? null,
        deliveryAvailable: candidate.deliveryAvailable !== false,
        isActive: candidate.isActive !== false,
        zoneId: candidate.zoneId ?? null,
        zoneCode: candidate.zoneCode ?? null,
        zoneType: candidate.zoneType ?? null,
        latitude: candidate.latitude ?? null,
        longitude: candidate.longitude ?? null,
        source: resolution.source,
      }));
      source = resolution.source;
      // The resolver can return the same area as both match and candidate.
      const seen = new Set<string>();
      suggestions = suggestions.filter((row: any) => {
        const key = String(row.areaId ?? row.id);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    if (!suggestions.length) source = 'none';
    // Keep the hierarchy search's relevance order (area → postal → thana →
    // upazila → district → division) and only move out-of-network areas last.
    // Array.prototype.sort is stable, so this does not destroy the ranking.
    suggestions.sort(
      (a: any, b: any) => Number(a.deliveryAvailable === false) - Number(b.deliveryAvailable === false),
    );

    return {
      query,
      normalizedQuery,
      source,
      count: Math.min(suggestions.length, limit),
      suggestions: suggestions.slice(0, limit),
    };
  }

  // ===== Hierarchy (cached, public) =====
  async getHierarchy() {
    const cached = await getRedis().get('address:hierarchy');
    if (cached) return JSON.parse(cached);
    const divisions = await Division.find({ isActive: true }).sort({ sortOrder: 1, name: 1 }).lean();
    const districts = await District.find({ isActive: true }).sort({ sortOrder: 1, name: 1 }).lean();
    const upazilas = await Upazila.find({ isActive: true }).sort({ sortOrder: 1, name: 1 }).lean();
    const result = {
      divisions: divisions.map((d: any) => ({
        ...d, id: d._id,
        districts: districts.filter((x: any) => String(x.divisionId) === String(d._id)).map((x: any) => ({
          ...x, id: x._id,
          upazilas: upazilas.filter((u: any) => String(u.districtId) === String(x._id)).map((u: any) => ({ ...u, id: u._id })),
        })),
      })),
    };
    await getRedis().setex('address:hierarchy', 3600, JSON.stringify(result));
    return result;
  }

  // ===== Zones =====
  async listZones(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { isActive: { $ne: false } };
    if (query.isActive !== undefined) filter.isActive = query.isActive === 'true' || query.isActive === true;
    if (query.type) filter.type = query.type;
    const [data, total] = await Promise.all([
      Zone.find(filter).sort({ priority: 1, name: 1 }).skip(skip).limit(limit).lean(),
      Zone.countDocuments(filter),
    ]);
    return { data: data.map((d: any) => ({ ...d, id: d._id })), meta: pagedMeta(total, page, limit) };
  }

  async createZone(data: any) {
    const dup = await Zone.findOne({ code: String(data.code).toUpperCase() }).lean();
    if (dup) throw new BadRequestError('Zone code already exists');
    const doc = await Zone.create({ ...data, code: String(data.code).toUpperCase() });
    await getRedis().del('address:hierarchy');
    this.invalidateAddressCache();
    return toDto(doc);
  }

  async updateZone(id: string, data: any) {
    const doc = await Zone.findById(id).lean();
    if (!doc) throw new NotFoundError('Zone not found');
    if (data.code) {
      const dup = await Zone.findOne({ code: String(data.code).toUpperCase(), _id: { $ne: id } }).lean();
      if (dup) throw new BadRequestError('Zone code already exists');
      data.code = String(data.code).toUpperCase();
    }
    const updated = await Zone.findByIdAndUpdate(id, { $set: data }, { returnDocument: 'after' }).lean();
    await getRedis().del('address:hierarchy');
    this.invalidateAddressCache();
    return { ...(updated as any), id: (updated as any)._id };
  }

  async deleteZone(id: string) {
    return this.markDeleted(Zone, id, 'Zone');
  }

  async resolveZoneForAddress(addr: { divisionId?: string; districtId?: string; upazilaId?: string; thanaId?: string; areaId?: string; postalCode?: string }) {
    const zones = await Zone.find({ isActive: true }).sort({ priority: 1 }).lean();
    for (const z of zones as any[]) {
      if (addr.postalCode && z.postalCodes?.includes(addr.postalCode)) return { ...z, id: z._id };
      if (addr.areaId && z.areaIds?.includes(addr.areaId)) return { ...z, id: z._id };
      if (addr.thanaId && z.thanaIds?.includes(addr.thanaId)) return { ...z, id: z._id };
      if (addr.upazilaId && z.upazilaIds?.includes(addr.upazilaId)) return { ...z, id: z._id };
      if (addr.districtId && z.districtIds?.includes(addr.districtId)) return { ...z, id: z._id };
      if (addr.divisionId && z.divisionIds?.includes(addr.divisionId)) return { ...z, id: z._id };
    }
    return null;
  }

  // ===== Service points =====
  async listServicePoints(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    // Public directory: hide deactivated points unless an admin explicitly
    // asks for inactive rows.
    const filter: Record<string, any> = { isActive: { $ne: false } };
    if (query.type) filter.type = query.type;
    if (query.divisionId) filter.divisionId = query.divisionId;
    if (query.districtId) filter.districtId = query.districtId;
    if (query.upazilaId) filter.upazilaId = query.upazilaId;
    if (query.thanaId) filter.thanaId = query.thanaId;
    if (query.areaId) filter.areaId = query.areaId;
    if (query.postalCode) filter.postalCode = query.postalCode;
    for (const flag of ['acceptsPickup', 'acceptsDelivery', 'acceptsReturn'] as const) {
      if (query[flag] !== undefined) filter[flag] = query[flag] === 'true' || query[flag] === true;
    }
    if (query.isActive !== undefined) filter.isActive = query.isActive === 'true' || query.isActive === true;
    if (query.search) {
      const search = escapeRegex(String(query.search));
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { code: { $regex: search, $options: 'i' } },
        { address: { $regex: search, $options: 'i' } },
      ];
    }
    const [data, total] = await Promise.all([
      ServicePoint.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      ServicePoint.countDocuments(filter),
    ]);
    return { data: data.map((d: any) => ({ ...d, id: d._id })), meta: pagedMeta(total, page, limit) };
  }

  async createServicePoint(data: any) {
    const dup = await ServicePoint.findOne({ code: String(data.code).toUpperCase() }).lean();
    if (dup) throw new BadRequestError('Service point code already exists');
    const doc = await ServicePoint.create({ ...data, code: String(data.code).toUpperCase() });
    return toDto(doc);
  }

  async updateServicePoint(id: string, data: any) {
    const doc = await ServicePoint.findById(id).lean();
    if (!doc) throw new NotFoundError('Service point not found');
    const updated = await ServicePoint.findByIdAndUpdate(id, { $set: data }, { returnDocument: 'after' }).lean();
    return { ...(updated as any), id: (updated as any)._id };
  }

  async deleteServicePoint(id: string) {
    return this.markDeleted(ServicePoint, id, 'Service point');
  }

  async nearbyServicePoints(lat: number, lng: number, radiusKm = 10, limit = 20) {
    const points = await ServicePoint.find({ isActive: true, latitude: { $exists: true }, longitude: { $exists: true } }).limit(500).lean();
    const toRad = (d: number) => (d * Math.PI) / 180;
    const R = 6371;
    return points
      .map((p: any) => {
        const dLat = toRad(p.latitude - lat);
        const dLng = toRad(p.longitude - lng);
        const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat)) * Math.cos(toRad(p.latitude)) * Math.sin(dLng / 2) ** 2;
        const dist = 2 * R * Math.asin(Math.sqrt(a));
        return { ...p, id: p._id, distanceKm: Math.round(dist * 100) / 100 };
      })
      .filter((p: any) => p.distanceKm <= radiusKm)
      .sort((a: any, b: any) => a.distanceKm - b.distanceKm)
      .slice(0, limit);
  }

  // ===== Holidays =====
  async listHolidays(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { isActive: { $ne: false } };
    if (query.type) filter.type = query.type;
    if (query.isActive !== undefined) filter.isActive = query.isActive === 'true' || query.isActive === true;
    if (query.fromDate || query.toDate) {
      filter.date = {};
      if (query.fromDate) filter.date.$gte = new Date(query.fromDate);
      if (query.toDate) filter.date.$lte = new Date(query.toDate);
    }
    const [data, total] = await Promise.all([
      Holiday.find(filter).sort({ date: 1 }).skip(skip).limit(limit).lean(),
      Holiday.countDocuments(filter),
    ]);
    return { data: data.map((d: any) => ({ ...d, id: d._id })), meta: pagedMeta(total, page, limit) };
  }

  async createHoliday(data: any) {
    const doc = await Holiday.create({ ...data, date: new Date(data.date) });
    return toDto(doc);
  }

  async updateHoliday(id: string, data: any) {
    const doc = await Holiday.findById(id).lean();
    if (!doc) throw new NotFoundError('Holiday not found');
    const payload = { ...data };
    if (payload.date) payload.date = new Date(payload.date);
    const updated = await Holiday.findByIdAndUpdate(id, { $set: payload }, { returnDocument: 'after' }).lean();
    return { ...(updated as any), id: (updated as any)._id };
  }

  async deleteHoliday(id: string) {
    return this.markDeleted(Holiday, id, 'Holiday');
  }

  async isHoliday(date: Date, divisionId?: string, districtId?: string) {
    const start = new Date(date); start.setHours(0, 0, 0, 0);
    const end = new Date(date); end.setHours(23, 59, 59, 999);
    const holidays = await Holiday.find({ date: { $gte: start, $lte: end } }).lean();
    return holidays.some((h: any) => {
      if (!h.affectedDivisionIds?.length && !h.affectedDistrictIds?.length) return true;
      if (divisionId && h.affectedDivisionIds?.includes(divisionId)) return true;
      if (districtId && h.affectedDistrictIds?.includes(districtId)) return true;
      return false;
    });
  }

  // ===== Working hours / SLA =====
  async listWorkingHours(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { isActive: { $ne: false } };
    if (query.isActive !== undefined) filter.isActive = query.isActive === 'true' || query.isActive === true;
    if (query.zoneId) filter.zoneId = query.zoneId;
    if (query.hubId) filter.hubId = query.hubId;
    if (query.serviceType) filter.serviceType = query.serviceType;
    const [data, total] = await Promise.all([
      WorkingHoursConfig.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      WorkingHoursConfig.countDocuments(filter),
    ]);
    return { data: data.map((d: any) => ({ ...d, id: d._id })), meta: pagedMeta(total, page, limit) };
  }

  async createWorkingHours(data: any) {
    if (!data.zoneId && !data.hubId) throw new BadRequestError('Either zoneId or hubId is required');
    const doc = await WorkingHoursConfig.create(data);
    return toDto(doc);
  }

  async updateWorkingHours(id: string, data: any) {
    const doc = await WorkingHoursConfig.findById(id).lean();
    if (!doc) throw new NotFoundError('Working hours config not found');
    const updated = await WorkingHoursConfig.findByIdAndUpdate(id, { $set: data }, { returnDocument: 'after' }).lean();
    return { ...(updated as any), id: (updated as any)._id };
  }

  async deleteWorkingHours(id: string) {
    return this.markDeleted(WorkingHoursConfig, id, 'Working hours config');
  }
}