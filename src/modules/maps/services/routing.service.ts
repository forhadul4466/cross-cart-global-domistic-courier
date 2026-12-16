import { config } from '@config/index.js';
import { AppError } from '@core/errors/index.js';
import { fetchMapJson, joinMapServiceUrl } from './map-http.js';

// ============================================
// ROUTING SERVICE (self-hosted OSRM)
// ============================================

export interface RouteStep {
  distance: number;
  duration: number;
  instruction: string;
  name: string;
  ref?: string;
  mode?: string;
  maneuver?: {
    type?: string;
    modifier?: string;
    bearing_before?: number;
    bearing_after?: number;
    location?: [number, number];
  };
}

export interface RouteLeg {
  distance: number;
  duration: number;
  summary?: string;
  steps: RouteStep[];
}

export interface RouteGeometry {
  type: 'LineString';
  coordinates: Array<[number, number]>;
}

export interface RouteAlternative {
  distance: number;
  duration: number;
  geometry: RouteGeometry | any;
  weight?: number;
  weightName?: string;
  legs: RouteLeg[];
}

export interface RouteResult extends RouteAlternative {
  /** Alias kept for older callers that expect a `code` field. */
  code: string;
  alternatives: RouteAlternative[];
}

export interface RouteWaypoint {
  latitude: number;
  longitude: number;
}

export interface RouteOptions {
  alternatives?: boolean;
  steps?: boolean;
  annotations?: boolean;
}

export interface EtaResult {
  distance: number;
  duration: number;
  distanceText: string;
  durationText: string;
  arrivalTime: string;
}

function formatInstruction(step: any): string {
  const type = String(step?.maneuver?.type || 'continue').replace(/-/g, ' ');
  const modifier = step?.maneuver?.modifier ? ` ${String(step.maneuver.modifier).replace(/-/g, ' ')}` : '';
  const name = step?.name ? ` onto ${step.name}` : '';
  const ref = step?.ref && step?.name !== step?.ref ? ` (${step.ref})` : '';
  return `${type.charAt(0).toUpperCase()}${type.slice(1)}${modifier}${name}${ref}`.trim();
}

function normalizeLegs(legs: any): RouteLeg[] {
  if (!Array.isArray(legs)) return [];
  return legs.map((leg: any) => ({
    distance: Number(leg?.distance ?? 0),
    duration: Number(leg?.duration ?? 0),
    summary: leg?.summary,
    steps: Array.isArray(leg?.steps)
      ? leg.steps.map((step: any) => ({
          distance: Number(step?.distance ?? 0),
          duration: Number(step?.duration ?? 0),
          instruction: formatInstruction(step),
          name: String(step?.name || ''),
          ref: step?.ref,
          mode: step?.mode,
          maneuver: step?.maneuver,
        }))
      : [],
  }));
}

function mapRoute(route: any, fallbackCode: string): RouteAlternative {
  return {
    distance: Number(route?.distance ?? 0),
    duration: Number(route?.duration ?? 0),
    geometry: route?.geometry ?? { type: 'LineString', coordinates: [] },
    weight: Number.isFinite(Number(route?.weight)) ? Number(route.weight) : undefined,
    weightName: route?.weight_name,
    legs: normalizeLegs(route?.legs),
    code: fallbackCode,
  } as any;
}

export class RoutingService {
  private baseUrl: string;
  private timeoutMs: number;

  constructor() {
    this.baseUrl = config.maps.osrmUrl;
    this.timeoutMs = config.maps.requestTimeoutMs;
  }

  private async tableOrRoute(path: string, service: string): Promise<any> {
    return fetchMapJson(`${joinMapServiceUrl(this.baseUrl, path)}`, {
      service,
      timeoutMs: this.timeoutMs,
    });
  }

  /**
   * Calculate road routing between two or more waypoints using self-hosted
   * OSRM. Never falls back to straight-line distance for delivery routes.
   */
  async getRoute(
    waypoints: RouteWaypoint[],
    overview: 'full' | 'simplified' | 'false' = 'simplified',
    options: RouteOptions = {},
  ): Promise<RouteResult> {
    if (!Array.isArray(waypoints) || waypoints.length < 2) {
      throw new AppError('At least 2 waypoints required for routing', 400, 'ROUTE_WAYPOINTS_REQUIRED');
    }
    for (const waypoint of waypoints) {
      const lat = Number(waypoint?.latitude);
      const lng = Number(waypoint?.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        throw new AppError('Invalid route coordinates', 400, 'INVALID_COORDINATES');
      }
    }

    const coords = waypoints
      .map((w) => `${Number(w.longitude)},${Number(w.latitude)}`)
      .join(';');
    const params = new URLSearchParams({
      overview,
      geometries: 'geojson',
      steps: options.steps === false ? 'false' : 'true',
      alternatives: options.alternatives ? 'true' : 'false',
      ...(options.annotations ? { annotations: 'true' } : {}),
    });
    const path = `/route/v1/driving/${coords}?${params.toString()}`;
    const data = await this.tableOrRoute(path, 'OSRM routing');

    if (data?.code !== 'Ok' || !Array.isArray(data?.routes) || data.routes.length === 0) {
      const detail = data?.message || data?.code || 'No route found';
      throw new AppError(`No road route found: ${detail}`, 422, 'ROUTE_NOT_FOUND');
    }

    const routes = data.routes.map((route: any) => mapRoute(route, String(data.code)));
    const primary = routes[0] as RouteAlternative & {
      code: string;
      alternatives: RouteAlternative[];
    };
    primary.code = String(data.code);
    primary.alternatives = routes.slice(1);
    return primary as RouteResult;
  }

  /** Get ETA for a single route segment (road distance/time only). */
  async getEta(
    origin: RouteWaypoint,
    destination: RouteWaypoint,
  ): Promise<EtaResult> {
    const result = await this.getRoute([origin, destination], 'false', { steps: false });

    const distanceKm = result.distance / 1000;
    const durationMin = Math.max(1, Math.round(result.duration / 60));

    return {
      distance: result.distance,
      duration: result.duration,
      distanceText: `${distanceKm.toFixed(1)} km`,
      durationText: `${durationMin} min`,
      arrivalTime: new Date(Date.now() + result.duration * 1000).toISOString(),
    };
  }

  /** Optimize delivery stop order using OSRM's distance/duration table. */
  async optimizeRoute(
    riderLocation: RouteWaypoint,
    stops: Array<{ id: string; latitude: number; longitude: number }>,
  ): Promise<{
    waypoints: RouteWaypoint[];
    route: RouteResult;
    stopOrder: string[];
    totalDistance: number;
    totalDuration: number;
  }> {
    if (!Array.isArray(stops) || stops.length === 0) {
      throw new AppError('At least one stop is required', 400, 'ROUTE_STOPS_REQUIRED');
    }
    const waypoints = [
      riderLocation,
      ...stops.map((s) => ({ latitude: Number(s.latitude), longitude: Number(s.longitude) })),
    ];
    const coords = waypoints.map((w) => `${w.longitude},${w.latitude}`).join(';');
    const path = `/table/v1/driving/${coords}?annotations=distance,duration`;
    const data = await this.tableOrRoute(path, 'OSRM table');

    if (data?.code !== 'Ok' || !Array.isArray(data?.distances) || !Array.isArray(data?.durations)) {
      throw new AppError('Route optimization failed', 502, 'ROUTE_OPTIMIZATION_FAILED');
    }

    const n = waypoints.length;
    const distances: number[][] = data.distances;
    const visited = new Set<number>();
    const order: number[] = [0];
    visited.add(0);

    while (visited.size < n) {
      const current = order[order.length - 1];
      let nearest = -1;
      let minDist = Infinity;
      for (let i = 0; i < n; i++) {
        if (!visited.has(i) && Number.isFinite(distances[current][i]) && distances[current][i] < minDist) {
          minDist = distances[current][i];
          nearest = i;
        }
      }
      if (nearest < 0) break;
      visited.add(nearest);
      order.push(nearest);
    }

    const optimizedWaypoints = order.map((i) => waypoints[i]);
    const route = await this.getRoute(optimizedWaypoints, 'simplified', { steps: true });

    return {
      waypoints: optimizedWaypoints,
      route,
      stopOrder: order.slice(1).map((i) => stops[i - 1]?.id || `stop_${i}`),
      totalDistance: route.distance,
      totalDuration: route.duration,
    };
  }

  /**
   * Retained only for nearby service-point radius filtering (display helper).
   * Delivery/route distance always comes from OSRM road routing above.
   */
  haversineDistance(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const R = 6371000;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
}
