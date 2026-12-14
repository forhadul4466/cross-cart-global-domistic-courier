import { FastifyRequest, FastifyReply } from 'fastify';
import { MapsService } from '../services/maps.service.js';
import { GeocodingService } from '../services/geocoding.service.js';
import { RoutingService } from '../services/routing.service.js';
import { config } from '@config/index.js';
import { sendSuccess } from '@core/utils/response.js';

const mapsService = new MapsService();
const geocodingService = new GeocodingService();
const routingService = new RoutingService();

export class MapsController {
  /**
   * Geocode an address.
   */
  async geocode(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { query, limit } = req.query as any;
    const results = await geocodingService.geocode(query, limit);
    sendSuccess(reply, results);
  }

  /**
   * Reverse geocode coordinates.
   */
  async reverseGeocode(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { lat, lng } = req.query as any;
    const result = await geocodingService.reverseGeocode(Number(lat), Number(lng));
    sendSuccess(reply, result);
  }

  /**
   * Resolve address from coordinates.
   */
  async resolveAddress(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { lat, lng } = req.query as any;
    const result = await mapsService.resolveAddressFromCoordinates(Number(lat), Number(lng));
    sendSuccess(reply, result);
  }

  /**
   * Get route between waypoints.
   */
  async getRoute(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { waypoints, overview } = req.body as any;
    const result = await mapsService.getRoute(waypoints, overview);
    sendSuccess(reply, result);
  }

  /**
   * Get ETA between two points.
   */
  async getEta(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { origin, destination } = req.body as any;
    const result = await mapsService.getEta(origin, destination);
    sendSuccess(reply, result);
  }

  /**
   * Optimize delivery route.
   */
  async optimizeRoute(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { riderLatitude, riderLongitude, stops } = req.body as any;
    const result = await mapsService.optimizeRoute(
      { latitude: riderLatitude, longitude: riderLongitude },
      stops
    );
    sendSuccess(reply, result);
  }

  /**
   * Find nearby service points.
   */
  async nearbyServicePoints(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { lat, lng, radiusKm } = req.query as any;
    const points = await mapsService.findNearbyServicePoints(
      Number(lat),
      Number(lng),
      Number(radiusKm)
    );
    sendSuccess(reply, points);
  }

  /**
   * Get map configuration.
   */
  async getMapConfig(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    sendSuccess(reply, {
      tileUrl: mapsService.getTileUrl(),
      osrmUrl: mapsService.getOsrmUrl(),
      nominatimUrl: mapsService.getNominatimUrl(),
      attribution: config.maps.tileAttribution,
    });
  }
}
