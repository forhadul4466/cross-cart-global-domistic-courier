import mongoose, { Document, Schema } from 'mongoose';
import { randomUUID } from 'node:crypto';

/**
 * Geospatial & rider live-tracking collections.
 *
 * Kept in a dedicated module (like enterprise.models.ts) so the legacy
 * models/index.ts remains focused on the core courier domain while sharing
 * the same mongoose connection.
 */

const uuid = { type: String, default: () => randomUUID() };
const ref = (model: string) => ({ type: String, ref: model });

function defineModel<T>(name: string, schema: Schema<T>): mongoose.Model<any> {
  return (mongoose.models[name] as mongoose.Model<any>) || mongoose.model<any>(name, schema as any);
}

export const TrackingSessionStatus = {
  ACTIVE: 'ACTIVE',
  ON_BREAK: 'ON_BREAK',
  COMPLETED: 'COMPLETED',
} as const;

export type TrackingSessionStatusValue =
  (typeof TrackingSessionStatus)[keyof typeof TrackingSessionStatus];

export interface ITrackingLocationSnapshot {
  latitude: number;
  longitude: number;
  accuracy?: number;
  altitude?: number;
  speed?: number;
  heading?: number;
  timestamp: Date;
  shipmentId?: string | null;
}

const TrackingLocationSnapshotSchema = new Schema<ITrackingLocationSnapshot>(
  {
    latitude: { type: Number, required: true, min: -90, max: 90 },
    longitude: { type: Number, required: true, min: -180, max: 180 },
    accuracy: { type: Number, min: 0 },
    altitude: Number,
    speed: { type: Number, min: 0 },
    heading: { type: Number, min: 0, max: 360 },
    timestamp: { type: Date, required: true },
    shipmentId: { type: String, default: null },
  },
  { _id: false },
);

export interface IRiderTrackingSession extends Document<any> {
  _id: string;
  riderId: string;
  shiftId: string;
  startedAt: Date;
  endedAt?: Date | null;
  status: TrackingSessionStatusValue;
  lastLocation?: ITrackingLocationSnapshot | null;
  lastLocationAt?: Date | null;
  breakStartedAt?: Date | null;
  totalBreakMs?: number;
  currentShipmentId?: string | null;
  endedReason?: string | null;
  metadata?: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}

const RiderTrackingSessionSchema = new Schema<IRiderTrackingSession>(
  {
    _id: uuid,
    riderId: { ...ref('Rider'), required: true, index: true },
    shiftId: { type: String, required: true, unique: true, default: () => randomUUID() },
    startedAt: { type: Date, required: true, default: Date.now },
    endedAt: { type: Date, default: null },
    status: {
      type: String,
      enum: Object.values(TrackingSessionStatus),
      default: TrackingSessionStatus.ACTIVE,
      required: true,
    },
    lastLocation: { type: TrackingLocationSnapshotSchema, default: null },
    lastLocationAt: { type: Date, default: null },
    breakStartedAt: { type: Date, default: null },
    totalBreakMs: { type: Number, default: 0, min: 0 },
    currentShipmentId: { type: String, default: null },
    endedReason: { type: String, default: null },
    metadata: { type: Schema.Types.Mixed, default: undefined },
  },
  { timestamps: true, collection: 'rider_tracking_sessions' },
);

// At most one active/on-break session per rider is enforced by the service
// (partial unique index; Mongo partial filters cannot use $in, so use two
// status-specific rules via a pre-validate service invariant + query indexes).
RiderTrackingSessionSchema.index({ riderId: 1, status: 1, startedAt: -1 });
RiderTrackingSessionSchema.index({ status: 1, lastLocationAt: -1 });
RiderTrackingSessionSchema.index({ riderId: 1, startedAt: -1 });
RiderTrackingSessionSchema.index({ currentShipmentId: 1, status: 1 });
RiderTrackingSessionSchema.index({ startedAt: -1 });

export const RiderTrackingSession = defineModel<IRiderTrackingSession>(
  'RiderTrackingSession',
  RiderTrackingSessionSchema,
);

export interface IRiderLocation extends Document<any> {
  _id: string;
  riderId: string;
  shiftId: string;
  shipmentId?: string | null;
  latitude: number;
  longitude: number;
  accuracy?: number;
  altitude?: number;
  speed?: number;
  heading?: number;
  timestamp: Date;
  location: { type: 'Point'; coordinates: [number, number] };
  source?: 'HTTP' | 'SOCKET' | 'BACKGROUND' | 'SYSTEM';
  clientSampleId?: string | null;
  createdAt: Date;
  expiresAt?: Date | null;
}

function createRiderLocationSchema(collection: string, options: { ttl?: boolean } = {}): Schema<IRiderLocation> {
  const schema = new Schema<IRiderLocation>(
    {
      _id: uuid,
      riderId: { ...ref('Rider'), required: true },
      shiftId: { ...ref('RiderTrackingSession'), required: true },
      shipmentId: { ...ref('Parcel'), default: null },
      latitude: { type: Number, required: true, min: -90, max: 90 },
      longitude: { type: Number, required: true, min: -180, max: 180 },
      accuracy: { type: Number, min: 0 },
      altitude: Number,
      speed: { type: Number, min: 0, default: 0 },
      heading: { type: Number, min: 0, max: 360, default: 0 },
      timestamp: { type: Date, required: true, default: Date.now },
      location: {
        type: { type: String, enum: ['Point'], required: true, default: 'Point' },
        coordinates: {
          type: [Number],
          required: true,
          validate: {
            validator: (value: number[]) =>
              Array.isArray(value) &&
              value.length === 2 &&
              Number.isFinite(value[0]) &&
              Number.isFinite(value[1]) &&
              value[0] >= -180 &&
              value[0] <= 180 &&
              value[1] >= -90 &&
              value[1] <= 90,
            message: 'GeoJSON Point coordinates must be [longitude, latitude]',
          },
        },
      },
      source: {
        type: String,
        enum: ['HTTP', 'SOCKET', 'BACKGROUND', 'SYSTEM'],
        default: 'HTTP',
      },
      clientSampleId: { type: String, default: null },
      createdAt: { type: Date, default: Date.now },
      expiresAt: { type: Date, default: null },
    },
    { collection, versionKey: false },
  );

  schema.index({ location: '2dsphere' });
  schema.index({ riderId: 1, timestamp: -1 });
  schema.index({ shiftId: 1, timestamp: 1 });
  schema.index({ shipmentId: 1, timestamp: -1 });
  schema.index({ createdAt: -1 });
  schema.index(
    { clientSampleId: 1 },
    { unique: true, partialFilterExpression: { clientSampleId: { $type: 'string' } } },
  );
  // Configurable retention: the service writes `expiresAt` from
  // RIDER_LOCATION_RETENTION_DAYS; TTL deletes rows when it is reached.
  // The archive collection intentionally has no TTL so archived rows stay
  // available until an operator purges them.
  if (options.ttl !== false) {
    schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  }
  return schema;
}

export const RiderLocation = defineModel<IRiderLocation>(
  'RiderLocation',
  createRiderLocationSchema('rider_locations'),
);

/**
 * Optional archive collection. `RiderLocationArchive` mirrors RiderLocation
 * so archived rows remain queryable after retention cleanup. Keeping the TTL
 * only on the live collection lets an operational script copy rows before
 * their `expiresAt` timestamp.
 */
export const RiderLocationArchive = defineModel<IRiderLocation>(
  'RiderLocationArchive',
  createRiderLocationSchema('rider_location_archives', { ttl: false }),
);

export interface IAddressLocation extends Document<any> {
  _id: string;
  formattedAddress: string;
  latitude: number;
  longitude: number;
  location: { type: 'Point'; coordinates: [number, number] };
  country?: string;
  division?: string | null;
  district?: string | null;
  upazila?: string | null;
  postalCode?: string | null;
  addressComponents?: Record<string, any>;
  provider?: string;
  providerPlaceId?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const AddressLocationSchema = new Schema<IAddressLocation>(
  {
    _id: uuid,
    formattedAddress: { type: String, required: true, trim: true },
    latitude: { type: Number, required: true, min: -90, max: 90 },
    longitude: { type: Number, required: true, min: -180, max: 180 },
    location: {
      type: { type: String, enum: ['Point'], required: true, default: 'Point' },
      coordinates: {
        type: [Number],
        required: true,
        default: undefined,
      },
    },
    country: { type: String, default: 'Bangladesh' },
    division: { type: String, default: null },
    district: { type: String, default: null },
    upazila: { type: String, default: null },
    postalCode: { type: String, default: null },
    addressComponents: { type: Schema.Types.Mixed, default: {} },
    provider: { type: String, default: 'nominatim' },
    providerPlaceId: { type: String, default: null },
  },
  { timestamps: true, collection: 'address_locations' },
);

AddressLocationSchema.index({ location: '2dsphere' });
AddressLocationSchema.index({ latitude: 1, longitude: 1 });
AddressLocationSchema.index({ formattedAddress: 'text' });
AddressLocationSchema.index({ district: 1, upazila: 1 });

export const AddressLocation = defineModel<IAddressLocation>(
  'AddressLocation',
  AddressLocationSchema,
);
