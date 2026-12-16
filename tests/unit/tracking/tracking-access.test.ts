import { describe, expect, it } from 'vitest';
import {
  canAccessParcelTracking,
  canAdminTrackRider,
  isOwnRiderProfile,
  resolveTrackingScope,
} from '@modules/tracking/services/tracking-access.js';
import { UserRole, type AuthUser } from '@core/types/index.js';

function actor(role: UserRole, extra: Partial<AuthUser> = {}): AuthUser {
  return { id: 'u1', role, ...extra };
}

describe('tracking access policy', () => {
  it('grants global tracking scope only to admin/operations roles', () => {
    for (const role of [
      UserRole.SUPER_ADMIN,
      UserRole.ADMIN,
      UserRole.ORGANIZATION_ADMIN,
      UserRole.OPERATIONS_MANAGER,
    ]) {
      expect(resolveTrackingScope(actor(role))).toMatchObject({ all: true, allowed: true });
    }
    for (const role of [UserRole.CUSTOMER, UserRole.RIDER, UserRole.MERCHANT, UserRole.SUPPORT_AGENT, UserRole.FINANCE_MANAGER]) {
      expect(resolveTrackingScope(actor(role)).allowed).toBe(false);
    }
  });

  it('pins hub roles to their own hub and denies them without a hubId', () => {
    expect(resolveTrackingScope(actor(UserRole.HUB_MANAGER, { hubId: 'hub-a' }))).toEqual({
      all: false,
      allowed: true,
      hubId: 'hub-a',
    });
    expect(resolveTrackingScope(actor(UserRole.HUB_OPERATOR))).toEqual({
      all: false,
      allowed: false,
    });
    expect(canAdminTrackRider(actor(UserRole.HUB_MANAGER, { hubId: 'hub-a' }), { hubId: 'hub-a' })).toBe(true);
    expect(canAdminTrackRider(actor(UserRole.HUB_MANAGER, { hubId: 'hub-a' }), { hubId: 'hub-b' })).toBe(false);
    expect(canAdminTrackRider(actor(UserRole.ADMIN), { hubId: 'hub-b' })).toBe(true);
    expect(canAdminTrackRider(actor(UserRole.CUSTOMER), { hubId: 'hub-a' })).toBe(false);
  });

  it('lets customers track only their own parcels', () => {
    const customer = actor(UserRole.CUSTOMER, {});
    expect(canAccessParcelTracking(customer, { userId: 'u1' })).toBe(true);
    expect(canAccessParcelTracking(customer, { recipientUserId: 'u1' })).toBe(true);
    expect(
      canAccessParcelTracking(customer, { recipientPhone: '+8801712345678' }, { userPhone: '01712345678' }),
    ).toBe(true);
    expect(canAccessParcelTracking(customer, { userId: 'someone-else' })).toBe(false);
    expect(
      canAccessParcelTracking(customer, { recipientPhone: '+8801799999999' }, { userPhone: '01712345678' }),
    ).toBe(false);
  });

  it('scopes merchants to their own parcels and riders to assigned parcels', () => {
    const merchant = actor(UserRole.MERCHANT, { merchantId: 'm1' });
    expect(canAccessParcelTracking(merchant, { merchantId: 'm1' })).toBe(true);
    expect(canAccessParcelTracking(merchant, { merchantId: 'm2' })).toBe(false);
    const merchantStaff = actor(UserRole.MERCHANT_STAFF, { merchantId: 'm1' });
    expect(canAccessParcelTracking(merchantStaff, { merchantId: 'm1' })).toBe(true);
    expect(canAccessParcelTracking(merchantStaff, { merchantId: 'm2' })).toBe(false);

    const rider = actor(UserRole.RIDER);
    expect(canAccessParcelTracking(rider, { deliveryAssignedTo: 'r1' }, { ownRiderId: 'r1' })).toBe(true);
    expect(canAccessParcelTracking(rider, { pickupAssignedTo: 'r1' }, { ownRiderId: 'r1' })).toBe(true);
    expect(canAccessParcelTracking(rider, { deliveryAssignedTo: 'r2' }, { ownRiderId: 'r1' })).toBe(false);
    expect(canAccessParcelTracking(rider, { deliveryAssignedTo: 'r1' })).toBe(false);
  });

  it('scopes hub staff to parcels connected to their hub and denies unknown roles', () => {
    const hubStaff = actor(UserRole.HUB_OPERATOR, { hubId: 'hub-a' });
    expect(canAccessParcelTracking(hubStaff, { currentHubId: 'hub-a' })).toBe(true);
    expect(canAccessParcelTracking(hubStaff, { destinationHubId: 'hub-a' })).toBe(true);
    expect(canAccessParcelTracking(hubStaff, { currentHubId: 'hub-b' })).toBe(false);
    // Legacy parcels without hub info stay visible to hub staff.
    expect(canAccessParcelTracking(hubStaff, {})).toBe(true);
    // Support staff are not tracking-scope actors but can read parcels for support.
    expect(canAccessParcelTracking(actor(UserRole.SUPPORT_AGENT), { currentHubId: 'hub-b' })).toBe(true);
    expect(canAccessParcelTracking(actor(UserRole.CUSTOMER))).toBe(false);
  });

  it('allows only the matching rider account to act as its rider profile', () => {
    const rider = actor(UserRole.RIDER, {});
    expect(isOwnRiderProfile(rider, { _id: 'r1', userId: 'u1' })).toBe(true);
    expect(isOwnRiderProfile(rider, { _id: 'r1', userId: 'u2' })).toBe(false);
    expect(isOwnRiderProfile(actor(UserRole.ADMIN), { _id: 'r1', userId: 'u1' })).toBe(false);
  });
});
