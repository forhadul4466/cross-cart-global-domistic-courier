import { SystemConfig } from '@dbmodels/models/index.js';
import { config } from '@config/index.js';

function asBoolean(value: unknown, fallback = false): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return value.toLowerCase() === 'true';
  return fallback;
}

/**
 * Bootstrap payload for the mobile apps. Only values explicitly flagged
 * `isPublic` are read, so no operational secret can leak through this
 * unauthenticated endpoint.
 */
export class AppConfigService {
  async getConfig() {
    const docs = (await SystemConfig.find({ isPublic: true }).select('key value').lean()) as any[];
    const settings: Record<string, any> = {};
    for (const doc of docs) settings[doc.key] = doc.value;

    const featureOverrides =
      settings.features && typeof settings.features === 'object' && !Array.isArray(settings.features)
        ? settings.features
        : {};

    return {
      minVersion: String(settings.minAppVersion ?? config.mobile.minVersion),
      latestVersion: String(settings.latestAppVersion ?? config.mobile.latestVersion),
      forceUpdate: asBoolean(settings.forceUpdate),
      maintenance: asBoolean(settings.maintenanceMode),
      maintenanceMessage: String(
        settings.maintenanceMessage ?? 'Cross Cart is undergoing scheduled maintenance. Please try again shortly.',
      ),
      supportPhone: String(settings.supportPhone ?? config.mobile.supportPhone),
      supportEmail: String(settings.supportEmail ?? config.mobile.supportEmail),
      features: {
        locker: config.features.lockerEnabled,
        whatsapp: config.features.whatsappEnabled,
        bulkImport: config.features.bulkImportEnabled,
        ...featureOverrides,
      },
    };
  }
}
