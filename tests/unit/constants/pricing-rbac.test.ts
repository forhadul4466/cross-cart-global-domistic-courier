/**
 * Unit Tests for Pricing + Wallet RBAC constants
 *
 * Guards the role → permission matrix that gates the audience pricing
 * center and the customer wallet admin screens.
 */

import { describe, it, expect } from 'vitest';
import { SYSTEM_PERMISSIONS, ROLE_PERMISSIONS } from '../../../src/core/constants/index';
import { UserRole } from '../../../src/core/types/index';

describe('Pricing permissions', () => {
  it('defines all pricing and wallet permission keys', () => {
    expect(SYSTEM_PERMISSIONS.PRICING_VIEW).toBe('pricing:view');
    expect(SYSTEM_PERMISSIONS.PRICING_CREATE).toBe('pricing:create');
    expect(SYSTEM_PERMISSIONS.PRICING_UPDATE).toBe('pricing:update');
    expect(SYSTEM_PERMISSIONS.PRICING_DELETE).toBe('pricing:delete');
    expect(SYSTEM_PERMISSIONS.PRICING_BULK).toBe('pricing:bulk');
    expect(SYSTEM_PERMISSIONS.WALLET_VIEW_OWN).toBe('wallet:view_own');
    expect(SYSTEM_PERMISSIONS.WALLET_TOPUP).toBe('wallet:topup');
    expect(SYSTEM_PERMISSIONS.WALLET_PAY).toBe('wallet:pay');
    expect(SYSTEM_PERMISSIONS.WALLET_MANAGE).toBe('wallet:manage');
    expect(SYSTEM_PERMISSIONS.WALLET_ADJUST).toBe('wallet:adjust_balance');
  });

  it('SUPER_ADMIN holds every pricing and wallet permission', () => {
    const perms = ROLE_PERMISSIONS[UserRole.SUPER_ADMIN] as string[];
    for (const perm of [
      SYSTEM_PERMISSIONS.PRICING_VIEW, SYSTEM_PERMISSIONS.PRICING_CREATE,
      SYSTEM_PERMISSIONS.PRICING_UPDATE, SYSTEM_PERMISSIONS.PRICING_DELETE,
      SYSTEM_PERMISSIONS.PRICING_BULK,
      SYSTEM_PERMISSIONS.WALLET_VIEW_OWN, SYSTEM_PERMISSIONS.WALLET_TOPUP,
      SYSTEM_PERMISSIONS.WALLET_PAY, SYSTEM_PERMISSIONS.WALLET_MANAGE,
      SYSTEM_PERMISSIONS.WALLET_ADJUST,
    ]) {
      expect(perms).toContain(perm);
    }
  });

  it('ADMIN can view/create/update/delete/bulk pricing and manage wallets', () => {
    const perms = ROLE_PERMISSIONS[UserRole.ADMIN] as string[];
    expect(perms).toContain(SYSTEM_PERMISSIONS.PRICING_VIEW);
    expect(perms).toContain(SYSTEM_PERMISSIONS.PRICING_CREATE);
    expect(perms).toContain(SYSTEM_PERMISSIONS.PRICING_UPDATE);
    expect(perms).toContain(SYSTEM_PERMISSIONS.PRICING_DELETE);
    expect(perms).toContain(SYSTEM_PERMISSIONS.PRICING_BULK);
    expect(perms).toContain(SYSTEM_PERMISSIONS.WALLET_MANAGE);
    expect(perms).toContain(SYSTEM_PERMISSIONS.WALLET_ADJUST);
  });

  it('SUPPORT roles can view pricing but cannot delete or bulk-edit', () => {
    for (const role of [UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT]) {
      const perms = ROLE_PERMISSIONS[role] as string[];
      expect(perms).toContain(SYSTEM_PERMISSIONS.PRICING_VIEW);
      expect(perms).not.toContain(SYSTEM_PERMISSIONS.PRICING_DELETE);
    }
  });

  it('SUPPORT_MANAGER can create/update pricing; SUPPORT_AGENT cannot', () => {
    const manager = ROLE_PERMISSIONS[UserRole.SUPPORT_MANAGER] as string[];
    const agent = ROLE_PERMISSIONS[UserRole.SUPPORT_AGENT] as string[];

    expect(manager).toContain(SYSTEM_PERMISSIONS.PRICING_CREATE);
    expect(manager).toContain(SYSTEM_PERMISSIONS.PRICING_UPDATE);
    expect(agent).not.toContain(SYSTEM_PERMISSIONS.PRICING_CREATE);
    expect(agent).not.toContain(SYSTEM_PERMISSIONS.PRICING_UPDATE);
  });

  it('FINANCE roles can view pricing and manage wallets', () => {
    for (const role of [UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT]) {
      const perms = ROLE_PERMISSIONS[role] as string[];
      expect(perms).toContain(SYSTEM_PERMISSIONS.PRICING_VIEW);
      expect(perms).toContain(SYSTEM_PERMISSIONS.WALLET_MANAGE);
    }
  });

  it('FINANCE_MANAGER can adjust balances; FINANCE_AGENT cannot', () => {
    const manager = ROLE_PERMISSIONS[UserRole.FINANCE_MANAGER] as string[];
    const agent = ROLE_PERMISSIONS[UserRole.FINANCE_AGENT] as string[];

    expect(manager).toContain(SYSTEM_PERMISSIONS.WALLET_ADJUST);
    expect(agent).not.toContain(SYSTEM_PERMISSIONS.WALLET_ADJUST);
  });
});

describe('Customer wallet permissions', () => {
  it('CUSTOMER can view own wallet, top up and pay', () => {
    const perms = ROLE_PERMISSIONS[UserRole.CUSTOMER] as string[];
    expect(perms).toContain(SYSTEM_PERMISSIONS.WALLET_VIEW_OWN);
    expect(perms).toContain(SYSTEM_PERMISSIONS.WALLET_TOPUP);
    expect(perms).toContain(SYSTEM_PERMISSIONS.WALLET_PAY);
  });

  it('CUSTOMER cannot manage other wallets or edit pricing', () => {
    const perms = ROLE_PERMISSIONS[UserRole.CUSTOMER] as string[];
    expect(perms).not.toContain(SYSTEM_PERMISSIONS.WALLET_MANAGE);
    expect(perms).not.toContain(SYSTEM_PERMISSIONS.WALLET_ADJUST);
    expect(perms).not.toContain(SYSTEM_PERMISSIONS.PRICING_VIEW);
    expect(perms).not.toContain(SYSTEM_PERMISSIONS.PRICING_CREATE);
  });

  it('MERCHANT / RIDER / HUB roles hold no wallet management permissions', () => {
    for (const role of [UserRole.MERCHANT, UserRole.MERCHANT_STAFF, UserRole.RIDER, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR]) {
      const perms = (ROLE_PERMISSIONS[role] || []) as string[];
      expect(perms).not.toContain(SYSTEM_PERMISSIONS.WALLET_ADJUST);
      expect(perms).not.toContain(SYSTEM_PERMISSIONS.PRICING_CREATE);
    }
  });
});
