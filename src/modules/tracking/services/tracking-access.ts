import { AuthUser, UserRole } from '@core/types/index.js';

/**
 * Role and ownership policy for live rider tracking.
 *
 * Rules:
 * - Riders may only read/publish their own tracking data.
 * - Customers may only subscribe to shipments they own/send or receive.
 * - Merchants may only see their own shipments.
 * - Admins/operations see all riders; hub roles are pinned to their own hub.
 */
export const TRACKING_GLOBAL_ADMIN_ROLES: UserRole[] = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.ORGANIZATION_ADMIN,
  UserRole.OPERATIONS_MANAGER,
];

export const TRACKING_HUB_SCOPED_ROLES: UserRole[] = [
  UserRole.HUB_MANAGER,
  UserRole.HUB_OPERATOR,
  UserRole.FRANCHISE_ADMIN,
  UserRole.BRANCH_MANAGER,
];

export const TRACKING_STAFF_ROLES: UserRole[] = [
  ...TRACKING_GLOBAL_ADMIN_ROLES,
  ...TRACKING_HUB_SCOPED_ROLES,
];

export const PARCEL_STAFF_ROLES: UserRole[] = [
  ...TRACKING_STAFF_ROLES,
  UserRole.SUPPORT_MANAGER,
  UserRole.SUPPORT_AGENT,
  UserRole.FINANCE_MANAGER,
  UserRole.FINANCE_AGENT,
];

export interface TrackingScope {
  /** True for admins/operations who may query every hub. */
  all: boolean;
  /** Hub restriction for hub-scoped staff. */
  hubId?: string;
  /** Undefined when the actor has no valid scope (deny by default). */
  allowed: boolean;
}

export function resolveTrackingScope(actor?: AuthUser | null): TrackingScope {
  if (!actor) return { all: false, allowed: false };
  if (TRACKING_GLOBAL_ADMIN_ROLES.includes(actor.role)) {
    return { all: true, allowed: true };
  }
  if (TRACKING_HUB_SCOPED_ROLES.includes(actor.role)) {
    if (!actor.hubId) return { all: false, allowed: false };
    return { all: false, hubId: String(actor.hubId), allowed: true };
  }
  return { all: false, allowed: false };
}

export function isAdminTrackingActor(actor?: AuthUser | null): boolean {
  return Boolean(actor && TRACKING_GLOBAL_ADMIN_ROLES.includes(actor.role));
}

export function canAdminTrackRider(actor: AuthUser | undefined, rider: { hubId?: string | null } | null | undefined): boolean {
  const scope = resolveTrackingScope(actor);
  if (!scope.allowed) return false;
  if (scope.all) return true;
  return Boolean(rider?.hubId && String(rider.hubId) === scope.hubId);
}

function normalizePhoneDigits(phone?: string | null): string {
  return String(phone ?? '').replace(/\D/g, '');
}

export function phonesMatch(a?: string | null, b?: string | null): boolean {
  const left = normalizePhoneDigits(a);
  const right = normalizePhoneDigits(b);
  if (left.length < 6 || right.length < 6) return false;
  const l = left.length >= 11 ? left.slice(-11) : left;
  const r = right.length >= 11 ? right.slice(-11) : right;
  return l === r;
}

/**
 * Whether a socket/HTTP actor may subscribe to or read rider tracking for a
 * specific parcel/shipment. Mirrors the parcel read policy used elsewhere.
 */
export function canAccessParcelTracking(
  actor: AuthUser | undefined,
  parcel: any,
  options?: { ownRiderId?: string | null; userPhone?: string | null },
): boolean {
  if (!actor || !parcel) return false;
  const role = actor.role;

  if (role === UserRole.CUSTOMER) {
    if (parcel.userId && String(parcel.userId) === String(actor.id)) return true;
    if (parcel.recipientUserId && String(parcel.recipientUserId) === String(actor.id)) return true;
    if (options?.userPhone && phonesMatch(options.userPhone, parcel.recipientPhone)) return true;
    return false;
  }

  if (role === UserRole.MERCHANT || role === UserRole.MERCHANT_STAFF) {
    return Boolean(actor.merchantId && parcel.merchantId && String(actor.merchantId) === String(parcel.merchantId));
  }

  if (role === UserRole.RIDER) {
    if (!options?.ownRiderId) return false;
    const own = String(options.ownRiderId);
    return (
      String(parcel.deliveryAssignedTo || '') === own ||
      String(parcel.pickupAssignedTo || '') === own ||
      String(parcel.currentRiderId || '') === own
    );
  }

  if (PARCEL_STAFF_ROLES.includes(role)) {
    if (TRACKING_HUB_SCOPED_ROLES.includes(role) && actor.hubId) {
      // Hub scoped users only see parcels connected to their hub when hub
      // information exists on the parcel. Otherwise allow (support/legacy data).
      const hubs = [parcel.currentHubId, parcel.destinationHubId, parcel.originHubId].filter(Boolean).map(String);
      if (hubs.length > 0 && !hubs.includes(String(actor.hubId))) return false;
    }
    return true;
  }

  return false;
}

/**
 * Check whether a rider-role socket/HTTP actor may publish data for the
 * resolved rider profile. Admin/operations may never spoof a rider via the
 * rider-only publish endpoints.
 */
export function isOwnRiderProfile(actor: AuthUser | undefined, rider: { _id?: string; userId?: string } | null): boolean {
  if (!actor || !rider) return false;
  return actor.role === UserRole.RIDER && String(rider.userId) === String(actor.id);
}
