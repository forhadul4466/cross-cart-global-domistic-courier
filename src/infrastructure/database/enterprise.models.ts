import mongoose, { Document, Schema } from 'mongoose';
import { randomUUID } from 'node:crypto';

/**
 * Enterprise network, finance-reconciliation and back-office collections.
 *
 * These live alongside the original courier collections in models/index.ts.
 * Keeping them in a dedicated module avoids touching any of the legacy
 * financial schemas while giving the newer workflows strongly-typed,
 * auditable collections of their own.
 */

const uuid = { type: String, default: () => randomUUID() };
const ref = (model: string) => ({ type: String, ref: model });
const timestamps = true;

function defineModel(name: string, schema: Schema<any>): any {
  return (mongoose.models[name] as any) || mongoose.model(name, schema as any);
}

// ---------------------------------------------------------------------------
// Organization / Franchise / Branch network
// ---------------------------------------------------------------------------

export interface IOrganization extends Document<any> {
  _id: string;
  name: string;
  code: string;
  type: string;
  parentOrganizationId?: string;
  status: string;
  ownerUserId?: string;
  phone?: string;
  email?: string;
  address?: string;
  district?: string;
  division?: string;
  settings?: Record<string, any>;
  createdBy?: string;
  deletedAt?: Date;
}
const OrganizationSchema = new Schema(
  {
    _id: uuid,
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    type: { type: String, enum: ['FRANCHISE_NETWORK', 'COMPANY', 'PARTNER', 'REGIONAL'], default: 'FRANCHISE_NETWORK' },
    parentOrganizationId: ref('Organization'),
    status: { type: String, enum: ['ACTIVE', 'SUSPENDED', 'INACTIVE'], default: 'ACTIVE' },
    ownerUserId: ref('User'),
    phone: String,
    email: String,
    address: String,
    district: String,
    division: String,
    settings: Schema.Types.Mixed,
    createdBy: String,
    deletedAt: Date,
  },
  { timestamps, collection: 'organizations' },
);
OrganizationSchema.index({ parentOrganizationId: 1 });
OrganizationSchema.index({ status: 1 });
export const Organization = defineModel('Organization', OrganizationSchema);

export interface IFranchise extends Document<any> {
  _id: string;
  name: string;
  code: string;
  organizationId: string;
  ownerUserId?: string;
  ownerName?: string;
  ownerPhone?: string;
  ownerEmail?: string;
  address?: string;
  district?: string;
  division?: string;
  territory?: Record<string, any>;
  status: string;
  commissionRate?: number;
  approvedBy?: string;
  approvedAt?: Date;
  rejectedBy?: string;
  rejectedAt?: Date;
  rejectionReason?: string;
  notes?: string;
  createdBy?: string;
  deletedAt?: Date;
}
const FranchiseSchema = new Schema(
  {
    _id: uuid,
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    organizationId: { ...ref('Organization'), required: true },
    ownerUserId: ref('User'),
    ownerName: String,
    ownerPhone: String,
    ownerEmail: String,
    address: String,
    district: String,
    division: String,
    territory: Schema.Types.Mixed,
    status: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'ACTIVE', 'SUSPENDED', 'REJECTED'],
      default: 'PENDING',
    },
    commissionRate: { type: Number, default: 0 },
    approvedBy: String,
    approvedAt: Date,
    rejectedBy: String,
    rejectedAt: Date,
    rejectionReason: String,
    notes: String,
    createdBy: String,
    deletedAt: Date,
  },
  { timestamps, collection: 'franchises' },
);
FranchiseSchema.index({ organizationId: 1, status: 1 });
FranchiseSchema.index({ status: 1 });
export const Franchise = defineModel('Franchise', FranchiseSchema);

export interface IFranchiseBranch extends Document<any> {
  _id: string;
  franchiseId: string;
  branchId: string;
  assignedBy?: string;
  assignedAt: Date;
  isActive: boolean;
}
const FranchiseBranchSchema = new Schema(
  {
    _id: uuid,
    franchiseId: { ...ref('Franchise'), required: true },
    branchId: { ...ref('Branch'), required: true },
    assignedBy: String,
    assignedAt: { type: Date, default: Date.now },
    isActive: { type: Boolean, default: true },
  },
  { timestamps, collection: 'franchise_branches' },
);
FranchiseBranchSchema.index({ franchiseId: 1, branchId: 1 }, { unique: true });
export const FranchiseBranch = defineModel('FranchiseBranch', FranchiseBranchSchema);

export interface IFranchiseCommissionRule extends Document<any> {
  _id: string;
  franchiseId: string;
  ratePercent: number;
  fixedFee: number;
  tiers?: any[];
  effectiveFrom?: Date;
  notes?: string;
  isActive: boolean;
  updatedBy?: string;
}
const FranchiseCommissionRuleSchema = new Schema(
  {
    _id: uuid,
    franchiseId: { ...ref('Franchise'), required: true },
    ratePercent: { type: Number, required: true, min: 0, max: 100 },
    fixedFee: { type: Number, default: 0 },
    tiers: { type: [Schema.Types.Mixed], default: [] },
    effectiveFrom: Date,
    notes: String,
    isActive: { type: Boolean, default: true },
    updatedBy: String,
  },
  { timestamps, collection: 'franchise_commission_rules' },
);
FranchiseCommissionRuleSchema.index({ franchiseId: 1, isActive: 1 });
export const FranchiseCommissionRule = defineModel(
  'FranchiseCommissionRule',
  FranchiseCommissionRuleSchema,
);

export interface IFranchiseSettlement extends Document<any> {
  _id: string;
  settlementNumber: string;
  franchiseId: string;
  organizationId: string;
  periodStart: Date;
  periodEnd: Date;
  grossAmount: number;
  commissionRate: number;
  commissionAmount: number;
  netPayable: number;
  status: string;
  notes?: string;
  approvedBy?: string;
  approvedAt?: Date;
  paidBy?: string;
  paidAt?: Date;
  payoutReference?: string;
  createdBy?: string;
}
const FranchiseSettlementSchema = new Schema(
  {
    _id: uuid,
    settlementNumber: { type: String, required: true, unique: true },
    franchiseId: { ...ref('Franchise'), required: true },
    organizationId: ref('Organization'),
    periodStart: { type: Date, required: true },
    periodEnd: { type: Date, required: true },
    grossAmount: { type: Number, default: 0 },
    commissionRate: { type: Number, default: 0 },
    commissionAmount: { type: Number, default: 0 },
    netPayable: { type: Number, default: 0 },
    status: { type: String, enum: ['PENDING', 'APPROVED', 'PAID', 'REJECTED'], default: 'PENDING' },
    notes: String,
    approvedBy: String,
    approvedAt: Date,
    paidBy: String,
    paidAt: Date,
    payoutReference: String,
    createdBy: String,
  },
  { timestamps, collection: 'franchise_settlements' },
);
FranchiseSettlementSchema.index({ franchiseId: 1, status: 1 });
FranchiseSettlementSchema.index({ periodStart: 1, periodEnd: 1 });
export const FranchiseSettlement = defineModel(
  'FranchiseSettlement',
  FranchiseSettlementSchema,
);

export interface IFranchiseDocument extends Document<any> {
  _id: string;
  franchiseId: string;
  title: string;
  type: string;
  url: string;
  fileName?: string;
  notes?: string;
  uploadedBy?: string;
  status: string;
}
const FranchiseDocumentSchema = new Schema(
  {
    _id: uuid,
    franchiseId: { ...ref('Franchise'), required: true },
    title: { type: String, required: true },
    type: { type: String, enum: ['AGREEMENT', 'LICENSE', 'NID', 'TRADE_LICENSE', 'OTHER'], default: 'OTHER' },
    url: { type: String, required: true },
    fileName: String,
    notes: String,
    uploadedBy: String,
    status: { type: String, enum: ['UPLOADED', 'VERIFIED', 'REJECTED'], default: 'UPLOADED' },
  },
  { timestamps, collection: 'franchise_documents' },
);
FranchiseDocumentSchema.index({ franchiseId: 1 });
export const FranchiseDocument = defineModel('FranchiseDocument', FranchiseDocumentSchema);

export interface IBranch extends Document<any> {
  _id: string;
  name: string;
  code: string;
  organizationId: string;
  franchiseId?: string;
  hubId?: string;
  type: string;
  managerUserId?: string;
  phone?: string;
  email?: string;
  address?: string;
  district?: string;
  division?: string;
  status: string;
  workingHours?: any;
  capacity?: number;
  archivedAt?: Date;
  archivedBy?: string;
  createdBy?: string;
}
const BranchSchema = new Schema(
  {
    _id: uuid,
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    organizationId: { ...ref('Organization'), required: true },
    franchiseId: ref('Franchise'),
    hubId: ref('Hub'),
    type: { type: String, enum: ['FRANCHISE_BRANCH', 'COMPANY_BRANCH', 'HUB_BRANCH', 'PICKUP_POINT'], default: 'FRANCHISE_BRANCH' },
    managerUserId: ref('User'),
    phone: String,
    email: String,
    address: String,
    district: String,
    division: String,
    status: { type: String, enum: ['ACTIVE', 'SUSPENDED', 'INACTIVE', 'ARCHIVED'], default: 'ACTIVE' },
    workingHours: Schema.Types.Mixed,
    capacity: Number,
    archivedAt: Date,
    archivedBy: String,
    createdBy: String,
  },
  { timestamps, collection: 'branches' },
);
BranchSchema.index({ organizationId: 1, status: 1 });
BranchSchema.index({ franchiseId: 1, status: 1 });
BranchSchema.index({ hubId: 1 });
export const Branch = defineModel('Branch', BranchSchema);

export interface IBranchStaff extends Document<any> {
  _id: string;
  branchId: string;
  userId: string;
  designation?: string;
  role?: string;
  assignedBy?: string;
  assignedAt: Date;
  isActive: boolean;
}
const BranchStaffSchema = new Schema(
  {
    _id: uuid,
    branchId: { ...ref('Branch'), required: true },
    userId: { ...ref('User'), required: true },
    designation: String,
    role: String,
    assignedBy: String,
    assignedAt: { type: Date, default: Date.now },
    isActive: { type: Boolean, default: true },
  },
  { timestamps, collection: 'branch_staff' },
);
BranchStaffSchema.index({ branchId: 1, userId: 1 }, { unique: true });
BranchStaffSchema.index({ userId: 1, isActive: 1 });
export const BranchStaff = defineModel('BranchStaff', BranchStaffSchema);

// ---------------------------------------------------------------------------
// Immutable financial ledger
// ---------------------------------------------------------------------------

export interface IFinancialLedger extends Document<any> {
  _id: string;
  entryNumber: string;
  organizationId?: string;
  franchiseId?: string;
  branchId?: string;
  hubId?: string;
  merchantId?: string;
  riderId?: string;
  customerId?: string;
  type: string;
  direction: 'CREDIT' | 'DEBIT';
  amount: number;
  currency: string;
  referenceType?: string;
  referenceId?: string;
  description?: string;
  metadata?: Record<string, any>;
  reversalOf?: string;
  createdBy?: string;
  createdAt: Date;
}
const FinancialLedgerSchema = new Schema(
  {
    _id: uuid,
    entryNumber: { type: String, required: true, unique: true },
    organizationId: ref('Organization'),
    franchiseId: ref('Franchise'),
    branchId: ref('Branch'),
    hubId: ref('Hub'),
    merchantId: ref('Merchant'),
    riderId: ref('Rider'),
    customerId: ref('User'),
    type: {
      type: String,
      enum: [
        'COD_COLLECTION',
        'COD_HANDOVER',
        'BRANCH_CONFIRMATION',
        'FINANCE_VERIFICATION',
        'SETTLEMENT',
        'FRANCHISE_SETTLEMENT',
        'COMMISSION',
        'ADJUSTMENT',
        'PAYOUT',
        'PAYROLL',
        'REVERSAL',
        'OTHER',
      ],
      required: true,
    },
    direction: { type: String, enum: ['CREDIT', 'DEBIT'], required: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'BDT' },
    referenceType: String,
    referenceId: String,
    description: String,
    metadata: Schema.Types.Mixed,
    reversalOf: ref('FinancialLedger'),
    createdBy: { type: String, required: true },
    createdAt: { type: Date, default: Date.now, immutable: true },
  },
  { timestamps: false, collection: 'financial_ledger' },
);
FinancialLedgerSchema.index({ organizationId: 1, createdAt: -1 });
FinancialLedgerSchema.index({ franchiseId: 1, createdAt: -1 });
FinancialLedgerSchema.index({ branchId: 1, createdAt: -1 });
FinancialLedgerSchema.index({ referenceType: 1, referenceId: 1 });
// Financial history is append-only: corrections must be posted as a REVERSAL
// or ADJUSTMENT entry, never by editing or deleting a previous row.
for (const hook of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'deleteOne', 'deleteMany', 'findOneAndDelete'] as const) {
  FinancialLedgerSchema.pre(hook as any, function () {
    throw new Error('Financial ledger is immutable; post a reversal or adjustment entry instead');
  });
}
export const FinancialLedger = defineModel('FinancialLedger', FinancialLedgerSchema);

// ---------------------------------------------------------------------------
// Inter-branch / hub transfers
// ---------------------------------------------------------------------------

export interface IBranchTransfer extends Document<any> {
  _id: string;
  transferNumber: string;
  organizationId?: string;
  franchiseId?: string;
  fromType: 'BRANCH' | 'HUB';
  fromId: string;
  toType: 'BRANCH' | 'HUB';
  toId: string;
  status: string;
  items: any;
  timeline: any;
  vehicleId?: string;
  driverName?: string;
  sealNumber?: string;
  manifestNumber?: string;
  notes?: string;
  createdBy: string;
  verifiedBy?: string;
  verifiedAt?: Date;
  dispatchedBy?: string;
  dispatchedAt?: Date;
  receivedBy?: string;
  receivedAt?: Date;
}
const BranchTransferSchema = new Schema(
  {
    _id: uuid,
    transferNumber: { type: String, required: true, unique: true },
    organizationId: ref('Organization'),
    franchiseId: ref('Franchise'),
    fromType: { type: String, enum: ['BRANCH', 'HUB'], required: true },
    fromId: { type: String, required: true },
    toType: { type: String, enum: ['BRANCH', 'HUB'], required: true },
    toId: { type: String, required: true },
    status: {
      type: String,
      enum: ['DRAFT', 'VERIFIED', 'DISPATCHED', 'IN_TRANSIT', 'RECEIVED', 'PARTIALLY_RECEIVED', 'DISCREPANCY', 'CANCELLED'],
      default: 'DRAFT',
    },
    items: { type: Schema.Types.Mixed, default: [] } as any,
    timeline: { type: Schema.Types.Mixed, default: [] } as any,
    vehicleId: ref('Vehicle'),
    driverName: String,
    sealNumber: String,
    manifestNumber: String,
    notes: String,
    createdBy: { type: String, required: true },
    verifiedBy: String,
    verifiedAt: Date,
    dispatchedBy: String,
    dispatchedAt: Date,
    receivedBy: String,
    receivedAt: Date,
  },
  { timestamps, collection: 'branch_transfers' },
);
BranchTransferSchema.index({ status: 1, createdAt: -1 });
BranchTransferSchema.index({ fromId: 1, createdAt: -1 });
BranchTransferSchema.index({ toId: 1, createdAt: -1 });
BranchTransferSchema.index({ organizationId: 1, franchiseId: 1 });
export const BranchTransfer = defineModel('BranchTransfer', BranchTransferSchema);

// ---------------------------------------------------------------------------
// Custom roles + scoped user-role assignments
// ---------------------------------------------------------------------------

export interface IAccessRole extends Document<any> {
  _id: string;
  code: string;
  name: string;
  description?: string;
  scope: string;
  permissions: string[];
  isSystem: boolean;
  isActive: boolean;
  organizationId?: string;
  createdBy?: string;
}
const AccessRoleSchema = new Schema(
  {
    _id: uuid,
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    description: String,
    scope: {
      type: String,
      enum: ['GLOBAL', 'ORGANIZATION', 'FRANCHISE', 'BRANCH', 'HUB', 'SELF'],
      default: 'ORGANIZATION',
    },
    permissions: { type: [String], default: [] },
    isSystem: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    organizationId: ref('Organization'),
    createdBy: String,
  },
  { timestamps, collection: 'access_roles' },
);
AccessRoleSchema.index({ scope: 1, isActive: 1 });
export const AccessRole = defineModel('AccessRole', AccessRoleSchema);

export interface IUserRoleAssignment extends Document<any> {
  _id: string;
  userId: string;
  roleId: string;
  roleCode: string;
  scope: string;
  organizationId?: string;
  franchiseId?: string;
  branchId?: string;
  hubId?: string;
  assignedBy?: string;
  assignedAt: Date;
  isActive: boolean;
}
const UserRoleAssignmentSchema = new Schema(
  {
    _id: uuid,
    userId: { ...ref('User'), required: true },
    roleId: { ...ref('AccessRole'), required: true },
    roleCode: { type: String, required: true },
    scope: { type: String, default: 'ORGANIZATION' },
    organizationId: ref('Organization'),
    franchiseId: ref('Franchise'),
    branchId: ref('Branch'),
    hubId: ref('Hub'),
    assignedBy: String,
    assignedAt: { type: Date, default: Date.now },
    isActive: { type: Boolean, default: true },
  },
  { timestamps, collection: 'user_role_assignments' },
);
UserRoleAssignmentSchema.index({ userId: 1, isActive: 1 });
UserRoleAssignmentSchema.index({ userId: 1, roleId: 1 }, { unique: true });
export const UserRoleAssignment = defineModel(
  'UserRoleAssignment',
  UserRoleAssignmentSchema,
);

// ---------------------------------------------------------------------------
// Pricing extensions
// ---------------------------------------------------------------------------

export interface IPricingZone extends Document<any> {
  _id: string;
  code: string;
  name: string;
  type: string;
  coverage?: any;
  baseRate: number;
  perKgRate: number;
  codFeePercent: number;
  minCharge?: number;
  isActive: boolean;
  priority: number;
  effectiveFrom?: Date;
  effectiveTo?: Date;
  metadata?: Record<string, any>;
  createdBy?: string;
}
const PricingZoneSchema = new Schema(
  {
    _id: uuid,
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true },
    type: { type: String, enum: ['DIVISION', 'DISTRICT', 'UPAZILA', 'ZONE', 'CUSTOM'], default: 'ZONE' },
    coverage: Schema.Types.Mixed,
    baseRate: { type: Number, required: true, min: 0 },
    perKgRate: { type: Number, default: 0, min: 0 },
    codFeePercent: { type: Number, default: 0, min: 0, max: 100 },
    minCharge: Number,
    isActive: { type: Boolean, default: true },
    priority: { type: Number, default: 0 },
    effectiveFrom: Date,
    effectiveTo: Date,
    metadata: Schema.Types.Mixed,
    createdBy: String,
  },
  { timestamps, collection: 'pricing_zones' },
);
PricingZoneSchema.index({ isActive: 1, priority: -1 });
export const PricingZone = defineModel('PricingZone', PricingZoneSchema);

export interface IPricingSurcharge extends Document<any> {
  _id: string;
  code: string;
  name: string;
  type: string;
  amountType: 'FIXED' | 'PERCENT';
  amount: number;
  conditions?: Record<string, any>;
  isActive: boolean;
  effectiveFrom?: Date;
  effectiveTo?: Date;
  createdBy?: string;
}
const PricingSurchargeSchema = new Schema(
  {
    _id: uuid,
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true },
    type: {
      type: String,
      enum: ['FUEL', 'REMOTE_AREA', 'PEAK_HOUR', 'WEIGHT', 'COD', 'FRAGILE', 'INSURANCE', 'OCCASIONAL', 'OTHER'],
      default: 'OTHER',
    },
    amountType: { type: String, enum: ['FIXED', 'PERCENT'], default: 'FIXED' },
    amount: { type: Number, required: true, min: 0 },
    conditions: Schema.Types.Mixed,
    isActive: { type: Boolean, default: true },
    effectiveFrom: Date,
    effectiveTo: Date,
    createdBy: String,
  },
  { timestamps, collection: 'pricing_surcharges' },
);
PricingSurchargeSchema.index({ isActive: 1, type: 1 });
export const PricingSurcharge = defineModel('PricingSurcharge', PricingSurchargeSchema);

export interface IPricingHistory extends Document<any> {
  _id: string;
  ruleType: string;
  ruleId: string;
  action: string;
  before?: Record<string, any>;
  after?: Record<string, any>;
  changedBy?: string;
  note?: string;
}
const PricingHistorySchema = new Schema(
  {
    _id: uuid,
    ruleType: { type: String, required: true },
    ruleId: { type: String, required: true },
    action: { type: String, required: true },
    before: Schema.Types.Mixed,
    after: Schema.Types.Mixed,
    changedBy: String,
    note: String,
  },
  { timestamps, collection: 'pricing_history' },
);
PricingHistorySchema.index({ ruleType: 1, ruleId: 1, createdAt: -1 });
export const PricingHistory = defineModel('PricingHistory', PricingHistorySchema);

// ---------------------------------------------------------------------------
// Parcel / delivery operational extensions
// ---------------------------------------------------------------------------

export interface IParcelOperationalAction extends Document<any> {
  _id: string;
  parcelId: string;
  action: string;
  previousStatus?: string;
  newStatus?: string;
  reason?: string;
  metadata?: Record<string, any>;
  actorId?: string;
  actorRole?: string;
  createdAt: Date;
}
const ParcelOperationalActionSchema = new Schema(
  {
    _id: uuid,
    parcelId: { ...ref('Parcel'), required: true },
    action: { type: String, enum: ['REASSIGN', 'HOLD', 'RELEASE'], required: true },
    previousStatus: String,
    newStatus: String,
    reason: String,
    metadata: Schema.Types.Mixed,
    actorId: String,
    actorRole: String,
    createdAt: { type: Date, default: Date.now },
  },
  { timestamps: false, collection: 'parcel_operational_actions' },
);
ParcelOperationalActionSchema.index({ parcelId: 1, createdAt: -1 });
export const ParcelOperationalAction = defineModel(
  'ParcelOperationalAction',
  ParcelOperationalActionSchema,
);

export interface IDeliveryAttempt extends Document<any> {
  _id: string;
  parcelId: string;
  assignmentId: string;
  riderId?: string;
  attemptNumber: number;
  status: string;
  reason?: string;
  note?: string;
  location?: string;
  latitude?: number;
  longitude?: number;
  photoUrl?: string;
  signature?: string;
  recordedBy?: string;
  attemptedAt: Date;
}
const DeliveryAttemptSchema = new Schema(
  {
    _id: uuid,
    parcelId: { ...ref('Parcel'), required: true },
    assignmentId: { ...ref('DeliveryAssignment'), required: true },
    riderId: ref('Rider'),
    attemptNumber: { type: Number, default: 1 },
    status: { type: String, required: true },
    reason: String,
    note: String,
    location: String,
    latitude: Number,
    longitude: Number,
    photoUrl: String,
    signature: String,
    recordedBy: String,
    attemptedAt: { type: Date, default: Date.now },
  },
  { timestamps: false, collection: 'delivery_attempts' },
);
DeliveryAttemptSchema.index({ parcelId: 1, attemptedAt: -1 });
DeliveryAttemptSchema.index({ assignmentId: 1 });
export const DeliveryAttempt = defineModel('DeliveryAttempt', DeliveryAttemptSchema);

// ---------------------------------------------------------------------------
// COD daily reconciliation + hub reconciliation
// ---------------------------------------------------------------------------

export interface ICodReconciliation extends Document<any> {
  _id: string;
  reconciliationDate: string;
  branchId?: string;
  hubId?: string;
  status: string;
  totals?: Record<string, any>;
  difference?: number;
  notes?: string;
  createdBy?: string;
  verifiedBy?: string;
  verifiedAt?: Date;
  closedBy?: string;
  closedAt?: Date;
}
const CodReconciliationSchema = new Schema(
  {
    _id: uuid,
    reconciliationDate: { type: String, required: true },
    branchId: ref('Branch'),
    hubId: ref('Hub'),
    status: { type: String, enum: ['OPEN', 'VERIFIED', 'CLOSED', 'DISPUTED'], default: 'OPEN' },
    totals: Schema.Types.Mixed,
    difference: { type: Number, default: 0 },
    notes: String,
    createdBy: String,
    verifiedBy: String,
    verifiedAt: Date,
    closedBy: String,
    closedAt: Date,
  },
  { timestamps, collection: 'cod_reconciliations' },
);
CodReconciliationSchema.index({ branchId: 1, reconciliationDate: 1 });
CodReconciliationSchema.index({ hubId: 1, reconciliationDate: 1 });
CodReconciliationSchema.index({ status: 1 });
export const CodReconciliation = defineModel('CodReconciliation', CodReconciliationSchema);

export interface IHubReconciliation extends Document<any> {
  _id: string;
  hubId: string;
  date: string;
  status: string;
  systemParcels: number;
  physicalParcels?: number;
  difference: number;
  systemWeightKg: number;
  physicalWeightKg?: number;
  notes?: string;
  countedBy?: string;
  countedAt: Date;
}
const HubReconciliationSchema = new Schema(
  {
    _id: uuid,
    hubId: { ...ref('Hub'), required: true },
    date: { type: String, required: true },
    status: { type: String, enum: ['OPEN', 'VERIFIED', 'DISCREPANCY', 'CLOSED'], default: 'OPEN' },
    systemParcels: { type: Number, default: 0 },
    physicalParcels: Number,
    difference: { type: Number, default: 0 },
    systemWeightKg: { type: Number, default: 0 },
    physicalWeightKg: Number,
    notes: String,
    countedBy: String,
    countedAt: { type: Date, default: Date.now },
  },
  { timestamps, collection: 'hub_reconciliations' },
);
HubReconciliationSchema.index({ hubId: 1, date: -1 });
export const HubReconciliation = defineModel('HubReconciliation', HubReconciliationSchema);

// ---------------------------------------------------------------------------
// Fleet / HR / payroll
// ---------------------------------------------------------------------------

export interface IVehicleTrip extends Document<any> {
  _id: string;
  vehicleId: string;
  driverId?: string;
  riderId?: string;
  origin: string;
  destination: string;
  purpose?: string;
  status: string;
  startedAt?: Date;
  endedAt?: Date;
  startOdometer?: number;
  endOdometer?: number;
  distanceKm?: number;
  notes?: string;
  createdBy?: string;
}
const VehicleTripSchema = new Schema(
  {
    _id: uuid,
    vehicleId: { ...ref('Vehicle'), required: true },
    driverId: ref('User'),
    riderId: ref('Rider'),
    origin: { type: String, required: true },
    destination: { type: String, required: true },
    purpose: String,
    status: { type: String, enum: ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'], default: 'SCHEDULED' },
    startedAt: Date,
    endedAt: Date,
    startOdometer: Number,
    endOdometer: Number,
    distanceKm: Number,
    notes: String,
    createdBy: String,
  },
  { timestamps, collection: 'vehicle_trips' },
);
VehicleTripSchema.index({ vehicleId: 1, startedAt: -1 });
export const VehicleTrip = defineModel('VehicleTrip', VehicleTripSchema);

export interface IVehicleFuelLog extends Document<any> {
  _id: string;
  vehicleId: string;
  liters: number;
  amount: number;
  odometerKm?: number;
  station?: string;
  fuelType?: string;
  fueledAt: Date;
  receiptUrl?: string;
  recordedBy?: string;
}
const VehicleFuelLogSchema = new Schema(
  {
    _id: uuid,
    vehicleId: { ...ref('Vehicle'), required: true },
    liters: { type: Number, required: true, min: 0 },
    amount: { type: Number, required: true, min: 0 },
    odometerKm: Number,
    station: String,
    fuelType: { type: String, default: 'DIESEL' },
    fueledAt: { type: Date, default: Date.now },
    receiptUrl: String,
    recordedBy: String,
  },
  { timestamps, collection: 'vehicle_fuel_logs' },
);
VehicleFuelLogSchema.index({ vehicleId: 1, fueledAt: -1 });
export const VehicleFuelLog = defineModel('VehicleFuelLog', VehicleFuelLogSchema);

export interface IVehicleExpense extends Document<any> {
  _id: string;
  vehicleId: string;
  category: string;
  amount: number;
  description?: string;
  incurredAt: Date;
  receiptUrl?: string;
  status: string;
  recordedBy?: string;
}
const VehicleExpenseSchema = new Schema(
  {
    _id: uuid,
    vehicleId: { ...ref('Vehicle'), required: true },
    category: { type: String, enum: ['TOLL', 'PARKING', 'REPAIR', 'TYRE', 'INSURANCE', 'TAX', 'FINE', 'OTHER'], default: 'OTHER' },
    amount: { type: Number, required: true, min: 0 },
    description: String,
    incurredAt: { type: Date, default: Date.now },
    receiptUrl: String,
    status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING' },
    recordedBy: String,
  },
  { timestamps, collection: 'vehicle_expenses' },
);
VehicleExpenseSchema.index({ vehicleId: 1, incurredAt: -1 });
export const VehicleExpense = defineModel('VehicleExpense', VehicleExpenseSchema);

export interface IEmployee extends Document<any> {
  _id: string;
  employeeCode: string;
  userId?: string;
  fullName: string;
  phone: string;
  email?: string;
  designation: string;
  department?: string;
  employmentType?: string;
  organizationId?: string;
  franchiseId?: string;
  branchId?: string;
  hubId?: string;
  joiningDate?: Date;
  salary?: number;
  status: string;
  documents: any;
  branches: string[];
  address?: string;
  emergencyContact?: { name?: string; phone?: string; relation?: string };
  createdBy?: string;
  archivedAt?: Date;
}
const EmployeeSchema = new Schema(
  {
    _id: uuid,
    employeeCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
    userId: ref('User'),
    fullName: { type: String, required: true },
    phone: { type: String, required: true },
    email: String,
    designation: { type: String, required: true },
    department: String,
    employmentType: { type: String, enum: ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN'], default: 'FULL_TIME' },
    organizationId: ref('Organization'),
    franchiseId: ref('Franchise'),
    branchId: ref('Branch'),
    hubId: ref('Hub'),
    joiningDate: Date,
    salary: { type: Number, default: 0 },
    status: { type: String, enum: ['ACTIVE', 'ON_LEAVE', 'SUSPENDED', 'TERMINATED', 'ARCHIVED'], default: 'ACTIVE' },
    documents: { type: Schema.Types.Mixed, default: [] } as any,
    branches: { type: [String], default: [] },
    address: String,
    emergencyContact: Schema.Types.Mixed,
    createdBy: String,
    archivedAt: Date,
  },
  { timestamps, collection: 'employees' },
);
EmployeeSchema.index({ organizationId: 1, branchId: 1, status: 1 });
EmployeeSchema.index({ userId: 1 });
export const Employee = defineModel('Employee', EmployeeSchema);

export interface IPayroll extends Document<any> {
  _id: string;
  payrollNumber: string;
  employeeId: string;
  month: string;
  basicSalary: number;
  allowances: number;
  bonus: number;
  overtime: number;
  deductions: number;
  netPayable: number;
  status: string;
  notes?: string;
  createdBy?: string;
  approvedBy?: string;
  approvedAt?: Date;
  paidBy?: string;
  paidAt?: Date;
  paymentMethod?: string;
  paymentReference?: string;
}
const PayrollSchema = new Schema(
  {
    _id: uuid,
    payrollNumber: { type: String, required: true, unique: true },
    employeeId: { ...ref('Employee'), required: true },
    month: { type: String, required: true },
    basicSalary: { type: Number, required: true, min: 0 },
    allowances: { type: Number, default: 0 },
    bonus: { type: Number, default: 0 },
    overtime: { type: Number, default: 0 },
    deductions: { type: Number, default: 0 },
    netPayable: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ['DRAFT', 'PENDING', 'APPROVED', 'PAID', 'CANCELLED'], default: 'PENDING' },
    notes: String,
    createdBy: String,
    approvedBy: String,
    approvedAt: Date,
    paidBy: String,
    paidAt: Date,
    paymentMethod: String,
    paymentReference: String,
  },
  { timestamps, collection: 'payrolls' },
);
PayrollSchema.index({ employeeId: 1, month: 1 }, { unique: true });
PayrollSchema.index({ status: 1, month: 1 });
export const Payroll = defineModel('Payroll', PayrollSchema);

// ---------------------------------------------------------------------------
// Claims attachments, SLA, fraud, inventory
// ---------------------------------------------------------------------------

export interface IClaimAttachment extends Document<any> {
  _id: string;
  claimId: string;
  title?: string;
  type?: string;
  url: string;
  fileName?: string;
  uploadedBy?: string;
}
const ClaimAttachmentSchema = new Schema(
  {
    _id: uuid,
    claimId: { ...ref('ParcelClaim'), required: true },
    title: String,
    type: { type: String, default: 'EVIDENCE' },
    url: { type: String, required: true },
    fileName: String,
    uploadedBy: String,
  },
  { timestamps, collection: 'claim_attachments' },
);
ClaimAttachmentSchema.index({ claimId: 1, createdAt: -1 });
export const ClaimAttachment = defineModel('ClaimAttachment', ClaimAttachmentSchema);

export interface ISlaRule extends Document<any> {
  _id: string;
  code: string;
  name: string;
  metric: string;
  targetMinutes: number;
  priority?: string;
  serviceType?: string;
  fromDistrict?: string;
  toDistrict?: string;
  isActive: boolean;
  notes?: string;
  createdBy?: string;
}
const SlaRuleSchema = new Schema(
  {
    _id: uuid,
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true },
    metric: { type: String, enum: ['DELIVERY_TIME', 'PICKUP_TIME', 'TRANSIT_TIME', 'ATTEMPT_COUNT'], default: 'DELIVERY_TIME' },
    targetMinutes: { type: Number, required: true, min: 1 },
    priority: String,
    serviceType: String,
    fromDistrict: String,
    toDistrict: String,
    isActive: { type: Boolean, default: true },
    notes: String,
    createdBy: String,
  },
  { timestamps, collection: 'sla_rules' },
);
SlaRuleSchema.index({ isActive: 1, metric: 1 });
export const SlaRule = defineModel('SlaRule', SlaRuleSchema);

export interface ISlaViolation extends Document<any> {
  _id: string;
  ruleId: string;
  parcelId: string;
  trackingNumber?: string;
  metric: string;
  targetMinutes: number;
  actualMinutes: number;
  overdueMinutes: number;
  status: string;
  detectedAt: Date;
  resolvedAt?: Date;
  notes?: string;
}
const SlaViolationSchema = new Schema(
  {
    _id: uuid,
    ruleId: { ...ref('SlaRule'), required: true },
    parcelId: { ...ref('Parcel'), required: true },
    trackingNumber: String,
    metric: { type: String, required: true },
    targetMinutes: { type: Number, required: true },
    actualMinutes: { type: Number, required: true },
    overdueMinutes: { type: Number, required: true },
    status: { type: String, enum: ['OPEN', 'ACKNOWLEDGED', 'RESOLVED', 'WAIVED'], default: 'OPEN' },
    detectedAt: { type: Date, default: Date.now },
    resolvedAt: Date,
    notes: String,
  },
  { timestamps, collection: 'sla_violations' },
);
SlaViolationSchema.index({ ruleId: 1, parcelId: 1 }, { unique: true });
SlaViolationSchema.index({ status: 1, detectedAt: -1 });
export const SlaViolation = defineModel('SlaViolation', SlaViolationSchema);

export interface IFraudRule extends Document<any> {
  _id: string;
  code: string;
  name: string;
  type: string;
  threshold?: number;
  windowMinutes?: number;
  conditions?: Record<string, any>;
  severity: string;
  isActive: boolean;
  notes?: string;
  createdBy?: string;
}
const FraudRuleSchema = new Schema(
  {
    _id: uuid,
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true },
    type: {
      type: String,
      enum: ['MAX_COD', 'MAX_WEIGHT', 'HIGH_FREQUENCY', 'BLACKLIST_PHONE', 'DUPLICATE_ORDER', 'MISMATCH_ADDRESS', 'CUSTOM'],
      default: 'CUSTOM',
    },
    threshold: Number,
    windowMinutes: Number,
    conditions: Schema.Types.Mixed,
    severity: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'], default: 'MEDIUM' },
    isActive: { type: Boolean, default: true },
    notes: String,
    createdBy: String,
  },
  { timestamps, collection: 'fraud_rules' },
);
FraudRuleSchema.index({ isActive: 1, type: 1 });
export const FraudRule = defineModel('FraudRule', FraudRuleSchema);

export interface IFraudAlert extends Document<any> {
  _id: string;
  alertNumber: string;
  ruleId?: string;
  ruleCode?: string;
  severity: string;
  status: string;
  merchantId?: string;
  userId?: string;
  parcelId?: string;
  title: string;
  description?: string;
  details?: Record<string, any>;
  detectedAt: Date;
  investigatedBy?: string;
  investigatedAt?: Date;
  resolution?: string;
  resolutionNote?: string;
}
const FraudAlertSchema = new Schema(
  {
    _id: uuid,
    alertNumber: { type: String, required: true, unique: true },
    ruleId: ref('FraudRule'),
    ruleCode: String,
    severity: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'], default: 'MEDIUM' },
    status: { type: String, enum: ['OPEN', 'INVESTIGATING', 'CONFIRMED', 'DISMISSED'], default: 'OPEN' },
    merchantId: ref('Merchant'),
    userId: ref('User'),
    parcelId: ref('Parcel'),
    title: { type: String, required: true },
    description: String,
    details: Schema.Types.Mixed,
    detectedAt: { type: Date, default: Date.now },
    investigatedBy: String,
    investigatedAt: Date,
    resolution: String,
    resolutionNote: String,
  },
  { timestamps, collection: 'fraud_alerts' },
);
FraudAlertSchema.index({ status: 1, detectedAt: -1 });
FraudAlertSchema.index({ merchantId: 1, detectedAt: -1 });
export const FraudAlert = defineModel('FraudAlert', FraudAlertSchema);

export interface IInventoryItem extends Document<any> {
  _id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  quantity: number;
  reservedQuantity: number;
  reorderLevel: number;
  unitCost: number;
  hubId?: string;
  branchId?: string;
  location?: string;
  status: string;
  notes?: string;
  createdBy?: string;
}
const InventoryItemSchema = new Schema(
  {
    _id: uuid,
    sku: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true },
    category: { type: String, default: 'PACKAGING' },
    unit: { type: String, default: 'PIECE' },
    quantity: { type: Number, default: 0, min: 0 },
    reservedQuantity: { type: Number, default: 0, min: 0 },
    reorderLevel: { type: Number, default: 0, min: 0 },
    unitCost: { type: Number, default: 0, min: 0 },
    hubId: ref('Hub'),
    branchId: ref('Branch'),
    location: String,
    status: { type: String, enum: ['ACTIVE', 'INACTIVE', 'DISCONTINUED'], default: 'ACTIVE' },
    notes: String,
    createdBy: String,
  },
  { timestamps, collection: 'inventory_items' },
);
InventoryItemSchema.index({ hubId: 1, branchId: 1, category: 1 });
InventoryItemSchema.index({ status: 1 });
export const InventoryItem = defineModel('InventoryItem', InventoryItemSchema);

export interface IInventoryAdjustment extends Document<any> {
  _id: string;
  adjustmentNumber: string;
  itemId: string;
  type: string;
  quantity: number;
  previousQuantity: number;
  newQuantity: number;
  reason: string;
  reference?: string;
  adjustedBy?: string;
}
const InventoryAdjustmentSchema = new Schema(
  {
    _id: uuid,
    adjustmentNumber: { type: String, required: true, unique: true },
    itemId: { ...ref('InventoryItem'), required: true },
    type: { type: String, enum: ['IN', 'OUT', 'ADJUSTMENT', 'DAMAGE', 'RETURN'], required: true },
    quantity: { type: Number, required: true },
    previousQuantity: { type: Number, required: true },
    newQuantity: { type: Number, required: true },
    reason: { type: String, required: true },
    reference: String,
    adjustedBy: String,
  },
  { timestamps, collection: 'inventory_adjustments' },
);
InventoryAdjustmentSchema.index({ itemId: 1, createdAt: -1 });
export const InventoryAdjustment = defineModel(
  'InventoryAdjustment',
  InventoryAdjustmentSchema,
);

export interface IInventoryReconciliation extends Document<any> {
  _id: string;
  date: string;
  hubId?: string;
  branchId?: string;
  status: string;
  items: any;
  totalDifference: number;
  notes?: string;
  countedBy?: string;
}
const InventoryReconciliationSchema = new Schema(
  {
    _id: uuid,
    date: { type: String, required: true },
    hubId: ref('Hub'),
    branchId: ref('Branch'),
    status: { type: String, enum: ['OPEN', 'VERIFIED', 'DISCREPANCY', 'CLOSED'], default: 'OPEN' },
    items: { type: Schema.Types.Mixed, default: [] } as any,
    totalDifference: { type: Number, default: 0 },
    notes: String,
    countedBy: String,
  },
  { timestamps, collection: 'inventory_reconciliations' },
);
InventoryReconciliationSchema.index({ hubId: 1, branchId: 1, date: -1 });
export const InventoryReconciliation = defineModel(
  'InventoryReconciliation',
  InventoryReconciliationSchema,
);

// ---------------------------------------------------------------------------
// Security / ops / backups / jobs
// ---------------------------------------------------------------------------

export interface ISecurityEvent extends Document<any> {
  _id: string;
  type: string;
  severity: string;
  userId?: string;
  actorId?: string;
  ipAddress?: string;
  userAgent?: string;
  resource?: string;
  description: string;
  metadata?: Record<string, any>;
  createdAt: Date;
}
const SecurityEventSchema = new Schema(
  {
    _id: uuid,
    type: { type: String, required: true },
    severity: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'], default: 'MEDIUM' },
    userId: ref('User'),
    actorId: ref('User'),
    ipAddress: String,
    userAgent: String,
    resource: String,
    description: { type: String, required: true },
    metadata: Schema.Types.Mixed,
    createdAt: { type: Date, default: Date.now },
  },
  { timestamps: false, collection: 'security_events' },
);
SecurityEventSchema.index({ createdAt: -1 });
SecurityEventSchema.index({ type: 1, createdAt: -1 });
export const SecurityEvent = defineModel('SecurityEvent', SecurityEventSchema);

export interface IBackupRecord extends Document<any> {
  _id: string;
  backupNumber: string;
  type: string;
  status: string;
  requestedBy?: string;
  note?: string;
  metadata?: Record<string, any>;
  startedAt?: Date;
  completedAt?: Date;
  sizeBytes?: number;
  location?: string;
  error?: string;
}
const BackupRecordSchema = new Schema(
  {
    _id: uuid,
    backupNumber: { type: String, required: true, unique: true },
    type: { type: String, enum: ['FULL', 'INCREMENTAL', 'DATABASE', 'UPLOADS'], default: 'FULL' },
    status: { type: String, enum: ['REQUESTED', 'RUNNING', 'COMPLETED', 'FAILED'], default: 'REQUESTED' },
    requestedBy: String,
    note: String,
    metadata: Schema.Types.Mixed,
    startedAt: Date,
    completedAt: Date,
    sizeBytes: Number,
    location: String,
    error: String,
  },
  { timestamps, collection: 'backups' },
);
BackupRecordSchema.index({ createdAt: -1 });
export const BackupRecord = defineModel('BackupRecord', BackupRecordSchema);

export interface IBackgroundJob extends Document<any> {
  _id: string;
  queue: string;
  jobName: string;
  payload?: any;
  status: string;
  attempts: number;
  maxAttempts: number;
  lastError?: string;
  result?: any;
  createdBy?: string;
  startedAt?: Date;
  completedAt?: Date;
  failedAt?: Date;
  availableAt?: Date;
}
const BackgroundJobSchema = new Schema(
  {
    _id: uuid,
    queue: { type: String, required: true },
    jobName: { type: String, required: true },
    payload: Schema.Types.Mixed,
    status: { type: String, enum: ['QUEUED', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED'], default: 'QUEUED' },
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 3 },
    lastError: String,
    result: Schema.Types.Mixed,
    createdBy: String,
    startedAt: Date,
    completedAt: Date,
    failedAt: Date,
    availableAt: Date,
  },
  { timestamps, collection: 'background_jobs' },
);
BackgroundJobSchema.index({ status: 1, createdAt: -1 });
BackgroundJobSchema.index({ queue: 1, status: 1 });
export const BackgroundJob = defineModel('BackgroundJob', BackgroundJobSchema);

export interface ISystemErrorLog extends Document<any> {
  _id: string;
  method?: string;
  url?: string;
  statusCode?: number;
  message: string;
  stack?: string;
  requestId?: string;
  userId?: string;
  metadata?: Record<string, any>;
  resolved: boolean;
  resolvedBy?: string;
  resolvedAt?: Date;
}
const SystemErrorLogSchema = new Schema(
  {
    _id: uuid,
    method: String,
    url: String,
    statusCode: Number,
    message: { type: String, required: true },
    stack: String,
    requestId: String,
    userId: String,
    metadata: Schema.Types.Mixed,
    resolved: { type: Boolean, default: false },
    resolvedBy: String,
    resolvedAt: Date,
  },
  { timestamps, collection: 'system_error_logs' },
);
SystemErrorLogSchema.index({ createdAt: -1 });
SystemErrorLogSchema.index({ resolved: 1 });
export const SystemErrorLog = defineModel('SystemErrorLog', SystemErrorLogSchema);
