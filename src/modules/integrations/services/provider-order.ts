import type { IIntegrationConnection } from '../models/integrations.models.js';

/**
 * Normalised order shape produced by every storefront adapter. The importer
 * only ever talks to this contract, never to provider-specific payloads.
 */
export interface ProviderOrder {
  /** Provider-side unique id (recommended dedupe key). */
  externalId: string;
  /** Human order reference (e.g. "#1001") stored as merchantOrderId. */
  orderNumber: string;
  placedAt?: Date;
  /** COD amount to collect on delivery (0 for prepaid orders). */
  codAmount: number;
  customer: {
    name: string;
    phone?: string;
    altPhone?: string;
    address1?: string;
    address2?: string;
    city?: string;
    /** State/province name (Shopify `province`, Woo `state` name). */
    province?: string;
    postalCode?: string;
  };
  items: Array<{ title: string; quantity: number }>;
  note?: string;
  weightKg?: number;
  raw: Record<string, any>;
}

/** Sync window helper: when a connection has never synced. */
export function computeSince(connection: IIntegrationConnection, lookbackDays: number): Date {
  if (connection.lastSyncAt) return connection.lastSyncAt;
  const fallback = new Date();
  fallback.setDate(fallback.getDate() - lookbackDays);
  return fallback;
}
