import {
  GeocodingService,
  GeocodeResult,
  ReverseGeocodeResult,
  SearchOptions,
} from './geocoding.service.js';
import {
  RoutingService,
  RouteResult,
  RouteWaypoint,
  EtaResult,
  RouteOptions,
} from './routing.service.js';
import { config } from '@config/index.js';
import { Division, District, Zone } from '@dbmodels/models/index.js';
import { ServicePoint } from '@dbmodels/models/index.js';

function validPoint(lat: unknown, lng: unknown): { latitude: number; longitude: number } | null {
  const latitude = Number(lat);
  const longitude = Number(lng);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (latitude === 0 && longitude === 0) return null;
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
  return { latitude, longitude };
}

export class MapsService {
  private geocoding: GeocodingService;
  private routing: RoutingService;

  constructor() {
    this.geocoding = new GeocodingService();
    this.routing = new RoutingService();
  }

  /** Bangladesh address autocomplete/search via self-hosted Nominatim. */
  async searchPlaces(
    query: string,
    limit?: number,
    options?: SearchOptions,
  ): Promise<GeocodeResult[]> {
    return this.geocoding.searchPlaces(query, limit, options);
  }

  /** Backwards-compatible geocode method. */
  async geocode(query: string, limit?: number, options?: SearchOptions): Promise<GeocodeResult[]> {
    return this.geocoding.geocode(query, limit, options);
  }

  async reverseGeocode(lat: number, lng: number): Promise<ReverseGeocodeResult> {
    return this.geocoding.reverseGeocode(lat, lng);
  }

  /** Resolve a Bangladesh administrative hierarchy from coordinates. */
  async resolveAddressFromCoordinates(lat: number, lng: number): Promise<{
    lat: number;
    lng: number;
    latitude: number;
    longitude: number;
    address: string;
    formattedAddress: string;
    division?: string;
    district?: string;
    upazila?: string;
    postalCode?: string;
    country?: string;
    road?: string;
    zone?: string;
    addressComponents?: Record<string, any>;
  }> {
    const geo = await this.geocoding.reverseGeocode(lat, lng);

    let divisionName: string | undefined;
    let postalCode: string | undefined = geo.postalCode;
    let zone: string | undefined;

    if (geo.district) {
      const district = await District.findOne({ name: geo.district }).lean();
      if (district) {
        const div = await Division.findById((district as any).divisionId).lean();
        if (div) divisionName = (div as any).name;
      }
    }

    if (geo.division) {
      const divData = await Division.findOne({ name: geo.division }).lean();
      if (divData) {
        const zones = await Zone.find({ divisionIds: (divData as any)._id, isActive: true }).lean();
        const z = zones[0] as any;
        zone = z?.type;
        if (!postalCode) postalCode = z?.postalCodes?.[0];
        if (!divisionName) divisionName = (divData as any).name;
      }
    }

    return {
      lat,
      lng,
      latitude: lat,
      longitude: lng,
      address: geo.formattedAddress || geo.address,
      formattedAddress: geo.formattedAddress || geo.address,
      division: divisionName || geo.division,
      district: geo.district,
      upazila: geo.upazila,
      postalCode,
      country: geo.country,
      road: geo.road,
      zone,
      addressComponents: geo.addressComponents,
    };
  }

  async getRoute(
    waypoints: RouteWaypoint[],
    overview?: 'full' | 'simplified' | 'false',
    options?: RouteOptions,
  ): Promise<RouteResult> {
    return this.routing.getRoute(waypoints, overview, options);
  }

  async getEta(origin: RouteWaypoint, destination: RouteWaypoint): Promise<EtaResult> {
    return this.routing.getEta(origin, destination);
  }

  async optimizeRoute(
    riderLocation: RouteWaypoint,
    stops: Array<{ id: string; latitude: number; longitude: number }>,
  ) {
    return this.routing.optimizeRoute(riderLocation, stops);
  }

  /**
   * Road-based route information for a parcel: pickup -> delivery plus
   * rider -> pickup and rider -> delivery legs when live GPS is present.
   * Includes alternatives/steps/geometry from OSRM (no straight-line fallback).
   */
  async getParcelRouteInfo(parcel: any) {
    const pickup = validPoint(
      parcel?.pickupLocation?.latitude ?? parcel?.senderLatitude ?? parcel?.store?.latitude,
      parcel?.pickupLocation?.longitude ?? parcel?.senderLongitude ?? parcel?.store?.longitude,
    );
    const dropoff = validPoint(
      parcel?.dropoffLocation?.latitude ?? parcel?.recipientLatitude,
      parcel?.dropoffLocation?.longitude ?? parcel?.recipientLongitude,
    );
    const rider = validPoint(
      parcel?.riderLocation?.latitude,
      parcel?.riderLocation?.longitude,
    );

    const [primaryRoute, riderToPickup, riderToDelivery] = await Promise.all([
      pickup && dropoff
        ? this.routing.getRoute([pickup, dropoff], 'full', { alternatives: true, steps: true })
        : Promise.resolve(null),
      rider && pickup
        ? this.routing.getRoute([rider, pickup], 'full', { steps: true }).catch(() => null)
        : Promise.resolve(null),
      rider && dropoff
        ? this.routing.getRoute([rider, dropoff], 'full', { steps: true }).catch(() => null)
        : Promise.resolve(null),
    ]);

    return {
      parcelId: parcel?.id ?? parcel?._id ?? null,
      trackingNumber: parcel?.trackingNumber ?? null,
      status: parcel?.status ?? null,
      pickup,
      dropoff,
      rider,
      riderLocationUpdatedAt: parcel?.riderLocation?.updatedAt ?? null,
      route: primaryRoute,
      primaryRoute,
      riderToPickup,
      riderToDelivery,
      routingProvider: 'OSRM',
      attribution: config.maps.tileAttribution,
    };
  }

  /** Find nearby service points for display on the map. */
  async findNearbyServicePoints(lat: number, lng: number, radiusKm: number = 10) {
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

  getTileUrl(): string {
    return config.maps.tileUrl;
  }

  getStyleUrl(): string {
    return config.maps.styleUrl;
  }

  getStyleDarkUrl(): string {
    return config.maps.styleDarkUrl;
  }

  getOsrmUrl(): string {
    return config.maps.osrmUrl;
  }

  getNominatimUrl(): string {
    return config.maps.nominatimUrl;
  }

  getPublicMapConfig() {
    return {
      // Clients can configure these directly via EXPO_PUBLIC_MAP_* env vars;
      // this endpoint is a runtime fallback so one binary can be reconfigured
      // without rebuilding.
      styleUrl: config.maps.styleUrl || null,
      styleDarkUrl: config.maps.styleDarkUrl || null,
      tileUrl: config.maps.tileUrl,
      attribution: config.maps.tileAttribution,
      // Legacy keys retained for older dashboard builds. Mobile clients call
      // the authenticated backend endpoints below rather than these services.
      osrmUrl: config.maps.osrmUrl,
      nominatimUrl: config.maps.nominatimUrl,
      endpoints: {
        search: '/api/v1/maps/search',
        geocode: '/api/v1/maps/geocode',
        reverse: '/api/v1/maps/reverse',
        resolve: '/api/v1/maps/resolve',
        route: '/api/v1/maps/route',
        eta: '/api/v1/maps/eta',
        optimize: '/api/v1/maps/optimize',
        parcelRoute: '/api/v1/maps/shipment/:parcelId/route',
      },
      tracking: {
        updateIntervalMs: config.tracking.updateIntervalMs,
        distanceThresholdM: config.tracking.distanceThresholdM,
        staleAfterSeconds: config.tracking.staleAfterSeconds,
        maxAccuracyMeters: config.tracking.maxAccuracyMeters,
      },
      mapProvider: 'openstreetmap-self-hosted',
      requestTimeoutMs: config.maps.requestTimeoutMs,
    };
  }
}
