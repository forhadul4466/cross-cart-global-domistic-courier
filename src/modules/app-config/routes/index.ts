import { FastifyInstance } from 'fastify';
import { sendSuccess } from '@core/utils/response.js';
import { bool, ok, str } from '@core/utils/swagger.js';
import { buildAppConfig } from '../services/app-config.service.js';

const nullableStr = { type: ['string', 'null'] };

const appConfigSchema = {
  type: 'object',
  properties: {
    minVersion: str('Oldest app version allowed to run'),
    latestVersion: str('Newest published app version'),
    forceUpdate: bool('True when clients below minVersion must update'),
    maintenance: bool('True when the app should show the maintenance message'),
    maintenanceMessage: { ...nullableStr, description: 'Message shown during maintenance' },
    supportPhone: { ...nullableStr, description: 'Support phone number' },
    supportEmail: { ...nullableStr, description: 'Support email address' },
    features: {
      type: 'object',
      properties: {
        manualPayments: bool('Payments are manual (proof and finance approval)'),
        sandboxPayments: bool('Dev-only sandbox completion is enabled'),
        integrations: {
          type: 'object',
          properties: {
            sms: str('LIVE | SANDBOX'),
            email: str('LIVE | SANDBOX'),
            push: str('LIVE | SANDBOX'),
            storage: str('LIVE | LOCAL'),
            payments: str('MANUAL'),
          },
        },
      },
    },
  },
};

export async function appConfigRoutes(app: FastifyInstance): Promise<void> {
  app.get('/config', {
    schema: {
      tags: ['App'],
      summary: 'App configuration',
      description:
        'Public, no authentication. Version gate, maintenance flag, support contacts and integration modes. Clients should fail open when this request fails.',
      response: ok(appConfigSchema),
    },
  }, async (_request, reply) => {
    sendSuccess(reply, buildAppConfig());
  });
}

export default appConfigRoutes;
