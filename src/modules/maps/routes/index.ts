import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { MapsController } from '../controllers/maps.controller.js';

const controller = new MapsController();
const adminOnly = authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN);

export async function mapsRoutes(app: FastifyInstance): Promise<void> {
  // Public routes (no auth)
  app.get('/geocode', controller.geocode.bind(controller));
  app.get('/reverse', controller.reverseGeocode.bind(controller));
  app.get('/resolve', controller.resolveAddress.bind(controller));
  app.get('/config', controller.getMapConfig.bind(controller));
  app.get('/service-points/nearby', controller.nearbyServicePoints.bind(controller));

  // Authenticated routes
  app.addHook('preHandler', authenticate);

  app.post('/route', controller.getRoute.bind(controller));
  app.post('/eta', controller.getEta.bind(controller));
  app.post('/optimize', controller.optimizeRoute.bind(controller));

  // Admin-only: rider location update
  app.post('/rider/:riderId/location', { preHandler: [adminOnly] }, async (req, reply) => {
    // Handled via WebSocket/Socket.IO instead
    reply.code(200).send({ message: 'Use WebSocket for real-time location updates' });
  });
}
