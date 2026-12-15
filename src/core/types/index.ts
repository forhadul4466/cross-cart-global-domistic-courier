export type UUID = string;

export enum UserRole {
  SUPER_ADMIN = 'SUPER_ADMIN',
  ADMIN = 'ADMIN',
  MERCHANT = 'MERCHANT',
  MERCHANT_STAFF = 'MERCHANT_STAFF',
  CUSTOMER = 'CUSTOMER',
  RIDER = 'RIDER',
  HUB_MANAGER = 'HUB_MANAGER',
  HUB_OPERATOR = 'HUB_OPERATOR',
  FINANCE_MANAGER = 'FINANCE_MANAGER',
  FINANCE_AGENT = 'FINANCE_AGENT',
  SUPPORT_MANAGER = 'SUPPORT_MANAGER',
  SUPPORT_AGENT = 'SUPPORT_AGENT',
  PICKUP_SHOP_MANAGER = 'PICKUP_SHOP_MANAGER',
  PICKUP_SHOP_STAFF = 'PICKUP_SHOP_STAFF',
  ORGANIZATION_ADMIN = 'ORGANIZATION_ADMIN',
  FRANCHISE_ADMIN = 'FRANCHISE_ADMIN',
  BRANCH_MANAGER = 'BRANCH_MANAGER',
  OPERATIONS_MANAGER = 'OPERATIONS_MANAGER',
}

export enum ParcelStatus {
  CREATED = 'CREATED',
  PICKUP_REQUESTED = 'PICKUP_REQUESTED',
  PICKUP_ASSIGNED = 'PICKUP_ASSIGNED',
  PICKED_UP = 'PICKED_UP',
  ARRIVED_HUB = 'ARRIVED_HUB',
  SORTED = 'SORTED',
  DISPATCHED = 'DISPATCHED',
  IN_TRANSIT = 'IN_TRANSIT',
  ARRIVED_DESTINATION_HUB = 'ARRIVED_DESTINATION_HUB',
  RIDER_ASSIGNED = 'RIDER_ASSIGNED',
  OUT_FOR_DELIVERY = 'OUT_FOR_DELIVERY',
  /** Parcel-level locker booking confirmed; sender has not dropped yet. */
  LOCKER_BOOKED = 'LOCKER_BOOKED',
  /** Sender dropped the parcel into the origin locker. */
  AT_ORIGIN_LOCKER = 'AT_ORIGIN_LOCKER',
  /** Parcel is waiting for the recipient at a pickup shop. */
  AT_PICKUP_SHOP = 'AT_PICKUP_SHOP',
  /** Delivery rider stored the parcel in the destination locker. */
  AT_DESTINATION_LOCKER = 'AT_DESTINATION_LOCKER',
  DELIVERED = 'DELIVERED',
  FAILED_DELIVERY = 'FAILED_DELIVERY',
  ON_HOLD = 'ON_HOLD',
  RETURN_REQUESTED = 'RETURN_REQUESTED',
  RETURN_IN_TRANSIT = 'RETURN_IN_TRANSIT',
  RETURNED = 'RETURNED',
  CANCELLED = 'CANCELLED',
}

/**
 * Structured failed-delivery reasons (spec §22). Stored on the assignment as
 * `failReason` when a delivery attempt fails; drives reattempt/hold/return.
 */
export const DeliveryFailReason = {
  CUSTOMER_UNAVAILABLE: 'CUSTOMER_UNAVAILABLE',
  PHONE_UNREACHABLE: 'PHONE_UNREACHABLE',
  WRONG_ADDRESS: 'WRONG_ADDRESS',
  CUSTOMER_REFUSED: 'CUSTOMER_REFUSED',
  ADDRESS_CLOSED: 'ADDRESS_CLOSED',
  PAYMENT_ISSUE: 'PAYMENT_ISSUE',
  OTHER: 'OTHER',
} as const;
export type DeliveryFailReason = (typeof DeliveryFailReason)[keyof typeof DeliveryFailReason];

export enum HubType {
  NATIONAL_HUB = 'NATIONAL_HUB',
  REGIONAL_HUB = 'REGIONAL_HUB',
  DELIVERY_STATION = 'DELIVERY_STATION',
}

export enum LockerStatus {
  AVAILABLE = 'AVAILABLE',
  OCCUPIED = 'OCCUPIED',
  RESERVED = 'RESERVED',
  MAINTENANCE = 'MAINTENANCE',
  OFFLINE = 'OFFLINE',
}

export enum PaymentMethod {
  COD = 'COD',
  ONLINE = 'ONLINE',
  WALLET = 'WALLET',
  BANK_TRANSFER = 'BANK_TRANSFER',
}

export enum SettlementStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  PROCESSING = 'PROCESSING',
  PARTIALLY_PAID = 'PARTIALLY_PAID',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}

export enum TicketPriority {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  URGENT = 'URGENT',
}

export enum TicketStatus {
  OPEN = 'OPEN',
  IN_PROGRESS = 'IN_PROGRESS',
  RESOLVED = 'RESOLVED',
  CLOSED = 'CLOSED',
}

export enum AuditAction {
  LOGIN = 'LOGIN',
  LOGOUT = 'LOGOUT',
  PARCEL_CREATED = 'PARCEL_CREATED',
  PARCEL_UPDATED = 'PARCEL_UPDATED',
  PARCEL_DELIVERED = 'PARCEL_DELIVERED',
  SETTLEMENT_CREATED = 'SETTLEMENT_CREATED',
  SETTLEMENT_APPROVED = 'SETTLEMENT_APPROVED',
  USER_CREATED = 'USER_CREATED',
  USER_UPDATED = 'USER_UPDATED',
  USER_DELETED = 'USER_DELETED',
  ROLE_CHANGED = 'ROLE_CHANGED',
  PICKUP_ASSIGNED = 'PICKUP_ASSIGNED',
  PICKUP_COMPLETED = 'PICKUP_COMPLETED',
  PICKUP_CANCELLED = 'PICKUP_CANCELLED',
  DELIVERY_ASSIGNED = 'DELIVERY_ASSIGNED',
  DELIVERY_OTP_OVERRIDDEN = 'DELIVERY_OTP_OVERRIDDEN',
  PAYMENT_PROCESSED = 'PAYMENT_PROCESSED',
  PAYOUT_APPROVED = 'PAYOUT_APPROVED',
  PAYOUT_REJECTED = 'PAYOUT_REJECTED',
  PAYOUT_PROCESSED = 'PAYOUT_PROCESSED',
  MERCHANT_VERIFIED = 'MERCHANT_VERIFIED',
  MERCHANT_REJECTED = 'MERCHANT_REJECTED',
  MERCHANT_UPDATED = 'MERCHANT_UPDATED',
  RIDER_VERIFIED = 'RIDER_VERIFIED',
  RIDER_REJECTED = 'RIDER_REJECTED',
  PERMISSION_ASSIGNED = 'PERMISSION_ASSIGNED',
  PERMISSION_REMOVED = 'PERMISSION_REMOVED',
  SETTINGS_UPDATED = 'SETTINGS_UPDATED',
  HUB_SCAN_INBOUND = 'HUB_SCAN_INBOUND',
  HUB_SCAN_OUTBOUND = 'HUB_SCAN_OUTBOUND',
  HUB_SORT_PARCELS = 'HUB_SORT_PARCELS',
  MANIFEST_CREATED = 'MANIFEST_CREATED',
  MANIFEST_DISPATCHED = 'MANIFEST_DISPATCHED',
  MANIFEST_RECEIVED = 'MANIFEST_RECEIVED',
  MANIFEST_VERIFIED = 'MANIFEST_VERIFIED',
  RETURN_CREATED = 'RETURN_CREATED',
  REFUND_CREATED = 'REFUND_CREATED',
  REFUND_APPROVED = 'REFUND_APPROVED',
  REFUND_REJECTED = 'REFUND_REJECTED',
  REFUND_PROCESSED = 'REFUND_PROCESSED',
  /** Manual credit/debit on a customer or merchant wallet (audited reason). */
  WALLET_ADJUSTED = 'WALLET_ADJUSTED',
  /** Legacy PENDING rider deposit adopted into the COD cash-handover workflow. */
  LEGACY_DEPOSIT_ADOPTED = 'LEGACY_DEPOSIT_ADOPTED',
}

export interface PaginationParams {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface PaginatedResult<T> {
  data: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data?: T;
  error?: string;
  errors?: Record<string, string[]>;
  timestamp: string;
  requestId?: string;
}

export interface JwtPayload {
  sub: UUID;
  role: UserRole;
  merchantId?: UUID;
  hubId?: UUID;
  pickupShopId?: UUID;
  organizationId?: UUID;
  franchiseId?: UUID;
  branchId?: UUID;
  scope?: string;
  permissions: string[];
  iat?: number;
  exp?: number;
}

export interface AuthUser {
  id: UUID;
  role: UserRole;
  merchantId?: UUID;
  hubId?: UUID;
  pickupShopId?: UUID;
  organizationId?: UUID;
  franchiseId?: UUID;
  branchId?: UUID;
  scope?: string;
  permissions: string[];
}
