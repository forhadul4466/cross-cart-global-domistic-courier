import { GeocodingService, GeocodeResult, ReverseGeocodeResult } from './geocoding.service.js';
import { RoutingService, RouteResult, RouteWaypoint, EtaResult } from './routing.service.js';
import { config } from '@config/index.js';
import { Division, District, Zone, ServicePoint } from '@dbmodels/models/index.js';

export class MapsService {
  private geocoding: GeocodingService;
  private routing: RoutingService;

  constructor() {
    this.geocoding = new GeocodingService();
    this.routing = new RoutingService();
  }

  /**
   * Geocode an address.
   */
  async geocode(query: string, limit?: number): Promise<GeocodeResult[]> {
    return this.geocoding.geocode(query, limit);
  }

  /**
   * Reverse geocode coordinates to address.
   */
  async reverseGeocode(lat: number, lng: number): Promise<ReverseGeocodeResult> {
    return this.geocoding.reverseGeocode(lat, lng);
  }

  /**
   * Resolve Bangladesh address hierarchy from coordinates.
   */
  async resolveAddressFromCoordinates(lat: number, lng: number): Promise<{
    lat: number;
    lng: number;
    address: string;
    division?: string;
    district?: string;
    upazila?: string;
    postalCode?: string;
    zone?: string;
  }> {
    const geo = await this.geocoding.reverseGeocode(lat, lng);

    // Look up postal code from division/district
    let divisionName: string | undefined;
    let postalCode: string | undefined;
    let zone: string | undefined;

    if (geo.district) {
      const district = await District.findOne({ name: geo.district }).lean();
      if (district) {
        const div = await Division.findById((district as any).divisionId).lean();
        if (div) {
          divisionName = (div as any).name;
        }
      }
    }

    if (geo.division) {
      const divData = await Division.findOne({ name: geo.division }).lean();
      if (divData) {
        const zones = await Zone.find({ divisionIds: (divData as any)._id, isActive: true }).lean();
        const z = zones[0] as any;
        zone = z?.type;
        postalCode = z?.postalCodes?.[0];
        if (!divisionName) divisionName = (divData as any).name;
      }
    }

    return {
      lat,
      lng,
      address: geo.address,
      division: divisionName || geo.division,
      district: geo.district,
      upazila: geo.upazila,
      postalCode,
      zone,
    };
  }

  /**
   * Get route between waypoints.
   */
  async getRoute(
    waypoints: RouteWaypoint[],
    overview?: 'full' | 'simplified' | 'false'
  ): Promise<RouteResult> {
    return this.routing.getRoute(waypoints, overview);
  }

  /**
   * Get ETA between two points.
   */
  async getEta(origin: RouteWaypoint, destination: RouteWaypoint): Promise<EtaResult> {
    return this.routing.getEta(origin, destination);
  }

  /**
   * Optimize delivery route.
   */
  async optimizeRoute(
    riderLocation: RouteWaypoint,
    stops: Array<{ id: string; latitude: number; longitude: number }>
  ) {
    return this.routing.optimizeRoute(riderLocation, stops);
  }

  /**
   * Find service points near coordinates.
   */
  async findNearbyServicePoints(
    lat: number,
    lng: number,
    radiusKm: number = 10
  ) {
    const maxRadiusM = radiusKm * 1000;
    const points = await ServicePoint.find({ isActive: true }).lean();

    const nearby = (points as any[])
      .filter((sp) => Number.isFinite(sp.latitude) && Number.isFinite(sp.longitude))
      .map((sp) => {
        const dist = this.routing.haversineDistance(lat, lng, Number(sp.latitude), Number(sp.longitude));
        return { ...sp, distanceKm: Math.round((dist / 1000) * 100) / 100 };
      })
      .filter((sp) => sp.distanceKm <= radiusKm)
      .sort((a, b) => a.distanceKm - b.distanceKm);

    return nearby;
  }

  /**
   * Get tile URL for Leaflet map.
   */
  getTileUrl(): string {
    return config.maps.tileUrl;
  }

  /**
   * Get OSRM URL.
   */
  getOsrmUrl(): string {
    return config.maps.osrmUrl;
  }

  /**
   * Get Nominatim URL.
   */
  getNominatimUrl(): string {
    return config.maps.nominatimUrl;
  }
}
