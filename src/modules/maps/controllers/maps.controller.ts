import { FastifyRequest, FastifyReply } from 'fastify';
import { ZodType } from 'zod';
import { MapsService } from '../services/maps.service.js';
import { AppError, ValidationError } from '@core/errors/index.js';
import { AuthUser } from '@core/types/index.js';
import { sendSuccess } from '@core/utils/response.js';
import { ParcelService } from '@modules/parcel/services/parcel.service.js';
import {
  etaSchema,
  geocodeSchema,
  nearbyServicePointsSchema,
  optimizeRouteSchema,
  parcelRouteParamsSchema,
  resolveAddressSchema,
  reverseGeocodeSchema,
  routeQuerySchema,
  routeSchema,
  searchQuerySchema,
} from '../validators/maps.validator.js';

const mapsService = new MapsService();
const parcelService = new ParcelService();

function parseInput<T>(schema: ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value ?? {});
  if (!parsed.success) {
    const errors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join('.') || 'request';
      if (!errors[key]) errors[key] = [];
      errors[key].push(issue.message);
    }
    throw new ValidationError(errors);
  }
  return parsed.data;
}

function toBool(value: unknown): boolean | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

function parseLatLng(value: string, field: string): { latitude: number; longitude: number } {
  const [latRaw, lngRaw] = value.split(',').map((part) => Number(part.trim()));
  if (
    !Number.isFinite(latRaw) ||
    !Number.isFinite(lngRaw) ||
    latRaw < -90 ||
    latRaw > 90 ||
    lngRaw < -180 ||
    lngRaw > 180
  ) {
    throw new AppError(`${field} must be "latitude,longitude"`, 400, 'INVALID_COORDINATES');
  }
  return { latitude: latRaw, longitude: lngRaw };
}

export class MapsController {
  /** Bangladesh address autocomplete/search via self-hosted Nominatim. */
  async search(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = parseInput(searchQuerySchema, req.query);
    const results = await mapsService.searchPlaces(data.q ?? data.query ?? '', data.limit, {
      lat: data.lat,
      lng: data.lng,
      viewbox: data.viewbox,
      bounded: toBool(data.bounded),
    });
    sendSuccess(reply, results);
  }

  /** Legacy geocode endpoint (accepts `q` or `query`). */
  async geocode(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const raw = (req.query ?? {}) as any;
    const normalized = { ...raw, query: raw.query ?? raw.q };
    const data = parseInput(geocodeSchema, normalized);
    const results = await mapsService.geocode(data.query, data.limit);
    sendSuccess(reply, results);
  }

  /** Reverse geocode coordinates using self-hosted Nominatim. */
  async reverseGeocode(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = parseInput(reverseGeocodeSchema, req.query);
    const result = await mapsService.reverseGeocode(data.lat, data.lng);
    sendSuccess(reply, result);
  }

  /** Resolve address + administrative hierarchy from coordinates. */
  async resolveAddress(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = parseInput(resolveAddressSchema, req.query);
    const result = await mapsService.resolveAddressFromCoordinates(data.lat, data.lng);
    sendSuccess(reply, result);
  }

  /** Public map style/tiles + central tracking policy (no credentials). */
  async getMapConfig(_req: FastifyRequest, reply: FastifyReply): Promise<void> {
    sendSuccess(reply, mapsService.getPublicMapConfig());
  }

  /** Road route between waypoints (OSRM proxy). */
  async getRoute(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = parseInput(routeSchema, req.body);
    const result = await mapsService.getRoute(data.waypoints, data.overview, {
      alternatives: data.alternatives,
      steps: data.steps,
      annotations: data.annotations,
    });
    sendSuccess(reply, result);
  }

  /** Road route via GET query (`origin`, `destination` and optional flags). */
  async getRouteQuery(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = parseInput(routeQuerySchema, req.query);
    const waypoints = data.waypoints
      ? data.waypoints
          .split(';')
          .map((pair, index) => parseLatLng(pair, `waypoints[${index}]`))
      : [parseLatLng(String(data.origin), 'origin'), parseLatLng(String(data.destination), 'destination')];
    const result = await mapsService.getRoute(waypoints, data.overview, {
      alternatives: toBool(data.alternatives) ?? false,
      steps: toBool(data.steps) ?? false,
    });
    sendSuccess(reply, result);
  }

  /** Get ETA between two points (road distance/time from OSRM). */
  async getEta(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = parseInput(etaSchema, req.body);
    const result = await mapsService.getEta(data.origin, data.destination);
    sendSuccess(reply, result);
  }

  /** Optimize delivery stop order using OSRM table. */
  async optimizeRoute(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = parseInput(optimizeRouteSchema, req.body);
    const result = await mapsService.optimizeRoute(
      { latitude: data.riderLatitude, longitude: data.riderLongitude },
      data.stops,
    );
    sendSuccess(reply, result);
  }

  /** Pickup→delivery and rider→pickup/delivery road routes for a parcel. */
  async getParcelRoute(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const params = parseInput(parcelRouteParamsSchema, req.params);
    const actor = req.user as AuthUser;
    const parcel = await parcelService.getById(params.parcelId, actor);
    const result = await mapsService.getParcelRouteInfo(parcel);
    sendSuccess(reply, result);
  }

  /** Find nearby service points for display on the map. */
  async nearbyServicePoints(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = parseInput(nearbyServicePointsSchema, req.query);
    const points = await mapsService.findNearbyServicePoints(data.lat, data.lng, data.radiusKm);
    sendSuccess(reply, points);
  }

  /** Legacy rider location REST endpoint — disabled with 410 Gone. */
  async legacyRiderLocation(_req: FastifyRequest, _reply: FastifyReply): Promise<void> {
    throw new AppError(
      'This endpoint is retired. Use /api/v1/rider/tracking/location or the rider:tracking:location socket event.',
      410,
      'ENDPOINT_RETIRED',
    );
  }
}
