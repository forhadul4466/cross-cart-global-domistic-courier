import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { AddressController } from '../controllers/address.controller.js';
import { ok } from '@core/utils/swagger.js';

const controller = new AddressController();
const adminOnly = authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN);
const bookingRoles = authorize(
  UserRole.CUSTOMER,
  UserRole.MERCHANT,
  UserRole.MERCHANT_STAFF,
  UserRole.RIDER,
  UserRole.HUB_MANAGER,
  UserRole.HUB_OPERATOR,
  UserRole.SUPPORT_MANAGER,
  UserRole.SUPPORT_AGENT,
  UserRole.FINANCE_MANAGER,
  UserRole.FINANCE_AGENT,
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
);

export async function publicAddressRoutes(app: FastifyInstance): Promise<void> {
  app.get('/hierarchy', controller.getHierarchy.bind(controller));
  app.get('/search', {
    config: { rateLimit: { max: 120, timeWindow: 60_000 } },
  }, controller.searchAddress.bind(controller));
  app.get('/suggest', {
    config: { rateLimit: { max: 120, timeWindow: 60_000 } },
  }, controller.suggestAddress.bind(controller));
  app.get('/divisions', controller.listDivisions.bind(controller));
  app.get('/divisions/:id', controller.getDivision.bind(controller));
  app.get('/districts', controller.listDistricts.bind(controller));
  app.get('/upazilas', controller.listUpazilas.bind(controller));
  app.get('/thanas', controller.listThanas.bind(controller));
  app.get('/areas', controller.listAreas.bind(controller));
  app.get('/areas/:id', controller.getArea.bind(controller));
  app.get('/postal-codes', controller.listPostalCodes.bind(controller));
  app.get('/postal-codes/:code', controller.lookupPostal.bind(controller));
  app.get('/zones', controller.listZones.bind(controller));
  app.get('/service-points', controller.listServicePoints.bind(controller));
  app.get('/service-points/nearby', controller.nearbyServicePoints.bind(controller));
  app.get('/holidays', controller.listHolidays.bind(controller));
  app.post('/resolve-zone', controller.resolveZone.bind(controller));
}

export async function addressRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  // Admin Location Management needs the full hierarchy (all rows), not one
  // paginated page. Keep this separate from the capped public list endpoints.
  app.get('/admin/all', {
    schema: {
      tags: ['Address'],
      summary: 'Full location hierarchy for admin management',
      description: 'Returns every division, district, upazila, thana, area and postal code in one response.',
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(
      UserRole.SUPER_ADMIN,
      UserRole.ADMIN,
      UserRole.SUPPORT_MANAGER,
      UserRole.SUPPORT_AGENT,
    )],
  }, controller.listAllForAdmin.bind(controller));

  // Address resolution is a read-only booking helper: authenticated staff and
  // merchant roles only, with a dedicated per-route limit.
  app.post('/resolve', {
    preHandler: [bookingRoles],
    config: { rateLimit: { max: 60, timeWindow: 60_000 } },
  }, controller.resolveAddress.bind(controller));

  app.post('/resolve-bulk', {
    preHandler: [bookingRoles],
    config: { rateLimit: { max: 10, timeWindow: 60_000 } },
  }, controller.resolveAddressBulk.bind(controller));

  app.post('/divisions', { preHandler: [adminOnly] }, controller.createDivision.bind(controller));
  app.patch('/divisions/:id', { preHandler: [adminOnly] }, controller.updateDivision.bind(controller));
  app.delete('/divisions/:id', { preHandler: [adminOnly] }, controller.deleteDivision.bind(controller));

  app.post('/districts', { preHandler: [adminOnly] }, controller.createDistrict.bind(controller));
  app.patch('/districts/:id', { preHandler: [adminOnly] }, controller.updateDistrict.bind(controller));
  app.delete('/districts/:id', { preHandler: [adminOnly] }, controller.deleteDistrict.bind(controller));

  app.post('/upazilas', { preHandler: [adminOnly] }, controller.createUpazila.bind(controller));
  app.patch('/upazilas/:id', { preHandler: [adminOnly] }, controller.updateUpazila.bind(controller));
  app.delete('/upazilas/:id', { preHandler: [adminOnly] }, controller.deleteUpazila.bind(controller));

  app.post('/thanas', { preHandler: [adminOnly] }, controller.createThana.bind(controller));
  app.patch('/thanas/:id', { preHandler: [adminOnly] }, controller.updateThana.bind(controller));
  app.delete('/thanas/:id', { preHandler: [adminOnly] }, controller.deleteThana.bind(controller));

  app.post('/areas', { preHandler: [adminOnly] }, controller.createArea.bind(controller));
  app.patch('/areas/:id', { preHandler: [adminOnly] }, controller.updateArea.bind(controller));
  app.delete('/areas/:id', { preHandler: [adminOnly] }, controller.deleteArea.bind(controller));

  app.post('/postal-codes', { preHandler: [adminOnly] }, controller.createPostalCode.bind(controller));
  app.patch('/postal-codes/:id', { preHandler: [adminOnly] }, controller.updatePostalCode.bind(controller));
  app.delete('/postal-codes/:id', { preHandler: [adminOnly] }, controller.deletePostalCode.bind(controller));

  app.post('/zones', { preHandler: [adminOnly] }, controller.createZone.bind(controller));
  app.patch('/zones/:id', { preHandler: [adminOnly] }, controller.updateZone.bind(controller));
  app.delete('/zones/:id', { preHandler: [adminOnly] }, controller.deleteZone.bind(controller));

  app.post('/service-points', { preHandler: [adminOnly] }, controller.createServicePoint.bind(controller));
  app.patch('/service-points/:id', { preHandler: [adminOnly] }, controller.updateServicePoint.bind(controller));
  app.delete('/service-points/:id', { preHandler: [adminOnly] }, controller.deleteServicePoint.bind(controller));

  app.post('/holidays', { preHandler: [adminOnly] }, controller.createHoliday.bind(controller));
  app.patch('/holidays/:id', { preHandler: [adminOnly] }, controller.updateHoliday.bind(controller));
  app.delete('/holidays/:id', { preHandler: [adminOnly] }, controller.deleteHoliday.bind(controller));

  app.get('/working-hours', controller.listWorkingHours.bind(controller));
  app.post('/working-hours', { preHandler: [adminOnly] }, controller.createWorkingHours.bind(controller));
  app.patch('/working-hours/:id', { preHandler: [adminOnly] }, controller.updateWorkingHours.bind(controller));
  app.delete('/working-hours/:id', { preHandler: [adminOnly] }, controller.deleteWorkingHours.bind(controller));
}