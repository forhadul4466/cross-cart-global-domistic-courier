import { UserRole, ParcelStatus } from '@crosscart/types';

export const APP_NAME = 'Cross Cart Bangladesh';

export const PARCEL_STATUS_LABELS: Record<ParcelStatus, string> = {
  CREATED: 'Order Created',
  PICKUP_REQUESTED: 'Pickup Requested',
  PICKUP_ASSIGNED: 'Rider Assigned',
  PICKED_UP: 'Picked Up',
  ARRIVED_HUB: 'Arrived at Hub',
  SORTED: 'Sorted',
  DISPATCHED: 'Dispatched',
  IN_TRANSIT: 'In Transit',
  ARRIVED_DESTINATION_HUB: 'Arrived at Destination',
  RIDER_ASSIGNED: 'Rider Assigned for Delivery',
  OUT_FOR_DELIVERY: 'Out for Delivery',
  LOCKER_BOOKED: 'Locker Booked',
  AT_ORIGIN_LOCKER: 'Dropped at Origin Locker',
  AT_DESTINATION_LOCKER: 'Ready at Destination Locker',
  AT_PICKUP_SHOP: 'Ready at Pickup Shop',
  DELIVERED: 'Delivered',
  FAILED_DELIVERY: 'Delivery Failed',
  ON_HOLD: 'On Hold',
  RETURN_REQUESTED: 'Return Requested',
  RETURN_IN_TRANSIT: 'Return in Transit',
  RETURNED: 'Returned to Sender',
  CANCELLED: 'Cancelled',
};

/**
 * Canonical tracking journey order shown on every parcel tracking view
 * (customer portal, tracking website, marketing site, admin & operations panels).
 */
export const PARCEL_STATUS_ORDER: ParcelStatus[] = [
  ParcelStatus.CREATED,
  ParcelStatus.PICKUP_REQUESTED,
  ParcelStatus.PICKUP_ASSIGNED,
  ParcelStatus.LOCKER_BOOKED,
  ParcelStatus.AT_ORIGIN_LOCKER,
  ParcelStatus.PICKED_UP,
  ParcelStatus.ARRIVED_HUB,
  ParcelStatus.SORTED,
  ParcelStatus.DISPATCHED,
  ParcelStatus.IN_TRANSIT,
  ParcelStatus.ARRIVED_DESTINATION_HUB,
  ParcelStatus.OUT_FOR_DELIVERY,
  ParcelStatus.AT_DESTINATION_LOCKER,
  ParcelStatus.AT_PICKUP_SHOP,
  ParcelStatus.DELIVERED,
  ParcelStatus.FAILED_DELIVERY,
  ParcelStatus.RETURN_REQUESTED,
  ParcelStatus.RETURNED,
  ParcelStatus.CANCELLED,
];

/** Statuses that end the journey (no later steps are expected). */
export const PARCEL_TERMINAL_STATUSES: ParcelStatus[] = [
  ParcelStatus.FAILED_DELIVERY,
  ParcelStatus.RETURN_REQUESTED,
  ParcelStatus.RETURNED,
  ParcelStatus.CANCELLED,
];

/**
 * Legal forward transitions, mirrored from the API
 * (`ParcelService.STATUS_TRANSITIONS`). Admins may force any status, but the
 * normal operations workflow is restricted to these next steps.
 */
export const PARCEL_STATUS_TRANSITIONS: Record<ParcelStatus, ParcelStatus[]> = {
  [ParcelStatus.CREATED]: [ParcelStatus.PICKUP_REQUESTED, ParcelStatus.LOCKER_BOOKED, ParcelStatus.CANCELLED],
  [ParcelStatus.LOCKER_BOOKED]: [ParcelStatus.AT_ORIGIN_LOCKER, ParcelStatus.PICKUP_REQUESTED, ParcelStatus.CANCELLED],
  [ParcelStatus.AT_ORIGIN_LOCKER]: [ParcelStatus.PICKED_UP, ParcelStatus.CANCELLED],
  [ParcelStatus.PICKUP_REQUESTED]: [ParcelStatus.PICKUP_ASSIGNED, ParcelStatus.PICKED_UP, ParcelStatus.CANCELLED],
  [ParcelStatus.PICKUP_ASSIGNED]: [ParcelStatus.PICKED_UP, ParcelStatus.CANCELLED],
  [ParcelStatus.PICKED_UP]: [ParcelStatus.ARRIVED_HUB],
  [ParcelStatus.ARRIVED_HUB]: [ParcelStatus.SORTED, ParcelStatus.DISPATCHED, ParcelStatus.OUT_FOR_DELIVERY, ParcelStatus.AT_PICKUP_SHOP, ParcelStatus.ON_HOLD],
  [ParcelStatus.SORTED]: [ParcelStatus.DISPATCHED, ParcelStatus.OUT_FOR_DELIVERY, ParcelStatus.AT_DESTINATION_LOCKER, ParcelStatus.AT_PICKUP_SHOP, ParcelStatus.ON_HOLD],
  [ParcelStatus.DISPATCHED]: [ParcelStatus.IN_TRANSIT, ParcelStatus.ARRIVED_DESTINATION_HUB],
  [ParcelStatus.IN_TRANSIT]: [ParcelStatus.ARRIVED_DESTINATION_HUB],
  [ParcelStatus.ARRIVED_DESTINATION_HUB]: [ParcelStatus.SORTED, ParcelStatus.RIDER_ASSIGNED, ParcelStatus.OUT_FOR_DELIVERY, ParcelStatus.AT_DESTINATION_LOCKER, ParcelStatus.AT_PICKUP_SHOP, ParcelStatus.ON_HOLD],
  [ParcelStatus.RIDER_ASSIGNED]: [ParcelStatus.OUT_FOR_DELIVERY, ParcelStatus.AT_DESTINATION_LOCKER, ParcelStatus.AT_PICKUP_SHOP, ParcelStatus.ON_HOLD],
  [ParcelStatus.OUT_FOR_DELIVERY]: [ParcelStatus.AT_DESTINATION_LOCKER, ParcelStatus.AT_PICKUP_SHOP, ParcelStatus.DELIVERED, ParcelStatus.FAILED_DELIVERY, ParcelStatus.ON_HOLD],
  [ParcelStatus.AT_DESTINATION_LOCKER]: [ParcelStatus.DELIVERED, ParcelStatus.RETURN_REQUESTED, ParcelStatus.RETURNED],
  [ParcelStatus.AT_PICKUP_SHOP]: [ParcelStatus.DELIVERED, ParcelStatus.RETURN_REQUESTED, ParcelStatus.RETURNED],
  [ParcelStatus.ON_HOLD]: [ParcelStatus.OUT_FOR_DELIVERY, ParcelStatus.FAILED_DELIVERY, ParcelStatus.RETURN_REQUESTED, ParcelStatus.CANCELLED],
  [ParcelStatus.DELIVERED]: [],
  [ParcelStatus.FAILED_DELIVERY]: [ParcelStatus.RETURN_REQUESTED, ParcelStatus.OUT_FOR_DELIVERY, ParcelStatus.ON_HOLD],
  [ParcelStatus.RETURN_REQUESTED]: [ParcelStatus.RETURN_IN_TRANSIT, ParcelStatus.RETURNED, ParcelStatus.CANCELLED],
  [ParcelStatus.RETURN_IN_TRANSIT]: [ParcelStatus.ARRIVED_HUB, ParcelStatus.RETURNED],
  [ParcelStatus.RETURNED]: [],
  [ParcelStatus.CANCELLED]: [],
};

/** Statuses a parcel can be cancelled from by non-admin operations staff. */
export const PARCEL_CANCELLABLE_STATUSES: ParcelStatus[] = [
  ParcelStatus.CREATED,
  ParcelStatus.PICKUP_REQUESTED,
  ParcelStatus.PICKUP_ASSIGNED,
  ParcelStatus.LOCKER_BOOKED,
  ParcelStatus.AT_ORIGIN_LOCKER,
];

export const PARCEL_STATUS_COLORS: Record<ParcelStatus, string> = {
  CREATED: 'bg-blue-100 text-blue-800',
  PICKUP_REQUESTED: 'bg-yellow-100 text-yellow-800',
  PICKUP_ASSIGNED: 'bg-orange-100 text-orange-800',
  PICKED_UP: 'bg-indigo-100 text-indigo-800',
  ARRIVED_HUB: 'bg-purple-100 text-purple-800',
  SORTED: 'bg-cyan-100 text-cyan-800',
  DISPATCHED: 'bg-teal-100 text-teal-800',
  IN_TRANSIT: 'bg-sky-100 text-sky-800',
  ARRIVED_DESTINATION_HUB: 'bg-violet-100 text-violet-800',
  RIDER_ASSIGNED: 'bg-purple-100 text-purple-800',
  OUT_FOR_DELIVERY: 'bg-amber-100 text-amber-800',
  LOCKER_BOOKED: 'bg-lime-100 text-lime-800',
  AT_ORIGIN_LOCKER: 'bg-cyan-100 text-cyan-800',
  AT_DESTINATION_LOCKER: 'bg-emerald-100 text-emerald-800',
  AT_PICKUP_SHOP: 'bg-emerald-100 text-emerald-800',
  DELIVERED: 'bg-green-100 text-green-800',
  FAILED_DELIVERY: 'bg-red-100 text-red-800',
  ON_HOLD: 'bg-orange-100 text-orange-800',
  RETURN_REQUESTED: 'bg-pink-100 text-pink-800',
  RETURN_IN_TRANSIT: 'bg-rose-100 text-rose-800',
  RETURNED: 'bg-gray-100 text-gray-800',
  CANCELLED: 'bg-slate-100 text-slate-800',
};

export const BANGLADESH_DIVISIONS = [
  'Dhaka', 'Chittagong', 'Rajshahi', 'Khulna',
  'Barisal', 'Sylhet', 'Rangpur', 'Mymensingh',
] as const;

export const BANGLADESH_DISTRICTS = [
  'Dhaka', 'Faridpur', 'Gazipur', 'Gopalganj', 'Kishoreganj',
  'Madaripur', 'Manikganj', 'Munshiganj', 'Narayanganj', 'Narsingdi',
  'Tangail', 'Chittagong', 'Comilla', 'Cox\'s Bazar', 'Feni',
  'Noakhali', 'Brahmanbaria', 'Chandpur', 'Lakshmipur', 'Khagrachari',
  'Rangamati', 'Bandarban', 'Khulna', 'Jessore', 'Kushtia',
  'Satkhira', 'Bagherhat', 'Chuadanga', 'Jhenaidah', 'Magura',
  'Meherpur', 'Narail', 'Rajshahi', 'Bogra', 'Pabna',
  'Natore', 'Sirajganj', 'Naogaon', 'Joypurhat', 'Nawabganj',
  'Barisal', 'Bhola', 'Patuakhali', 'Barguna', 'Jhalokati',
  'Pirojpur', 'Sylhet', 'Moulvibazar', 'Habiganj', 'Sunamganj',
  'Rangpur', 'Dinajpur', 'Kurigram', 'Gaibandha', 'Lalmonirhat',
  'Nilphamari', 'Panchagarh', 'Thakurgaon', 'Mymensingh', 'Jamalpur',
  'Netrokona', 'Sherpur',
] as const;

export const HUB_TYPES = [
  { value: 'NATIONAL_HUB', label: 'National Hub' },
  { value: 'REGIONAL_HUB', label: 'Regional Hub' },
  { value: 'DELIVERY_STATION', label: 'Delivery Station' },
] as const;

export const PACKAGE_TYPES = [
  { value: 'DOCUMENT', label: 'Document' },
  { value: 'SMALL_BOX', label: 'Small Box' },
  { value: 'MEDIUM_BOX', label: 'Medium Box' },
  { value: 'LARGE_BOX', label: 'Large Box' },
  { value: 'CUSTOM', label: 'Custom' },
] as const;

export const DELIVERY_PRIORITIES = [
  { value: 'STANDARD', label: 'Standard' },
  { value: 'EXPRESS', label: 'Express' },
  { value: 'SAME_DAY', label: 'Same Day' },
  { value: 'SCHEDULED', label: 'Scheduled' },
] as const;

export const RIDER_STATUS_LABELS: Record<string, string> = {
  OFFLINE: 'Offline',
  ONLINE: 'Online',
  BUSY: 'Busy',
  ON_DELIVERY: 'On Delivery',
  ON_BREAK: 'On Break',
};

export const SETTLEMENT_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  PROCESSING: 'Processing',
  PARTIALLY_PAID: 'Partially paid',
  COMPLETED: 'Completed',
  FAILED: 'Failed',
};

export const TICKET_PRIORITY_COLORS: Record<string, string> = {
  LOW: 'bg-gray-100 text-gray-800',
  MEDIUM: 'bg-blue-100 text-blue-800',
  HIGH: 'bg-orange-100 text-orange-800',
  URGENT: 'bg-red-100 text-red-800',
};

export const ROLES = [
  { value: UserRole.SUPER_ADMIN, label: 'Super Admin' },
  { value: UserRole.ADMIN, label: 'Admin' },
  { value: UserRole.MERCHANT, label: 'Merchant' },
  { value: UserRole.MERCHANT_STAFF, label: 'Merchant Staff' },
  { value: UserRole.CUSTOMER, label: 'Customer' },
  { value: UserRole.RIDER, label: 'Rider' },
  { value: UserRole.HUB_MANAGER, label: 'Hub Manager' },
  { value: UserRole.HUB_OPERATOR, label: 'Hub Operator' },
  { value: UserRole.FINANCE_MANAGER, label: 'Finance Manager' },
  { value: UserRole.FINANCE_AGENT, label: 'Finance Agent' },
  { value: UserRole.SUPPORT_MANAGER, label: 'Support Manager' },
  { value: UserRole.SUPPORT_AGENT, label: 'Support Agent' },
  { value: UserRole.ORGANIZATION_ADMIN, label: 'Organization Admin' },
  { value: UserRole.FRANCHISE_ADMIN, label: 'Franchise Admin' },
  { value: UserRole.BRANCH_MANAGER, label: 'Branch Manager' },
  { value: UserRole.OPERATIONS_MANAGER, label: 'Operations Manager' },
] as const;

export const PERMISSIONS = {
  USERS_CREATE: 'users:create',
  USERS_READ: 'users:read',
  MERCHANTS_CREATE: 'merchants:create',
  MERCHANTS_VERIFY: 'merchants:verify',
  PARCELS_CREATE: 'parcels:create',
  PARCELS_READ: 'parcels:read',
  PARCELS_BULK_CREATE: 'parcels:bulk_create',
  RIDERS_CREATE: 'riders:create',
  RIDERS_VERIFY: 'riders:verify',
  PICKUPS_ASSIGN: 'pickups:assign',
  DELIVERIES_ASSIGN: 'deliveries:assign',
  HUBS_CREATE: 'hubs:create',
  HUBS_MANIFEST: 'hubs:manifest',
  FINANCE_READ: 'finance:read',
  FINANCE_SETTLEMENTS: 'finance:settlements',
  FINANCE_APPROVE_SETTLEMENTS: 'finance:approve_settlements',
  SUPPORT_TICKETS: 'support:tickets',
  REPORTS_VIEW: 'reports:view',
  REPORTS_KPI: 'reports:kpi',
  AUDIT_VIEW: 'audit:view',
  SETTINGS_UPDATE: 'settings:update',
} as const;
