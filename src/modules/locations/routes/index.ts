import { FastifyInstance } from 'fastify';
import { locationController } from '../controllers/location.controller.js';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { ok, str } from '@core/utils/swagger.js';

export async function locationRoutes(app: FastifyInstance) {
  // Compatibility surface: `/api/v1/address` is the canonical location module
  // (hierarchy, autocomplete, postal codes, zones and service points).
  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('X-API-Canonical', '/api/v1/address');
    reply.header('Deprecation', 'true');
    return payload;
  });
  // Public
  app.get('/all', { schema: { tags: ['Locations'], summary: 'All locations' } }, locationController.getAll.bind(locationController));
  app.get('/search', { schema: { tags: ['Locations'], summary: 'Smart address search' } }, locationController.searchAddress.bind(locationController));
  app.get('/divisions', { schema: { tags: ['Locations'], summary: 'Divisions' } }, locationController.getDivisions.bind(locationController));
  app.get('/districts', { schema: { tags: ['Locations'], summary: 'Districts' } }, locationController.getDistricts.bind(locationController));
  app.get('/upazilas', { schema: { tags: ['Locations'], summary: 'Upazilas' } }, locationController.getUpazilas.bind(locationController));
  app.get('/thanas', { schema: { tags: ['Locations'], summary: 'Thanas' } }, locationController.getThanas.bind(locationController));
  app.get('/areas', { schema: { tags: ['Locations'], summary: 'Areas/Thanas' } }, locationController.getAreas.bind(locationController));
  app.get('/postal-codes', { schema: { tags: ['Locations'], summary: 'Postal codes' } }, locationController.getPostalCodes.bind(locationController));

  // Admin writes delegate to the address module's service (duplicate-code
  // validation, soft-delete cascade, address hierarchy cache invalidation).
  // Admin
  app.post('/divisions', { preHandler: [authenticate, authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)] }, locationController.createDivision.bind(locationController));
  app.put('/divisions/:id', { preHandler: [authenticate, authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)] }, locationController.updateDivision.bind(locationController));
  app.delete('/divisions/:id', { preHandler: [authenticate, authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)] }, locationController.deleteDivision.bind(locationController));

  app.post('/districts', { preHandler: [authenticate, authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)] }, locationController.createDistrict.bind(locationController));
  app.put('/districts/:id', { preHandler: [authenticate, authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)] }, locationController.updateDistrict.bind(locationController));
  app.delete('/districts/:id', { preHandler: [authenticate, authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)] }, locationController.deleteDistrict.bind(locationController));

  app.post('/upazilas', { preHandler: [authenticate, authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)] }, locationController.createUpazila.bind(locationController));
  app.put('/upazilas/:id', { preHandler: [authenticate, authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)] }, locationController.updateUpazila.bind(locationController));
  app.delete('/upazilas/:id', { preHandler: [authenticate, authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)] }, locationController.deleteUpazila.bind(locationController));

  app.post('/thanas', { preHandler: [authenticate, authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)] }, locationController.createThana.bind(locationController));
  app.put('/thanas/:id', { preHandler: [authenticate, authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)] }, locationController.updateThana.bind(locationController));
  app.delete('/thanas/:id', { preHandler: [authenticate, authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)] }, locationController.deleteThana.bind(locationController));

  app.post('/areas', { preHandler: [authenticate, authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)] }, locationController.createArea.bind(locationController));
  app.put('/areas/:id', { preHandler: [authenticate, authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)] }, locationController.updateArea.bind(locationController));
  app.delete('/areas/:id', { preHandler: [authenticate, authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)] }, locationController.deleteArea.bind(locationController));

  app.post('/postal-codes', { preHandler: [authenticate, authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)] }, locationController.createPostalCode.bind(locationController));
  app.put('/postal-codes/:id', { preHandler: [authenticate, authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)] }, locationController.updatePostalCode.bind(locationController));
  app.delete('/postal-codes/:id', { preHandler: [authenticate, authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)] }, locationController.deletePostalCode.bind(locationController));
}
export default locationRoutes;
