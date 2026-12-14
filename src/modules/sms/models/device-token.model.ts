import mongoose, { Document, Schema } from 'mongoose';

export const DevicePlatform = {
  ANDROID: 'ANDROID',
  IOS: 'IOS',
  WEB: 'WEB',
} as const;

export type DevicePlatformValue = (typeof DevicePlatform)[keyof typeof DevicePlatform];

export interface IDeviceToken extends Document<any> {
  _id: string;
  userId: string;
  /** Push notification token (FCM / APNs / web-push). Unique across devices. */
  token: string;
  platform: string;
  isActive: boolean;
  lastSeenAt: Date;
}

const DeviceTokenSchema = new Schema<IDeviceToken>(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    userId: { type: String, required: true },
    token: { type: String, unique: true, required: true },
    platform: { type: String, enum: Object.values(DevicePlatform), required: true },
    isActive: { type: Boolean, default: true },
    lastSeenAt: { type: Date, default: Date.now },
  },
  { timestamps: true, collection: 'device_tokens' },
);
DeviceTokenSchema.index({ userId: 1 });
export const DeviceToken = mongoose.model<IDeviceToken>('DeviceToken', DeviceTokenSchema);
