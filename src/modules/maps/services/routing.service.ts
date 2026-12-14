import { config } from '@config/index.js';

// ============================================
// ROUTING SERVICE (OSRM)
// ============================================

export interface RouteResult {
  distance: number;      // meters
  duration: number;      // seconds
  geometry: string;      // GeoJSON encoded
  code: string;
  legs: Array<{
    distance: number;
    duration: number;
    steps: Array<{
      distance: number;
      duration: number;
      instruction: string;
      name: string;
    }>;
  }>;
}

export interface RouteWaypoint {
  latitude: number;
  longitude: number;
}

export interface EtaResult {
  distance: number;
  duration: number;
  distanceText: string;
  durationText: string;
  arrivalTime: string;
}

export class RoutingService {
  private baseUrl: string;

  constructor() {
    this.baseUrl = config.maps.osrmUrl;
  }

  /**
   * Calculate route between two or more waypoints using OSRM.
   */
  async getRoute(
    waypoints: RouteWaypoint[],
    overview: 'full' | 'simplified' | 'false' = 'simplified'
  ): Promise<RouteResult> {
    if (waypoints.length < 2) {
      throw new Error('At least 2 waypoints required for routing');
    }

    const coords = waypoints
      .map((w) => `${w.longitude},${w.latitude}`)
      .join(';');

    const url = `${this.baseUrl}/route/v1/driving/${coords}?overview=${overview}&geometries=geojson&steps=true&alternatives=false`;

    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`OSRM routing failed: ${response.status}`);
    }

    const data = (await response.json()) as any;

    if (data.code !== 'Ok' || !data.routes || data.routes.length === 0) {
      throw new Error('No route found');
    }

    const route = data.routes[0];
    return {
      distance: route.distance,
      duration: route.duration,
      geometry: route.geometry,
      code: data.code,
      legs: route.legs || [],
    };
  }

  /**
   * Get ETA for a single route segment.
   */
  async getEta(
    origin: RouteWaypoint,
    destination: RouteWaypoint
  ): Promise<EtaResult> {
    const result = await this.getRoute([origin, destination], 'false');

    const distanceKm = result.distance / 1000;
    const durationMin = Math.round(result.duration / 60);

    return {
      distance: result.distance,
      duration: result.duration,
      distanceText: `${distanceKm.toFixed(1)} km`,
      durationText: `${durationMin} min`,
      arrivalTime: new Date(Date.now() + result.duration * 1000).toISOString(),
    };
  }

  /**
   * Optimize delivery route using TSP solver.
   */
  async optimizeRoute(
    riderLocation: RouteWaypoint,
    stops: Array<{ id: string; latitude: number; longitude: number }>
  ): Promise<{
    waypoints: RouteWaypoint[];
    route: RouteResult;
    stopOrder: string[];
    totalDistance: number;
    totalDuration: number;
  }> {
    // Build waypoints: rider -> all stops -> back
    const waypoints = [riderLocation, ...stops.map((s) => ({ latitude: s.latitude, longitude: s.longitude }))];

    // Get distance matrix
    const coords = waypoints.map((w) => `${w.longitude},${w.latitude}`).join(';');
    const url = `${this.baseUrl}/table/v1/driving/${coords}?annotations=distance,duration`;

    const response = await fetch(url);
    const data = (await response.json()) as any;

    if (data.code !== 'Ok') {
      throw new Error('Route optimization failed');
    }

    // Nearest-neighbour heuristic for TSP
    const n = waypoints.length;
    const distances = data.distances;
    const durations = data.durations;

    const visited = new Set<number>();
    const order: number[] = [0]; // Start from rider
    visited.add(0);

    while (visited.size < n) {
      const current = order[order.length - 1];
      let nearest = -1;
      let minDist = Infinity;

      for (let i = 0; i < n; i++) {
        if (!visited.has(i) && distances[current * n + i] < minDist) {
          minDist = distances[current * n + i];
          nearest = i;
        }
      }

      if (nearest >= 0) {
        visited.add(nearest);
        order.push(nearest);
      }
    }

    // Build optimized waypoints
    const optimizedWaypoints = order.map((i) => waypoints[i]);
    const route = await this.getRoute(optimizedWaypoints, 'simplified');

    return {
      waypoints: optimizedWaypoints,
      route,
      stopOrder: order.slice(1).map((i) => stops[i - 1]?.id || `stop_${i}`),
      totalDistance: route.distance,
      totalDuration: route.duration,
    };
  }

  /**
   * Calculate distance between two points using Haversine formula.
   */
  haversineDistance(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const R = 6371000; // Earth's radius in meters
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
}
