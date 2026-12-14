import { FastifyInstance } from 'fastify';
import { sendSuccess } from '@core/utils/response.js';
import { ok, bool, str } from '@core/utils/swagger.js';
import { AppConfigService } from '../services/app-config.service.js';

const service = new AppConfigService();

const appConfigSchema = {
  type: 'object',
  properties: {
    minVersion: str('Minimum supported app version'),
    latestVersion: str('Latest published app version'),
    forceUpdate: bool('Block use until the app is updated'),
    maintenance: bool('Maintenance mode is active'),
    maintenanceMessage: str('Message shown while maintenance mode is active'),
    supportPhone: str('Support phone number'),
    supportEmail: str('Support email address'),
    features: {
      type: 'object',
      additionalProperties: { type: 'boolean' },
      description: 'Feature flags for the mobile clients',
    },
  },
};

export async function appRoutes(app: FastifyInstance): Promise<void> {
  app.get('/config', {
    schema: {
      tags: ['App'],
      summary: 'Mobile bootstrap config',
      description:
        'Public bootstrap values for the mobile apps: version gates, maintenance state, support contacts and feature flags. Values come from public settings with environment defaults.',
      response: ok(appConfigSchema),
    },
  }, async (_request, reply) => {
    const data = await service.getConfig();
    sendSuccess(reply, data);
  });
}
