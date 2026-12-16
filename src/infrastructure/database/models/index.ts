import mongoose, { Document, Schema } from 'mongoose';

// Re-export address models
export {
  Division,
  District,
  Upazila,
  Thana,
  Area,
  PostalCode,
  Zone,
  ServicePoint,
  Holiday,
  WorkingHoursConfig,
  type IDivision,
  type IDistrict,
  type IUpazila,
  type IThana,
  type IArea,
  type IPostalCode,
  type IZone,
  type IServicePoint,
  type IHoliday,
  type IWorkingHoursConfig,
} from './address.js';

export const UserRole = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  ADMIN: 'ADMIN',
  MERCHANT: 'MERCHANT',
  MERCHANT_STAFF: 'MERCHANT_STAFF',
  CUSTOMER: 'CUSTOMER',
  RIDER: 'RIDER',
  HUB_MANAGER: 'HUB_MANAGER',
  HUB_OPERATOR: 'HUB_OPERATOR',
  FINANCE_MANAGER: 'FINANCE_MANAGER',
  FINANCE_AGENT: 'FINANCE_AGENT',
  SUPPORT_MANAGER: 'SUPPORT_MANAGER',
  SUPPORT_AGENT: 'SUPPORT_AGENT',
  PICKUP_SHOP_MANAGER: 'PICKUP_SHOP_MANAGER',
  PICKUP_SHOP_STAFF: 'PICKUP_SHOP_STAFF',
  ORGANIZATION_ADMIN: 'ORGANIZATION_ADMIN',
  FRANCHISE_ADMIN: 'FRANCHISE_ADMIN',
  BRANCH_MANAGER: 'BRANCH_MANAGER',
  OPERATIONS_MANAGER: 'OPERATIONS_MANAGER',
} as const;
export const ParcelStatus = {
  CREATED: 'CREATED',
  PICKUP_REQUESTED: 'PICKUP_REQUESTED',
  PICKUP_ASSIGNED: 'PICKUP_ASSIGNED',
  PICKED_UP: 'PICKED_UP',
  ARRIVED_HUB: 'ARRIVED_HUB',
  SORTED: 'SORTED',
  DISPATCHED: 'DISPATCHED',
  IN_TRANSIT: 'IN_TRANSIT',
  ARRIVED_DESTINATION_HUB: 'ARRIVED_DESTINATION_HUB',
  RIDER_ASSIGNED: 'RIDER_ASSIGNED',
  OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY',
  DELIVERED: 'DELIVERED',
  FAILED_DELIVERY: 'FAILED_DELIVERY',
  ON_HOLD: 'ON_HOLD',
  RETURN_REQUESTED: 'RETURN_REQUESTED',
  RETURN_IN_TRANSIT: 'RETURN_IN_TRANSIT',
  RETURNED: 'RETURNED',
  CANCELLED: 'CANCELLED',
} as const;

export const DeliveryFailReason = {
  CUSTOMER_UNAVAILABLE: 'CUSTOMER_UNAVAILABLE',
  PHONE_UNREACHABLE: 'PHONE_UNREACHABLE',
  WRONG_ADDRESS: 'WRONG_ADDRESS',
  CUSTOMER_REFUSED: 'CUSTOMER_REFUSED',
  ADDRESS_CLOSED: 'ADDRESS_CLOSED',
  PAYMENT_ISSUE: 'PAYMENT_ISSUE',
  OTHER: 'OTHER',
} as const;
export const HubType = {
  NATIONAL_HUB: 'NATIONAL_HUB',
  REGIONAL_HUB: 'REGIONAL_HUB',
  DELIVERY_STATION: 'DELIVERY_STATION',
} as const;
export const LockerStatus = {
  AVAILABLE: 'AVAILABLE',
  OCCUPIED: 'OCCUPIED',
  RESERVED: 'RESERVED',
  MAINTENANCE: 'MAINTENANCE',
  OFFLINE: 'OFFLINE',
} as const;
export const PaymentMethod = {
  COD: 'COD',
  ONLINE: 'ONLINE',
  WALLET: 'WALLET',
  BANK_TRANSFER: 'BANK_TRANSFER',
} as const;
export const SettlementStatus = {
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  PROCESSING: 'PROCESSING',
  PARTIALLY_PAID: 'PARTIALLY_PAID',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
} as const;
export const TicketPriority = { LOW: 'LOW', MEDIUM: 'MEDIUM', HIGH: 'HIGH', URGENT: 'URGENT' } as const;
export const TicketStatus = {
  OPEN: 'OPEN',
  IN_PROGRESS: 'IN_PROGRESS',
  RESOLVED: 'RESOLVED',
  CLOSED: 'CLOSED',
} as const;
export const RiderStatus = {
  OFFLINE: 'OFFLINE',
  ONLINE: 'ONLINE',
  BUSY: 'BUSY',
  ON_DELIVERY: 'ON_DELIVERY',
  ON_BREAK: 'ON_BREAK',
} as const;
export const MerchantVerificationStatus = {
  PENDING: 'PENDING',
  VERIFIED: 'VERIFIED',
  REJECTED: 'REJECTED',
  SUSPENDED: 'SUSPENDED',
} as const;
export const DeliveryPriority = {
  STANDARD: 'STANDARD',
  EXPRESS: 'EXPRESS',
  SAME_DAY: 'SAME_DAY',
  SCHEDULED: 'SCHEDULED',
} as const;
export const PricingType = {
  WEIGHT: 'WEIGHT',
  DISTANCE: 'DISTANCE',
  COD: 'COD',
  VALUE: 'VALUE',
  ZONE: 'ZONE',
} as const;

const id = { type: String, required: true };
const uuid = { type: String, default: () => crypto.randomUUID() };
const ref = (model: string) => ({ type: String, ref: model });
const createdAt = { type: Date, default: Date.now };
const updatedAt = { type: Date, default: Date.now };

const timestamps = { createdAt, updatedAt };

/**
 * Verified delivery-area snapshot selected through the smart address field.
 *
 * The flat `city` / `district` / `division` / `postalCode` fields stay as the
 * human-readable address, while this object keeps the exact location hierarchy
 * (ids + names) so the same card can be restored when the record is edited and
 * so parcels / pickups can be routed to the right area without re-detecting.
 */
export interface IDeliveryAreaSnapshot {
  areaId: string;
  areaName: string;
  areaNameBn?: string;
  thanaId?: string;
  thanaName?: string;
  thanaNameBn?: string;
  upazilaId?: string;
  upazilaName?: string;
  upazilaNameBn?: string;
  districtId?: string;
  districtName?: string;
  districtNameBn?: string;
  divisionId?: string;
  divisionName?: string;
  divisionNameBn?: string;
  postalCode?: string;
  postalCodes?: string[];
  breadcrumb: string;
  label?: string;
  deliveryAvailable: boolean;
  zoneId?: string;
  zoneCode?: string;
  zoneType?: string;
  latitude?: number;
  longitude?: number;
}

const deliveryAreaSchema = new Schema<IDeliveryAreaSnapshot>(
  {
    areaId: { type: String, required: true },
    areaName: { type: String, required: true },
    areaNameBn: String,
    thanaId: String,
    thanaName: String,
    thanaNameBn: String,
    upazilaId: String,
    upazilaName: String,
    upazilaNameBn: String,
    districtId: String,
    districtName: String,
    districtNameBn: String,
    divisionId: String,
    divisionName: String,
    divisionNameBn: String,
    postalCode: String,
    postalCodes: [{ type: String }],
    breadcrumb: { type: String, required: true },
    label: String,
    deliveryAvailable: { type: Boolean, default: true },
    zoneId: String,
    zoneCode: String,
    zoneType: String,
    latitude: Number,
    longitude: Number,
  },
  { _id: false },
);

export interface IUser extends Document<any> {
  _id: string;
  email?: string;
  phone: string;
  passwordHash?: string;
  fullName: string;
  avatarUrl?: string;
  /** Optional contact address kept on the login so every role can edit it. */
  address?: string;
  city?: string;
  district?: string;
  division?: string;
  postalCode?: string;
  role: string;
  isActive: boolean;
  isVerified: boolean;
  emailVerifiedAt?: Date;
  emailVerificationToken?: string;
  emailVerificationExpires?: Date;
  lastLoginAt?: Date;
  loginAttempts: number;
  lockedUntil?: Date;
  twoFactorEnabled: boolean;
  twoFactorSecret?: string;
  /** Hashed one-time recovery codes for users who lose their authenticator. */
  twoFactorRecoveryCodes?: { hash: string; usedAt?: Date }[];
  /** Preferred language for outbound notifications and the app UI. */
  language?: 'en' | 'bn';
  merchantId?: string;
  hubId?: string;
  organizationId?: string;
  franchiseId?: string;
  branchId?: string;
  scope?: string;
  /** Pickup shop this user belongs to (PICKUP_SHOP_MANAGER / PICKUP_SHOP_STAFF). */
  pickupShopId?: string;
  /** Set when the user closes their own account. PII is anonymized in place. */
  deletedAt?: Date;
  notificationPreferences?: {
    email?: boolean;
    sms?: boolean;
    push?: boolean;
    whatsapp?: boolean;
    quietHours?: { enabled?: boolean; start?: string; end?: string };
  };
}
const UserSchema = new Schema<IUser>(
  {
    _id: uuid,
    email: { type: String, unique: true, sparse: true },
    phone: { type: String, unique: true, required: true },
    passwordHash: String,
    fullName: { type: String, required: true },
    avatarUrl: String,
    address: String,
    city: String,
    district: String,
    division: String,
    postalCode: String,
    role: { type: String, enum: Object.values(UserRole), required: true },
    isActive: { type: Boolean, default: true },
    isVerified: { type: Boolean, default: false },
    emailVerifiedAt: Date,
    emailVerificationToken: String,
    emailVerificationExpires: Date,
    lastLoginAt: Date,
    loginAttempts: { type: Number, default: 0 },
    lockedUntil: Date,
    twoFactorEnabled: { type: Boolean, default: false },
    twoFactorSecret: String,
    twoFactorRecoveryCodes: [{
      _id: false,
      hash: { type: String, required: true },
      usedAt: Date,
    }],
    language: { type: String, enum: ['en', 'bn'], default: 'en' },
    merchantId: String,
    hubId: String,
    organizationId: String,
    franchiseId: String,
    branchId: String,
    scope: String,
    pickupShopId: String,
    deletedAt: Date,
    notificationPreferences: {
      email: { type: Boolean, default: true },
      sms: { type: Boolean, default: true },
      push: { type: Boolean, default: true },
      whatsapp: { type: Boolean, default: true },
      quietHours: {
        enabled: { type: Boolean, default: false },
        start: String,
        end: String,
      },
    },
  },
  { timestamps: true, collection: 'users' },
);
UserSchema.index({ role: 1 });
UserSchema.index({ merchantId: 1 });
UserSchema.index({ hubId: 1 });
UserSchema.index({ pickupShopId: 1 });
UserSchema.index({ emailVerificationToken: 1 }, { partialFilterExpression: { emailVerificationToken: { $type: 'string' } } });
export const User = mongoose.model<IUser>('User', UserSchema);

export interface ISession extends Document<any> {
  _id: string;
  userId: string;
  refreshToken: string;
  accessToken?: string;
  deviceInfo?: string;
  ipAddress?: string;
  userAgent?: string;
  geoLocation?: string;
  isActive: boolean;
  expiresAt: Date;
  lastActivity: Date;
}
const SessionSchema = new Schema<ISession>(
  {
    _id: uuid,
    userId: { ...ref('User'), required: true },
    refreshToken: { type: String, unique: true, required: true },
    accessToken: String,
    deviceInfo: String,
    ipAddress: String,
    userAgent: String,
    geoLocation: String,
    isActive: { type: Boolean, default: true },
    expiresAt: { type: Date, required: true },
    lastActivity: { type: Date, default: Date.now },
  },
  { timestamps: true, collection: 'sessions' },
);
SessionSchema.index({ userId: 1 });
SessionSchema.index({ isActive: 1 });
// Expired refresh sessions are removed by MongoDB automatically.
SessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const Session = mongoose.model<ISession>('Session', SessionSchema);

export interface ILoginHistory extends Document<any> {
  _id: string;
  userId: string;
  ipAddress?: string;
  userAgent?: string;
  geoLocation?: string;
  deviceInfo?: string;
  status: string;
  failReason?: string;
  loginAt: Date;
}
const LoginHistorySchema = new Schema<ILoginHistory>(
  {
    _id: uuid,
    userId: { ...ref('User'), required: true },
    ipAddress: String,
    userAgent: String,
    geoLocation: String,
    deviceInfo: String,
    status: { type: String, required: true },
    failReason: String,
    loginAt: { type: Date, default: Date.now },
  },
  { timestamps: true, collection: 'login_history' },
);
LoginHistorySchema.index({ userId: 1 });
LoginHistorySchema.index({ loginAt: 1 });
LoginHistorySchema.index({ ipAddress: 1 });
export const LoginHistory = mongoose.model<ILoginHistory>('LoginHistory', LoginHistorySchema);

export interface IUserDevice extends Document<any> {
  _id: string;
  userId: string;
  deviceId: string;
  deviceType?: string;
  deviceName?: string;
  fcmToken?: string;
  isActive: boolean;
  lastUsedAt: Date;
}
const UserDeviceSchema = new Schema<IUserDevice>(
  {
    _id: uuid,
    userId: { ...ref('User'), required: true },
    deviceId: { type: String, required: true },
    deviceType: String,
    deviceName: String,
    fcmToken: String,
    isActive: { type: Boolean, default: true },
    lastUsedAt: { type: Date, default: Date.now },
  },
  { timestamps: true, collection: 'user_devices' },
);
UserDeviceSchema.index({ userId: 1, deviceId: 1 }, { unique: true });
export const UserDevice = mongoose.model<IUserDevice>('UserDevice', UserDeviceSchema);

export interface IUserPermission extends Document<any> {
  _id: string;
  userId: string;
  permission: string;
}
const UserPermissionSchema = new Schema<IUserPermission>(
  {
    _id: uuid,
    userId: { ...ref('User'), required: true },
    permission: { type: String, required: true },
  },
  { timestamps: true, collection: 'user_permissions' },
);
UserPermissionSchema.index({ userId: 1, permission: 1 }, { unique: true });
export const UserPermission = mongoose.model<IUserPermission>('UserPermission', UserPermissionSchema);

export interface IOtp extends Document<any> {
  _id: string;
  identifier: string;
  otp: string;
  purpose: string;
  attempts: number;
  maxAttempts: number;
  expiresAt: Date;
  isUsed: boolean;
  usedAt?: Date;
  metadata?: any;
}
const OtpSchema = new Schema<IOtp>(
  {
    _id: uuid,
    identifier: { type: String, required: true },
    otp: { type: String, required: true },
    purpose: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 5 },
    expiresAt: { type: Date, required: true },
    isUsed: { type: Boolean, default: false },
    usedAt: Date,
    metadata: Schema.Types.Mixed,
  },
  { timestamps: true, collection: 'otps' },
);
OtpSchema.index({ identifier: 1, purpose: 1 });
OtpSchema.index({ identifier: 1, otp: 1 });
// OTP rows are short-lived; never let unused codes accumulate.
OtpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const Otp = mongoose.model<IOtp>('Otp', OtpSchema);

export interface IMerchant extends Document<any> {
  _id: string;
  companyName: string;
  tradeName?: string;
  businessType?: string;
  registrationNumber: string;
  taxId?: string;
  website?: string;
  email?: string;
  phone: string;
  alternatePhone?: string;
  logo?: string;
  address?: string;
  city: string;
  district: string;
  division: string;
  postalCode?: string;
  googleMapsLink?: string;
  latitude?: number;
  longitude?: number;
  deliveryArea?: IDeliveryAreaSnapshot;
  verificationStatus: string;
  verifiedAt?: Date;
  verifiedBy?: string;
  rejectionReason?: string;
  isActive: boolean;
  codEnabled: boolean;
  codLimit?: number;
  /** Commercial credit hold â€” blocks CREDIT bookings until finance clears it. */
  creditHold?: boolean;
  creditHoldReason?: string;
  /** Parent account for multi-brand / group hierarchies. */
  parentMerchantId?: string;
  /** Internal account manager (User) owning the relationship. */
  accountManagerId?: string;
  deletedAt?: Date;
}
const MerchantSchema = new Schema<IMerchant>(
  {
    _id: uuid,
    companyName: { type: String, required: true },
    tradeName: String,
    businessType: String,
    registrationNumber: { type: String, unique: true, required: true },
    taxId: String,
    website: String,
    email: String,
    phone: { type: String, required: true },
    alternatePhone: String,
    logo: String,
    address: String,
    city: { type: String, required: true },
    district: { type: String, required: true },
    division: { type: String, required: true },
    postalCode: String,
    googleMapsLink: String,
    latitude: Number,
    longitude: Number,
    deliveryArea: deliveryAreaSchema,
    verificationStatus: { type: String, enum: Object.values(MerchantVerificationStatus), default: 'PENDING' },
    verifiedAt: Date,
    verifiedBy: String,
    rejectionReason: String,
    isActive: { type: Boolean, default: true },
    codEnabled: { type: Boolean, default: true },
    codLimit: Number,
    creditHold: { type: Boolean, default: false },
    creditHoldReason: String,
    parentMerchantId: { ...ref('Merchant') },
    accountManagerId: { ...ref('User') },
    deletedAt: Date,
  },
  { timestamps: true, collection: 'merchants' },
);
MerchantSchema.index({ district: 1 });
MerchantSchema.index({ verificationStatus: 1 });
MerchantSchema.index({ city: 1 });
export const Merchant = mongoose.model<IMerchant>('Merchant', MerchantSchema);

export interface IMerchantStaff extends Document<any> {
  _id: string;
  merchantId: string;
  userId: string;
  role: string;
  permissions: string[];
  isActive: boolean;
}
const MerchantStaffSchema = new Schema<IMerchantStaff>(
  {
    _id: uuid,
    merchantId: { ...ref('Merchant'), required: true },
    userId: { ...ref('User'), required: true },
    role: { type: String, required: true },
    permissions: [{ type: String }],
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'merchant_staff' },
);
MerchantStaffSchema.index({ merchantId: 1, userId: 1 }, { unique: true });
export const MerchantStaff = mongoose.model<IMerchantStaff>('MerchantStaff', MerchantStaffSchema);

export interface IMerchantDocument extends Document<any> {
  _id: string;
  merchantId: string;
  documentType: string;
  documentUrl: string;
  verified: boolean;
  verifiedAt?: Date;
  verifiedBy?: string;
}
const MerchantDocumentSchema = new Schema<IMerchantDocument>(
  {
    _id: uuid,
    merchantId: { ...ref('Merchant'), required: true },
    documentType: { type: String, required: true },
    documentUrl: { type: String, required: true },
    verified: { type: Boolean, default: false },
    verifiedAt: Date,
    verifiedBy: String,
  },
  { timestamps: true, collection: 'merchant_documents' },
);
export const MerchantDocument = mongoose.model<IMerchantDocument>('MerchantDocument', MerchantDocumentSchema);

export interface IMerchantPricing extends Document<any> {
  _id: string;
  merchantId: string;
  zoneType: string;
  weightMin: number;
  weightMax: number;
  basePrice: number;
  additionalWeightPrice?: number;
  codFeePct?: number;
  isActive: boolean;
  priority: number;
  /** `RATE_CARD` rows are managed by contract activation and removed on termination. */
  source?: 'MANUAL' | 'RATE_CARD';
  rateCardId?: string;
}
const MerchantPricingSchema = new Schema<IMerchantPricing>(
  {
    _id: uuid,
    merchantId: { ...ref('Merchant'), required: true },
    zoneType: { type: String, required: true },
    weightMin: { type: Number, required: true },
    weightMax: { type: Number, required: true },
    basePrice: { type: Number, required: true },
    additionalWeightPrice: Number,
    codFeePct: Number,
    isActive: { type: Boolean, default: true },
    priority: { type: Number, default: 0 },
    source: { type: String, enum: ['MANUAL', 'RATE_CARD'], default: 'MANUAL' },
    rateCardId: String,
  },
  { timestamps: true, collection: 'merchant_pricing' },
);
MerchantPricingSchema.index({ merchantId: 1, zoneType: 1, isActive: 1 });
export const MerchantPricing = mongoose.model<IMerchantPricing>('MerchantPricing', MerchantPricingSchema);

/**
 * Reusable commercial rate card. A rate card groups zone/weight-band prices
 * that can be attached to a merchant contract; activating a contract syncs
 * the rules into `MerchantPricing`, which the quote/booking engine already
 * consumes â€” one pricing path, no parallel calculation.
 */
export interface IRateCardRule {
  zoneType: string;
  weightMin: number;
  weightMax: number;
  basePrice: number;
  additionalWeightPrice?: number;
  codFeePct?: number;
  priority?: number;
}

export interface IRateCard extends Document<any> {
  _id: string;
  name: string;
  description?: string;
  status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
  effectiveFrom?: Date;
  effectiveTo?: Date;
  currency: string;
  discountPct?: number;
  minCharge?: number;
  rules: IRateCardRule[];
  createdBy?: string;
  updatedBy?: string;
}

const RateCardRuleSchema = new Schema<IRateCardRule>(
  {
    zoneType: { type: String, required: true },
    weightMin: { type: Number, required: true, default: 0 },
    weightMax: { type: Number, required: true },
    basePrice: { type: Number, required: true },
    additionalWeightPrice: Number,
    codFeePct: Number,
    priority: { type: Number, default: 0 },
  },
  { _id: false },
);

const RateCardSchema = new Schema<IRateCard>(
  {
    _id: uuid,
    name: { type: String, required: true },
    description: String,
    status: { type: String, enum: ['DRAFT', 'ACTIVE', 'ARCHIVED'], default: 'DRAFT' },
    effectiveFrom: Date,
    effectiveTo: Date,
    currency: { type: String, default: 'BDT' },
    discountPct: Number,
    minCharge: Number,
    rules: { type: [RateCardRuleSchema], default: [] },
    createdBy: { ...ref('User') },
    updatedBy: { ...ref('User') },
  },
  { timestamps: true, collection: 'rate_cards' },
);
RateCardSchema.index({ status: 1 });
RateCardSchema.index({ name: 1 });
export const RateCard = mongoose.model<IRateCard>('RateCard', RateCardSchema);

export type MerchantContractStatus = 'DRAFT' | 'PENDING_SIGNATURE' | 'ACTIVE' | 'EXPIRED' | 'TERMINATED';
export type MerchantPaymentTerms = 'PREPAID' | 'NET_7' | 'NET_15' | 'NET_30' | 'NET_45' | 'NET_60';

export interface IMerchantContract extends Document<any> {
  _id: string;
  contractNumber: string;
  merchantId: string;
  title: string;
  status: MerchantContractStatus;
  startDate: Date;
  endDate?: Date;
  autoRenew: boolean;
  paymentTerms: MerchantPaymentTerms;
  creditLimit: number;
  billingCycle: 'WEEKLY' | 'MONTHLY';
  volumeCommitment?: number;
  discountPct?: number;
  rateCardId?: string;
  documentUrl?: string;
  notes?: string;
  signedAt?: Date;
  signedBy?: string;
  terminatedAt?: Date;
  terminationReason?: string;
  createdBy?: string;
  updatedBy?: string;
}

const MerchantContractSchema = new Schema<IMerchantContract>(
  {
    _id: uuid,
    contractNumber: { type: String, unique: true, required: true },
    merchantId: { ...ref('Merchant'), required: true },
    title: { type: String, required: true },
    status: {
      type: String,
      enum: ['DRAFT', 'PENDING_SIGNATURE', 'ACTIVE', 'EXPIRED', 'TERMINATED'],
      default: 'DRAFT',
    },
    startDate: { type: Date, required: true },
    endDate: Date,
    autoRenew: { type: Boolean, default: false },
    paymentTerms: {
      type: String,
      enum: ['PREPAID', 'NET_7', 'NET_15', 'NET_30', 'NET_45', 'NET_60'],
      default: 'PREPAID',
    },
    creditLimit: { type: Number, default: 0, min: 0 },
    billingCycle: { type: String, enum: ['WEEKLY', 'MONTHLY'], default: 'MONTHLY' },
    volumeCommitment: Number,
    discountPct: Number,
    rateCardId: { ...ref('RateCard') },
    documentUrl: String,
    notes: String,
    signedAt: Date,
    signedBy: { ...ref('User') },
    terminatedAt: Date,
    terminationReason: String,
    createdBy: { ...ref('User') },
    updatedBy: { ...ref('User') },
  },
  { timestamps: true, collection: 'merchant_contracts' },
);
MerchantContractSchema.index({ merchantId: 1, status: 1 });
MerchantContractSchema.index({ endDate: 1 });
export const MerchantContract = mongoose.model<IMerchantContract>('MerchantContract', MerchantContractSchema);

/** CRM timeline entry for a merchant account (calls, meetings, notes, complaints). */
export interface ICrmActivity extends Document<any> {
  _id: string;
  merchantId: string;
  type: 'CALL' | 'EMAIL' | 'MEETING' | 'NOTE' | 'COMPLAINT' | 'FOLLOW_UP';
  subject: string;
  body?: string;
  outcome?: string;
  contactName?: string;
  contactPhone?: string;
  followUpAt?: Date;
  createdBy: string;
  updatedBy?: string;
}

const CrmActivitySchema = new Schema<ICrmActivity>(
  {
    _id: uuid,
    merchantId: { ...ref('Merchant'), required: true },
    type: {
      type: String,
      enum: ['CALL', 'EMAIL', 'MEETING', 'NOTE', 'COMPLAINT', 'FOLLOW_UP'],
      default: 'NOTE',
    },
    subject: { type: String, required: true },
    body: String,
    outcome: String,
    contactName: String,
    contactPhone: String,
    followUpAt: Date,
    createdBy: { ...ref('User'), required: true },
    updatedBy: { ...ref('User') },
  },
  { timestamps: true, collection: 'crm_activities' },
);
CrmActivitySchema.index({ merchantId: 1, createdAt: -1 });
CrmActivitySchema.index({ followUpAt: 1 });
export const CrmActivity = mongoose.model<ICrmActivity>('CrmActivity', CrmActivitySchema);

export interface IPricingRule extends Document<any> {
  _id: string;
  name: string;
  type: string;
  baseRate: number;
  perUnitRate: number;
  minCharge: number;
  maxCharge?: number;
  zones: string[];
  isActive: boolean;
  priority: number;
  description?: string;
}
const PricingRuleSchema = new Schema<IPricingRule>(
  {
    _id: uuid,
    name: { type: String, required: true },
    type: { type: String, enum: Object.values(PricingType), required: true },
    baseRate: { type: Number, required: true },
    perUnitRate: { type: Number, default: 0 },
    minCharge: { type: Number, default: 0 },
    maxCharge: Number,
    zones: [{ type: String }],
    isActive: { type: Boolean, default: true },
    priority: { type: Number, default: 0 },
    description: String,
  },
  { timestamps: true, collection: 'pricing_rules' },
);
PricingRuleSchema.index({ type: 1, isActive: 1 });
PricingRuleSchema.index({ isActive: 1, priority: 1 });
export const PricingRule = mongoose.model<IPricingRule>('PricingRule', PricingRuleSchema);

export interface ICommissionRule extends Document<any> {
  _id: string;
  name: string;
  type: 'DELIVERY_FEE' | 'COD_FEE' | 'RIDER_COMMISSION' | 'VALUE_ADDED';
  rate: number;
  scope: 'ALL' | 'PREMIUM' | 'BULK' | 'STANDARD';
  minAmount?: number;
  maxAmount?: number;
  isActive: boolean;
}
const CommissionRuleSchema = new Schema<ICommissionRule>(
  {
    _id: uuid,
    name: { type: String, required: true },
    type: { type: String, enum: ['DELIVERY_FEE', 'COD_FEE', 'RIDER_COMMISSION', 'VALUE_ADDED'], required: true },
    rate: { type: Number, required: true },
    scope: { type: String, enum: ['ALL', 'PREMIUM', 'BULK', 'STANDARD'], default: 'ALL' },
    minAmount: { type: Number, default: 0 },
    maxAmount: Number,
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'commission_rules' },
);
CommissionRuleSchema.index({ type: 1, isActive: 1 });
export const CommissionRule = mongoose.model<ICommissionRule>('CommissionRule', CommissionRuleSchema);

/**
 * Rider commission by weight bracket.
 *
 * The applicable amounts are snapshotted onto the parcel at booking time and
 * locked for the delivering rider when the parcel is received at a hub
 * (`riderCommissionStatus: CONFIRMED`). Admin / Super Admin / Support manage
 * these rules and may override a parcel's fixed commission with a reason.
 */
export interface IRiderCommissionRule extends Document<any> {
  _id: string;
  name: string;
  /** Which task the rule prices. */
  taskType: 'PICKUP' | 'DELIVERY';
  /** Weight bracket start (kg, inclusive). */
  weightMin: number;
  /** Weight bracket end (kg, inclusive). Null = open-ended. */
  weightMax?: number | null;
  /** Flat amount per parcel inside the bracket (à§³). */
  baseAmount: number;
  /** Extra amount per kg above weightMin (à§³). */
  perKgAmount?: number;
  /** Percentage of the collected COD paid to the delivering rider. */
  codCommissionPct?: number;
  /** Flat bonus when the destination zone is REMOTE (à§³). */
  remoteBonus?: number;
  priority: number;
  isActive: boolean;
  createdBy?: string;
  updatedBy?: string;
}
const RiderCommissionRuleSchema = new Schema<IRiderCommissionRule>(
  {
    _id: uuid,
    name: { type: String, required: true },
    taskType: { type: String, enum: ['PICKUP', 'DELIVERY'], required: true },
    weightMin: { type: Number, required: true, default: 0 },
    weightMax: Number,
    baseAmount: { type: Number, required: true, default: 0 },
    perKgAmount: Number,
    codCommissionPct: Number,
    remoteBonus: Number,
    priority: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    createdBy: String,
    updatedBy: String,
  },
  { timestamps: true, collection: 'rider_commission_rules' },
);
RiderCommissionRuleSchema.index({ taskType: 1, isActive: 1, priority: 1 });
export const RiderCommissionRule = mongoose.model<IRiderCommissionRule>('RiderCommissionRule', RiderCommissionRuleSchema);

export interface IApiKey extends Document<any> {
  _id: string;
  merchantId: string;
  /** Plaintext key. Only present on legacy rows and the create response; never queried. */
  key?: string;
  /** sha256(key) hex digest â€” the only field authentication ever looks up. */
  keyHash?: string;
  label: string;
  permissions: string[];
  lastUsedAt?: Date;
  expiresAt?: Date;
  isActive: boolean;
}
const ApiKeySchema = new Schema<IApiKey>(
  {
    _id: uuid,
    merchantId: { ...ref('Merchant'), required: true },
    // Optional + sparse: after the hash migration rows store only keyHash.
    key: { type: String, unique: true, sparse: true },
    // sha256(key) â€” authentication queries `{ keyHash, isActive: true }`,
    // which is served by the unique keyHash_1 index below.
    keyHash: { type: String, unique: true, sparse: true },
    label: { type: String, required: true },
    permissions: [{ type: String }],
    lastUsedAt: Date,
    expiresAt: Date,
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'api_keys' },
);
export const ApiKey = mongoose.model<IApiKey>('ApiKey', ApiKeySchema);

export interface IWebhook extends Document<any> {
  _id: string;
  merchantId: string;
  url: string;
  secret: string;
  events: string[];
  retryCount: number;
  timeoutMs: number;
  isActive: boolean;
  lastTriggeredAt?: Date;
  lastFailedAt?: Date;
}
const WebhookSchema = new Schema<IWebhook>(
  {
    _id: uuid,
    merchantId: { ...ref('Merchant'), required: true },
    url: { type: String, required: true },
    secret: { type: String, required: true },
    events: [{ type: String }],
    retryCount: { type: Number, default: 3 },
    timeoutMs: { type: Number, default: 5000 },
    isActive: { type: Boolean, default: true },
    lastTriggeredAt: Date,
    lastFailedAt: Date,
  },
  { timestamps: true, collection: 'webhooks' },
);
export const Webhook = mongoose.model<IWebhook>('Webhook', WebhookSchema);

export interface IWebhookDelivery extends Document<any> {
  _id: string;
  webhookId: string;
  event: string;
  payload: any;
  responseCode?: number;
  responseBody?: string;
  status: string;
  attempt: number;
  deliveredAt?: Date;
  error?: string;
}
const WebhookDeliverySchema = new Schema<IWebhookDelivery>(
  {
    _id: uuid,
    webhookId: { ...ref('Webhook'), required: true },
    event: { type: String, required: true },
    payload: Schema.Types.Mixed,
    responseCode: Number,
    responseBody: String,
    status: { type: String, required: true },
    attempt: { type: Number, default: 1 },
    deliveredAt: Date,
    error: String,
  },
  { timestamps: true, collection: 'webhook_deliveries' },
);
WebhookDeliverySchema.index({ webhookId: 1 });
WebhookDeliverySchema.index({ status: 1 });
// Delivery attempts are diagnostic data: keep 30 days, then expire.
WebhookDeliverySchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 3600 });
export const WebhookDelivery = mongoose.model<IWebhookDelivery>('WebhookDelivery', WebhookDeliverySchema);

export interface IOutboxEvent extends Document<any> {
  _id: string;
  eventName: string;
  aggregateId: string;
  aggregateType: string;
  payload: any;
  correlationId?: string;
  causationId?: string;
  occurredAt: Date;
  status: string;
  attempts: number;
  availableAt: Date;
  lastError?: string;
  publishedAt?: Date;
}
const OutboxEventSchema = new Schema<IOutboxEvent>(
  {
    _id: uuid,
    eventName: { type: String, required: true },
    aggregateId: { type: String, required: true },
    aggregateType: { type: String, required: true },
    payload: Schema.Types.Mixed,
    correlationId: String,
    causationId: String,
    occurredAt: { type: Date, required: true },
    status: { type: String, default: 'PENDING' },
    attempts: { type: Number, default: 0 },
    availableAt: { type: Date, default: Date.now },
    lastError: String,
    publishedAt: Date,
  },
  { timestamps: true, collection: 'outbox_events' },
);
OutboxEventSchema.index({ status: 1, availableAt: 1 });
OutboxEventSchema.index({ aggregateType: 1, aggregateId: 1 });
// Published events are retained for a week for replay/debugging.
OutboxEventSchema.index({ publishedAt: 1 }, { expireAfterSeconds: 7 * 24 * 3600 });
export const OutboxEvent = mongoose.model<IOutboxEvent>('OutboxEvent', OutboxEventSchema);

export interface IUploadedFile extends Document<any> {
  _id: string;
  ownerId: string;
  purpose: string;
  url: string;
  publicId: string;
  /** CLOUDINARY (default for rows written before LOCAL storage existed) or LOCAL. */
  storage?: string;
  resourceType: string;
  mimeType: string;
  size: number;
  originalName?: string;
  checksum: string;
  status: string;
  deletedAt?: Date;
  deletedById?: string;
}
const UploadedFileSchema = new Schema<IUploadedFile>(
  {
    _id: uuid,
    ownerId: { ...ref('User'), required: true },
    purpose: { type: String, required: true },
    url: { type: String, required: true },
    publicId: { type: String, required: true, unique: true },
    storage: { type: String, enum: ['CLOUDINARY', 'LOCAL'], default: 'CLOUDINARY' },
    resourceType: { type: String, default: 'image' },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    originalName: String,
    checksum: { type: String, required: true },
    status: { type: String, default: 'ACTIVE' },
    deletedAt: Date,
    deletedById: String,
  },
  { timestamps: true, collection: 'uploaded_files' },
);
UploadedFileSchema.index({ ownerId: 1, createdAt: -1 });
UploadedFileSchema.index({ purpose: 1 });
UploadedFileSchema.index({ status: 1 });
export const UploadedFile = mongoose.model<IUploadedFile>('UploadedFile', UploadedFileSchema);

export interface ICustomerAddress extends Document<any> {
  _id: string;
  userId: string;
  label?: string;
  fullName: string;
  phone: string;
  alternatePhone?: string;
  address: string;
  city: string;
  district: string;
  division: string;
  postalCode?: string;
  latitude?: number;
  longitude?: number;
  googleMapsLink?: string;
  deliveryArea?: IDeliveryAreaSnapshot;
  isDefault: boolean;
  isActive: boolean;
  deletedAt?: Date;
}
const CustomerAddressSchema = new Schema<ICustomerAddress>(
  {
    _id: uuid,
    userId: { type: String, required: true },
    label: String,
    fullName: { type: String, required: true },
    phone: { type: String, required: true },
    alternatePhone: String,
    address: { type: String, required: true },
    city: { type: String, required: true },
    district: { type: String, required: true },
    division: { type: String, required: true },
    postalCode: String,
    latitude: Number,
    longitude: Number,
    googleMapsLink: String,
    deliveryArea: deliveryAreaSchema,
    isDefault: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    deletedAt: Date,
  },
  { timestamps: true, collection: 'customer_addresses' },
);
export const CustomerAddress = mongoose.model<ICustomerAddress>('CustomerAddress', CustomerAddressSchema);

/**
 * Persistent recipient preferences used as the default when a customer books a
 * parcel. Per-parcel delivery options can still override these values after
 * booking (before the parcel leaves for delivery).
 */
export interface IDeliveryPreference extends Document<any> {
  _id: string;
  userId: string;
  preference: 'DOOR' | 'SAFE_PLACE' | 'NEIGHBOUR' | 'PICKUP_SHOP';
  safePlaceInstructions?: string;
  propertyPhotoUrl?: string;
  preferredNeighbourName?: string;
  preferredNeighbourPhone?: string;
  preferredNeighbourConsentAt?: Date;
  preferredPickupShopId?: string;
  defaultInstructions?: string;
  avoidTimeSlots: string[];
  notifications: {
    push: boolean;
    sms: boolean;
    email: boolean;
    whatsapp: boolean;
  };
  language: 'en' | 'bn';
  updatedBy?: string;
}
const DeliveryPreferenceSchema = new Schema<IDeliveryPreference>(
  {
    _id: uuid,
    userId: { ...ref('User'), unique: true, required: true },
    preference: {
      type: String,
      enum: ['DOOR', 'SAFE_PLACE', 'NEIGHBOUR', 'PICKUP_SHOP'],
      default: 'DOOR',
    },
    safePlaceInstructions: String,
    propertyPhotoUrl: String,
    preferredNeighbourName: String,
    preferredNeighbourPhone: String,
    preferredNeighbourConsentAt: Date,
    preferredPickupShopId: String,
    defaultInstructions: String,
    avoidTimeSlots: { type: [String], default: [] },
    notifications: {
      push: { type: Boolean, default: true },
      sms: { type: Boolean, default: true },
      email: { type: Boolean, default: true },
      whatsapp: { type: Boolean, default: false },
    },
    language: { type: String, enum: ['en', 'bn'], default: 'en' },
    updatedBy: String,
  },
  { timestamps: true, collection: 'delivery_preferences' },
);
export const DeliveryPreference = mongoose.model<IDeliveryPreference>(
  'DeliveryPreference',
  DeliveryPreferenceSchema,
);

export interface IRider extends Document<any> {
  _id: string;
  userId: string;
  hubId?: string;
  status: string;
  phone: string;
  alternatePhone?: string;
  vehicleType?: string;
  vehicleRegNo?: string;
  drivingLicense?: string;
  nidNumber?: string;
  dateOfBirth?: Date;
  emergencyContact?: string;
  currentLatitude?: number;
  currentLongitude?: number;
  lastLocationUpdate?: Date;
  isVerified: boolean;
  verifiedAt?: Date;
  rating: number;
  totalDeliveries: number;
  totalEarnings: number;
  isActive: boolean;
  maxConcurrentDeliveries: number;
  settings?: Record<string, any>;
  profilePhoto?: string;
  gender?: string;
  bloodGroup?: string;
  division?: string;
  district?: string;
  thana?: string;
  area?: string;
  permanentAddress?: string;
  deliveryArea?: IDeliveryAreaSnapshot;
  kycStatus?: string;
  kycSubmittedAt?: Date;
  kycRejectedReason?: string;
  nidPhoto?: string;
  nidExpiry?: Date;
  licensePhoto?: string;
  licenseExpiry?: Date;
  backgroundCheckStatus?: string;
  onboardingDate?: Date;
  contractAccepted?: boolean;
  vehicleBrand?: string;
  vehicleModel?: string;
  vehicleColor?: string;
  vehiclePhoto?: string;
  vehicleInsuranceExpiry?: Date;
  helmetProvided?: boolean;
  deliveryBagProvided?: boolean;
  bKashNumber?: string;
  nagadNumber?: string;
  bankAccountHolder?: string;
  bankName?: string;
  bankAccountNo?: string;
  bankBranch?: string;
  bankRoutingNo?: string;
  preferredPayoutMethod?: string;
  payoutDay?: string;
  serviceDistricts?: string[];
  preferredHubIds?: string[];
  shift?: string;
  maxDailyDeliveries?: number;
  deliveryRadiusKm?: number;
  deletedAt?: Date;
}
const RiderSchema = new Schema<IRider>(
  {
    _id: uuid,
    userId: { ...ref('User'), unique: true, required: true },
    hubId: String,
    status: { type: String, enum: Object.values(RiderStatus), default: 'OFFLINE' },
    phone: { type: String, required: true },
    alternatePhone: String,
    vehicleType: String,
    vehicleRegNo: String,
    drivingLicense: String,
    nidNumber: { type: String, unique: true, sparse: true },
    dateOfBirth: Date,
    emergencyContact: String,
    currentLatitude: Number,
    currentLongitude: Number,
    lastLocationUpdate: Date,
    isVerified: { type: Boolean, default: false },
    verifiedAt: Date,
    rating: { type: Number, default: 0 },
    totalDeliveries: { type: Number, default: 0 },
    totalEarnings: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    deletedAt: Date,
    maxConcurrentDeliveries: { type: Number, default: 10 },
    settings: { type: Object, default: {} },
    profilePhoto: String,
    gender: String,
    bloodGroup: String,
    division: String,
    district: String,
    thana: String,
    area: String,
    permanentAddress: String,
    deliveryArea: deliveryAreaSchema,
    kycStatus: { type: String, default: 'PENDING' },
    kycSubmittedAt: Date,
    kycRejectedReason: String,
    nidPhoto: String,
    nidExpiry: Date,
    licensePhoto: String,
    licenseExpiry: Date,
    backgroundCheckStatus: { type: String, default: 'PENDING' },
    onboardingDate: Date,
    contractAccepted: { type: Boolean, default: false },
    vehicleBrand: String,
    vehicleModel: String,
    vehicleColor: String,
    vehiclePhoto: String,
    vehicleInsuranceExpiry: Date,
    helmetProvided: { type: Boolean, default: false },
    deliveryBagProvided: { type: Boolean, default: false },
    bKashNumber: String,
    nagadNumber: String,
    bankAccountHolder: String,
    bankName: String,
    bankAccountNo: String,
    bankBranch: String,
    bankRoutingNo: String,
    preferredPayoutMethod: { type: String, default: 'BKASH' },
    payoutDay: String,
    serviceDistricts: [{ type: String }],
    preferredHubIds: [{ type: String }],
    shift: { type: String, default: 'FULL_TIME' },
    maxDailyDeliveries: Number,
    deliveryRadiusKm: Number,
  },
  { timestamps: true, collection: 'riders' },
);
RiderSchema.index({ hubId: 1 });
RiderSchema.index({ status: 1 });
RiderSchema.index({ currentLatitude: 1, currentLongitude: 1 });
export const Rider = mongoose.model<IRider>('Rider', RiderSchema);

export interface IRiderAttendance extends Document<any> {
  _id: string;
  riderId: string;
  date: Date;
  checkIn?: Date;
  checkOut?: Date;
  status: string;
  locationCheckIn?: string;
  locationCheckOut?: string;
  notes?: string;
}
const RiderAttendanceSchema = new Schema<IRiderAttendance>(
  {
    _id: uuid,
    riderId: { ...ref('Rider'), required: true },
    date: { type: Date, required: true },
    checkIn: Date,
    checkOut: Date,
    status: { type: String, required: true },
    locationCheckIn: String,
    locationCheckOut: String,
    notes: String,
  },
  { timestamps: true, collection: 'rider_attendance' },
);
RiderAttendanceSchema.index({ riderId: 1, date: 1 }, { unique: true });
export const RiderAttendance = mongoose.model<IRiderAttendance>('RiderAttendance', RiderAttendanceSchema);

/**
 * Back-office staff attendance (hub, operations, admin, finance, support).
 * Riders keep using `rider_attendance`; customers and merchants have no
 * attendance surface.
 */
export interface IStaffAttendance extends Document<any> {
  _id: string;
  userId: string;
  role: string;
  date: Date;
  checkIn?: Date;
  checkOut?: Date;
  status: string;
  locationCheckIn?: string;
  locationCheckOut?: string;
  notes?: string;
}
const StaffAttendanceSchema = new Schema<IStaffAttendance>(
  {
    _id: uuid,
    userId: { ...ref('User'), required: true },
    role: { type: String, required: true },
    date: { type: Date, required: true },
    checkIn: Date,
    checkOut: Date,
    status: { type: String, required: true },
    locationCheckIn: String,
    locationCheckOut: String,
    notes: String,
  },
  { timestamps: true, collection: 'staff_attendance' },
);
StaffAttendanceSchema.index({ userId: 1, date: 1 }, { unique: true });
export const StaffAttendance = mongoose.model<IStaffAttendance>('StaffAttendance', StaffAttendanceSchema);

export interface IRiderEarning extends Document<any> {
  _id: string;
  riderId: string;
  type: string;
  amount: number;
  parcelId?: string;
  description?: string;
  status: string;
}
const RiderEarningSchema = new Schema<IRiderEarning>(
  {
    _id: uuid,
    riderId: { ...ref('Rider'), required: true },
    type: { type: String, required: true },
    amount: { type: Number, required: true },
    parcelId: String,
    description: String,
    status: { type: String, required: true },
  },
  { timestamps: true, collection: 'rider_earnings' },
);
RiderEarningSchema.index({ riderId: 1 });
RiderEarningSchema.index({ status: 1 });
export const RiderEarning = mongoose.model<IRiderEarning>('RiderEarning', RiderEarningSchema);

export interface IRiderIncentive extends Document<any> {
  _id: string;
  riderId: string;
  type: string;
  amount: number;
  criteria?: any;
  achievedAt?: Date;
  settled: boolean;
  settledAt?: Date;
}
const RiderIncentiveSchema = new Schema<IRiderIncentive>(
  {
    _id: uuid,
    riderId: { ...ref('Rider'), required: true },
    type: { type: String, required: true },
    amount: { type: Number, required: true },
    criteria: Schema.Types.Mixed,
    achievedAt: Date,
    settled: { type: Boolean, default: false },
    settledAt: Date,
  },
  { timestamps: true, collection: 'rider_incentives' },
);
export const RiderIncentive = mongoose.model<IRiderIncentive>('RiderIncentive', RiderIncentiveSchema);

export interface IRiderPenalty extends Document<any> {
  _id: string;
  riderId: string;
  reason: string;
  amount: number;
  description?: string;
  waived: boolean;
  waivedBy?: string;
  waivedAt?: Date;
}
const RiderPenaltySchema = new Schema<IRiderPenalty>(
  {
    _id: uuid,
    riderId: { ...ref('Rider'), required: true },
    reason: { type: String, required: true },
    amount: { type: Number, required: true },
    description: String,
    waived: { type: Boolean, default: false },
    waivedBy: String,
    waivedAt: Date,
  },
  { timestamps: true, collection: 'rider_penalties' },
);
export const RiderPenalty = mongoose.model<IRiderPenalty>('RiderPenalty', RiderPenaltySchema);

export interface IRiderPerformance extends Document<any> {
  _id: string;
  riderId: string;
  totalDeliveries: number;
  successfulDeliveries: number;
  failedDeliveries: number;
  onTimeDeliveries: number;
  avgDeliveryTime?: number;
  rating: number;
  totalDistance: number;
  totalEarnings: number;
  periodStart: Date;
  periodEnd: Date;
  metrics?: any;
}
const RiderPerformanceSchema = new Schema<IRiderPerformance>(
  {
    _id: uuid,
    riderId: { ...ref('Rider'), unique: true, required: true },
    totalDeliveries: { type: Number, default: 0 },
    successfulDeliveries: { type: Number, default: 0 },
    failedDeliveries: { type: Number, default: 0 },
    onTimeDeliveries: { type: Number, default: 0 },
    avgDeliveryTime: Number,
    rating: { type: Number, default: 0 },
    totalDistance: { type: Number, default: 0 },
    totalEarnings: { type: Number, default: 0 },
    periodStart: { type: Date, required: true },
    periodEnd: { type: Date, required: true },
    metrics: Schema.Types.Mixed,
  },
  { timestamps: true, collection: 'rider_performance' },
);
export const RiderPerformance = mongoose.model<IRiderPerformance>('RiderPerformance', RiderPerformanceSchema);

export interface IRiderWallet extends Document<any> {
  _id: string;
  riderId: string;
  balance: number;
  totalEarned: number;
  totalWithdrawn: number;
  /** Cash collected on behalf of the company and not yet deposited (liability). */
  codBalance: number;
  codDeposited: number;
  lastTransactionAt?: Date;
}
const RiderWalletSchema = new Schema<IRiderWallet>(
  {
    _id: uuid,
    riderId: { ...ref('Rider'), unique: true, required: true },
    balance: { type: Number, default: 0 },
    totalEarned: { type: Number, default: 0 },
    totalWithdrawn: { type: Number, default: 0 },
    codBalance: { type: Number, default: 0 },
    codDeposited: { type: Number, default: 0 },
    lastTransactionAt: Date,
  },
  { timestamps: true, collection: 'rider_wallets' },
);
export const RiderWallet = mongoose.model<IRiderWallet>('RiderWallet', RiderWalletSchema);

export interface IRiderWalletTransaction extends Document<any> {
  _id: string;
  walletId: string;
  type: string;
  amount: number;
  balanceAfter: number;
  reference?: string;
  description?: string;
  status: string;
}
const RiderWalletTransactionSchema = new Schema<IRiderWalletTransaction>(
  {
    _id: uuid,
    walletId: { ...ref('RiderWallet'), required: true },
    type: { type: String, required: true },
    amount: { type: Number, required: true },
    balanceAfter: { type: Number, required: true },
    reference: String,
    description: String,
    status: { type: String, required: true },
  },
  { timestamps: true, collection: 'rider_wallet_transactions' },
);
export const RiderWalletTransaction = mongoose.model<IRiderWalletTransaction>(
  'RiderWalletTransaction',
  RiderWalletTransactionSchema,
);

export interface IRiderWithdrawal extends Document<any> {
  _id: string;
  riderId: string;
  amount: number;
  method: string;
  account: string;
  status: string;
  note?: string;
  processedBy?: string;
  processedAt?: Date;
}
const RiderWithdrawalSchema = new Schema<IRiderWithdrawal>(
  {
    _id: uuid,
    riderId: { ...ref('Rider'), required: true },
    amount: { type: Number, required: true },
    method: { type: String, required: true },
    account: { type: String, required: true },
    status: { type: String, default: 'PENDING' },
    note: String,
    processedBy: String,
    processedAt: Date,
  },
  { timestamps: true, collection: 'rider_withdrawals' },
);
RiderWithdrawalSchema.index({ riderId: 1 });
RiderWithdrawalSchema.index({ status: 1 });
export const RiderWithdrawal = mongoose.model<IRiderWithdrawal>('RiderWithdrawal', RiderWithdrawalSchema);

export interface IHub extends Document<any> {
  _id: string;
  name: string;
  code: string;
  type: string;
  address: string;
  city: string;
  district: string;
  division: string;
  postalCode?: string;
  latitude?: number;
  longitude?: number;
  deliveryArea?: IDeliveryAreaSnapshot;
  phone: string;
  email?: string;
  capacity?: number;
  isActive: boolean;
  parentHubId?: string;
  deletedAt?: Date;
}
const HubSchema = new Schema<IHub>(
  {
    _id: uuid,
    name: { type: String, required: true },
    code: { type: String, unique: true, required: true },
    type: { type: String, enum: Object.values(HubType), required: true },
    address: { type: String, required: true },
    city: { type: String, required: true },
    district: { type: String, required: true },
    division: { type: String, required: true },
    postalCode: String,
    latitude: Number,
    longitude: Number,
    deliveryArea: deliveryAreaSchema,
    phone: { type: String, required: true },
    email: String,
    capacity: Number,
    isActive: { type: Boolean, default: true },
    deletedAt: Date,
    parentHubId: String,
  },
  { timestamps: true, collection: 'hubs' },
);
HubSchema.index({ type: 1 });
HubSchema.index({ district: 1 });
export const Hub = mongoose.model<IHub>('Hub', HubSchema);

export interface IHubInventory extends Document<any> {
  _id: string;
  hubId: string;
  date: Date;
  totalInbound: number;
  totalOutbound: number;
  totalOnHand: number;
  totalSorted: number;
  totalReturned: number;
  capacityUtilization?: number;
}
const HubInventorySchema = new Schema<IHubInventory>(
  {
    _id: uuid,
    hubId: { ...ref('Hub'), required: true },
    date: { type: Date, required: true },
    totalInbound: { type: Number, default: 0 },
    totalOutbound: { type: Number, default: 0 },
    totalOnHand: { type: Number, default: 0 },
    totalSorted: { type: Number, default: 0 },
    totalReturned: { type: Number, default: 0 },
    capacityUtilization: Number,
  },
  { timestamps: true, collection: 'hub_inventory' },
);
HubInventorySchema.index({ hubId: 1, date: 1 }, { unique: true });
export const HubInventory = mongoose.model<IHubInventory>('HubInventory', HubInventorySchema);

export interface IPickupZone extends Document<any> {
  _id: string;
  hubId: string;
  name: string;
  districts: string[];
  postalCodes: string[];
  isActive: boolean;
}
const PickupZoneSchema = new Schema<IPickupZone>(
  {
    _id: uuid,
    hubId: { ...ref('Hub'), required: true },
    name: { type: String, required: true },
    districts: [{ type: String }],
    postalCodes: [{ type: String }],
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'pickup_zones' },
);
export const PickupZone = mongoose.model<IPickupZone>('PickupZone', PickupZoneSchema);

export interface IDeliveryZone extends Document<any> {
  _id: string;
  hubId: string;
  name: string;
  districts: string[];
  postalCodes: string[];
  isActive: boolean;
}
const DeliveryZoneSchema = new Schema<IDeliveryZone>(
  {
    _id: uuid,
    hubId: { ...ref('Hub'), required: true },
    name: { type: String, required: true },
    districts: [{ type: String }],
    postalCodes: [{ type: String }],
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'delivery_zones' },
);
export const DeliveryZone = mongoose.model<IDeliveryZone>('DeliveryZone', DeliveryZoneSchema);

/**
 * Non-cancelled parcel statuses for the partial unique index below.
 *
 * MongoDB partial-filter expressions do NOT support `$ne` (index creation
 * fails with "Expression not supported in partial index"), so the
 * "status != CANCELLED" condition is expressed as an explicit `$in` list,
 * derived from ParcelStatus so newly added statuses stay covered.
 */
const NON_CANCELLED_PARCEL_STATUSES = Object.values(ParcelStatus).filter(
  (status) => status !== ParcelStatus.CANCELLED,
);

export interface IParcel extends Document<any> {
  _id: string;
  trackingNumber: string;
  merchantId: string;
  userId?: string;
  merchantOrderId?: string;
  organizationId?: string;
  franchiseId?: string;
  originBranchId?: string;
  currentBranchId?: string;
  status: string;
  priority: string;
  senderName: string;
  senderPhone: string;
  senderAddress?: string;
  senderLatitude?: number;
  senderLongitude?: number;
  storeId?: string;
  recipientName: string;
  recipientPhone: string;
  recipientAltPhone?: string;
  /** Linked customer account for receiver-wallet COD settlement, when available. */
  recipientUserId?: string;
  recipientAddress: string;
  recipientCity: string;
  recipientDistrict: string;
  recipientDivision: string;
  recipientPostalCode?: string;
  /** Display names of the verified delivery hierarchy (optional for legacy parcels). */
  recipientUpazila?: string;
  recipientThana?: string;
  recipientArea?: string;
  /** Stable delivery-area ids. These are the source of truth for availability + pricing. */
  recipientDivisionId?: string;
  recipientDistrictId?: string;
  recipientUpazilaId?: string;
  recipientThanaId?: string;
  recipientAreaId?: string;
  recipientZoneId?: string;
  /** Pricing zone code/type derived from the verified area at booking time. */
  recipientZoneCode?: string;
  recipientZoneType?: string;
  recipientLatitude?: number;
  recipientLongitude?: number;
  /** Audit trail for the receiver identity confirmation shown at booking. */
  receiverIdentityConfirmedAt?: Date;
  receiverIdentityConfirmedBy?: string;
  weight: number;
  length?: number;
  width?: number;
  height?: number;
  volumeWeight?: number;
  packageType?: string;
  contents?: string;
  declaredValue: number;
  isFragile: boolean;
  isInsured: boolean;
  insuranceValue?: number;
  insurancePremium?: number;
  codAmount: number;
  codCollection?: number;
  codCollectedAt?: Date;
  codStatus?: string;
  /** CASH (rider) or RECEIVER_WALLET (auto-debit/credit at delivery). */
  codPaymentMethod?: 'CASH' | 'RECEIVER_WALLET';
  codSettledAt?: Date;
  deliveryCharge?: number;
  /** How the sender pays the company charge: wallet at booking or cash to pickup rider. */
  deliveryChargePaymentMethod?: 'WALLET' | 'CASH' | 'CREDIT';
  /** PAID (wallet) â†’ PENDING_PICKUP â†’ COLLECTED â†’ DEPOSIT_PENDING â†’ DEPOSITED/SETTLED. */
  deliveryChargeStatus?: string;
  /** Active merchant contract used when the charge was booked on credit. */
  creditContractId?: string;
  deliveryChargeCollection?: number;
  deliveryChargeCollectedBy?: string;
  deliveryChargeCollectedAt?: Date;
  deliveryChargeDepositedAt?: Date;
  deliveryChargeDepositId?: string;
  codFee?: number;
  vatAmount?: number;
  totalCharge?: number;
  /** Which pricing tier produced the charge (audit trail for disputes). */
  pricingSource?: 'MERCHANT_ZONE' | 'MERCHANT_DEFAULT' | 'GLOBAL_RULE' | 'BUILT_IN';
  discountAmount?: number;
  /** Promotion applied at booking; the code is kept for invoice disputes. */
  promotionCode?: string;
  promotionId?: string;
  promotionDiscount?: number;
  // ---- Rider commission snapshot (fixed at booking, locked at hub receive) ----
  riderPickupCommission?: number;
  riderDeliveryCommission?: number;
  riderCodCommissionPct?: number;
  riderPickupCommissionRuleId?: string;
  riderDeliveryCommissionRuleId?: string;
  riderCommissionStatus?: 'PENDING' | 'CONFIRMED' | 'EARNED';
  riderCommissionOverride?: {
    amount: number;
    previousAmount: number;
    by: string;
    reason: string;
    at: Date;
  };
  paymentMethod?: string; // COD | ONLINE | WALLET | BANK_TRANSFER
  paymentStatus?: string; // UNPAID | PAID | REFUNDED
  paidAt?: Date;
  refundedAt?: Date;
  deliveryNote?: string;
  internalNote?: string;
  /** Recipient-chosen delivery handling before the parcel is delivered. */
  deliveryPreference?: 'DOOR' | 'SAFE_PLACE' | 'NEIGHBOUR' | 'PICKUP_SHOP';
  safePlaceInstructions?: string;
  preferredNeighbourName?: string;
  preferredNeighbourPhone?: string;
  preferredNeighbourConsentAt?: Date;
  deliveryWindowStart?: Date;
  deliveryWindowEnd?: Date;
  deliveryPreferenceUpdatedAt?: Date;
  deliveryPreferenceUpdatedBy?: string;
  redirectCount?: number;
  lastRedirectAt?: Date;
  /** Pickup shop routing (counter delivery / recipient collection). */
  pickupShopId?: string;
  pickupShopCode?: string;
  pickupShopName?: string;
  pickupShopStatus?: 'ASSIGNED' | 'IN_STOCK' | 'COLLECTED' | 'RETURNED';
  pickupShopAssignedAt?: Date;
  pickupShopIntakeAt?: Date;
  pickupShopCollectedAt?: Date;
  pickupShopCollectedBy?: string;
  /** SHA-256 hash of the 6-digit recipient collection code. */
  pickupShopPickupCodeHash?: string;
  pickupShopPickupCodeIssuedAt?: Date;
  deliveryPhoto?: string;
  signature?: string;
  deliveryOtp?: string;
  /** Total failed delivery attempts across all assignments. */
  deliveryAttempts?: number;
  pickupRequestedAt?: Date;
  pickedUpAt?: Date;
  deliveredAt?: Date;
  cancelledAt?: Date;
  returnedAt?: Date;
  expectedDelivery?: Date;
  actualDelivery?: Date;
  pickupRequestId?: string;
  pickupAssignedTo?: string;
  deliveryAssignedTo?: string;
  deliveryLocation?: string;
  deliveryLatitude?: number;
  deliveryLongitude?: number;
  lockerId?: string;
  lockerCode?: string;
  /** Compartment label (e.g. A7) while the parcel is stored in a locker. */
  lockerCompartmentCode?: string;
  /** When the parcel was dropped into the locker. */
  lockerStoredAt?: Date;
  /** Parcel-level locker booking (origin drop + destination pickup). */
  lockerMode?: 'NONE' | 'ORIGIN_ONLY' | 'DESTINATION_ONLY' | 'BOTH';
  originLockerId?: string;
  destinationLockerId?: string;
  originLockerBookingId?: string;
  destinationLockerBookingId?: string;
  lockerFeePayer?: 'SENDER' | 'RECEIVER';
  lockerFeeAmount?: number;
  lockerFeeStatus?: 'NOT_REQUIRED' | 'PENDING' | 'PAID' | 'REFUNDED' | 'FAILED';
  lockerFeePaymentId?: string;
  currentHubId?: string;
  /** Destination hub resolved at booking/sorting time. */
  destinationHubId?: string;
  /** Hub receiving audit (staff + time) recorded on inbound scan. */
  receivedAt?: Date;
  receivedBy?: string;
  /** SLA deadlines (configurable via automation settings). */
  slaPickupDueAt?: Date;
  slaDeliveryDueAt?: Date;
  slaBreached?: boolean;
}
const ParcelSchema = new Schema<IParcel>(
  {
    _id: uuid,
    trackingNumber: { type: String, unique: true, required: true },
    merchantId: { ...ref('Merchant') },
    userId: { type: String },
    merchantOrderId: String,
    organizationId: String,
    franchiseId: String,
    originBranchId: String,
    currentBranchId: String,
    currentHubId: String,
    status: { type: String, enum: Object.values(ParcelStatus), default: 'CREATED' },
    priority: { type: String, enum: Object.values(DeliveryPriority), default: 'STANDARD' },
    senderName: { type: String, required: true },
    senderPhone: { type: String, required: true },
    senderAddress: String,
    senderLatitude: Number,
    senderLongitude: Number,
    storeId: String,
    recipientName: { type: String, required: true },
    recipientPhone: { type: String, required: true },
    recipientAltPhone: String,
    recipientUserId: ref('User'),
    recipientAddress: { type: String, required: true },
    recipientCity: { type: String, required: true },
    recipientDistrict: { type: String, required: true },
    recipientDivision: { type: String, required: true },
    recipientPostalCode: String,
    recipientUpazila: String,
    recipientThana: String,
    recipientArea: String,
    recipientDivisionId: ref('Division'),
    recipientDistrictId: ref('District'),
    recipientUpazilaId: ref('Upazila'),
    recipientThanaId: ref('Thana'),
    recipientAreaId: ref('Area'),
    recipientZoneId: ref('Zone'),
    recipientZoneCode: String,
    recipientZoneType: String,
    recipientLatitude: Number,
    recipientLongitude: Number,
    receiverIdentityConfirmedAt: Date,
    receiverIdentityConfirmedBy: String,
    weight: { type: Number, required: true },
    length: Number,
    width: Number,
    height: Number,
    volumeWeight: Number,
    packageType: String,
    contents: String,
    declaredValue: { type: Number, default: 0 },
    isFragile: { type: Boolean, default: false },
    isInsured: { type: Boolean, default: false },
    insuranceValue: Number,
    insurancePremium: Number,
    codAmount: { type: Number, default: 0 },
    codCollection: Number,
    codCollectedAt: Date,
    codStatus: String,
    codPaymentMethod: String,
    codSettledAt: Date,
    deliveryCharge: Number,
    deliveryChargePaymentMethod: String,
    deliveryChargeStatus: String,
    creditContractId: String,
    deliveryChargeCollection: Number,
    deliveryChargeCollectedBy: String,
    deliveryChargeCollectedAt: Date,
    deliveryChargeDepositedAt: Date,
    deliveryChargeDepositId: String,
    codFee: Number,
    vatAmount: Number,
    totalCharge: Number,
    /** Which pricing tier produced the charge (audit trail for disputes). */
    pricingSource: {
      type: String,
      enum: ['MERCHANT_ZONE', 'MERCHANT_DEFAULT', 'GLOBAL_RULE', 'BUILT_IN'],
    },
    discountAmount: Number,
    promotionCode: String,
    promotionId: String,
    promotionDiscount: Number,
    // ---- Rider commission snapshot (fixed at booking, locked at hub receive) ----
    /** Pickup commission for the pickup rider (fixed at booking). */
    riderPickupCommission: Number,
    /** Delivery commission for the delivering rider (fixed at booking). */
    riderDeliveryCommission: Number,
    /** % of collected COD paid to the delivering rider (rate snapshot). */
    riderCodCommissionPct: Number,
    riderPickupCommissionRuleId: String,
    riderDeliveryCommissionRuleId: String,
    /** PENDING (booked) â†’ CONFIRMED (hub receive) â†’ EARNED (delivery paid). */
    riderCommissionStatus: {
      type: String,
      enum: ['PENDING', 'CONFIRMED', 'EARNED'],
      default: 'PENDING',
    },
    /** Last staff override of the fixed commission (audited reason). */
    riderCommissionOverride: {
      amount: Number,
      previousAmount: Number,
      by: String,
      reason: String,
      at: Date,
    },
    paymentMethod: { type: String, enum: ['COD', 'ONLINE', 'WALLET', 'BANK_TRANSFER'], default: 'COD' },
    paymentStatus: { type: String, enum: ['UNPAID', 'PAID', 'REFUNDED'], default: 'UNPAID' },
    paidAt: Date,
    refundedAt: Date,
    deliveryNote: String,
    internalNote: String,
    deliveryPreference: {
      type: String,
      enum: ['DOOR', 'SAFE_PLACE', 'NEIGHBOUR', 'PICKUP_SHOP'],
      default: 'DOOR',
    },
    safePlaceInstructions: String,
    preferredNeighbourName: String,
    preferredNeighbourPhone: String,
    preferredNeighbourConsentAt: Date,
    deliveryWindowStart: Date,
    deliveryWindowEnd: Date,
    deliveryPreferenceUpdatedAt: Date,
    deliveryPreferenceUpdatedBy: String,
    redirectCount: { type: Number, default: 0 },
    lastRedirectAt: Date,
    pickupShopId: String,
    pickupShopCode: String,
    pickupShopName: String,
    pickupShopStatus: {
      type: String,
      enum: ['ASSIGNED', 'IN_STOCK', 'COLLECTED', 'RETURNED'],
    },
    pickupShopAssignedAt: Date,
    pickupShopIntakeAt: Date,
    pickupShopCollectedAt: Date,
    pickupShopCollectedBy: String,
    pickupShopPickupCodeHash: String,
    pickupShopPickupCodeIssuedAt: Date,
    deliveryPhoto: String,
    signature: String,
    deliveryOtp: String,
    deliveryAttempts: { type: Number, default: 0 },
    pickupRequestedAt: Date,
    pickedUpAt: Date,
    deliveredAt: Date,
    cancelledAt: Date,
    returnedAt: Date,
    expectedDelivery: Date,
    actualDelivery: Date,
    pickupRequestId: String,
    pickupAssignedTo: String,
    deliveryAssignedTo: String,
    deliveryLocation: String,
    deliveryLatitude: Number,
    deliveryLongitude: Number,
    lockerId: String,
    lockerCode: String,
    lockerCompartmentCode: String,
    lockerStoredAt: Date,
    lockerMode: {
      type: String,
      enum: ['NONE', 'ORIGIN_ONLY', 'DESTINATION_ONLY', 'BOTH'],
      default: 'NONE',
    },
    originLockerId: String,
    destinationLockerId: String,
    originLockerBookingId: String,
    destinationLockerBookingId: String,
    lockerFeePayer: { type: String, enum: ['SENDER', 'RECEIVER'] },
    lockerFeeAmount: { type: Number, default: 0 },
    lockerFeeStatus: {
      type: String,
      enum: ['NOT_REQUIRED', 'PENDING', 'PAID', 'REFUNDED', 'FAILED'],
      default: 'NOT_REQUIRED',
    },
    lockerFeePaymentId: String,
    destinationHubId: String,
    receivedAt: Date,
    receivedBy: String,
    slaPickupDueAt: Date,
    slaDeliveryDueAt: Date,
    slaBreached: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'parcels' },
);
ParcelSchema.index({ merchantId: 1 });
ParcelSchema.index({ userId: 1 });
ParcelSchema.index({ status: 1 });
ParcelSchema.index({ recipientPhone: 1 });
ParcelSchema.index({ recipientDistrict: 1 });
ParcelSchema.index({ recipientDistrictId: 1 });
ParcelSchema.index({ recipientAreaId: 1 });
ParcelSchema.index({ recipientZoneId: 1 });
ParcelSchema.index({ currentHubId: 1 });
ParcelSchema.index({ pickupAssignedTo: 1 });
ParcelSchema.index({ deliveryAssignedTo: 1 });
ParcelSchema.index({ createdAt: 1 });
// DB backstop for duplicate merchant order ids: a merchant may not have two
// non-cancelled parcels with the same merchantOrderId. Rows without a string
// merchantOrderId (legacy/manual bookings) are excluded by the partial filter,
// and cancelled parcels may legitimately be rebooked under the same id.
ParcelSchema.index(
  { merchantId: 1, merchantOrderId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      merchantOrderId: { $type: 'string' },
      status: { $in: NON_CANCELLED_PARCEL_STATUSES },
    },
  },
);
ParcelSchema.index({ destinationHubId: 1 });
ParcelSchema.index({ pickupShopId: 1, pickupShopStatus: 1 });
ParcelSchema.index({ slaPickupDueAt: 1 });
ParcelSchema.index({ slaDeliveryDueAt: 1 });
export const Parcel = mongoose.model<IParcel>('Parcel', ParcelSchema);

export interface ITrackingEvent extends Document<any> {
  _id: string;
  parcelId: string;
  status: string;
  location?: string;
  latitude?: number;
  longitude?: number;
  hubId?: string;
  riderId?: string;
  note?: string;
  createdBy?: string;
  photo?: string;
  metadata?: any;
}
const TrackingEventSchema = new Schema<ITrackingEvent>(
  {
    _id: uuid,
    parcelId: { ...ref('Parcel'), required: true },
    status: { type: String, required: true },
    location: String,
    latitude: Number,
    longitude: Number,
    hubId: { type: String, ref: 'Hub' },
    riderId: { type: String, ref: 'Rider' },
    note: String,
    createdBy: String,
    photo: String,
    metadata: Schema.Types.Mixed,
  },
  { timestamps: true, collection: 'tracking_events' },
);
TrackingEventSchema.index({ parcelId: 1 });
TrackingEventSchema.index({ status: 1 });
TrackingEventSchema.index({ createdAt: 1 });
export const TrackingEvent = mongoose.model<ITrackingEvent>('TrackingEvent', TrackingEventSchema);

export interface IScanHistory extends Document<any> {
  _id: string;
  parcelId: string;
  scanType: string;
  scannedBy: string;
  hubId?: string;
  location?: string;
  latitude?: number;
  longitude?: number;
  photo?: string;
  metadata?: any;
}
const ScanHistorySchema = new Schema<IScanHistory>(
  {
    _id: uuid,
    parcelId: { ...ref('Parcel'), required: true },
    scanType: { type: String, required: true },
    scannedBy: { type: String, required: true },
    hubId: String,
    location: String,
    latitude: Number,
    longitude: Number,
    /** Scan evidence photo (compressed data URL or uploaded URL). */
    photo: String,
    metadata: Schema.Types.Mixed,
  },
  { timestamps: true, collection: 'scan_history' },
);
ScanHistorySchema.index({ parcelId: 1 });
ScanHistorySchema.index({ scanType: 1 });
ScanHistorySchema.index({ hubId: 1 });
ScanHistorySchema.index({ scannedBy: 1 });
export const ScanHistory = mongoose.model<IScanHistory>('ScanHistory', ScanHistorySchema);

/**
 * Photo captured automatically from the camera when a parcel code is decoded
 * at a hub. Evidence only: it never changes parcel status or dispatches.
 */
export interface IParcelScanCapture extends Document<any> {
  _id: string;
  parcelId: string;
  trackingNumber: string;
  hubId: string;
  scanEventId: string;
  photoUrl: string;
  scannedBy: string;
  scannedAt: Date;
  latitude?: number;
  longitude?: number;
}
const ParcelScanCaptureSchema = new Schema<IParcelScanCapture>(
  {
    _id: uuid,
    parcelId: { ...ref('Parcel'), required: true },
    trackingNumber: { type: String, required: true },
    hubId: { type: String, ref: 'Hub', required: true },
    scanEventId: { type: String, required: true },
    photoUrl: { type: String, required: true },
    scannedBy: { type: String, required: true },
    scannedAt: { type: Date, required: true },
    latitude: Number,
    longitude: Number,
  },
  { timestamps: true, collection: 'parcel_scan_captures' },
);
ParcelScanCaptureSchema.index({ scanEventId: 1 }, { unique: true });
ParcelScanCaptureSchema.index({ parcelId: 1, scannedAt: -1 });
ParcelScanCaptureSchema.index({ hubId: 1, parcelId: 1, scannedAt: -1 });
export const ParcelScanCapture = mongoose.model<IParcelScanCapture>('ParcelScanCapture', ParcelScanCaptureSchema);

export interface IReturnRequest extends Document<any> {
  _id: string;
  parcelId: string;
  merchantId: string;
  reason: string;
  description?: string;
  requestedBy: string;
  approvedBy?: string;
  status: string;
  returnTrackingNumber?: string;
  returnedAt?: Date;
  notes?: string;
  assignedTo?: string;
  assignedAt?: Date;
  returnAddress?: string;
  returnCity?: string;
  returnDistrict?: string;
  latitude?: number;
  longitude?: number;
  previousStatus?: string;
  decidedBy?: string;
  decidedAt?: Date;
  returnAction?: string;
  refundAmount?: number;
  processedBy?: string;
  processedAt?: Date;
  /** Return delivery charge per company policy (deducted from settlements). */
  returnCharge?: number;
  /** Return completion proof. */
  proofPhoto?: string;
  proofSignature?: string;
}
const ReturnRequestSchema = new Schema<IReturnRequest>(
  {
    _id: uuid,
    parcelId: { ...ref('Parcel'), unique: true, required: true },
    merchantId: { ...ref('Merchant') },
    reason: { type: String, required: true },
    description: String,
    requestedBy: { type: String, required: true },
    approvedBy: String,
    status: { type: String, required: true },
    returnTrackingNumber: String,
    returnedAt: Date,
    notes: String,
    assignedTo: String,
    assignedAt: Date,
    returnAddress: String,
    returnCity: String,
    returnDistrict: String,
    latitude: Number,
    longitude: Number,
    previousStatus: String,
    decidedBy: String,
    decidedAt: Date,
    returnAction: String,
    refundAmount: Number,
    processedBy: String,
    processedAt: Date,
    /** Return delivery charge per company policy (deducted from settlements). */
    returnCharge: Number,
    /** Return completion proof. */
    proofPhoto: String,
    proofSignature: String,
  },
  { timestamps: true, collection: 'return_requests' },
);
ReturnRequestSchema.index({ merchantId: 1 });
ReturnRequestSchema.index({ status: 1 });
ReturnRequestSchema.index({ assignedTo: 1 });
export const ReturnRequest = mongoose.model<IReturnRequest>('ReturnRequest', ReturnRequestSchema);

export interface IPickupRequest extends Document<any> {
  _id: string;
  merchantId?: string;
  source?: 'MERCHANT' | 'CUSTOMER' | 'LOCKER';
  customerId?: string;
  /** Set when the pickup is from a locker (origin collection or overdue return). */
  lockerId?: string;
  lockerBookingId?: string;
  lockerName?: string;
  lockerCompartmentCode?: string;
  /** True for an overdue destination-locker parcel being returned to the hub. */
  returnToHub?: boolean;
  senderName?: string;
  senderPhone?: string;
  storeId?: string;
  storeName?: string;
  requestNumber: string;
  status: string;
  /** Recurring schedule that generated this request, when applicable. */
  pickupScheduleId?: string;
  pickupDate: Date;
  pickupTimeSlot?: string;
  address: string;
  city: string;
  district: string;
  instructions?: string;
  latitude?: number;
  longitude?: number;
  deliveryArea?: IDeliveryAreaSnapshot;
  totalParcels: number;
  collectedParcels: number;
  assignedTo?: string;
  completedAt?: Date;
  /** Pickup attempt log (each visit / failure reason). */
  attempts?: IPickupAttempt[];
  /** How many times the pickup was rescheduled. */
  rescheduleCount?: number;
  lastRescheduledAt?: Date;
  /** Rider rejection info (drives auto-reassignment). */
  rejectedBy?: string;
  rejectedReason?: string;
  rejectedAt?: Date;
}
export interface IPickupAttempt {
  at: Date;
  by?: string;
  result: 'SUCCESS' | 'FAILED' | 'NO_ANSWER' | 'CLOSED' | 'RESCHEDULED';
  reason?: string;
  note?: string;
}
const PickupRequestSchema = new Schema<IPickupRequest>(
  {
    _id: uuid,
    merchantId: ref('Merchant'),
    source: { type: String, enum: ['MERCHANT', 'CUSTOMER', 'LOCKER'], default: 'MERCHANT' },
    customerId: String,
    lockerId: String,
    lockerBookingId: String,
    lockerName: String,
    lockerCompartmentCode: String,
    returnToHub: { type: Boolean, default: false },
    senderName: String,
    senderPhone: String,
    storeId: String,
    storeName: String,
    requestNumber: { type: String, unique: true, required: true },
    status: { type: String, required: true },
    pickupScheduleId: String,
    pickupDate: { type: Date, required: true },
    pickupTimeSlot: String,
    address: { type: String, required: true },
    city: { type: String, required: true },
    district: { type: String, required: true },
    instructions: String,
    latitude: Number,
    longitude: Number,
    deliveryArea: deliveryAreaSchema,
    totalParcels: { type: Number, default: 0 },
    collectedParcels: { type: Number, default: 0 },
    assignedTo: String,
    completedAt: Date,
    attempts: [
      new Schema<IPickupAttempt>(
        {
          at: { type: Date, required: true },
          by: String,
          result: { type: String, enum: ['SUCCESS', 'FAILED', 'NO_ANSWER', 'CLOSED', 'RESCHEDULED'], required: true },
          reason: String,
          note: String,
        },
        { _id: false },
      ),
    ],
    rescheduleCount: { type: Number, default: 0 },
    lastRescheduledAt: Date,
    rejectedBy: String,
    rejectedReason: String,
    rejectedAt: Date,
  },
  { timestamps: true, collection: 'pickup_requests' },
);
PickupRequestSchema.index({ merchantId: 1 });
PickupRequestSchema.index({ customerId: 1 });
PickupRequestSchema.index({ assignedTo: 1 });
PickupRequestSchema.index({ status: 1 });
PickupRequestSchema.index({ pickupDate: 1 });
export const PickupRequest = mongoose.model<IPickupRequest>('PickupRequest', PickupRequestSchema);

/**
 * Recurring pickup schedule. The scheduler creates a normal PickupRequest when
 * nextRunAt is due, so riders and hub staff use the existing pickup workflow.
 */
export interface IPickupSchedule extends Document<any> {
  _id: string;
  merchantId?: string;
  customerId?: string;
  source: 'MERCHANT' | 'CUSTOMER';
  storeId?: string;
  storeName?: string;
  senderName?: string;
  senderPhone?: string;
  address: string;
  city: string;
  district: string;
  latitude?: number;
  longitude?: number;
  deliveryArea?: IDeliveryAreaSnapshot;
  instructions?: string;
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  daysOfWeek: number[];
  dayOfMonth?: number;
  pickupTimeSlot: string;
  startDate: Date;
  endDate?: Date;
  status: 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'CANCELLED';
  lastRunAt?: Date;
  nextRunAt?: Date;
  runCount: number;
  notes?: string;
  createdBy?: string;
}
const PickupScheduleSchema = new Schema<IPickupSchedule>(
  {
    _id: uuid,
    merchantId: ref('Merchant'),
    customerId: String,
    source: { type: String, enum: ['MERCHANT', 'CUSTOMER'], default: 'MERCHANT' },
    storeId: String,
    storeName: String,
    senderName: String,
    senderPhone: String,
    address: { type: String, required: true },
    city: { type: String, required: true },
    district: { type: String, required: true },
    latitude: Number,
    longitude: Number,
    deliveryArea: deliveryAreaSchema,
    instructions: String,
    frequency: { type: String, enum: ['DAILY', 'WEEKLY', 'MONTHLY'], required: true },
    daysOfWeek: { type: [Number], default: [] },
    dayOfMonth: Number,
    pickupTimeSlot: { type: String, required: true },
    startDate: { type: Date, required: true },
    endDate: Date,
    status: { type: String, enum: ['ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED'], default: 'ACTIVE' },
    lastRunAt: Date,
    nextRunAt: Date,
    runCount: { type: Number, default: 0 },
    notes: String,
    createdBy: String,
  },
  { timestamps: true, collection: 'pickup_schedules' },
);
PickupScheduleSchema.index({ merchantId: 1, status: 1 });
PickupScheduleSchema.index({ customerId: 1, status: 1 });
PickupScheduleSchema.index({ status: 1, nextRunAt: 1 });
export const PickupSchedule = mongoose.model<IPickupSchedule>('PickupSchedule', PickupScheduleSchema);

export interface IPickupAssignment extends Document<any> {
  _id: string;
  pickupRequestId: string;
  riderId: string;
  assignedBy: string;
  status: string;
  notes?: string;
}
const PickupAssignmentSchema = new Schema<IPickupAssignment>(
  {
    _id: uuid,
    pickupRequestId: { ...ref('PickupRequest'), required: true },
    riderId: { ...ref('Rider'), required: true },
    assignedBy: { type: String, required: true },
    status: { type: String, required: true },
    notes: String,
  },
  { timestamps: true, collection: 'pickup_assignments' },
);
export const PickupAssignment = mongoose.model<IPickupAssignment>('PickupAssignment', PickupAssignmentSchema);

export interface IDeliveryAssignment extends Document<any> {
  _id: string;
  parcelId: string;
  riderId: string;
  assignedBy: string;
  status: string;
  routeOrder?: number;
  estimatedDistance?: number;
  estimatedDuration?: number;
  actualDistance?: number;
  startedAt?: Date;
  deliveredAt?: Date;
  notes?: string;
  otpCode?: string;
  otpVerified: boolean;
  otpExpiresAt?: Date;
  otpAttempts: number;
  deliveryAttempts: number;
  signature?: string;
  deliveryPhoto?: string;
  deliveryLocation?: string;
  deliveryLatitude?: number;
  deliveryLongitude?: number;
  failReason?: string;
  /** Rider task lifecycle (accept/reject before start). */
  acceptedAt?: Date;
  rejectedAt?: Date;
  rejectedReason?: string;
}
const DeliveryAssignmentSchema = new Schema<IDeliveryAssignment>(
  {
    _id: uuid,
    parcelId: { ...ref('Parcel'), required: true },
    riderId: { ...ref('Rider'), required: true },
    assignedBy: { type: String, required: true },
    status: { type: String, required: true },
    routeOrder: Number,
    estimatedDistance: Number,
    estimatedDuration: Number,
    actualDistance: Number,
    startedAt: Date,
    deliveredAt: Date,
    notes: String,
    otpCode: String,
    otpVerified: { type: Boolean, default: false },
    otpExpiresAt: Date,
    otpAttempts: { type: Number, default: 0 },
    deliveryAttempts: { type: Number, default: 0 },
    signature: String,
    deliveryPhoto: String,
    deliveryLocation: String,
    deliveryLatitude: Number,
    deliveryLongitude: Number,
    failReason: String,
    acceptedAt: Date,
    rejectedAt: Date,
    rejectedReason: String,
  },
  { timestamps: true, collection: 'delivery_assignments' },
);
DeliveryAssignmentSchema.index({ riderId: 1 });
DeliveryAssignmentSchema.index({ parcelId: 1 });
DeliveryAssignmentSchema.index({ status: 1 });
// Hard DB guarantee against duplicate active assignments: at most one row per
// parcel may sit in ASSIGNED or IN_TRANSIT. Historical/closed rows are
// excluded via the partial filter, so the index can be added to live data.
DeliveryAssignmentSchema.index(
  { parcelId: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ['ASSIGNED', 'IN_TRANSIT'] } } },
);
export const DeliveryAssignment = mongoose.model<IDeliveryAssignment>('DeliveryAssignment', DeliveryAssignmentSchema);

export interface IManifest extends Document<any> {
  _id: string;
  manifestNumber: string;
  sourceHubId: string;
  destinationHubId: string;
  status: string;
  totalParcels: number;
  totalWeight: number;
  dispatchedBy: string;
  receivedBy?: string;
  dispatchedAt?: Date;
  receivedAt?: Date;
  verifiedAt?: Date;
  tripDistance?: number;
  vehicleInfo?: string;
  driverInfo?: string;
  notes?: string;
}
const ManifestSchema = new Schema<IManifest>(
  {
    _id: uuid,
    manifestNumber: { type: String, unique: true, required: true },
    sourceHubId: { ...ref('Hub'), required: true },
    destinationHubId: { ...ref('Hub'), required: true },
    status: { type: String, required: true },
    totalParcels: { type: Number, default: 0 },
    totalWeight: { type: Number, default: 0 },
    dispatchedBy: { type: String, required: true },
    receivedBy: String,
    dispatchedAt: Date,
    receivedAt: Date,
    verifiedAt: Date,
    tripDistance: Number,
    vehicleInfo: String,
    driverInfo: String,
    notes: String,
  },
  { timestamps: true, collection: 'manifests' },
);
ManifestSchema.index({ sourceHubId: 1 });
ManifestSchema.index({ destinationHubId: 1 });
ManifestSchema.index({ status: 1 });
export const Manifest = mongoose.model<IManifest>('Manifest', ManifestSchema);

export interface IManifestParcel extends Document<any> {
  _id: string;
  manifestId: string;
  parcelId: string;
  status: string;
  notes?: string;
}
const ManifestParcelSchema = new Schema<IManifestParcel>(
  {
    _id: uuid,
    manifestId: { ...ref('Manifest'), required: true },
    parcelId: { ...ref('Parcel'), required: true },
    status: { type: String, required: true },
    notes: String,
  },
  { timestamps: true, collection: 'manifest_parcels' },
);
ManifestParcelSchema.index({ manifestId: 1, parcelId: 1 }, { unique: true });
export const ManifestParcel = mongoose.model<IManifestParcel>('ManifestParcel', ManifestParcelSchema);

export interface IHubTransfer extends Document<any> {
  _id: string;
  parcelId: string;
  sourceHubId: string;
  destinationHubId: string;
  status: string;
  transferType: string;
  manifestId?: string;
}
const HubTransferSchema = new Schema<IHubTransfer>(
  {
    _id: uuid,
    parcelId: { ...ref('Parcel'), required: true },
    sourceHubId: { ...ref('Hub'), required: true },
    destinationHubId: { ...ref('Hub'), required: true },
    status: { type: String, required: true },
    transferType: { type: String, required: true },
    manifestId: String,
  },
  { timestamps: true, collection: 'hub_transfers' },
);
export const HubTransfer = mongoose.model<IHubTransfer>('HubTransfer', HubTransferSchema);

export interface IParcelLocker extends Document<any> {
  _id: string;
  code: string;
  name: string;
  address: string;
  city: string;
  district: string;
  division: string;
  postalCode?: string;
  latitude?: number;
  longitude?: number;
  deliveryArea?: IDeliveryAreaSnapshot;
  status: string;
  totalSlots: number;
  availableSlots: number;
  occupiedSlots: number;
  reservedSlots: number;
  /** Flat locker service fee per parcel leg (0 = free). */
  lockerFee: number;
  temperature?: string;
  isActive: boolean;
  lastPingAt?: Date;
  /** Hashed long-lived key used by the paired smart-locker display. */
  kioskKeyHash?: string;
  kioskKeyIssuedAt?: Date;
  /** Hashed 6-digit staff PIN for kiosk drop-off / maintenance actions. */
  kioskStaffPinHash?: string;
  /** Staff PIN waiting to become active when the pairing code is redeemed. */
  pendingStaffPinHash?: string;
  /** One-time pairing code hash (short lived). */
  pairingCodeHash?: string;
  pairingCodeExpiresAt?: Date;
}
const ParcelLockerSchema = new Schema<IParcelLocker>(
  {
    _id: uuid,
    code: { type: String, unique: true, required: true },
    name: { type: String, required: true },
    address: { type: String, required: true },
    city: { type: String, required: true },
    district: { type: String, required: true },
    division: { type: String, required: true },
    postalCode: String,
    latitude: Number,
    longitude: Number,
    deliveryArea: deliveryAreaSchema,
    status: { type: String, enum: Object.values(LockerStatus), default: 'AVAILABLE' },
    totalSlots: { type: Number, required: true },
    availableSlots: { type: Number, default: 0 },
    occupiedSlots: { type: Number, default: 0 },
    reservedSlots: { type: Number, default: 0 },
    lockerFee: { type: Number, default: 0, min: 0 },
    temperature: String,
    isActive: { type: Boolean, default: true },
    lastPingAt: Date,
    kioskKeyHash: { type: String, select: false },
    kioskKeyIssuedAt: Date,
    kioskStaffPinHash: { type: String, select: false },
    pendingStaffPinHash: { type: String, select: false },
    pairingCodeHash: { type: String, select: false },
    pairingCodeExpiresAt: Date,
  },
  { timestamps: true, collection: 'parcel_lockers' },
);
ParcelLockerSchema.index({ district: 1 });
export const ParcelLocker = mongoose.model<IParcelLocker>('ParcelLocker', ParcelLockerSchema);

export interface ILockerCompartment extends Document<any> {
  _id: string;
  lockerId: string;
  code: string;
  size: string;
  status: string;
  occupiedBy?: string;
  /** Booking that currently holds this compartment before physical drop-off. */
  reservedBy?: string;
  reservedAt?: Date;
  reservationExpiresAt?: Date;
  openedAt?: Date;
  closedAt?: Date;
  temperature?: number;
  isActive: boolean;
}
const LockerCompartmentSchema = new Schema<ILockerCompartment>(
  {
    _id: uuid,
    lockerId: { ...ref('ParcelLocker'), required: true },
    code: { type: String, required: true },
    size: { type: String, required: true },
    status: { type: String, enum: Object.values(LockerStatus), default: 'AVAILABLE' },
    occupiedBy: String,
    reservedBy: String,
    reservedAt: Date,
    reservationExpiresAt: Date,
    openedAt: Date,
    closedAt: Date,
    temperature: Number,
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'locker_compartments' },
);
LockerCompartmentSchema.index({ lockerId: 1, code: 1 }, { unique: true });
export const LockerCompartment = mongoose.model<ILockerCompartment>('LockerCompartment', LockerCompartmentSchema);

export interface ILockerAccessLog extends Document<any> {
  _id: string;
  lockerId: string;
  compartmentId?: string;
  accessType: string;
  accessedBy?: string;
  status: string;
  otpUsed?: string;
  metadata?: any;
}
const LockerAccessLogSchema = new Schema<ILockerAccessLog>(
  {
    _id: uuid,
    lockerId: { ...ref('ParcelLocker'), required: true },
    compartmentId: String,
    accessType: { type: String, required: true },
    accessedBy: String,
    status: { type: String, required: true },
    otpUsed: String,
    metadata: Schema.Types.Mixed,
  },
  { timestamps: true, collection: 'locker_access_logs' },
);
LockerAccessLogSchema.index({ lockerId: 1, status: 1, createdAt: -1 });
export const LockerAccessLog = mongoose.model<ILockerAccessLog>('LockerAccessLog', LockerAccessLogSchema);

// ============================================
// PICKUP SHOP NETWORK (parcel shops / collection points)
// ============================================
export interface IPickupShop extends Document<any> {
  _id: string;
  code: string;
  name: string;
  legalName?: string;
  contactName: string;
  contactPhone: string;
  email?: string;
  address: string;
  city: string;
  district: string;
  division: string;
  postalCode?: string;
  latitude?: number;
  longitude?: number;
  deliveryArea?: IDeliveryAreaSnapshot;
  openingHours?: string;
  holidays?: { date: string; reason?: string }[];
  capacity: number;
  maxHoldDays: number;
  commissionRate: number;
  status: 'ACTIVE' | 'PAUSED' | 'CLOSED';
  isActive: boolean;
  notes?: string;
  lastIntakeAt?: Date;
  lastCollectionAt?: Date;
}

const PickupShopSchema = new Schema<IPickupShop>(
  {
    _id: uuid,
    code: { type: String, required: true },
    name: { type: String, required: true },
    legalName: String,
    contactName: { type: String, required: true },
    contactPhone: { type: String, required: true },
    email: String,
    address: { type: String, required: true },
    city: { type: String, required: true },
    district: { type: String, required: true },
    division: { type: String, required: true },
    postalCode: String,
    latitude: Number,
    longitude: Number,
    deliveryArea: deliveryAreaSchema,
    openingHours: String,
    holidays: [{ _id: false, date: String, reason: String }],
    capacity: { type: Number, default: 50, min: 1 },
    maxHoldDays: { type: Number, default: 7, min: 1 },
    commissionRate: { type: Number, default: 0, min: 0, max: 100 },
    status: { type: String, enum: ['ACTIVE', 'PAUSED', 'CLOSED'], default: 'ACTIVE' },
    isActive: { type: Boolean, default: true },
    notes: String,
    lastIntakeAt: Date,
    lastCollectionAt: Date,
  },
  { timestamps: true, collection: 'pickup_shops' },
);
PickupShopSchema.index({ district: 1, city: 1 });
PickupShopSchema.index({ status: 1, isActive: 1 });
PickupShopSchema.index({ code: 1 }, { unique: true });
export const PickupShop = mongoose.model<IPickupShop>('PickupShop', PickupShopSchema);

export interface IPickupShopScan extends Document<any> {
  _id: string;
  shopId: string;
  parcelId: string;
  trackingNumber: string;
  action: 'INTAKE' | 'COLLECTION' | 'RETURN' | 'STOCK_COUNT';
  scannedBy: string;
  idVerified?: boolean;
  idType?: string;
  idNumberMasked?: string;
  pickupCodeUsed?: boolean;
  /** COD cash taken over the counter on collection (0 / absent for prepaid). */
  codAmount?: number;
  notes?: string;
  latitude?: number;
  longitude?: number;
  scannedAt: Date;
}

const PickupShopScanSchema = new Schema<IPickupShopScan>(
  {
    _id: uuid,
    shopId: { ...ref('PickupShop'), required: true },
    parcelId: { ...ref('Parcel'), required: true },
    trackingNumber: { type: String, required: true },
    action: { type: String, required: true },
    scannedBy: { ...ref('User'), required: true },
    idVerified: Boolean,
    idType: String,
    idNumberMasked: String,
    pickupCodeUsed: Boolean,
    codAmount: Number,
    notes: String,
    latitude: Number,
    longitude: Number,
    scannedAt: { type: Date, default: Date.now },
  },
  { timestamps: true, collection: 'pickup_shop_scans' },
);
PickupShopScanSchema.index({ shopId: 1, scannedAt: -1 });
PickupShopScanSchema.index({ parcelId: 1, scannedAt: -1 });
PickupShopScanSchema.index({ trackingNumber: 1 });
export const PickupShopScan = mongoose.model<IPickupShopScan>('PickupShopScan', PickupShopScanSchema);

// ============================================
// LOCKER BOOKING (parcel-level origin / destination leg)
// ============================================
export interface ILockerBooking extends Document<any> {
  _id: string;
  bookingNumber: string;
  parcelId: string;
  lockerId: string;
  merchantId?: string;
  userId?: string;
  createdBy?: string;
  direction: 'ORIGIN_DROP' | 'DESTINATION_PICKUP';
  payer: 'SENDER' | 'RECEIVER';
  feeAmount: number;
  paymentStatus: 'NOT_REQUIRED' | 'PENDING' | 'PAID' | 'REFUNDED' | 'FAILED';
  paymentId?: string;
  size: string;
  compartmentId?: string;
  compartmentCode?: string;
  status: 'RESERVED' | 'AWAITING_DROP' | 'STORED' | 'COLLECTED' | 'CANCELLED' | 'EXPIRED' | 'RETURNED';
  /** Sender drop-off PIN (hash only). */
  dropCodeHash?: string;
  /** Recipient pickup PIN (hash only; generated at destination store time). */
  pickupCodeHash?: string;
  /** One-time rider authorization code (hash only). */
  authCodeHash?: string;
  authCodeExpiresAt?: Date;
  holdExpiresAt?: Date;
  /** Recipient pickup deadline once the parcel is stored at the destination. */
  pickupDeadlineAt?: Date;
  /** Return-to-hub pickup task created after the deadline. */
  returnTaskId?: string;
  storedAt?: Date;
  collectedAt?: Date;
  returnedAt?: Date;
  cancelledAt?: Date;
  riderId?: string;
  metadata?: any;
}

const LockerBookingSchema = new Schema<ILockerBooking>(
  {
    _id: uuid,
    bookingNumber: { type: String, unique: true, required: true },
    parcelId: { ...ref('Parcel'), required: true },
    lockerId: { ...ref('ParcelLocker'), required: true },
    merchantId: ref('Merchant'),
    userId: String,
    createdBy: String,
    direction: { type: String, enum: ['ORIGIN_DROP', 'DESTINATION_PICKUP'], required: true },
    payer: { type: String, enum: ['SENDER', 'RECEIVER'], default: 'SENDER' },
    feeAmount: { type: Number, default: 0, min: 0 },
    paymentStatus: {
      type: String,
      enum: ['NOT_REQUIRED', 'PENDING', 'PAID', 'REFUNDED', 'FAILED'],
      default: 'NOT_REQUIRED',
    },
    paymentId: String,
    size: { type: String, enum: ['SMALL', 'MEDIUM', 'LARGE', 'XLARGE'], required: true },
    compartmentId: String,
    compartmentCode: String,
    status: {
      type: String,
      enum: ['RESERVED', 'AWAITING_DROP', 'STORED', 'COLLECTED', 'CANCELLED', 'EXPIRED', 'RETURNED'],
      default: 'RESERVED',
    },
    dropCodeHash: { type: String, select: false },
    pickupCodeHash: { type: String, select: false },
    authCodeHash: { type: String, select: false },
    authCodeExpiresAt: Date,
    holdExpiresAt: Date,
    pickupDeadlineAt: Date,
    returnTaskId: String,
    storedAt: Date,
    collectedAt: Date,
    returnedAt: Date,
    cancelledAt: Date,
    riderId: String,
    metadata: Schema.Types.Mixed,
  },
  { timestamps: true, collection: 'locker_bookings' },
);
LockerBookingSchema.index({ parcelId: 1, direction: 1 }, { unique: true });
LockerBookingSchema.index({ lockerId: 1, status: 1 });
LockerBookingSchema.index({ status: 1, holdExpiresAt: 1 });
LockerBookingSchema.index({ status: 1, direction: 1, pickupDeadlineAt: 1 });
LockerBookingSchema.index({ merchantId: 1, createdAt: -1 });
export const LockerBooking = mongoose.model<ILockerBooking>('LockerBooking', LockerBookingSchema);

export interface IMerchantWallet extends Document<any> {
  _id: string;
  merchantId: string;
  balance: number;
  pendingBalance: number;
  totalCodCollected: number;
  totalSettled: number;
  totalCharges: number;
  lastTransactionAt?: Date;
}
const MerchantWalletSchema = new Schema<IMerchantWallet>(
  {
    _id: uuid,
    merchantId: { ...ref('Merchant'), unique: true, required: true },
    balance: { type: Number, default: 0 },
    pendingBalance: { type: Number, default: 0 },
    totalCodCollected: { type: Number, default: 0 },
    totalSettled: { type: Number, default: 0 },
    totalCharges: { type: Number, default: 0 },
    lastTransactionAt: Date,
  },
  { timestamps: true, collection: 'merchant_wallets' },
);
export const MerchantWallet = mongoose.model<IMerchantWallet>('MerchantWallet', MerchantWalletSchema);

export interface IMerchantWalletTransaction extends Document<any> {
  _id: string;
  walletId: string;
  type: string;
  amount: number;
  balanceAfter: number;
  reference?: string;
  description?: string;
  status: string;
}
const MerchantWalletTransactionSchema = new Schema<IMerchantWalletTransaction>(
  {
    _id: uuid,
    walletId: { ...ref('MerchantWallet'), required: true },
    type: { type: String, required: true },
    amount: { type: Number, required: true },
    balanceAfter: { type: Number, required: true },
    reference: String,
    description: String,
    status: { type: String, required: true },
  },
  { timestamps: true, collection: 'merchant_wallet_transactions' },
);
export const MerchantWalletTransaction = mongoose.model<IMerchantWalletTransaction>(
  'MerchantWalletTransaction',
  MerchantWalletTransactionSchema,
);

export interface ISettlement extends Document<any> {
  _id: string;
  settlementNumber: string;
  merchantId: string;
  periodStart: Date;
  periodEnd: Date;
  totalParcels: number;
  totalCodAmount: number;
  totalDeliveryCharge: number;
  totalCodFee: number;
  totalVat: number;
  totalDiscount: number;
  netAmount: number;
  status: string;
  approvedBy?: string;
  approvedAt?: Date;
  processedBy?: string;
  processedAt?: Date;
  paymentMethod?: string;
  paymentReference?: string;
  notes?: string;
  /** Authorized return charges deducted from the payable amount. */
  returnCharges?: number;
  /** Manual adjustments (credit positive / debit negative) with descriptions. */
  adjustments?: ISettlementAdjustment[];
  /** Sum of partial payouts recorded against this settlement. */
  paidAmount?: number;
  /** netAmount - paidAmount, kept for fast payout screens. */
  remainingAmount?: number;
  /** Blocks new payouts while a merchant dispute is open. */
  disputeHold?: boolean;
}
export interface ISettlementAdjustment {
  amount: number;
  reason: string;
  addedBy?: string;
  at?: Date;
}
const SettlementSchema = new Schema<ISettlement>(
  {
    _id: uuid,
    settlementNumber: { type: String, unique: true, required: true },
    merchantId: { ...ref('Merchant'), required: true },
    periodStart: { type: Date, required: true },
    periodEnd: { type: Date, required: true },
    totalParcels: { type: Number, default: 0 },
    totalCodAmount: { type: Number, default: 0 },
    totalDeliveryCharge: { type: Number, default: 0 },
    totalCodFee: { type: Number, default: 0 },
    totalVat: { type: Number, default: 0 },
    totalDiscount: { type: Number, default: 0 },
    netAmount: { type: Number, default: 0 },
    status: { type: String, enum: Object.values(SettlementStatus), default: 'PENDING' },
    approvedBy: String,
    approvedAt: Date,
    processedBy: String,
    processedAt: Date,
    paymentMethod: String,
    paymentReference: String,
    notes: String,
    returnCharges: { type: Number, default: 0 },
    paidAmount: { type: Number, default: 0 },
    remainingAmount: { type: Number, default: 0 },
    disputeHold: { type: Boolean, default: false },
    adjustments: [
      new Schema<ISettlementAdjustment>(
        {
          amount: { type: Number, required: true },
          reason: { type: String, required: true },
          addedBy: String,
          at: Date,
        },
        { _id: false },
      ),
    ],
  },
  { timestamps: true, collection: 'settlements' },
);
SettlementSchema.index({ merchantId: 1 });
SettlementSchema.index({ status: 1 });
// One settlement per merchant per exact period: a concurrency-safe guard
// against duplicate payables from overlapping cycle runs.
SettlementSchema.index({ merchantId: 1, periodStart: 1, periodEnd: 1 }, { unique: true });
export const Settlement = mongoose.model<ISettlement>('Settlement', SettlementSchema);

export interface ISettlementParcel extends Document<any> {
  _id: string;
  settlementId: string;
  parcelId: string;
  codAmount: number;
  deliveryCharge: number;
  codFee: number;
  vatAmount: number;
  netAmount: number;
}
const SettlementParcelSchema = new Schema<ISettlementParcel>(
  {
    _id: uuid,
    settlementId: { ...ref('Settlement'), required: true },
    parcelId: { ...ref('Parcel'), required: true },
    codAmount: { type: Number, default: 0 },
    deliveryCharge: { type: Number, default: 0 },
    codFee: { type: Number, default: 0 },
    vatAmount: { type: Number, default: 0 },
    netAmount: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'settlement_parcels' },
);
SettlementParcelSchema.index({ settlementId: 1, parcelId: 1 }, { unique: true });
export const SettlementParcel = mongoose.model<ISettlementParcel>('SettlementParcel', SettlementParcelSchema);

export interface IInvoice extends Document<any> {
  _id: string;
  invoiceNumber: string;
  merchantId: string;
  type: string;
  periodStart: Date;
  periodEnd: Date;
  totalAmount: number;
  status: string;
  pdfUrl?: string;
  dueDate?: Date;
  sentAt?: Date;
  paidAt?: Date;
  cancelledAt?: Date;
  lastReminderAt?: Date;
  reminderCount?: number;
  notes?: string;
}
const InvoiceSchema = new Schema<IInvoice>(
  {
    _id: uuid,
    invoiceNumber: { type: String, unique: true, required: true },
    merchantId: { ...ref('Merchant'), required: true },
    type: { type: String, required: true },
    periodStart: { type: Date, required: true },
    periodEnd: { type: Date, required: true },
    totalAmount: { type: Number, required: true },
    status: { type: String, required: true },
    pdfUrl: String,
    dueDate: Date,
    sentAt: Date,
    paidAt: Date,
    cancelledAt: Date,
    lastReminderAt: Date,
    reminderCount: { type: Number, default: 0 },
    notes: String,
  },
  { timestamps: true, collection: 'invoices' },
);
InvoiceSchema.index({ status: 1, dueDate: 1 });
export const Invoice = mongoose.model<IInvoice>('Invoice', InvoiceSchema);

export interface IRefund extends Document<any> {
  _id: string;
  parcelId: string;
  merchantId: string;
  amount: number;
  reason: string;
  status: string;
  requestedBy: string;
  approvedBy?: string;
  processedAt?: Date;
  notes?: string;
}
const RefundSchema = new Schema<IRefund>(
  {
    _id: uuid,
    parcelId: { ...ref('Parcel'), required: true },
    merchantId: { ...ref('Merchant'), required: true },
    amount: { type: Number, required: true },
    reason: { type: String, required: true },
    status: { type: String, required: true },
    requestedBy: { type: String, required: true },
    approvedBy: String,
    processedAt: Date,
    notes: String,
  },
  { timestamps: true, collection: 'refunds' },
);
export const Refund = mongoose.model<IRefund>('Refund', RefundSchema);

export interface IRiderDeposit extends Document<any> {
  _id: string;
  depositNumber: string;
  riderId: string;
  amount: number;
  codAmount?: number;
  deliveryChargeAmount?: number;
  status: string;
  hubId?: string;
  method?: string;
  note?: string;
  parcelIds?: string[];
  collectedFrom?: string;
  depositedBy?: string;
  verifiedBy?: string;
  verifiedAt?: Date;
  approvedBy?: string;
  approvedAt?: Date;
  rejectedBy?: string;
  rejectedAt?: Date;
}
const RiderDepositSchema = new Schema<IRiderDeposit>(
  {
    _id: uuid,
    depositNumber: { type: String, unique: true, required: true },
    riderId: { ...ref('Rider'), required: true },
    amount: { type: Number, required: true },
    codAmount: Number,
    deliveryChargeAmount: Number,
    status: { type: String, required: true },
    hubId: String,
    method: String,
    note: String,
    parcelIds: [{ type: String }],
    collectedFrom: String,
    depositedBy: String,
    verifiedBy: String,
    verifiedAt: Date,
    approvedBy: String,
    approvedAt: Date,
    rejectedBy: String,
    rejectedAt: Date,
  },
  { timestamps: true, collection: 'rider_deposits' },
);
RiderDepositSchema.index({ riderId: 1 });
RiderDepositSchema.index({ status: 1 });
export const RiderDeposit = mongoose.model<IRiderDeposit>('RiderDeposit', RiderDepositSchema);

export interface IPaymentProof {
  transactionId: string;
  senderNumber?: string | null;
  amount?: number | null;
  note?: string | null;
  submittedAt: Date;
  submittedBy?: string;
}
export interface IPayment extends Document<any> {
  _id: string;
  paymentNumber: string;
  merchantId?: string;
  userId?: string;
  amount: number;
  method: string;
  purpose: string;
  reference?: string;
  gatewayTransactionId?: string;
  status: string;
  note?: string;
  createdBy: string;
  completedAt?: Date;
  refundedAt?: Date;
  processedBy?: string;
  processedAt?: Date;
  gatewayFee?: number;
  netAmount?: number;
  /** Payer's proof of a manual payment (bKash / Nagad / bank / cash). */
  proof?: IPaymentProof | null;
  rejectionReason?: string | null;
}
const PaymentSchema = new Schema<IPayment>(
  {
    _id: uuid,
    paymentNumber: { type: String, unique: true, required: true },
    merchantId: { ...ref('Merchant') },
    userId: { ...ref('User') },
    amount: { type: Number, required: true },
    method: { type: String, required: true },
    purpose: { type: String, required: true },
    reference: String,
    gatewayTransactionId: String,
    status: { type: String, required: true },
    note: String,
    createdBy: { type: String, required: true },
    completedAt: Date,
    refundedAt: Date,
    processedBy: String,
    processedAt: Date,
    gatewayFee: { type: Number, default: 0 },
    netAmount: Number,
    proof: {
      transactionId: String,
      senderNumber: String,
      amount: Number,
      note: String,
      submittedAt: Date,
      submittedBy: String,
    },
    rejectionReason: String,
  },
  { timestamps: true, collection: 'payments' },
);
PaymentSchema.index({ merchantId: 1 });
PaymentSchema.index({ status: 1 });
PaymentSchema.index({ 'proof.transactionId': 1 });
PaymentSchema.index({ gatewayTransactionId: 1 });
export const Payment = mongoose.model<IPayment>('Payment', PaymentSchema);

export interface ISupportTicket extends Document<any> {
  _id: string;
  ticketNumber: string;
  subject: string;
  description: string;
  priority: string;
  status: string;
  category: string;
  parcelId?: string;
  createdById: string;
  assignedToId?: string;
  resolvedAt?: Date;
  resolution?: string;
  escalationLevel: number;
  firstResponseAt?: Date;
  slaResponseDueAt?: Date;
  slaResolutionDueAt?: Date;
  slaBreached: boolean;
  slaBreachedAt?: Date;
}
const SupportTicketSchema = new Schema<ISupportTicket>(
  {
    _id: uuid,
    ticketNumber: { type: String, unique: true, required: true },
    subject: { type: String, required: true },
    description: { type: String, required: true },
    priority: { type: String, enum: Object.values(TicketPriority), default: 'MEDIUM' },
    status: { type: String, enum: Object.values(TicketStatus), default: 'OPEN' },
    category: { type: String, required: true },
    parcelId: String,
    createdById: { ...ref('User'), required: true },
    assignedToId: String,
    resolvedAt: Date,
    resolution: String,
    escalationLevel: { type: Number, default: 0 },
    firstResponseAt: Date,
    slaResponseDueAt: Date,
    slaResolutionDueAt: Date,
    slaBreached: { type: Boolean, default: false },
    slaBreachedAt: Date,
  },
  { timestamps: true, collection: 'support_tickets' },
);
SupportTicketSchema.index({ status: 1 });
SupportTicketSchema.index({ priority: 1 });
SupportTicketSchema.index({ assignedToId: 1 });
SupportTicketSchema.index({ parcelId: 1 });
SupportTicketSchema.index({ slaBreached: 1, status: 1 });
SupportTicketSchema.index({ slaResolutionDueAt: 1 });
export const SupportTicket = mongoose.model<ISupportTicket>('SupportTicket', SupportTicketSchema);

export interface ITicketMessage extends Document<any> {
  _id: string;
  ticketId: string;
  senderId: string;
  message: string;
  isInternal: boolean;
}
const TicketMessageSchema = new Schema<ITicketMessage>(
  {
    _id: uuid,
    ticketId: { ...ref('SupportTicket'), required: true },
    senderId: { ...ref('User'), required: true },
    message: { type: String, required: true },
    isInternal: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'ticket_messages' },
);
export const TicketMessage = mongoose.model<ITicketMessage>('TicketMessage', TicketMessageSchema);

export interface ITicketAttachment extends Document<any> {
  _id: string;
  ticketId: string;
  fileName: string;
  fileUrl: string;
  fileType: string;
  fileSize: number;
  uploadedById: string;
}
const TicketAttachmentSchema = new Schema<ITicketAttachment>(
  {
    _id: uuid,
    ticketId: { ...ref('SupportTicket'), required: true },
    fileName: { type: String, required: true },
    fileUrl: { type: String, required: true },
    fileType: { type: String, required: true },
    fileSize: { type: Number, required: true },
    uploadedById: { ...ref('User'), required: true },
  },
  { timestamps: true, collection: 'ticket_attachments' },
);
export const TicketAttachment = mongoose.model<ITicketAttachment>('TicketAttachment', TicketAttachmentSchema);

export interface ITicketRating extends Document<any> {
  _id: string;
  ticketId: string;
  rating: number;
  comment?: string;
  createdById: string;
}
const TicketRatingSchema = new Schema<ITicketRating>(
  {
    _id: uuid,
    ticketId: { ...ref('SupportTicket'), unique: true, required: true },
    rating: { type: Number, min: 1, max: 5, required: true },
    comment: String,
    createdById: { ...ref('User'), required: true },
  },
  { timestamps: true, collection: 'ticket_ratings' },
);
export const TicketRating = mongoose.model<ITicketRating>('TicketRating', TicketRatingSchema);

export interface IParcelReview extends Document<any> {
  _id: string;
  parcelId: string;
  trackingNumber: string;
  riderId?: string;
  customerName?: string;
  customerPhone?: string;
  rating: number;
  comment?: string;
}
const ParcelReviewSchema = new Schema<IParcelReview>(
  {
    _id: uuid,
    parcelId: { ...ref('Parcel'), required: true },
    trackingNumber: { type: String, required: true, index: true },
    riderId: { ...ref('Rider') },
    customerName: String,
    customerPhone: String,
    rating: { type: Number, min: 1, max: 5, required: true },
    comment: String,
  },
  { timestamps: true, collection: 'parcel_reviews' },
);
ParcelReviewSchema.index({ parcelId: 1 }, { unique: true });
export const ParcelReview = mongoose.model<IParcelReview>('ParcelReview', ParcelReviewSchema);

export interface IKnowledgeArticle extends Document<any> {
  _id: string;
  title: string;
  category: string;
  content: string;
  authorId: string;
  tags: string[];
  published: boolean;
  views: number;
}
const KnowledgeArticleSchema = new Schema<IKnowledgeArticle>(
  {
    _id: uuid,
    title: { type: String, required: true },
    category: { type: String, required: true },
    content: { type: String, required: true },
    authorId: { ...ref('User'), required: true },
    tags: { type: [String], default: [] },
    published: { type: Boolean, default: true },
    views: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'knowledge_articles' },
);
KnowledgeArticleSchema.index({ category: 1 });
KnowledgeArticleSchema.index({ title: 'text', content: 'text' });
export const KnowledgeArticle = mongoose.model<IKnowledgeArticle>('KnowledgeArticle', KnowledgeArticleSchema);

export interface INotification extends Document<any> {
  _id: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  data?: any;
  channel: string;
  status: string;
  readAt?: Date;
  sentAt?: Date;
  failedAt?: Date;
  error?: string;
  /** Delivery attempts across the configured channels (retry counter). */
  attempts: number;
}
const NotificationSchema = new Schema<INotification>(
  {
    _id: uuid,
    userId: { ...ref('User'), required: true },
    type: { type: String, required: true },
    title: { type: String, required: true },
    body: { type: String, required: true },
    data: Schema.Types.Mixed,
    channel: { type: String, required: true },
    status: { type: String, required: true },
    readAt: Date,
    sentAt: Date,
    failedAt: Date,
    error: String,
    attempts: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'notifications' },
);

/**
 * Mobile clients route a tap with `data.screen` + `data.id`. Producers write
 * domain-specific keys (`parcelId`, `settlementId`, ...), so normalise them
 * once here: both the in-app list and the FCM payload then deep-link without
 * every call site having to remember the mobile contract.
 */
const NOTIFICATION_DEEP_LINKS: Array<{ key: string; screen: string }> = [
  { key: 'parcelId', screen: 'parcel' },
  { key: 'deliveryId', screen: 'delivery' },
  { key: 'pickupId', screen: 'pickup' },
  { key: 'ticketId', screen: 'ticket' },
  { key: 'claimId', screen: 'claim' },
  { key: 'exceptionId', screen: 'exception' },
  { key: 'manifestId', screen: 'manifest' },
  { key: 'hubId', screen: 'hub' },
  { key: 'settlementId', screen: 'settlement' },
  { key: 'invoiceId', screen: 'invoice' },
  { key: 'refundId', screen: 'refund' },
  { key: 'depositId', screen: 'deposit' },
  { key: 'expenseId', screen: 'expense' },
  { key: 'walletId', screen: 'wallet' },
];

NotificationSchema.pre('save', async function addNotificationDeepLink(this: any): Promise<void> {
  const data = this.data;
  if (data && typeof data === 'object' && !Array.isArray(data) && !data.screen) {
    const match = NOTIFICATION_DEEP_LINKS.find(({ key }) => {
      const value = data[key];
      return value !== undefined && value !== null && value !== '';
    });
    if (match) {
      this.data = { ...data, screen: match.screen, id: String(data[match.key]) };
      this.markModified('data');
    }
  }
});

NotificationSchema.index({ userId: 1, status: 1 });
NotificationSchema.index({ type: 1 });
// Read/delivered notifications are retained for 90 days.
NotificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 3600 });
export const Notification = mongoose.model<INotification>('Notification', NotificationSchema);

export interface INotificationTemplate extends Document<any> {
  _id: string;
  code: string;
  name: string;
  type: string;
  subject?: string;
  template: string;
  variables: string[];
  isActive: boolean;
}
const NotificationTemplateSchema = new Schema<INotificationTemplate>(
  {
    _id: uuid,
    code: { type: String, unique: true, required: true },
    name: { type: String, required: true },
    type: { type: String, required: true },
    subject: String,
    template: { type: String, required: true },
    variables: [{ type: String }],
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'notification_templates' },
);
export const NotificationTemplate = mongoose.model<INotificationTemplate>(
  'NotificationTemplate',
  NotificationTemplateSchema,
);

export interface IMerchantLabelDesign extends Document<any> {
  _id: string;
  merchantId: string;
  widthCm: number;
  heightCm: number;
  logoUrl?: string;
  headerText: string;
  footerText?: string;
  showMerchantName: boolean;
  showTrackingNumber: boolean;
  showBarcode: boolean;
  showQrCode: boolean;
  showRecipientName: boolean;
  showRecipientPhone: boolean;
  showRecipientAddress: boolean;
  showSenderName: boolean;
  showWeight: boolean;
  showCodAmount: boolean;
  showPackageType: boolean;
  fontSize: number;
}
const MerchantLabelDesignSchema = new Schema<IMerchantLabelDesign>(
  {
    _id: uuid,
    merchantId: { ...ref('Merchant'), unique: true, required: true },
    widthCm: { type: Number, default: 4 },
    heightCm: { type: Number, default: 8 },
    logoUrl: String,
    headerText: { type: String, default: 'Cross Cart Bangladesh' },
    footerText: String,
    showMerchantName: { type: Boolean, default: true },
    showTrackingNumber: { type: Boolean, default: true },
    showBarcode: { type: Boolean, default: true },
    showQrCode: { type: Boolean, default: true },
    showRecipientName: { type: Boolean, default: true },
    showRecipientPhone: { type: Boolean, default: true },
    showRecipientAddress: { type: Boolean, default: true },
    showSenderName: { type: Boolean, default: false },
    showWeight: { type: Boolean, default: true },
    showCodAmount: { type: Boolean, default: true },
    showPackageType: { type: Boolean, default: true },
    fontSize: { type: Number, default: 11 },
  },
  { timestamps: true, collection: 'merchant_label_designs' },
);
export const MerchantLabelDesign = mongoose.model<IMerchantLabelDesign>(
  'MerchantLabelDesign',
  MerchantLabelDesignSchema,
);

export interface IReturnAddress extends Document<any> {
  _id: string;
  merchantId: string;
  label?: string;
  fullName: string;
  phone: string;
  alternatePhone?: string;
  address: string;
  city: string;
  district: string;
  division: string;
  postalCode?: string;
  deliveryArea?: IDeliveryAreaSnapshot;
  isDefault: boolean;
}
const ReturnAddressSchema = new Schema<IReturnAddress>(
  {
    _id: uuid,
    merchantId: { ...ref('Merchant'), required: true },
    label: String,
    fullName: { type: String, required: true },
    phone: { type: String, required: true },
    alternatePhone: String,
    address: { type: String, required: true },
    city: { type: String, required: true },
    district: { type: String, required: true },
    division: { type: String, required: true },
    postalCode: String,
    deliveryArea: deliveryAreaSchema,
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'return_addresses' },
);
export const ReturnAddress = mongoose.model<IReturnAddress>('ReturnAddress', ReturnAddressSchema);

// ===== Merchant recipient address book (quick label / booking entry) =====
export interface IMerchantAddressBook extends Document<any> {
  _id: string;
  merchantId: string;
  label?: string;
  fullName: string;
  phone: string;
  alternatePhone?: string;
  address: string;
  city: string;
  district: string;
  division: string;
  postalCode?: string;
  latitude?: number;
  longitude?: number;
  googleMapsLink?: string;
  deliveryArea?: IDeliveryAreaSnapshot;
  isDefault: boolean;
  isActive: boolean;
  usageCount: number;
  lastUsedAt?: Date;
  deletedAt?: Date;
}
const MerchantAddressBookSchema = new Schema<IMerchantAddressBook>(
  {
    _id: uuid,
    merchantId: { ...ref('Merchant'), required: true },
    label: String,
    fullName: { type: String, required: true },
    phone: { type: String, required: true },
    alternatePhone: String,
    address: { type: String, required: true },
    city: { type: String, required: true },
    district: { type: String, required: true },
    division: { type: String, required: true },
    postalCode: String,
    latitude: Number,
    longitude: Number,
    googleMapsLink: String,
    deliveryArea: deliveryAreaSchema,
    isDefault: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    usageCount: { type: Number, default: 0 },
    lastUsedAt: Date,
    deletedAt: Date,
  },
  { timestamps: true, collection: 'merchant_address_book' },
);
MerchantAddressBookSchema.index({ merchantId: 1, isActive: 1, updatedAt: -1 });
MerchantAddressBookSchema.index({ merchantId: 1, phone: 1 });
MerchantAddressBookSchema.index({ merchantId: 1, district: 1 });
export const MerchantAddressBook = mongoose.model<IMerchantAddressBook>(
  'MerchantAddressBook',
  MerchantAddressBookSchema,
);

// ===== Merchant stores (pickup / sender locations) =====
export interface IMerchantStore extends Document<any> {
  _id: string;
  merchantId: string;
  name: string;
  contactName?: string;
  phone: string;
  alternatePhone?: string;
  address: string;
  city: string;
  district: string;
  division: string;
  postalCode?: string;
  latitude?: number;
  longitude?: number;
  googleMapsLink?: string;
  deliveryArea?: IDeliveryAreaSnapshot;
  isDefault: boolean;
  isActive: boolean;
  deletedAt?: Date;
}
const MerchantStoreSchema = new Schema<IMerchantStore>(
  {
    _id: uuid,
    merchantId: { ...ref('Merchant'), required: true },
    name: { type: String, required: true },
    contactName: String,
    phone: { type: String, required: true },
    alternatePhone: String,
    address: { type: String, required: true },
    city: { type: String, required: true },
    district: { type: String, required: true },
    division: { type: String, required: true },
    postalCode: String,
    latitude: Number,
    longitude: Number,
    googleMapsLink: String,
    deliveryArea: deliveryAreaSchema,
    isDefault: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    deletedAt: Date,
  },
  { timestamps: true, collection: 'merchant_stores' },
);
MerchantStoreSchema.index({ merchantId: 1, isActive: 1 });
export const MerchantStore = mongoose.model<IMerchantStore>('MerchantStore', MerchantStoreSchema);

export interface IAuditLog extends Document<any> {
  _id: string;
  action: string;
  actorId: string;
  actorRole: string;
  resourceType: string;
  resourceId: string;
  details?: string;
  ipAddress?: string;
  userAgent?: string;
  correlationId?: string;
  geoLocation?: string;
}
const AuditLogSchema = new Schema<IAuditLog>(
  {
    _id: uuid,
    action: { type: String, required: true },
    actorId: { ...ref('User'), required: true },
    actorRole: { type: String, required: true },
    resourceType: { type: String, required: true },
    resourceId: { type: String, required: true },
    details: String,
    ipAddress: String,
    userAgent: String,
    correlationId: String,
    geoLocation: String,
  },
  { timestamps: true, collection: 'audit_logs' },
);
AuditLogSchema.index({ action: 1 });
AuditLogSchema.index({ actorId: 1 });
AuditLogSchema.index({ resourceType: 1, resourceId: 1 });
AuditLogSchema.index({ createdAt: 1 });
AuditLogSchema.index({ correlationId: 1 });

// Audit logs are append-only. Nothing in the application may rewrite or erase
// a recorded audit trail; retention/archival must be handled out-of-band by an
// operator with direct database access.
// Mongoose 9 removed callback-style middleware: throwing from an async hook
// rejects the operation instead of calling `next`.
const rejectAuditMutation = async function (this: any): Promise<void> {
  throw new Error('Audit logs are append-only and cannot be modified or deleted');
};
const appendOnlySchema = AuditLogSchema as any;
appendOnlySchema.pre('updateOne', rejectAuditMutation);
appendOnlySchema.pre('updateMany', rejectAuditMutation);
appendOnlySchema.pre('findOneAndUpdate', rejectAuditMutation);
appendOnlySchema.pre('replaceOne', rejectAuditMutation);
appendOnlySchema.pre('deleteOne', rejectAuditMutation);
appendOnlySchema.pre('deleteMany', rejectAuditMutation);
appendOnlySchema.pre('findOneAndDelete', rejectAuditMutation);

export const AuditLog = mongoose.model<IAuditLog>('AuditLog', AuditLogSchema);

export interface IReport extends Document<any> {
  _id: string;
  name: string;
  type: string;
  params?: any;
  data?: any;
  fileUrl?: string;
  status: string;
  generatedBy: string;
  generatedAt?: Date;
  scheduled: boolean;
  schedule?: string;
  frequency?: string;
  recipients?: string[];
  nextRunAt?: Date;
  lastRunAt?: Date;
  lastStatus?: string;
  lastReportId?: string;
}
const ReportSchema = new Schema<IReport>(
  {
    _id: uuid,
    name: { type: String, required: true },
    type: { type: String, required: true },
    params: Schema.Types.Mixed,
    data: Schema.Types.Mixed,
    fileUrl: String,
    status: { type: String, required: true },
    generatedBy: { type: String, required: true },
    generatedAt: Date,
    scheduled: { type: Boolean, default: false },
    schedule: String,
    frequency: String,
    recipients: [{ type: String }],
    nextRunAt: Date,
    lastRunAt: Date,
    lastStatus: String,
    lastReportId: String,
  },
  { timestamps: true, collection: 'reports' },
);
ReportSchema.index({ type: 1 });
ReportSchema.index({ status: 1 });
ReportSchema.index({ scheduled: 1, nextRunAt: 1 });
export const Report = mongoose.model<IReport>('Report', ReportSchema);

export interface ISystemConfig extends Document<any> {
  _id: string;
  key: string;
  value: any;
  description?: string;
  group?: string;
  /** Public settings are safe to expose without authentication. */
  isPublic: boolean;
  isEncrypted: boolean;
}
const SystemConfigSchema = new Schema<ISystemConfig>(
  {
    _id: uuid,
    key: { type: String, unique: true, required: true },
    value: { type: Schema.Types.Mixed, required: true },
    description: String,
    group: String,
    isPublic: { type: Boolean, default: false },
    isEncrypted: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'system_configs' },
);
export const SystemConfig = mongoose.model<ISystemConfig>('SystemConfig', SystemConfigSchema);

export interface IPermission extends Document<any> {
  _id: string;
  name: string;
  description?: string;
  module: string;
  isSystem: boolean;
}
const PermissionSchema = new Schema<IPermission>(
  {
    _id: uuid,
    name: { type: String, unique: true, required: true },
    description: String,
    module: { type: String, required: true },
    isSystem: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'permissions' },
);
export const Permission = mongoose.model<IPermission>('Permission', PermissionSchema);

export interface IRolePermission extends Document<any> {
  _id: string;
  role: string;
  permissionId: string;
}
const RolePermissionSchema = new Schema<IRolePermission>(
  {
    _id: uuid,
    role: { type: String, enum: Object.values(UserRole), required: true },
    permissionId: { ...ref('Permission'), required: true },
  },
  { timestamps: true, collection: 'role_permissions' },
);
RolePermissionSchema.index({ role: 1, permissionId: 1 }, { unique: true });
export const RolePermission = mongoose.model<IRolePermission>('RolePermission', RolePermissionSchema);

export interface ISiteNews extends Document<any> {
  _id: string;
  title: string;
  body: string;
  link?: string;
  published: boolean;
  sortOrder: number;
}
const SiteNewsSchema = new Schema<ISiteNews>(
  {
    _id: uuid,
    title: { type: String, required: true },
    body: { type: String, required: true },
    link: String,
    published: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'site_news' },
);
SiteNewsSchema.index({ published: 1, sortOrder: 1 });
export const SiteNews = mongoose.model<ISiteNews>('SiteNews', SiteNewsSchema);

export interface INewsletterSubscriber extends Document<any> {
  _id: string;
  email: string;
  name?: string;
  status: string;
  source: string;
}
const NewsletterSubscriberSchema = new Schema<INewsletterSubscriber>(
  {
    _id: uuid,
    email: { type: String, required: true, lowercase: true, trim: true },
    name: String,
    status: { type: String, enum: ['SUBSCRIBED', 'UNSUBSCRIBED'], default: 'SUBSCRIBED' },
    source: { type: String, default: 'website' },
  },
  { timestamps: true, collection: 'newsletter_subscribers' },
);
NewsletterSubscriberSchema.index({ email: 1 }, { unique: true });
export const NewsletterSubscriber = mongoose.model<INewsletterSubscriber>('NewsletterSubscriber', NewsletterSubscriberSchema);

// ============================================================
// Customer Wallet
// ============================================================
export interface ICustomerWallet extends Document<any> {
  _id: string;
  userId: string;
  balance: number;
  bonusBalance: number;
  totalTopUp: number;
  totalSpent: number;
  totalRefunded: number;
  status: string; // ACTIVE | BLOCKED
  lastTransactionAt?: Date;
}
const CustomerWalletSchema = new Schema<ICustomerWallet>(
  {
    _id: uuid,
    userId: { ...ref('User'), unique: true, required: true },
    balance: { type: Number, default: 0 },
    bonusBalance: { type: Number, default: 0 },
    totalTopUp: { type: Number, default: 0 },
    totalSpent: { type: Number, default: 0 },
    totalRefunded: { type: Number, default: 0 },
    status: { type: String, enum: ['ACTIVE', 'BLOCKED'], default: 'ACTIVE' },
    lastTransactionAt: Date,
  },
  { timestamps: true, collection: 'customer_wallets' },
);
export const CustomerWallet = mongoose.model<ICustomerWallet>('CustomerWallet', CustomerWalletSchema);

export interface ICustomerWalletTransaction extends Document<any> {
  _id: string;
  walletId: string;
  userId: string;
  type: string; // TOPUP | PAYMENT_DEDUCT | REFUND | BONUS | ADMIN_ADJUST | ADMIN_DEDUCT
  amount: number; // signed: positive = credit, negative = debit
  balanceAfter: number;
  referenceType?: string; // PARCEL | PAYMENT | BOOKING | ADMIN
  referenceId?: string;
  description?: string;
  status: string; // COMPLETED | PENDING | FAILED
  createdBy?: string;
}
const CustomerWalletTransactionSchema = new Schema<ICustomerWalletTransaction>(
  {
    _id: uuid,
    walletId: { ...ref('CustomerWallet'), required: true },
    userId: { ...ref('User'), required: true },
    type: { type: String, required: true },
    amount: { type: Number, required: true },
    balanceAfter: { type: Number, required: true },
    referenceType: String,
    referenceId: String,
    description: String,
    status: { type: String, default: 'COMPLETED' },
    createdBy: String,
  },
  { timestamps: true, collection: 'customer_wallet_transactions' },
);
CustomerWalletTransactionSchema.index({ walletId: 1, createdAt: -1 });
CustomerWalletTransactionSchema.index({ userId: 1, createdAt: -1 });
export const CustomerWalletTransaction = mongoose.model<ICustomerWalletTransaction>(
  'CustomerWalletTransaction',
  CustomerWalletTransactionSchema,
);

// ============================================================
// Audience Pricing Rules (customer / merchant / hub-booking pricing)
// ============================================================
export const PricingAudience = {
  CUSTOMER: 'CUSTOMER',
  MERCHANT: 'MERCHANT',
  HUB_BOOKING: 'HUB_BOOKING',
} as const;
export const PricingScope = {
  GLOBAL: 'GLOBAL',
  ZONE: 'ZONE',
  MERCHANT: 'MERCHANT',
  HUB: 'HUB',
  CUSTOMER_SPECIFIC: 'CUSTOMER_SPECIFIC',
} as const;
export const ServiceType = {
  STANDARD: 'STANDARD',
  EXPRESS: 'EXPRESS',
  SAME_DAY: 'SAME_DAY',
  NEXT_DAY: 'NEXT_DAY',
  ECONOMY: 'ECONOMY',
} as const;

export interface IAudiencePricingRule extends Document<any> {
  _id: string;
  audience: string; // CUSTOMER | MERCHANT | HUB_BOOKING
  name: string;
  description?: string;
  scope: string; // GLOBAL | ZONE | MERCHANT | HUB | CUSTOMER_SPECIFIC
  scopeId?: string; // merchantId / hubId / userId / zone name
  zones: string[]; // zone names this rule applies to (empty = all)
  serviceType: string; // STANDARD | EXPRESS | SAME_DAY | NEXT_DAY | ECONOMY
  weightMin: number;
  weightMax: number;
  basePrice: number;
  perKgRate: number;
  perKmRate: number;
  codFeePct: number;
  codFeeMin: number;
  codFeeMax?: number;
  pickupFee: number;
  deliveryFee: number;
  remoteSurcharge: number;
  fuelSurcharge: number;
  minCharge: number;
  maxCharge?: number;
  vatPct: number;
  discountPct: number;
  priority: number;
  isActive: boolean;
  effectiveFrom?: Date;
  effectiveTo?: Date;
  createdBy?: string;
  updatedBy?: string;
}
const AudiencePricingRuleSchema = new Schema<IAudiencePricingRule>(
  {
    _id: uuid,
    audience: { type: String, enum: Object.values(PricingAudience), required: true, index: true },
    name: { type: String, required: true, trim: true },
    description: String,
    scope: { type: String, enum: Object.values(PricingScope), default: 'GLOBAL' },
    scopeId: { type: String },
    zones: { type: [String], default: [] },
    serviceType: { type: String, enum: Object.values(ServiceType), default: 'STANDARD' },
    weightMin: { type: Number, default: 0 },
    weightMax: { type: Number, default: 9999 },
    basePrice: { type: Number, default: 0 },
    perKgRate: { type: Number, default: 0 },
    perKmRate: { type: Number, default: 0 },
    codFeePct: { type: Number, default: 0 },
    codFeeMin: { type: Number, default: 0 },
    codFeeMax: { type: Number },
    pickupFee: { type: Number, default: 0 },
    deliveryFee: { type: Number, default: 0 },
    remoteSurcharge: { type: Number, default: 0 },
    fuelSurcharge: { type: Number, default: 0 },
    minCharge: { type: Number, default: 0 },
    maxCharge: { type: Number },
    vatPct: { type: Number, default: 5 },
    discountPct: { type: Number, default: 0 },
    priority: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    effectiveFrom: Date,
    effectiveTo: Date,
    createdBy: String,
    updatedBy: String,
  },
  { timestamps: true, collection: 'audience_pricing_rules' },
);
AudiencePricingRuleSchema.index({ audience: 1, isActive: 1, priority: 1 });
AudiencePricingRuleSchema.index({ audience: 1, scope: 1, scopeId: 1 });
export const AudiencePricingRule = mongoose.model<IAudiencePricingRule>(
  'AudiencePricingRule',
  AudiencePricingRuleSchema,
);

// ============================================================
// Hub Booking (customer books a drop-off slot / locker at a hub)
// ============================================================
export interface IHubBooking extends Document<any> {
  _id: string;
  bookingNumber: string;
  userId: string;
  hubId: string;
  slotDate: string; // YYYY-MM-DD
  slotTime: string; // HH:mm
  lockerSize?: string; // SMALL | MEDIUM | LARGE
  parcelCount: number;
  basePrice: number;
  bookingFee: number;
  totalCharge: number;
  paymentMethod: string; // WALLET | CASH | ONLINE
  status: string; // PENDING | CONFIRMED | COMPLETED | CANCELLED
  paidViaWallet: boolean;
  cancelledAt?: Date;
  notes?: string;
}
const HubBookingSchema = new Schema<IHubBooking>(
  {
    _id: uuid,
    bookingNumber: { type: String, unique: true, required: true },
    userId: { ...ref('User'), required: true },
    hubId: { ...ref('Hub'), required: true },
    slotDate: { type: String, required: true },
    slotTime: { type: String, required: true },
    lockerSize: { type: String, enum: ['SMALL', 'MEDIUM', 'LARGE'], default: 'MEDIUM' },
    parcelCount: { type: Number, default: 1 },
    basePrice: { type: Number, default: 0 },
    bookingFee: { type: Number, default: 0 },
    totalCharge: { type: Number, default: 0 },
    paymentMethod: { type: String, enum: ['WALLET', 'CASH', 'ONLINE'], default: 'WALLET' },
    status: { type: String, enum: ['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED'], default: 'PENDING' },
    paidViaWallet: { type: Boolean, default: false },
    cancelledAt: Date,
    notes: String,
  },
  { timestamps: true, collection: 'hub_bookings' },
);
HubBookingSchema.index({ userId: 1, createdAt: -1 });
HubBookingSchema.index({ hubId: 1, slotDate: 1 });
export const HubBooking = mongoose.model<IHubBooking>('HubBooking', HubBookingSchema);

// ---------------------------------------------------------------------------
// Operations exceptions (missing parcels, duplicate scans, wrong-hub, delays,
// manifest mismatches, failed transfers, COD mismatches).
// ---------------------------------------------------------------------------

export type ExceptionType =
  | 'MISSING_PARCEL'
  | 'DUPLICATE_SCAN'
  | 'WRONG_HUB_SCAN'
  | 'DELAYED_SHIPMENT'
  | 'MANIFEST_MISMATCH'
  | 'FAILED_TRANSFER'
  | 'COD_MISMATCH'
  | 'SORTING_ERROR'
  | 'NEGATIVE_FEEDBACK'
  | 'OTHER';

export interface IOperationException extends Document<any> {
  _id: string;
  type: ExceptionType;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status: 'OPEN' | 'ASSIGNED' | 'RESOLVED' | 'DISMISSED';
  description: string;
  parcelId?: string;
  pickupId?: string;
  manifestId?: string;
  hubId?: string;
  riderId?: string;
  merchantId?: string;
  details?: any;
  detectedBy?: string;
  assignedTo?: string;
  assignedAt?: Date;
  resolvedBy?: string;
  resolvedAt?: Date;
  resolutionNote?: string;
  dismissedBy?: string;
  dismissedAt?: Date;
  dismissReason?: string;
  notifiedSupervisors?: boolean;
}
const OperationExceptionSchema = new Schema<IOperationException>(
  {
    _id: uuid,
    type: { type: String, enum: ['MISSING_PARCEL', 'DUPLICATE_SCAN', 'WRONG_HUB_SCAN', 'DELAYED_SHIPMENT', 'MANIFEST_MISMATCH', 'FAILED_TRANSFER', 'COD_MISMATCH', 'SORTING_ERROR', 'NEGATIVE_FEEDBACK', 'OTHER'], required: true },
    severity: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'], default: 'MEDIUM' },
    status: { type: String, enum: ['OPEN', 'ASSIGNED', 'RESOLVED', 'DISMISSED'], default: 'OPEN' },
    description: { type: String, required: true },
    parcelId: { ...ref('Parcel') },
    pickupId: { ...ref('PickupRequest') },
    manifestId: { ...ref('Manifest') },
    hubId: { ...ref('Hub') },
    riderId: { ...ref('Rider') },
    merchantId: { ...ref('Merchant') },
    details: Schema.Types.Mixed,
    detectedBy: String,
    assignedTo: { ...ref('User') },
    assignedAt: Date,
    resolvedBy: String,
    resolvedAt: Date,
    resolutionNote: String,
    dismissedBy: String,
    dismissedAt: Date,
    dismissReason: String,
    notifiedSupervisors: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'operation_exceptions' },
);
OperationExceptionSchema.index({ type: 1, status: 1 });
OperationExceptionSchema.index({ parcelId: 1, type: 1, status: 1 });
OperationExceptionSchema.index({ hubId: 1, status: 1 });
OperationExceptionSchema.index({ manifestId: 1, status: 1 });
OperationExceptionSchema.index({ createdAt: -1 });
export const OperationException = mongoose.model<IOperationException>('OperationException', OperationExceptionSchema);

// ---------------------------------------------------------------------------
// Automation execution runs (execution history + failed tasks + retries).
// ---------------------------------------------------------------------------

export interface IAutomationRun extends Document<any> {
  _id: string;
  automation: string;
  status: 'RUNNING' | 'SUCCESS' | 'FAILED' | 'SKIPPED';
  triggeredBy?: string;
  input?: any;
  output?: any;
  error?: string;
  durationMs?: number;
  startedAt: Date;
  finishedAt?: Date;
  retryOf?: string;
  retryCount?: number;
}
const AutomationRunSchema = new Schema<IAutomationRun>(
  {
    _id: uuid,
    automation: { type: String, required: true, index: true },
    status: { type: String, enum: ['RUNNING', 'SUCCESS', 'FAILED', 'SKIPPED'], required: true },
    triggeredBy: String,
    input: Schema.Types.Mixed,
    output: Schema.Types.Mixed,
    error: String,
    durationMs: Number,
    startedAt: { type: Date, required: true },
    finishedAt: Date,
    retryOf: { ...ref('AutomationRun') },
    retryCount: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'automation_runs' },
);
AutomationRunSchema.index({ status: 1, startedAt: -1 });
AutomationRunSchema.index({ automation: 1, status: 1 });
export const AutomationRun = mongoose.model<IAutomationRun>('AutomationRun', AutomationRunSchema);

// ===== Finance extended models =====

export interface IExpense extends Document<any> {
  _id: string;
  expenseNumber: string;
  category: string;
  amount: number;
  expenseDate: Date;
  paymentMethod?: string;
  reference?: string;
  note?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdBy: string;
  approvedBy?: string;
  approvedAt?: Date;
  rejectedBy?: string;
  rejectedAt?: Date;
  rejectionNote?: string;
}
const ExpenseSchema = new Schema<IExpense>(
  {
    _id: uuid,
    expenseNumber: { type: String, unique: true, required: true },
    category: { type: String, required: true },
    amount: { type: Number, required: true },
    expenseDate: { type: Date, required: true },
    paymentMethod: String,
    reference: String,
    note: String,
    status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING' },
    createdBy: { type: String, required: true },
    approvedBy: String,
    approvedAt: Date,
    rejectedBy: String,
    rejectedAt: Date,
    rejectionNote: String,
  },
  { timestamps: true, collection: 'expenses' },
);
ExpenseSchema.index({ status: 1, expenseDate: -1 });
ExpenseSchema.index({ category: 1 });
export const Expense = mongoose.model<IExpense>('Expense', ExpenseSchema);

export interface IReconciliationEntry extends Document<any> {
  _id: string;
  source: 'BANK' | 'BKASH' | 'NAGAD' | 'GATEWAY' | 'OTHER';
  direction: 'CREDIT' | 'DEBIT';
  transactionDate: Date;
  amount: number;
  reference: string;
  description?: string;
  status: 'UNMATCHED' | 'MATCHED' | 'IGNORED';
  matchedType?: 'SETTLEMENT' | 'PAYMENT' | 'REFUND';
  matchedId?: string;
  matchedAt?: Date;
  matchedBy?: string;
  ignoreReason?: string;
  importBatch: string;
  importedBy: string;
}
const ReconciliationEntrySchema = new Schema<IReconciliationEntry>(
  {
    _id: uuid,
    source: { type: String, enum: ['BANK', 'BKASH', 'NAGAD', 'GATEWAY', 'OTHER'], required: true },
    direction: { type: String, enum: ['CREDIT', 'DEBIT'], required: true },
    transactionDate: { type: Date, required: true },
    amount: { type: Number, required: true },
    reference: { type: String, required: true },
    description: String,
    status: { type: String, enum: ['UNMATCHED', 'MATCHED', 'IGNORED'], default: 'UNMATCHED' },
    matchedType: { type: String, enum: ['SETTLEMENT', 'PAYMENT', 'REFUND'] },
    matchedId: String,
    matchedAt: Date,
    matchedBy: String,
    ignoreReason: String,
    importBatch: { type: String, required: true },
    importedBy: { type: String, required: true },
  },
  { timestamps: true, collection: 'reconciliation_entries' },
);
ReconciliationEntrySchema.index({ status: 1, transactionDate: -1 });
ReconciliationEntrySchema.index({ reference: 1 });
export const ReconciliationEntry = mongoose.model<IReconciliationEntry>('ReconciliationEntry', ReconciliationEntrySchema);

export interface ISettlementPayment extends Document<any> {
  _id: string;
  settlementId: string;
  merchantId: string;
  amount: number;
  method: string;
  reference?: string;
  note?: string;
  paidBy: string;
  paidAt: Date;
}
const SettlementPaymentSchema = new Schema<ISettlementPayment>(
  {
    _id: uuid,
    settlementId: { ...ref('Settlement'), required: true },
    merchantId: { ...ref('Merchant'), required: true },
    amount: { type: Number, required: true },
    method: { type: String, required: true },
    reference: String,
    note: String,
    paidBy: { type: String, required: true },
    paidAt: { type: Date, default: Date.now },
  },
  { timestamps: true, collection: 'settlement_payments' },
);
SettlementPaymentSchema.index({ settlementId: 1, paidAt: -1 });
export const SettlementPayment = mongoose.model<ISettlementPayment>('SettlementPayment', SettlementPaymentSchema);

export interface ISettlementDispute extends Document<any> {
  _id: string;
  disputeNumber: string;
  settlementId: string;
  merchantId: string;
  amount: number;
  reason: string;
  description?: string;
  evidenceUrls?: string[];
  status: 'OPEN' | 'UNDER_REVIEW' | 'RESOLVED' | 'REJECTED';
  resolutionNote?: string;
  resolvedBy?: string;
  resolvedAt?: Date;
  createdBy: string;
}
const SettlementDisputeSchema = new Schema<ISettlementDispute>(
  {
    _id: uuid,
    disputeNumber: { type: String, unique: true, required: true },
    settlementId: { ...ref('Settlement'), required: true },
    merchantId: { ...ref('Merchant'), required: true },
    amount: { type: Number, required: true },
    reason: { type: String, required: true },
    description: String,
    evidenceUrls: [{ type: String }],
    status: { type: String, enum: ['OPEN', 'UNDER_REVIEW', 'RESOLVED', 'REJECTED'], default: 'OPEN' },
    resolutionNote: String,
    resolvedBy: String,
    resolvedAt: Date,
    createdBy: { type: String, required: true },
  },
  { timestamps: true, collection: 'settlement_disputes' },
);
SettlementDisputeSchema.index({ settlementId: 1, status: 1 });
SettlementDisputeSchema.index({ status: 1, createdAt: -1 });
export const SettlementDispute = mongoose.model<ISettlementDispute>('SettlementDispute', SettlementDisputeSchema);

export interface IPayoutBatch extends Document<any> {
  _id: string;
  batchNumber: string;
  settlementIds: string[];
  totalAmount: number;
  count: number;
  status: 'GENERATED' | 'PROCESSING' | 'COMPLETED' | 'CANCELLED';
  generatedBy: string;
  generatedAt: Date;
  completedAt?: Date;
  fileName?: string;
}
const PayoutBatchSchema = new Schema<IPayoutBatch>(
  {
    _id: uuid,
    batchNumber: { type: String, unique: true, required: true },
    settlementIds: [{ type: String }],
    totalAmount: { type: Number, default: 0 },
    count: { type: Number, default: 0 },
    status: { type: String, enum: ['GENERATED', 'PROCESSING', 'COMPLETED', 'CANCELLED'], default: 'GENERATED' },
    generatedBy: { type: String, required: true },
    generatedAt: { type: Date, default: Date.now },
    completedAt: Date,
    fileName: String,
  },
  { timestamps: true, collection: 'payout_batches' },
);
PayoutBatchSchema.index({ status: 1, generatedAt: -1 });
export const PayoutBatch = mongoose.model<IPayoutBatch>('PayoutBatch', PayoutBatchSchema);

// ===== Parcel claims =====

export interface IClaimTimelineEntry {
  status: string;
  note?: string;
  by: string;
  at: Date;
}

export interface IParcelClaim extends Document<any> {
  _id: string;
  claimNumber: string;
  parcelId: string;
  merchantId?: string;
  customerId?: string;
  riderId?: string;
  hubId?: string;
  claimantRole: string;
  type: string;
  status: string;
  description: string;
  evidenceUrls?: string[];
  claimedAmount?: number;
  approvedAmount?: number;
  resolutionNote?: string;
  reviewedBy?: string;
  reviewedAt?: Date;
  decidedBy?: string;
  decidedAt?: Date;
  settledBy?: string;
  settledAt?: Date;
  payoutReference?: string;
  timeline?: IClaimTimelineEntry[];
  createdBy: string;
  deletedAt?: Date;
}

const ClaimTimelineSchema = new Schema<IClaimTimelineEntry>(
  {
    status: { type: String, required: true },
    note: String,
    by: { type: String, required: true },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const ParcelClaimSchema = new Schema<IParcelClaim>(
  {
    _id: uuid,
    claimNumber: { type: String, unique: true, required: true },
    parcelId: { ...ref('Parcel'), required: true },
    merchantId: ref('Merchant'),
    customerId: ref('User'),
    riderId: ref('Rider'),
    hubId: ref('Hub'),
    claimantRole: { type: String, required: true },
    type: {
      type: String,
      enum: ['LOST', 'DAMAGED', 'MISSING_ITEM', 'DELAY', 'COD_DISPUTE', 'OTHER'],
      required: true,
    },
    status: {
      type: String,
      enum: ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'SETTLED', 'CANCELLED'],
      default: 'SUBMITTED',
    },
    description: { type: String, required: true },
    evidenceUrls: [{ type: String }],
    claimedAmount: Number,
    approvedAmount: Number,
    resolutionNote: String,
    reviewedBy: String,
    reviewedAt: Date,
    decidedBy: String,
    decidedAt: Date,
    settledBy: String,
    settledAt: Date,
    payoutReference: String,
    timeline: { type: [ClaimTimelineSchema], default: [] },
    createdBy: { type: String, required: true },
    deletedAt: Date,
  },
  { timestamps: true, collection: 'parcel_claims' },
);
ParcelClaimSchema.index({ parcelId: 1, status: 1 });
ParcelClaimSchema.index({ merchantId: 1, createdAt: -1 });
ParcelClaimSchema.index({ customerId: 1, createdAt: -1 });
ParcelClaimSchema.index({ status: 1, createdAt: -1 });
export const ParcelClaim = mongoose.model<IParcelClaim>('ParcelClaim', ParcelClaimSchema);

// ===== Fleet / vehicles =====

export interface IVehicle extends Document<any> {
  _id: string;
  registrationNumber: string;
  type: string;
  brand?: string;
  modelName?: string;
  color?: string;
  year?: number;
  capacityKg?: number;
  ownership: string;
  riderId?: string;
  hubId?: string;
  status: string;
  insuranceProvider?: string;
  insurancePolicyNo?: string;
  insuranceExpiry?: Date;
  fitnessExpiry?: Date;
  taxTokenExpiry?: Date;
  registrationExpiry?: Date;
  lastMaintenanceAt?: Date;
  nextMaintenanceAt?: Date;
  odometerKm?: number;
  photoUrl?: string;
  documentUrls?: string[];
  notes?: string;
  createdBy: string;
  deletedAt?: Date;
}

const VehicleSchema = new Schema<IVehicle>(
  {
    _id: uuid,
    registrationNumber: { type: String, unique: true, required: true, uppercase: true, trim: true },
    type: {
      type: String,
      enum: ['MOTORCYCLE', 'BICYCLE', 'VAN', 'PICKUP', 'TRUCK', 'CAR', 'OTHER'],
      default: 'MOTORCYCLE',
    },
    brand: String,
    modelName: String,
    color: String,
    year: Number,
    capacityKg: Number,
    ownership: { type: String, enum: ['COMPANY', 'RIDER', 'PARTNER'], default: 'COMPANY' },
    riderId: ref('Rider'),
    hubId: ref('Hub'),
    status: {
      type: String,
      enum: ['ACTIVE', 'MAINTENANCE', 'SUSPENDED', 'RETIRED'],
      default: 'ACTIVE',
    },
    insuranceProvider: String,
    insurancePolicyNo: String,
    insuranceExpiry: Date,
    fitnessExpiry: Date,
    taxTokenExpiry: Date,
    registrationExpiry: Date,
    lastMaintenanceAt: Date,
    nextMaintenanceAt: Date,
    odometerKm: Number,
    photoUrl: String,
    documentUrls: [{ type: String }],
    notes: String,
    createdBy: { type: String, required: true },
    deletedAt: Date,
  },
  { timestamps: true, collection: 'vehicles' },
);
VehicleSchema.index({ hubId: 1, status: 1 });
VehicleSchema.index({ riderId: 1, status: 1 });
VehicleSchema.index({ insuranceExpiry: 1 });
VehicleSchema.index({ nextMaintenanceAt: 1 });
export const Vehicle = mongoose.model<IVehicle>('Vehicle', VehicleSchema);

export interface IVehicleAssignment extends Document<any> {
  _id: string;
  vehicleId: string;
  riderId: string;
  assignedBy: string;
  assignedAt: Date;
  returnedAt?: Date;
  odometerStart?: number;
  odometerEnd?: number;
  notes?: string;
}

const VehicleAssignmentSchema = new Schema<IVehicleAssignment>(
  {
    _id: uuid,
    vehicleId: { ...ref('Vehicle'), required: true },
    riderId: { ...ref('Rider'), required: true },
    assignedBy: { type: String, required: true },
    assignedAt: { type: Date, default: Date.now },
    returnedAt: Date,
    odometerStart: Number,
    odometerEnd: Number,
    notes: String,
  },
  { timestamps: true, collection: 'vehicle_assignments' },
);
VehicleAssignmentSchema.index({ vehicleId: 1, returnedAt: 1 });
VehicleAssignmentSchema.index({ riderId: 1, returnedAt: 1 });
export const VehicleAssignment = mongoose.model<IVehicleAssignment>('VehicleAssignment', VehicleAssignmentSchema);

export interface IVehicleMaintenance extends Document<any> {
  _id: string;
  vehicleId: string;
  type: string;
  description?: string;
  cost?: number;
  odometerKm?: number;
  vendor?: string;
  performedAt: Date;
  nextDueAt?: Date;
  invoiceUrl?: string;
  createdBy: string;
}

const VehicleMaintenanceSchema = new Schema<IVehicleMaintenance>(
  {
    _id: uuid,
    vehicleId: { ...ref('Vehicle'), required: true },
    type: {
      type: String,
      enum: ['SERVICE', 'REPAIR', 'INSPECTION', 'TYRE', 'INSURANCE', 'OTHER'],
      default: 'SERVICE',
    },
    description: String,
    cost: Number,
    odometerKm: Number,
    vendor: String,
    performedAt: { type: Date, default: Date.now },
    nextDueAt: Date,
    invoiceUrl: String,
    createdBy: { type: String, required: true },
  },
  { timestamps: true, collection: 'vehicle_maintenances' },
);
VehicleMaintenanceSchema.index({ vehicleId: 1, performedAt: -1 });
VehicleMaintenanceSchema.index({ nextDueAt: 1 });
export const VehicleMaintenance = mongoose.model<IVehicleMaintenance>(
  'VehicleMaintenance',
  VehicleMaintenanceSchema,
);

// ---------------------------------------------------------------------------
// Pricing governance: promotions, change approval, price versions
// ---------------------------------------------------------------------------

/**
 * A promotional discount that can be applied to a quote or a booking. The
 * engine never calculates prices itself: promotions only reduce the delivery
 * charge or COD fee produced by the normal pricing path, and redemptions are
 * recorded so usage limits can be enforced.
 */
export interface IPromotion extends Document<any> {
  _id: string;
  code: string;
  name: string;
  description?: string;
  type: 'PERCENTAGE' | 'FIXED' | 'FREE_DELIVERY';
  value: number;
  appliesTo: 'DELIVERY_CHARGE' | 'COD_FEE';
  audience: 'ALL' | 'CUSTOMER' | 'MERCHANT';
  merchantId?: string;
  zoneTypes: string[];
  serviceTypes: string[];
  minOrderValue?: number;
  maxDiscount?: number;
  startsAt?: Date;
  endsAt?: Date;
  totalUsageLimit?: number;
  perMerchantLimit?: number;
  usageCount: number;
  status: 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'EXPIRED';
  createdBy?: string;
  updatedBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const PromotionSchema = new Schema<IPromotion>(
  {
    _id: uuid,
    code: { type: String, required: true },
    name: { type: String, required: true },
    description: String,
    type: {
      type: String,
      enum: ['PERCENTAGE', 'FIXED', 'FREE_DELIVERY'],
      required: true,
    },
    value: { type: Number, default: 0 },
    appliesTo: {
      type: String,
      enum: ['DELIVERY_CHARGE', 'COD_FEE'],
      default: 'DELIVERY_CHARGE',
    },
    audience: {
      type: String,
      enum: ['ALL', 'CUSTOMER', 'MERCHANT'],
      default: 'ALL',
    },
    merchantId: String,
    zoneTypes: { type: [String], default: [] },
    serviceTypes: { type: [String], default: [] },
    minOrderValue: Number,
    maxDiscount: Number,
    startsAt: Date,
    endsAt: Date,
    totalUsageLimit: Number,
    perMerchantLimit: Number,
    usageCount: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['DRAFT', 'ACTIVE', 'PAUSED', 'EXPIRED'],
      default: 'DRAFT',
    },
    createdBy: String,
    updatedBy: String,
  },
  { timestamps: true, collection: 'promotions' },
);
PromotionSchema.index({ code: 1 }, { unique: true });
PromotionSchema.index({ status: 1, startsAt: 1, endsAt: 1 });
PromotionSchema.index({ merchantId: 1, status: 1 });
export const Promotion = mongoose.model<IPromotion>('Promotion', PromotionSchema);

/** One promotion use, written in the booking transaction. */
export interface IPromotionRedemption extends Document<any> {
  _id: string;
  promotionId: string;
  promotionCode: string;
  merchantId?: string;
  customerId?: string;
  parcelId?: string;
  discountAmount: number;
  createdAt: Date;
}

const PromotionRedemptionSchema = new Schema<IPromotionRedemption>(
  {
    _id: uuid,
    promotionId: { ...ref('Promotion'), required: true },
    promotionCode: { type: String, required: true },
    merchantId: String,
    customerId: String,
    parcelId: String,
    discountAmount: { type: Number, default: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'promotion_redemptions' },
);
PromotionRedemptionSchema.index({ promotionId: 1, createdAt: -1 });
PromotionRedemptionSchema.index({ promotionId: 1, merchantId: 1 });
PromotionRedemptionSchema.index({ parcelId: 1 });
export const PromotionRedemption = mongoose.model<IPromotionRedemption>(
  'PromotionRedemption',
  PromotionRedemptionSchema,
);

/**
 * A proposed manual price list for one merchant. Finance agents and operations
 * can propose; only commercial approvers can apply. The approval writes the
 * rules into `merchant_pricing` and snapshots a new `PricingVersion`.
 */
export interface IPricingChangeRequest extends Document<any> {
  _id: string;
  merchantId: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  rules: Record<string, any>[];
  reason?: string;
  requestedBy: string;
  requestedByName?: string;
  reviewedBy?: string;
  reviewNote?: string;
  reviewedAt?: Date;
  appliedVersionId?: string;
  createdAt: Date;
  updatedAt: Date;
}

const PricingChangeRequestSchema = new Schema<IPricingChangeRequest>(
  {
    _id: uuid,
    merchantId: { ...ref('Merchant'), required: true },
    status: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'],
      default: 'PENDING',
    },
    rules: { type: [Schema.Types.Mixed] as any, default: [] },
    reason: String,
    requestedBy: { type: String, required: true },
    requestedByName: String,
    reviewedBy: String,
    reviewNote: String,
    reviewedAt: Date,
    appliedVersionId: String,
  },
  { timestamps: true, collection: 'pricing_change_requests' },
);
PricingChangeRequestSchema.index({ merchantId: 1, status: 1, createdAt: -1 });
PricingChangeRequestSchema.index({ status: 1, createdAt: -1 });
export const PricingChangeRequest = mongoose.model<IPricingChangeRequest>(
  'PricingChangeRequest',
  PricingChangeRequestSchema,
);

/**
 * Immutable snapshot of a merchant's active manual price list. `source`
 * records why the version was written (direct edit, approved request, restore,
 * or rate-card sync). Contract-sourced rows are managed by contracts and are
 * not part of the snapshot, so restoring a version never resurrects an old
 * contract tariff.
 */
export interface IPricingVersion extends Document<any> {
  _id: string;
  merchantId: string;
  version: number;
  source: 'MANUAL' | 'APPROVAL' | 'RESTORE';
  rules: Record<string, any>[];
  note?: string;
  createdBy?: string;
  changeRequestId?: string;
  createdAt: Date;
}

const PricingVersionSchema = new Schema<IPricingVersion>(
  {
    _id: uuid,
    merchantId: { ...ref('Merchant'), required: true },
    version: { type: Number, required: true },
    source: {
      type: String,
      enum: ['MANUAL', 'APPROVAL', 'RESTORE'],
      default: 'MANUAL',
    },
    rules: { type: [Schema.Types.Mixed] as any, default: [] },
    note: String,
    createdBy: String,
    changeRequestId: String,
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'pricing_versions' },
);
PricingVersionSchema.index({ merchantId: 1, version: -1 });
PricingVersionSchema.index({ createdAt: -1 });
export const PricingVersion = mongoose.model<IPricingVersion>('PricingVersion', PricingVersionSchema);

