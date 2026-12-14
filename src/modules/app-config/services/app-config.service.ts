import { config } from '@config/index.js';
import { resolveIntegrationMode } from '@infra/sandbox/integration-mode.js';

/**
 * Public app configuration. Version and maintenance values come from env
 * (APP_* and SUPPORT_*); integration modes are resolved from env at call time,
 * the same way the admin integrations status reports them.
 */
export function buildAppConfig() {
  const app = config.appConfig;
  return {
    minVersion: app.minVersion,
    latestVersion: app.latestVersion || app.minVersion,
    forceUpdate: app.forceUpdate,
    maintenance: app.maintenance,
    maintenanceMessage: app.maintenanceMessage || null,
    supportPhone: app.supportPhone || null,
    supportEmail: app.supportEmail || null,
    features: {
      manualPayments: true,
      sandboxPayments: config.payment.sandbox,
      integrations: {
        sms: resolveIntegrationMode('sms'),
        email: resolveIntegrationMode('email'),
        push: resolveIntegrationMode('push'),
        storage: resolveIntegrationMode('storage'),
        payments: resolveIntegrationMode('payments'),
      },
    },
  };
}
