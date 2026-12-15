/**
 * Shared rider selection — used by manual assignment guards, pickup
 * auto-assignment and delivery auto-assignment / reassignment.
 *
 * A rider is a candidate when they are active, not deleted, in an
 * "available" status, in the right hub, and under their workload caps.
 *
 * GEOGRAPHY (city + zipcode onujayi assignment):
 * When the task carries location info (city / district / zipcode), riders
 * whose service area covers that location are strongly preferred:
 *   1. zipcode match (rider.deliveryArea.postalCodes ∋ task postalCode)
 *   2. service district match (rider.serviceDistricts / deliveryArea.districtId)
 *   3. flat city/district match (rider.district, rider.deliveryArea.districtName)
 *   4. same division (weak signal)
 * The fallback tier (any available rider in scope) only applies when NO
 * geo-matched rider exists and the Admin has not enabled strict zone
 * matching (`automation.strictRiderZoneMatch`), so tasks never stall by
 * default but never go to a wrong-city rider when a local one is free.
 */
import { Rider, PickupAssignment, DeliveryAssignment, DeliveryZone, RiderStatus } from '@dbmodels/models/index.js';
import { ConflictError } from '@core/errors/index.js';
import { getAutomationNumber, getAutomationValue } from '@core/automation/index.js';
import { escapeRegex } from '@core/utils/helpers.js';

/** Rider statuses that mean "can take new work" (not OFFLINE / ON_BREAK). */
export const AVAILABLE_RIDER_STATUSES: string[] = [
  RiderStatus.ONLINE,
  RiderStatus.BUSY,
  RiderStatus.ON_DELIVERY,
];

/** PickupAssignment statuses that count as an active task for workload. */
export const ACTIVE_PICKUP_ASSIGNMENT_STATUSES = ['ASSIGNED', 'IN_PROGRESS', 'ACCEPTED'];

/** DeliveryAssignment statuses that count as an active task for workload. */
export const ACTIVE_DELIVERY_ASSIGNMENT_STATUSES = ['ASSIGNED', 'IN_TRANSIT'];

/** Safety cap on candidate riders evaluated per selection (avoids N x M count storms). */
const MAX_CANDIDATES = 25;

export interface PickBestRiderOptions {
  hubId?: string;
  /** Free-text district name (task location). */
  district?: string;
  /** Verified district id of the task location (area hierarchy). */
  districtId?: string;
  /** Free-text city name — in Bangladesh usually the district name. */
  city?: string;
  /** Destination zipcode / postal code of the task location. */
  postalCode?: string;
  /** Free-text division name of the task location. */
  division?: string;
  zoneId?: string;
  excludeRiderIds?: string[];
  /** Which global daily cap applies when the rider has no personal cap. */
  taskType?: 'PICKUP' | 'DELIVERY';
}

export interface RiderWorkload {
  /** Active delivery assignments right now (any day). */
  concurrentDeliveries: number;
  /** Active delivery assignments created today. */
  todayDeliveries: number;
  /** Active pickup assignments created today. */
  todayPickups: number;
}

/** Geo weights — higher wins, ties broken by workload then rating. */
const GEO_WEIGHTS = {
  POSTAL_CODE: 100,
  SERVICE_DISTRICT: 60,
  FLAT_DISTRICT: 50,
  DIVISION: 10,
} as const;

const ciEqual = (a?: string | null, b?: string | null): boolean => {
  if (!a || !b) return false;
  return String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
};

/** Case-insensitive exact-match regex clause for mongo. */
function ciRegex(value: string) {
  return { $regex: `^${escapeRegex(String(value).trim())}$`, $options: 'i' };
}

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Count a rider's active pickup + delivery workload. */
export async function countRiderWorkload(riderId: string): Promise<RiderWorkload> {
  const since = startOfToday();
  const [concurrentDeliveries, todayDeliveries, todayPickups] = await Promise.all([
    DeliveryAssignment.countDocuments({ riderId, status: { $in: ACTIVE_DELIVERY_ASSIGNMENT_STATUSES } }),
    DeliveryAssignment.countDocuments({
      riderId,
      status: { $in: ACTIVE_DELIVERY_ASSIGNMENT_STATUSES },
      createdAt: { $gte: since },
    }),
    PickupAssignment.countDocuments({
      riderId,
      status: { $in: ACTIVE_PICKUP_ASSIGNMENT_STATUSES },
      createdAt: { $gte: since },
    }),
  ]);
  return { concurrentDeliveries, todayDeliveries, todayPickups };
}

/**
 * Global automation caps, used when a rider has no personal limit configured.
 * Admin can change these under Settings → Automations.
 */
async function globalWorkloadLimits(taskType: 'PICKUP' | 'DELIVERY'): Promise<{ maxConcurrent: number; maxDaily: number | null }> {
  const [maxConcurrent, pickupDaily, deliveryDaily] = await Promise.all([
    getAutomationNumber('automation.maxConcurrentDeliveries'),
    getAutomationNumber('automation.pickupDailyLimit'),
    getAutomationNumber('automation.deliveryDailyLimit'),
  ]);
  const daily = taskType === 'PICKUP' ? pickupDaily : deliveryDaily;
  return {
    maxConcurrent: maxConcurrent > 0 ? maxConcurrent : 10,
    maxDaily: daily > 0 ? daily : null,
  };
}

/**
 * Guard used by manual delivery assignment: the candidate rider must be
 * active, in an available status and under both workload caps.
 */
export async function assertRiderCanTakeDelivery(rider: any, taskType: 'PICKUP' | 'DELIVERY' = 'DELIVERY'): Promise<void> {
  if (!rider) throw new ConflictError('Rider not found');
  if (rider.isActive === false) throw new ConflictError('This rider is not active');
  if (rider.deletedAt) throw new ConflictError('This rider is not active');
  if (!AVAILABLE_RIDER_STATUSES.includes(String(rider.status))) {
    throw new ConflictError(`This rider is ${String(rider.status || 'OFFLINE').toLowerCase()} and cannot take new deliveries`);
  }

  const limits = await globalWorkloadLimits(taskType);
  const workload = await countRiderWorkload(String(rider._id));
  const maxConcurrent = rider.maxConcurrentDeliveries != null
    ? Number(rider.maxConcurrentDeliveries)
    : limits.maxConcurrent;
  if (workload.concurrentDeliveries >= maxConcurrent) {
    throw new ConflictError(`This rider already has ${workload.concurrentDeliveries} concurrent deliveries (limit ${maxConcurrent})`);
  }
  const maxDaily = rider.maxDailyDeliveries != null ? Number(rider.maxDailyDeliveries) : limits.maxDaily;
  if (maxDaily != null) {
    const today = workload.todayDeliveries + workload.todayPickups;
    if (today >= maxDaily) {
      throw new ConflictError(`This rider reached the daily limit of ${maxDaily} tasks`);
    }
  }
}

/**
 * Parcel-side clauses for the rider's service area — used by the available
 * deliveries pool so riders only see parcels inside their own area.
 * Returns null when the rider has no service area configured (legacy
 * behaviour: the full pool is shown).
 */
export function buildRiderServiceAreaFilter(rider: any): Record<string, any>[] | null {
  const clauses: Record<string, any>[] = [];
  const area = rider?.deliveryArea || {};

  const postalCodes = Array.isArray(area.postalCodes)
    ? area.postalCodes.map(String).filter(Boolean)
    : [];
  if (postalCodes.length) clauses.push({ recipientPostalCode: { $in: postalCodes } });
  if (area.postalCode) clauses.push({ recipientPostalCode: String(area.postalCode) });

  if (area.districtId) clauses.push({ recipientDistrictId: String(area.districtId) });
  if (area.districtName) {
    clauses.push({ recipientDistrict: ciRegex(String(area.districtName)) });
  }

  const serviceDistricts: string[] = Array.isArray(rider?.serviceDistricts)
    ? rider.serviceDistricts.map(String).filter(Boolean)
    : [];
  if (serviceDistricts.length) {
    // Terms may be district ids or plain names — route each to the parcel
    // field it can actually match instead of pushing names into an id field.
    const idTerms = serviceDistricts.filter((t) => /^[a-f0-9-]{20,}$/i.test(t));
    const nameTerms = serviceDistricts.filter((t) => !/^[a-f0-9-]{20,}$/i.test(t));
    if (nameTerms.length) clauses.push({ recipientDistrict: { $in: nameTerms } });
    if (idTerms.length) clauses.push({ recipientDistrictId: { $in: idTerms } });
  }

  if (rider?.district) {
    clauses.push({ recipientDistrict: ciRegex(String(rider.district)) });
  }

  return clauses.length > 0 ? clauses : null;
}

/**
 * Mongo `$or` clauses that identify riders whose service area covers the
 * task location. Built from the rider's zipcode list (deliveryArea.postalCodes),
 * service district list (serviceDistricts) and flat location fields.
 */
function buildGeoClauses(geo: Pick<PickBestRiderOptions, 'city' | 'district' | 'districtId' | 'postalCode' | 'division'>) {
  const clauses: Record<string, any>[] = [];
  const city = geo.city?.trim();
  const district = geo.district?.trim();
  const division = geo.division?.trim();

  // Zipcode match — the strongest locality signal.
  if (geo.postalCode) {
    clauses.push({ 'deliveryArea.postalCodes': String(geo.postalCode).trim() });
    clauses.push({ 'deliveryArea.postalCode': String(geo.postalCode).trim() });
  }

  // Service district list — ids or names.
  const districtTerms = [district, city, geo.districtId].filter(Boolean).map(String);
  for (const term of districtTerms) {
    clauses.push({ serviceDistricts: term });
  }

  // Verified delivery-area snapshot.
  if (geo.districtId) {
    clauses.push({ 'deliveryArea.districtId': String(geo.districtId) });
  }
  for (const term of [district, city].filter(Boolean)) {
    clauses.push({ 'deliveryArea.districtName': ciRegex(term as string) });
  }

  // Flat rider profile fields (rider.district is the rider's city).
  for (const term of [district, city].filter(Boolean)) {
    clauses.push({ district: ciRegex(term as string) });
  }

  // Weak signal: same division.
  if (division) {
    clauses.push({ division: ciRegex(division) });
    clauses.push({ 'deliveryArea.divisionName': ciRegex(division) });
  }

  return clauses;
}

/**
 * In-code geo score for ranking candidates (mirrors buildGeoClauses weights).
 */
export function scoreRiderGeoMatch(
  rider: any,
  geo: Pick<PickBestRiderOptions, 'city' | 'district' | 'districtId' | 'postalCode' | 'division'>,
): number {
  let score = 0;
  const area = rider?.deliveryArea || {};
  const postalCode = geo.postalCode ? String(geo.postalCode).trim() : null;

  if (postalCode) {
    const codes = Array.isArray(area.postalCodes) ? area.postalCodes.map(String) : [];
    if (codes.includes(postalCode) || ciEqual(area.postalCode, postalCode)) {
      score += GEO_WEIGHTS.POSTAL_CODE;
    }
  }

  const serviceDistricts: string[] = Array.isArray(rider?.serviceDistricts)
    ? rider.serviceDistricts.map(String)
    : [];
  const districtTerms = [geo.district, geo.city, geo.districtId].filter(Boolean).map(String);
  if (districtTerms.some((t) => serviceDistricts.includes(t))) {
    score += GEO_WEIGHTS.SERVICE_DISTRICT;
  } else if (geo.districtId && ciEqual(area.districtId, geo.districtId)) {
    score += GEO_WEIGHTS.SERVICE_DISTRICT;
  }

  if (
    districtTerms.some((t) => ciEqual(rider?.district, t) || ciEqual(area.districtName, t))
  ) {
    score += GEO_WEIGHTS.FLAT_DISTRICT;
  }

  if (geo.division && (ciEqual(rider?.division, geo.division) || ciEqual(area.divisionName, geo.division))) {
    score += GEO_WEIGHTS.DIVISION;
  }

  return score;
}

/** Find candidate riders: hub-scoped, geo-filtered first, excluding rejected riders. */
async function findCandidates(
  baseFilter: Record<string, any>,
  options: PickBestRiderOptions,
): Promise<{ riders: any[]; geoMatched: boolean }> {
  const filter: Record<string, any> = { ...baseFilter };
  if (options.hubId) filter.hubId = String(options.hubId);

  // A zone id is translated into the district filter it covers.
  let district = options.district ? String(options.district) : undefined;
  const districtId = options.districtId ? String(options.districtId) : undefined;
  if (!district && !districtId && options.zoneId) {
    const zone = await DeliveryZone.findById(options.zoneId).select('districts').lean();
    const districts = (zone as any)?.districts;
    if (Array.isArray(districts) && districts.length > 0) district = String(districts[0]);
  }

  const select = '_id userId hubId status rating maxDailyDeliveries maxConcurrentDeliveries serviceDistricts district division deliveryArea';

  const geoClauses = buildGeoClauses({
    city: options.city,
    district,
    districtId,
    postalCode: options.postalCode,
    division: options.division,
  });

  // Tier 1: riders whose service area covers the task location.
  if (geoClauses.length > 0) {
    const matched = await Rider.find({ ...filter, $or: geoClauses })
      .select(select).limit(MAX_CANDIDATES).lean();
    if (matched.length > 0) return { riders: matched, geoMatched: true };
  }

  // Tier 2 (fallback): any available rider — only when Admin has not enabled
  // strict zone matching. With strict matching the task stays unassigned for
  // manual/ops handling instead of going to a wrong-city rider.
  const strict = (await getAutomationValue('automation.strictRiderZoneMatch')) === true;
  if (strict) return { riders: [], geoMatched: false };

  return { riders: await Rider.find(filter).select(select).limit(MAX_CANDIDATES).lean(), geoMatched: false };
}

/**
 * Pick the best available rider for a task.
 *
 * Ranking: geographic match score (zipcode > district > division), then
 * least active workload, then higher rating.
 * Returns the Rider document or null when nobody is available.
 */
export async function pickBestRider(options: PickBestRiderOptions = {}): Promise<any | null> {
  const exclude = (options.excludeRiderIds ?? []).map(String).filter(Boolean);
  const baseFilter: Record<string, any> = {
    isActive: true,
    deletedAt: null,
    status: { $in: AVAILABLE_RIDER_STATUSES },
  };
  if (exclude.length > 0) baseFilter._id = { $nin: exclude };

  const { riders: candidates } = await findCandidates(baseFilter, options);
  const limits = await globalWorkloadLimits(options.taskType ?? 'DELIVERY');

  const ranked: { rider: any; activeToday: number; geoScore: number }[] = [];
  for (const rider of candidates) {
    const workload = await countRiderWorkload(String((rider as any)._id));
    const maxConcurrent = rider.maxConcurrentDeliveries != null
      ? Number(rider.maxConcurrentDeliveries)
      : limits.maxConcurrent;
    if (workload.concurrentDeliveries >= maxConcurrent) continue;
    const activeToday = workload.todayDeliveries + workload.todayPickups;
    const maxDaily = rider.maxDailyDeliveries != null ? Number(rider.maxDailyDeliveries) : limits.maxDaily;
    if (maxDaily != null && activeToday >= maxDaily) continue;
    (rider as any).__activeToday = activeToday;
    ranked.push({ rider, activeToday, geoScore: scoreRiderGeoMatch(rider, options) });
  }

  if (ranked.length === 0) return null;

  ranked.sort((a, b) =>
    b.geoScore - a.geoScore ||
    a.activeToday - b.activeToday ||
    (Number(b.rider.rating ?? 0) - Number(a.rider.rating ?? 0)),
  );
  return ranked[0].rider;
}
