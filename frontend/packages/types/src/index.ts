// ===== Enums =====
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
  LOCKER_BOOKED = 'LOCKER_BOOKED',
  AT_ORIGIN_LOCKER = 'AT_ORIGIN_LOCKER',
  AT_DESTINATION_LOCKER = 'AT_DESTINATION_LOCKER',
  AT_PICKUP_SHOP = 'AT_PICKUP_SHOP',
  DELIVERED = 'DELIVERED',
  FAILED_DELIVERY = 'FAILED_DELIVERY',
  ON_HOLD = 'ON_HOLD',
  RETURN_REQUESTED = 'RETURN_REQUESTED',
  RETURN_IN_TRANSIT = 'RETURN_IN_TRANSIT',
  RETURNED = 'RETURNED',
  CANCELLED = 'CANCELLED',
}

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

export enum RiderStatus {
  OFFLINE = 'OFFLINE',
  ONLINE = 'ONLINE',
  BUSY = 'BUSY',
  ON_DELIVERY = 'ON_DELIVERY',
  ON_BREAK = 'ON_BREAK',
}

export enum DeliveryPriority {
  STANDARD = 'STANDARD',
  EXPRESS = 'EXPRESS',
  SAME_DAY = 'SAME_DAY',
  SCHEDULED = 'SCHEDULED',
}

// ===== API Types =====
export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data?: T;
  error?: string;
  errors?: Record<string, string[]>;
  timestamp: string;
  requestId?: string;
}

export interface PaginatedResponse<T> {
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

export interface AuthUser {
  id: string;
  fullName: string;
  phone: string;
  email?: string;
  role: UserRole;
  avatarUrl?: string;
  address?: string;
  city?: string;
  district?: string;
  division?: string;
  postalCode?: string;
  merchantId?: string;
  hubId?: string;
  pickupShopId?: string;
  permissions: string[];
}

export interface User {
  id: string;
  fullName: string;
  phone: string;
  email?: string;
  role: UserRole;
  isActive: boolean;
  isVerified: boolean;
  avatarUrl?: string;
  address?: string;
  city?: string;
  district?: string;
  division?: string;
  postalCode?: string;
  lastLoginAt?: string;
  createdAt: string;
  merchantId?: string;
  hubId?: string;
  pickupShopId?: string;
  merchant?: { id: string; companyName: string };
  hub?: { id: string; name: string; code: string };
}

export interface Merchant {
  id: string;
  companyName: string;
  tradeName?: string;
  phone: string;
  email?: string;
  city: string;
  district: string;
  division: string;
  verificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED' | 'SUSPENDED';
  isActive: boolean;
  codEnabled: boolean;
  createdAt: string;
  walletBalance?: number;
}

export interface Parcel {
  id: string;
  trackingNumber: string;
  merchantId: string;
  status: ParcelStatus;
  senderName: string;
  senderPhone: string;
  recipientName: string;
  recipientPhone: string;
  recipientAddress: string;
  recipientCity: string;
  recipientDistrict: string;
  weight: number;
  codAmount: number;
  deliveryCharge?: number;
  totalCharge?: number;
  priority: DeliveryPriority;
  createdAt: string;
  deliveredAt?: string;
  merchant?: { id: string; companyName: string };
  trackingEvents?: TrackingEvent[];
  lockerMode?: 'NONE' | 'ORIGIN_ONLY' | 'DESTINATION_ONLY' | 'BOTH';
  originLockerId?: string;
  destinationLockerId?: string;
  originLockerBookingId?: string;
  destinationLockerBookingId?: string;
  lockerFeePayer?: 'SENDER' | 'RECEIVER';
  lockerFeeAmount?: number;
  lockerFeeStatus?: 'NOT_REQUIRED' | 'PENDING' | 'PAID' | 'REFUNDED' | 'FAILED';
  deliveryPreference?: 'DOOR' | 'SAFE_PLACE' | 'NEIGHBOUR' | 'PICKUP_SHOP';
  safePlaceInstructions?: string;
  preferredNeighbourName?: string;
  preferredNeighbourPhone?: string;
  deliveryWindowStart?: string;
  deliveryWindowEnd?: string;
  pickupShopId?: string;
  pickupShopCode?: string;
  pickupShopName?: string;
  pickupShopStatus?: 'ASSIGNED' | 'IN_STOCK' | 'COLLECTED' | 'RETURNED';
  pickupShopAssignedAt?: string;
  pickupShopIntakeAt?: string;
  pickupShopCollectedAt?: string;
}

export interface PickupShop {
  id: string;
  code: string;
  name: string;
  contactName: string;
  contactPhone: string;
  address: string;
  city: string;
  district: string;
  division: string;
  postalCode?: string;
  latitude?: number;
  longitude?: number;
  openingHours?: string;
  capacity: number;
  maxHoldDays: number;
  status: 'ACTIVE' | 'PAUSED' | 'CLOSED';
  isActive: boolean;
  stockCount?: number;
  availableSlots?: number;
  distanceKm?: number | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface DeliveryOptions {
  parcelId: string;
  trackingNumber: string;
  status: ParcelStatus;
  preference: 'DOOR' | 'SAFE_PLACE' | 'NEIGHBOUR' | 'PICKUP_SHOP';
  safePlaceInstructions: string | null;
  preferredNeighbourName: string | null;
  preferredNeighbourPhone: string | null;
  neighbourConsentAt: string | null;
  deliveryWindowStart: string | null;
  deliveryWindowEnd: string | null;
  pickupShop: { id: string; code: string | null; name: string | null; status: string | null; assignedAt: string | null } | null;
  redirectCount: number;
  lastRedirectAt: string | null;
  codAmount: number;
  paymentMethod: string;
  canChange: boolean;
  reason: string | null;
  cutoff: { cutoffAt: string; afterCutoff: boolean; effectiveFrom: string };
  options: Array<{ value: string; label: string }>;
  pickupShops: PickupShop[];
}

export type LockerBookingDirection = 'ORIGIN_DROP' | 'DESTINATION_PICKUP';
export type LockerBookingStatus =
  | 'RESERVED'
  | 'AWAITING_DROP'
  | 'STORED'
  | 'COLLECTED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'RETURNED';

export interface LockerBooking {
  id: string;
  bookingNumber: string;
  parcelId: string;
  lockerId: string;
  direction: LockerBookingDirection;
  payer: 'SENDER' | 'RECEIVER';
  feeAmount: number;
  paymentStatus: 'NOT_REQUIRED' | 'PENDING' | 'PAID' | 'REFUNDED' | 'FAILED';
  size: 'SMALL' | 'MEDIUM' | 'LARGE' | 'XLARGE';
  compartmentId?: string;
  compartmentCode?: string;
  status: LockerBookingStatus;
  holdExpiresAt?: string;
  storedAt?: string;
  collectedAt?: string;
  returnedAt?: string;
  cancelledAt?: string;
  locker?: { id: string; code: string; name: string; address?: string; city?: string; district?: string };
  parcel?: { id: string; trackingNumber: string; status: ParcelStatus; recipientName?: string; recipientPhone?: string };
  createdAt: string;
}

export interface TrackingEvent {
  id: string;
  status: ParcelStatus;
  location?: string;
  note?: string;
  createdAt: string;
}

export interface Rider {
  id: string;
  userId: string;
  hubId?: string;
  phone: string;
  vehicleType?: string;
  status: RiderStatus;
  isVerified: boolean;
  rating: number;
  totalDeliveries: number;
  currentLatitude?: number;
  currentLongitude?: number;
  user?: { id: string; fullName: string; phone: string; avatarUrl?: string };
  hub?: { id: string; name: string; code: string };
}

export interface Hub {
  id: string;
  name: string;
  code: string;
  type: HubType;
  address: string;
  city: string;
  district: string;
  division: string;
  phone: string;
  capacity?: number;
  isActive: boolean;
  parentHubId?: string;
}

export interface Settlement {
  id: string;
  settlementNumber: string;
  merchantId: string;
  totalParcels: number;
  totalCodAmount: number;
  netAmount: number;
  status: SettlementStatus;
  periodStart: string;
  periodEnd: string;
  createdAt: string;
  merchant?: { id: string; companyName: string };
}

export interface DashboardStats {
  totalParcels: number;
  todayParcels: number;
  inTransit: number;
  deliveredToday: number;
  totalMerchants: number;
  activeRiders: number;
  totalHubs: number;
  successRate?: number;
}

export interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  status: string;
  createdAt: string;
  readAt?: string;
}

export interface SupportTicket {
  id: string;
  ticketNumber: string;
  subject: string;
  status: TicketStatus;
  priority: TicketPriority;
  category: string;
  createdAt: string;
  createdBy?: { id: string; fullName: string };
  assignedTo?: { id: string; fullName: string };
}

// ===== Payments (manual: the payer sends money outside the system, submits proof, staff approve or reject) =====
export type PaymentStatus =
  | 'PENDING'
  | 'AWAITING_VERIFICATION'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED'
  // Legacy values still returned for older payments.
  | 'PROCESSING'
  | 'FAILED'
  | 'REFUNDED';

export type PaymentPurpose = 'WALLET_TOPUP' | 'CUSTOMER_WALLET_TOPUP' | 'LOCKER_FEE' | 'COD_COLLECTION' | 'OTHER';

export interface PaymentProof {
  transactionId: string;
  senderNumber?: string | null;
  amount?: number | null;
  note?: string | null;
  submittedAt: string;
}

/** Body for POST /payments/:id/proof and POST /locker-payments/:id/proof. */
export interface PaymentProofInput {
  transactionId: string;
  senderNumber?: string;
  amount?: number;
  note?: string;
}

export interface ManualPaymentInstructions {
  title: string;
  steps: string[];
  method: string; // BKASH | NAGAD | BANK | CASH | OTHER
  accountType: 'bKash' | 'Nagad' | 'Bank' | 'Other';
  accountNumber: string | null;
  accountName: string | null;
  reference: string; // payment number the payer must quote
}

export interface PaymentView {
  id: string;
  paymentNumber: string;
  purpose: PaymentPurpose;
  method: string;
  amount: number;
  status: PaymentStatus;
  proof: PaymentProof | null;
  rejectionReason?: string | null;
  createdAt: string;
  completedAt?: string | null;
}

export interface InitiatePaymentResponse {
  payment: PaymentView;
  gateway: { name: 'MANUAL'; manual: true; sandboxMode: false; instructions: ManualPaymentInstructions };
}

// ===== System (integration modes and the sandbox outbox) =====
export type IntegrationMode = 'LIVE' | 'SANDBOX' | 'LOCAL' | 'PUBLIC' | 'MANUAL' | 'DISABLED';

export interface IntegrationStatus {
  key: string;
  label: string;
  category: string;
  mode: IntegrationMode;
  configured: boolean;
  requiredEnv: string[];
  missingEnv: string[];
  notes: string;
}

export type SandboxChannel = 'sms' | 'email' | 'whatsapp' | 'push';

export interface SandboxMessage {
  id: string;
  channel: SandboxChannel;
  to: string;
  subject?: string | null;
  body: string;
  meta?: Record<string, unknown> | null;
  createdAt: string;
}

// ===== Account deletion =====
export interface AccountDeleteBlocked {
  code: 'ACCOUNT_DELETE_BLOCKED';
  reasons: string[];
}
