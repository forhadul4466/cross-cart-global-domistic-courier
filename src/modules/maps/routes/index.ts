import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { MapsController } from '../controllers/maps.controller.js';

const controller = new MapsController();
const adminOnly = authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN);

export async function mapsRoutes(app: FastifyInstance): Promise<void> {
  // Public routes (no auth): address search/geocode/reverse/resolve, public
  // style config and nearby service points. Upstream keys stay on the server.
  app.get('/search', {
    config: { rateLimit: { max: 120, timeWindow: 60_000 } },
  }, controller.search.bind(controller));
  app.get('/geocode', {
    config: { rateLimit: { max: 120, timeWindow: 60_000 } },
  }, controller.geocode.bind(controller));
  app.get('/reverse', {
    config: { rateLimit: { max: 120, timeWindow: 60_000 } },
  }, controller.reverseGeocode.bind(controller));
  app.get('/resolve', {
    config: { rateLimit: { max: 120, timeWindow: 60_000 } },
  }, controller.resolveAddress.bind(controller));
  app.get('/config', controller.getMapConfig.bind(controller));
  app.get('/service-points/nearby', controller.nearbyServicePoints.bind(controller));

  // Authenticated routes in an encapsulated child context so the auth hook
  // never applies to the public routes above.
  await app.register(async (authed) => {
    authed.addHook('preHandler', authenticate);

    authed.get('/route', {
      config: { rateLimit: { max: 120, timeWindow: 60_000 } },
    }, controller.getRouteQuery.bind(controller));
    authed.post('/route', {
      config: { rateLimit: { max: 120, timeWindow: 60_000 } },
    }, controller.getRoute.bind(controller));
    authed.post('/eta', {
      config: { rateLimit: { max: 120, timeWindow: 60_000 } },
    }, controller.getEta.bind(controller));
    authed.post('/optimize', {
      config: { rateLimit: { max: 60, timeWindow: 60_000 } },
    }, controller.optimizeRoute.bind(controller));
    authed.get('/shipment/:parcelId/route', {
      config: { rateLimit: { max: 60, timeWindow: 60_000 } },
    }, controller.getParcelRoute.bind(controller));

    // Legacy REST location write endpoint: retired in favour of authenticated
    // rider tracking endpoints and room-scoped socket events.
    authed.post('/rider/:riderId/location', { preHandler: [adminOnly] }, controller.legacyRiderLocation.bind(controller));
  });
}
