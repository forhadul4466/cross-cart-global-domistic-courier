import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { riderTrackingController } from '../controllers/rider-tracking.controller.js';
import { TRACKING_STAFF_ROLES } from '../services/tracking-access.js';

/**
 * Admin / operations dispatcher tracking endpoints.
 * Mounted at /api/v1/admin/tracking.
 */
export async function adminTrackingRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);
  const staffOnly = authorize(...TRACKING_STAFF_ROLES);

  app.get('/active-riders', {
    schema: { tags: ['Admin Tracking'], summary: 'Live map of active riders with filters and stale status' },
    preHandler: [staffOnly],
    config: { rateLimit: { max: 120, timeWindow: 60_000 } },
  }, riderTrackingController.activeRiders.bind(riderTrackingController));

  app.get('/riders/:riderId/history', {
    schema: { tags: ['Admin Tracking'], summary: 'Location history for a rider' },
    preHandler: [staffOnly],
    config: { rateLimit: { max: 120, timeWindow: 60_000 } },
  }, riderTrackingController.adminHistory.bind(riderTrackingController));

  app.get('/riders/:riderId/sessions', {
    schema: { tags: ['Admin Tracking'], summary: 'Tracking shift history for a rider' },
    preHandler: [staffOnly],
    config: { rateLimit: { max: 120, timeWindow: 60_000 } },
  }, riderTrackingController.adminSessions.bind(riderTrackingController));

  app.get('/sessions', {
    schema: { tags: ['Admin Tracking'], summary: 'Tracking shift history across riders' },
    preHandler: [staffOnly],
    config: { rateLimit: { max: 120, timeWindow: 60_000 } },
  }, riderTrackingController.adminSessions.bind(riderTrackingController));

  app.get('/sessions/:id/route', {
    schema: { tags: ['Admin Tracking'], summary: 'Location history route for one tracking session' },
    preHandler: [staffOnly],
    config: { rateLimit: { max: 60, timeWindow: 60_000 } },
  }, riderTrackingController.sessionRoute.bind(riderTrackingController));
}
