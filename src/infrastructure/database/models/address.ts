import mongoose, { Document, Schema } from 'mongoose';

const uuid = { type: String, default: () => crypto.randomUUID() };
const ref = (model: string) => ({ type: String, ref: model });
const createdAt = { type: Date, default: Date.now };
const updatedAt = { type: Date, default: Date.now };
const timestamps = { createdAt, updatedAt };

// ============================================
// DIVISION
// ============================================
export interface IDivision extends Document<any> {
  _id: string;
  name: string;
  nameBn: string;
  code: string;
  latitude?: number;
  longitude?: number;
  isActive: boolean;
  sortOrder: number;
}
const DivisionSchema = new Schema<IDivision>(
  {
    _id: uuid,
    name: { type: String, required: true, unique: true },
    nameBn: { type: String, required: true },
    code: { type: String, required: true, unique: true, uppercase: true },
    latitude: Number,
    longitude: Number,
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'divisions' },
);
DivisionSchema.index({ isActive: 1, sortOrder: 1 });
export const Division = mongoose.model<IDivision>('Division', DivisionSchema);

// ============================================
// DISTRICT
// ============================================
export interface IDistrict extends Document<any> {
  _id: string;
  divisionId: string;
  name: string;
  nameBn: string;
  code: string;
  latitude?: number;
  longitude?: number;
  isActive: boolean;
  sortOrder: number;
}
const DistrictSchema = new Schema<IDistrict>(
  {
    _id: uuid,
    divisionId: { ...ref('Division'), required: true },
    name: { type: String, required: true },
    nameBn: { type: String, required: true },
    code: { type: String, required: true, uppercase: true },
    latitude: Number,
    longitude: Number,
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'districts' },
);
DistrictSchema.index({ divisionId: 1, isActive: 1, sortOrder: 1 });
DistrictSchema.index({ code: 1 }, { unique: true });
export const District = mongoose.model<IDistrict>('District', DistrictSchema);

// ============================================
// UPAZILA
// ============================================
export interface IUpazila extends Document<any> {
  _id: string;
  districtId: string;
  name: string;
  nameBn: string;
  code: string;
  latitude?: number;
  longitude?: number;
  isActive: boolean;
  sortOrder: number;
}
const UpazilaSchema = new Schema<IUpazila>(
  {
    _id: uuid,
    districtId: { ...ref('District'), required: true },
    name: { type: String, required: true },
    nameBn: { type: String, required: true },
    code: { type: String, required: true, uppercase: true },
    latitude: Number,
    longitude: Number,
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'upazilas' },
);
UpazilaSchema.index({ districtId: 1, isActive: 1, sortOrder: 1 });
UpazilaSchema.index({ code: 1 }, { unique: true });
export const Upazila = mongoose.model<IUpazila>('Upazila', UpazilaSchema);

// ============================================
// THANA (Police Station)
// ============================================
export interface IThana extends Document<any> {
  _id: string;
  upazilaId: string;
  name: string;
  nameBn: string;
  code: string;
  latitude?: number;
  longitude?: number;
  phone?: string;
  email?: string;
  address?: string;
  isActive: boolean;
  sortOrder: number;
}
const ThanaSchema = new Schema<IThana>(
  {
    _id: uuid,
    upazilaId: { ...ref('Upazila'), required: true },
    name: { type: String, required: true },
    nameBn: { type: String, required: true },
    code: { type: String, required: true, uppercase: true },
    latitude: Number,
    longitude: Number,
    phone: String,
    email: String,
    address: String,
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'thanas' },
);
ThanaSchema.index({ upazilaId: 1, isActive: 1, sortOrder: 1 });
ThanaSchema.index({ code: 1 }, { unique: true });
export const Thana = mongoose.model<IThana>('Thana', ThanaSchema);

// ============================================
// AREA (Neighborhood/Locality)
// ============================================
export interface IArea extends Document<any> {
  _id: string;
  thanaId: string;
  name: string;
  nameBn: string;
  code: string;
  latitude?: number;
  longitude?: number;
  isActive: boolean;
  sortOrder: number;
  postalCodes: string[];
  /** Alternative spellings / locality names used by address matching. */
  aliases: string[];
  /** Whether courier delivery is currently offered for this area. */
  deliveryAvailable: boolean;
  /** Optional pricing/routing zone override for this specific area. */
  zoneId?: string;
}
const AreaSchema = new Schema<IArea>(
  {
    _id: uuid,
    thanaId: { ...ref('Thana'), required: true },
    name: { type: String, required: true },
    nameBn: { type: String, required: true },
    code: { type: String, required: true, uppercase: true },
    latitude: Number,
    longitude: Number,
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
    postalCodes: [{ type: String }],
    aliases: [{ type: String }],
    deliveryAvailable: { type: Boolean, default: true },
    zoneId: ref('Zone'),
  },
  { timestamps: true, collection: 'areas' },
);
AreaSchema.index({ thanaId: 1, isActive: 1, sortOrder: 1 });
AreaSchema.index({ name: 1 });
AreaSchema.index({ aliases: 1 });
AreaSchema.index({ postalCodes: 1 });
AreaSchema.index({ isActive: 1, deliveryAvailable: 1 });
AreaSchema.index({ code: 1 }, { unique: true });
export const Area = mongoose.model<IArea>('Area', AreaSchema);

// ============================================
// POSTAL CODE
// ============================================
export interface IPostalCode extends Document<any> {
  _id: string;
  code: string;
  areaId?: string;
  thanaId?: string;
  districtId?: string;
  divisionId?: string;
  officeName: string;
  officeNameBn: string;
  deliveryType: 'DELIVERY' | 'NON_DELIVERY';
  latitude?: number;
  longitude?: number;
  isActive: boolean;
}
const PostalCodeSchema = new Schema<IPostalCode>(
  {
    _id: uuid,
    code: { type: String, required: true, unique: true, match: /^\d{4}$/ },
    areaId: ref('Area'),
    thanaId: ref('Thana'),
    districtId: ref('District'),
    divisionId: ref('Division'),
    officeName: { type: String, required: true },
    officeNameBn: { type: String, required: true },
    deliveryType: { type: String, enum: ['DELIVERY', 'NON_DELIVERY'], default: 'DELIVERY' },
    latitude: Number,
    longitude: Number,
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'postal_codes' },
);
PostalCodeSchema.index({ areaId: 1 });
PostalCodeSchema.index({ thanaId: 1 });
PostalCodeSchema.index({ districtId: 1 });
PostalCodeSchema.index({ divisionId: 1 });
export const PostalCode = mongoose.model<IPostalCode>('PostalCode', PostalCodeSchema);

// ============================================
// ZONE (Delivery Zone for pricing/routing)
// ============================================
export interface IZone extends Document<any> {
  _id: string;
  name: string;
  code: string;
  type: 'URBAN' | 'SUBURBAN' | 'RURAL' | 'REMOTE';
  divisionIds: string[];
  districtIds: string[];
  upazilaIds?: string[];
  thanaIds?: string[];
  areaIds?: string[];
  postalCodes: string[];
  isActive: boolean;
  priority: number;
  description?: string;
}
const ZoneSchema = new Schema<IZone>(
  {
    _id: uuid,
    name: { type: String, required: true },
    code: { type: String, required: true, unique: true, uppercase: true },
    type: { type: String, enum: ['URBAN', 'SUBURBAN', 'RURAL', 'REMOTE'], default: 'URBAN' },
    divisionIds: [{ type: String }],
    districtIds: [{ type: String }],
    upazilaIds: [{ type: String }],
    thanaIds: [{ type: String }],
    areaIds: [{ type: String }],
    postalCodes: [{ type: String }],
    isActive: { type: Boolean, default: true },
    priority: { type: Number, default: 0 },
    description: String,
  },
  { timestamps: true, collection: 'zones' },
);
ZoneSchema.index({ isActive: 1, priority: 1 });
export const Zone = mongoose.model<IZone>('Zone', ZoneSchema);

// ============================================
// SERVICE POINT (Hub, Locker, Pickup Point)
// ============================================
export interface IServicePoint extends Document<any> {
  _id: string;
  code: string;
  name: string;
  type: 'HUB' | 'SORTING_CENTER' | 'DELIVERY_STATION' | 'LOCKER' | 'PICKUP_POINT' | 'SERVICE_CENTER';
  hubId?: string;
  address: string;
  divisionId: string;
  districtId: string;
  upazilaId?: string;
  thanaId?: string;
  areaId?: string;
  postalCode?: string;
  latitude?: number;
  longitude?: number;
  phone?: string;
  email?: string;
  managerId?: string;
  hours: {
    open: string;
    close: string;
    timezone: string;
    closedDays: number[];
  };
  capacity?: number;
  facilities: string[];
  isActive: boolean;
  acceptsPickup: boolean;
  acceptsDelivery: boolean;
  acceptsReturn: boolean;
}
const ServicePointSchema = new Schema<IServicePoint>(
  {
    _id: uuid,
    code: { type: String, required: true, unique: true, uppercase: true },
    name: { type: String, required: true },
    type: { type: String, enum: ['HUB', 'SORTING_CENTER', 'DELIVERY_STATION', 'LOCKER', 'PICKUP_POINT', 'SERVICE_CENTER'], required: true },
    hubId: ref('Hub'),
    address: { type: String, required: true },
    divisionId: { ...ref('Division'), required: true },
    districtId: { ...ref('District'), required: true },
    upazilaId: ref('Upazila'),
    thanaId: ref('Thana'),
    areaId: ref('Area'),
    postalCode: String,
    latitude: Number,
    longitude: Number,
    phone: String,
    email: String,
    managerId: String,
    hours: {
      open: { type: String, default: '08:00' },
      close: { type: String, default: '20:00' },
      timezone: { type: String, default: 'Asia/Dhaka' },
      closedDays: [{ type: Number }], // 0=Sunday, 6=Saturday
    },
    capacity: Number,
    facilities: [{ type: String }],
    isActive: { type: Boolean, default: true },
    acceptsPickup: { type: Boolean, default: true },
    acceptsDelivery: { type: Boolean, default: true },
    acceptsReturn: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'service_points' },
);
ServicePointSchema.index({ type: 1, isActive: 1 });
ServicePointSchema.index({ districtId: 1, isActive: 1 });
ServicePointSchema.index({ divisionId: 1, isActive: 1 });
ServicePointSchema.index({ latitude: 1, longitude: 1 });
export const ServicePoint = mongoose.model<IServicePoint>('ServicePoint', ServicePointSchema);

// ============================================
// HOLIDAY
// ============================================
export interface IHoliday extends Document<any> {
  _id: string;
  name: string;
  nameBn: string;
  date: Date;
  type: 'NATIONAL' | 'RELIGIOUS' | 'REGIONAL' | 'COMPANY';
  affectedDivisionIds?: string[];
  affectedDistrictIds?: string[];
  deliveryAllowed: boolean;
  pickupAllowed: boolean;
  isRecurring: boolean;
  recurringPattern?: 'YEARLY' | 'LUNAR';
  isActive: boolean;
}
const HolidaySchema = new Schema<IHoliday>(
  {
    _id: uuid,
    name: { type: String, required: true },
    nameBn: { type: String, required: true },
    date: { type: Date, required: true },
    type: { type: String, enum: ['NATIONAL', 'RELIGIOUS', 'REGIONAL', 'COMPANY'], default: 'NATIONAL' },
    affectedDivisionIds: [{ type: String }],
    affectedDistrictIds: [{ type: String }],
    deliveryAllowed: { type: Boolean, default: false },
    pickupAllowed: { type: Boolean, default: false },
    isRecurring: { type: Boolean, default: false },
    recurringPattern: { type: String, enum: ['YEARLY', 'LUNAR'] },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'holidays' },
);
HolidaySchema.index({ date: 1 });
HolidaySchema.index({ type: 1 });
export const Holiday = mongoose.model<IHoliday>('Holiday', HolidaySchema);

// ============================================
// WORKING HOURS / SLA CONFIG
// ============================================
export interface IWorkingHoursConfig extends Document<any> {
  _id: string;
  zoneId?: string;
  hubId?: string;
  serviceType: string;
  days: number[]; // 0-6
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  cutoffTime: string; // HH:mm for same-day pickup
  slaHours: number;
  isActive: boolean;
}
const WorkingHoursConfigSchema = new Schema<IWorkingHoursConfig>(
  {
    _id: uuid,
    zoneId: ref('Zone'),
    hubId: ref('Hub'),
    serviceType: { type: String, required: true },
    days: [{ type: Number, min: 0, max: 6 }],
    startTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    endTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    cutoffTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    slaHours: { type: Number, required: true, min: 1 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'working_hours_configs' },
);
WorkingHoursConfigSchema.index({ zoneId: 1, serviceType: 1, isActive: 1 });
WorkingHoursConfigSchema.index({ hubId: 1, serviceType: 1, isActive: 1 });
export const WorkingHoursConfig = mongoose.model<IWorkingHoursConfig>('WorkingHoursConfig', WorkingHoursConfigSchema);