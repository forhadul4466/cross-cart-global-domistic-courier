import mongoose, { Document, Schema } from 'mongoose';

/**
 * Mongoose models for the integrations module. These are intentionally
 * module-local (not registered in the central models index) so the module stays
 * fully additive and cannot conflict with concurrently developed modules.
 */

const uuid = { type: String, default: () => crypto.randomUUID() };
const ref = (model: string) => ({ type: String, ref: model });

export const IntegrationProvider = {
  SHOPIFY: 'SHOPIFY',
  WOOCOMMERCE: 'WOOCOMMERCE',
} as const;
export type IntegrationProvider = (typeof IntegrationProvider)[keyof typeof IntegrationProvider];

export const IntegrationStatus = {
  CONNECTED: 'CONNECTED',
  DISCONNECTED: 'DISCONNECTED',
  ERROR: 'ERROR',
} as const;
export type IntegrationStatus = (typeof IntegrationStatus)[keyof typeof IntegrationStatus];

export const SyncLogStatus = {
  IMPORTED: 'IMPORTED',
  SKIPPED: 'SKIPPED',
  FAILED: 'FAILED',
} as const;

export const CourierProvider = {
  PATHAO: 'PATHAO',
  STEADFAST: 'STEADFAST',
  REDX: 'REDX',
} as const;
export type CourierProvider = (typeof CourierProvider)[keyof typeof CourierProvider];

export const CourierLinkStatus = {
  BOOKED: 'BOOKED',
  BOOKING_FAILED: 'BOOKING_FAILED',
  IN_TRANSIT: 'IN_TRANSIT',
  DELIVERED: 'DELIVERED',
  CANCELLED: 'CANCELLED',
  UNKNOWN: 'UNKNOWN',
} as const;

export interface IIntegrationConnection extends Document<any> {
  _id: string;
  merchantId: string;
  provider: IntegrationProvider;
  storeUrl: string;
  /** AES-encrypted via @core/security/encryption.js — never stored in plain. */
  accessTokenEnc: string;
  /** Last 4 chars for the merchant UI to recognise the credential. */
  accessTokenHint?: string;
  /** WooCommerce only. */
  consumerSecretEnc?: string;
  webhookSecret?: string;
  status: IntegrationStatus;
  lastError?: string;
  lastSyncAt?: Date;
  meta: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}

const IntegrationConnectionSchema = new Schema<IIntegrationConnection>(
  {
    _id: uuid,
    merchantId: { ...ref('Merchant'), required: true },
    provider: { type: String, enum: Object.values(IntegrationProvider), required: true },
    storeUrl: { type: String, required: true },
    accessTokenEnc: { type: String, required: true },
    accessTokenHint: String,
    consumerSecretEnc: String,
    webhookSecret: String,
    status: {
      type: String,
      enum: Object.values(IntegrationStatus),
      default: IntegrationStatus.CONNECTED,
    },
    lastError: String,
    lastSyncAt: Date,
    meta: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, collection: 'integration_connections' },
);
IntegrationConnectionSchema.index({ merchantId: 1, provider: 1 });
IntegrationConnectionSchema.index({ merchantId: 1, provider: 1, storeUrl: 1 }, { unique: true });

export interface ISyncLog extends Document<any> {
  _id: string;
  connectionId: string;
  merchantId: string;
  provider: IntegrationProvider;
  /** Provider-side external order id (order number where the id is unstable). */
  orderId: string;
  parcelId?: string;
  parcelTrackingNumber?: string;
  status: string;
  message?: string;
  createdAt: Date;
}

const SyncLogSchema = new Schema<ISyncLog>(
  {
    _id: uuid,
    connectionId: { ...ref('IntegrationConnection'), required: true },
    merchantId: { ...ref('Merchant'), required: true },
    provider: { type: String, enum: Object.values(IntegrationProvider), required: true },
    orderId: { type: String, required: true },
    parcelId: ref('Parcel'),
    parcelTrackingNumber: String,
    status: {
      type: String,
      enum: Object.values(SyncLogStatus),
      required: true,
    },
    message: String,
  },
  { timestamps: true, collection: 'integration_sync_logs' },
);
SyncLogSchema.index({ connectionId: 1, orderId: 1 }, { unique: true });
SyncLogSchema.index({ merchantId: 1, createdAt: -1 });

export interface IParcelCourierLink extends Document<any> {
  _id: string;
  parcelId: string;
  merchantId: string;
  provider: CourierProvider;
  trackingCode: string;
  status: string;
  /** Raw provider responses / booking payloads for diagnostics. */
  payload: Record<string, any>;
  logs: Array<Record<string, any>>;
  requestedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const ParcelCourierLinkSchema = new Schema<IParcelCourierLink>(
  {
    _id: uuid,
    parcelId: { ...ref('Parcel'), required: true },
    merchantId: { ...ref('Merchant'), required: true },
    provider: { type: String, enum: Object.values(CourierProvider), required: true },
    trackingCode: { type: String, required: true },
    status: { type: String, default: 'BOOKED' },
    payload: { type: Schema.Types.Mixed, default: {} },
    logs: { type: Schema.Types.Mixed, default: [] },
    requestedBy: { type: String, required: true },
  },
  { timestamps: true, collection: 'parcel_courier_links' },
);
ParcelCourierLinkSchema.index({ parcelId: 1, provider: 1 }, { unique: true });
ParcelCourierLinkSchema.index({ trackingCode: 1 });

export const IntegrationConnection = mongoose.model<IIntegrationConnection>(
  'IntegrationConnection', IntegrationConnectionSchema,
);
export const SyncLog = mongoose.model<ISyncLog>('IntegrationSyncLog', SyncLogSchema);
export const ParcelCourierLink = mongoose.model<IParcelCourierLink>(
  'ParcelCourierLink', ParcelCourierLinkSchema,
);
