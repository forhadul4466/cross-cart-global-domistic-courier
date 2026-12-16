import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { riderTrackingController } from '../controllers/rider-tracking.controller.js';
import { TRACKING_STAFF_ROLES } from '../services/tracking-access.js';

/**
 * Rider self-service live tracking endpoints.
 * Mounted at /api/v1/rider/tracking.
 */
export async function riderTrackingRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  const riderOnly = authorize(UserRole.RIDER);
  const riderOrStaff = authorize(UserRole.RIDER, ...TRACKING_STAFF_ROLES);

  app.post('/start', {
    schema: { tags: ['Rider Tracking'], summary: 'Start a tracking shift' },
    preHandler: [riderOnly],
    config: { rateLimit: { max: 30, timeWindow: 60_000 } },
  }, riderTrackingController.start.bind(riderTrackingController));

  app.post('/stop', {
    schema: { tags: ['Rider Tracking'], summary: 'End the active tracking shift' },
    preHandler: [riderOnly],
    config: { rateLimit: { max: 30, timeWindow: 60_000 } },
  }, riderTrackingController.stop.bind(riderTrackingController));

  app.post('/break', {
    schema: { tags: ['Rider Tracking'], summary: 'Pause tracking for a break without ending the shift' },
    preHandler: [riderOnly],
    config: { rateLimit: { max: 30, timeWindow: 60_000 } },
  }, riderTrackingController.breakShift.bind(riderTrackingController));

  app.post('/resume', {
    schema: { tags: ['Rider Tracking'], summary: 'Resume tracking after a break' },
    preHandler: [riderOnly],
    config: { rateLimit: { max: 30, timeWindow: 60_000 } },
  }, riderTrackingController.resumeShift.bind(riderTrackingController));

  app.post('/location', {
    schema: { tags: ['Rider Tracking'], summary: 'Record a rider GPS sample for the active shift' },
    preHandler: [riderOnly],
    config: { rateLimit: { max: 240, timeWindow: 60_000 } },
  }, riderTrackingController.location.bind(riderTrackingController));

  app.get('/latest', {
    schema: { tags: ['Rider Tracking'], summary: 'Latest rider location and active tracking session' },
    preHandler: [riderOrStaff],
    config: { rateLimit: { max: 120, timeWindow: 60_000 } },
  }, riderTrackingController.latest.bind(riderTrackingController));

  app.get('/history', {
    schema: { tags: ['Rider Tracking'], summary: 'Paginated rider location history' },
    preHandler: [riderOrStaff],
    config: { rateLimit: { max: 60, timeWindow: 60_000 } },
  }, riderTrackingController.history.bind(riderTrackingController));

  app.get('/sessions', {
    schema: { tags: ['Rider Tracking'], summary: 'Rider tracking shift history' },
    preHandler: [riderOrStaff],
    config: { rateLimit: { max: 60, timeWindow: 60_000 } },
  }, riderTrackingController.sessions.bind(riderTrackingController));
}
