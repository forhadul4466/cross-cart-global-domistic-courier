/**
 * User management authorisation policy.
 *
 * The admin panel must let ADMIN and SUPER_ADMIN edit every account's details
 * and let ADMIN manage everyone's granular permissions. These tests pin the
 * boundary that must NOT move with it:
 *
 *   - only a super admin can grant / remove / change the SUPER_ADMIN role
 *   - only a super admin can reset a super admin password or deactivate them
 *   - an admin can never delete a super admin
 *   - permissions are manageable for every account, including super admins
 *     (a super admin bypasses granular checks, so this cannot elevate anyone)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  userFindById: vi.fn(),
  userFindByIdAndUpdate: vi.fn(),
  userFindOne: vi.fn(),
  userCountDocuments: vi.fn(),
  userCreate: vi.fn(),
  userFind: vi.fn(),
  permissionFindOne: vi.fn(),
  permissionCreate: vi.fn(),
  permissionDeleteOne: vi.fn(),
  sessionUpdateMany: vi.fn(),
  hubFindById: vi.fn(),
  auditRecord: vi.fn(),
  hashPassword: vi.fn(async (password: string) => `hashed:${password}`),
}));

vi.mock('@dbmodels/models/index.js', () => ({
  User: {
    findById: (...args: any[]) => mocks.userFindById(...args),
    findByIdAndUpdate: (...args: any[]) => mocks.userFindByIdAndUpdate(...args),
    findOne: (...args: any[]) => mocks.userFindOne(...args),
    find: (...args: any[]) => mocks.userFind(...args),
    countDocuments: (...args: any[]) => mocks.userCountDocuments(...args),
    create: (...args: any[]) => mocks.userCreate(...args),
  },
  UserPermission: {
    findOne: (...args: any[]) => mocks.permissionFindOne(...args),
    create: (...args: any[]) => mocks.permissionCreate(...args),
    deleteOne: (...args: any[]) => mocks.permissionDeleteOne(...args),
  },
  AuditLog: { create: vi.fn(), find: vi.fn(), countDocuments: vi.fn() },
  Session: { updateMany: (...args: any[]) => mocks.sessionUpdateMany(...args) },
  Hub: { findById: (...args: any[]) => mocks.hubFindById(...args) },
}));

vi.mock('@core/audit/audit.service.js', () => ({
  auditService: { record: (...args: any[]) => mocks.auditRecord(...args) },
}));

vi.mock('@core/security/encryption.js', () => ({
  hashPassword: (...args: any[]) => mocks.hashPassword(...args),
}));

import { UserService } from '../../../src/modules/user/services/user.service';
import { UserRole, AuditAction } from '../../../src/core/types/index';
import { ForbiddenError, BadRequestError } from '../../../src/core/errors/index';

/** Chainable mongoose query stub: .select().sort().skip().limit().lean(). */
function chain(result: any) {
  const q: any = {};
  q.select = vi.fn(() => q);
  q.sort = vi.fn(() => q);
  q.skip = vi.fn(() => q);
  q.limit = vi.fn(() => q);
  q.lean = vi.fn(async () => result);
  return q;
}

function actor(role: UserRole, id = 'actor-1'): any {
  return { id, role, permissions: [] };
}

const admin = actor(UserRole.ADMIN);
const superAdmin = actor(UserRole.SUPER_ADMIN, 'super-1');

const superAdminTarget = {
  _id: 'target-1',
  fullName: 'Platform Owner',
  phone: '01700000000',
  email: 'owner@example.com',
  role: UserRole.SUPER_ADMIN,
  isActive: true,
};

const staffTarget = {
  _id: 'target-2',
  fullName: 'Support Agent',
  phone: '01800000000',
  email: 'agent@example.com',
  role: UserRole.SUPPORT_AGENT,
  isActive: true,
};

const service = new UserService();

beforeEach(() => {
  vi.clearAllMocks();
  mocks.userCountDocuments.mockResolvedValue(1);
  mocks.sessionUpdateMany.mockResolvedValue({ modifiedCount: 1 });
  mocks.permissionFindOne.mockReturnValue(chain(null));
  mocks.permissionCreate.mockResolvedValue({});
  mocks.permissionDeleteOne.mockResolvedValue({ deletedCount: 1 });
  mocks.auditRecord.mockResolvedValue(undefined);
});

describe('update() — admins edit every account', () => {
  it('lets an admin update a staff member profile', async () => {
    mocks.userFindById.mockReturnValue(chain(staffTarget));
    mocks.userFindByIdAndUpdate.mockReturnValue(chain({ ...staffTarget, fullName: 'Renamed Agent' }));

    const result = await service.update(
      'target-2',
      { fullName: 'Renamed Agent', email: 'new@example.com' },
      admin,
    );

    expect(result.fullName).toBe('Renamed Agent');
    expect(mocks.userFindByIdAndUpdate).toHaveBeenCalledWith(
      'target-2',
      { $set: { fullName: 'Renamed Agent', email: 'new@example.com' } },
      expect.objectContaining({ runValidators: true }),
    );
    expect(mocks.auditRecord).toHaveBeenCalledWith(
      expect.objectContaining({ action: AuditAction.USER_UPDATED, resourceId: 'target-2' }),
    );
  });

  it('lets an admin edit a super admin contact details', async () => {
    mocks.userFindById.mockReturnValue(chain(superAdminTarget));
    mocks.userFindByIdAndUpdate.mockReturnValue(
      chain({ ...superAdminTarget, fullName: 'New Owner Name', email: 'owner2@example.com' }),
    );

    await expect(
      service.update('target-1', { fullName: 'New Owner Name', email: 'owner2@example.com' }, admin),
    ).resolves.toMatchObject({ fullName: 'New Owner Name' });

    expect(mocks.userFindByIdAndUpdate).toHaveBeenCalled();
  });

  it('clears an optional email when an empty string is sent', async () => {
    mocks.userFindById.mockReturnValue(chain(staffTarget));
    mocks.userFindByIdAndUpdate.mockReturnValue(chain({ ...staffTarget, email: null }));

    await service.update('target-2', { email: '' }, admin);

    expect(mocks.userFindByIdAndUpdate).toHaveBeenCalledWith(
      'target-2',
      { $set: { email: null } },
      expect.anything(),
    );
  });

  it('refuses an admin resetting a super admin password', async () => {
    mocks.userFindById.mockReturnValue(chain(superAdminTarget));

    await expect(
      service.update('target-1', { password: 'new-password-123' }, admin),
    ).rejects.toBeInstanceOf(ForbiddenError);

    expect(mocks.userFindByIdAndUpdate).not.toHaveBeenCalled();
    expect(mocks.hashPassword).not.toHaveBeenCalled();
  });

  it('refuses an admin deactivating a super admin', async () => {
    mocks.userFindById.mockReturnValue(chain(superAdminTarget));

    await expect(service.update('target-1', { isActive: false }, admin)).rejects.toBeInstanceOf(ForbiddenError);
    expect(mocks.userFindByIdAndUpdate).not.toHaveBeenCalled();
  });

  it('lets a super admin reset another super admin password', async () => {
    mocks.userFindById.mockReturnValue(chain(superAdminTarget));
    mocks.userFindByIdAndUpdate.mockReturnValue(chain(superAdminTarget));

    await expect(
      service.update('target-1', { password: 'new-password-123' }, superAdmin),
    ).resolves.toBeDefined();

    expect(mocks.hashPassword).toHaveBeenCalledWith('new-password-123');
    // A password change must invalidate the target's sessions.
    expect(mocks.sessionUpdateMany).toHaveBeenCalledWith(
      { userId: 'target-1', isActive: true },
      { $set: { isActive: false } },
    );
  });
});

describe('assignRole() — role boundaries', () => {
  it('lets an admin re-role a staff member', async () => {
    mocks.userFindById.mockReturnValue(chain(staffTarget));
    mocks.userFindByIdAndUpdate.mockReturnValue(chain({}));

    const result = await service.assignRole('target-2', UserRole.FINANCE_AGENT, admin);

    expect(result).toMatchObject({ id: 'target-2', role: UserRole.FINANCE_AGENT });
    expect(mocks.auditRecord).toHaveBeenCalledWith(
      expect.objectContaining({ action: AuditAction.ROLE_CHANGED }),
    );
  });

  it('refuses an admin changing a super admin role', async () => {
    mocks.userFindById.mockReturnValue(chain(superAdminTarget));

    await expect(
      service.assignRole('target-1', UserRole.ADMIN, admin),
    ).rejects.toBeInstanceOf(ForbiddenError);

    expect(mocks.userFindByIdAndUpdate).not.toHaveBeenCalled();
  });

  it('refuses an admin granting the super admin role', async () => {
    mocks.userFindById.mockReturnValue(chain(staffTarget));

    await expect(
      service.assignRole('target-2', UserRole.SUPER_ADMIN, admin),
    ).rejects.toBeInstanceOf(ForbiddenError);

    expect(mocks.userFindByIdAndUpdate).not.toHaveBeenCalled();
  });

  it('lets a super admin grant the super admin role', async () => {
    mocks.userFindById.mockReturnValue(chain(staffTarget));
    mocks.userFindByIdAndUpdate.mockReturnValue(chain({}));

    await expect(
      service.assignRole('target-2', UserRole.SUPER_ADMIN, superAdmin),
    ).resolves.toMatchObject({ role: UserRole.SUPER_ADMIN });
  });
});

describe('permissions — admins manage everyone', () => {
  it('lets an admin grant a permission to a super admin account', async () => {
    mocks.userFindById.mockReturnValue(chain(superAdminTarget));

    const result = await service.assignPermission('target-1', 'users:update', admin);

    expect(result).toEqual({ id: 'target-1', permission: 'users:update' });
    expect(mocks.permissionCreate).toHaveBeenCalledWith({ userId: 'target-1', permission: 'users:update' });
    expect(mocks.auditRecord).toHaveBeenCalledWith(
      expect.objectContaining({ action: AuditAction.PERMISSION_ASSIGNED, resourceId: 'target-1' }),
    );
  });

  it('lets an admin grant a permission to another admin', async () => {
    mocks.userFindById.mockReturnValue(chain({ ...staffTarget, role: UserRole.ADMIN }));

    await expect(service.assignPermission('target-2', 'finance:read', admin)).resolves.toBeDefined();
    expect(mocks.permissionCreate).toHaveBeenCalled();
  });

  it('rejects an unknown permission string', async () => {
    mocks.userFindById.mockReturnValue(chain(staffTarget));

    await expect(
      service.assignPermission('target-2', 'not:a-permission', admin),
    ).rejects.toBeInstanceOf(BadRequestError);

    expect(mocks.permissionCreate).not.toHaveBeenCalled();
  });

  it('lets an admin revoke a permission from any account', async () => {
    mocks.userFindById.mockReturnValue(chain(superAdminTarget));

    const result = await service.removePermission('target-1', 'users:update', admin);

    expect(result).toEqual({ id: 'target-1', permission: 'users:update' });
    expect(mocks.permissionDeleteOne).toHaveBeenCalledWith({ userId: 'target-1', permission: 'users:update' });
    expect(mocks.auditRecord).toHaveBeenCalledWith(
      expect.objectContaining({ action: AuditAction.PERMISSION_REMOVED }),
    );
  });
});

describe('delete() and create() — escalation guards', () => {
  it('refuses an admin deleting a super admin', async () => {
    mocks.userFindById.mockReturnValue(chain(superAdminTarget));

    await expect(service.delete('target-1', admin)).rejects.toBeInstanceOf(ForbiddenError);
    expect(mocks.userFindByIdAndUpdate).not.toHaveBeenCalled();
  });

  it('refuses an admin creating a super admin', async () => {
    await expect(
      service.create(
        {
          fullName: 'Fake Owner',
          phone: '01900000000',
          password: 'password123',
          role: UserRole.SUPER_ADMIN,
        },
        admin,
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);

    expect(mocks.userCreate).not.toHaveBeenCalled();
  });
});

describe('list() — finding any user', () => {
  it('searches name, phone and email from the panel search box', async () => {
    mocks.userFind.mockReturnValue(chain([]));

    await service.list({ search: 'rafi' });

    const filter = mocks.userFind.mock.calls[0][0];
    expect(filter.deletedAt).toBeNull();
    expect(filter.$or).toHaveLength(3);
    expect(String(filter.$or[0].fullName)).toContain('rafi');
  });

  it('escapes regex metacharacters in the search term', async () => {
    mocks.userFind.mockReturnValue(chain([]));

    await service.list({ search: 'a.*b' });

    const filter = mocks.userFind.mock.calls[0][0];
    expect(String(filter.$or[0].fullName)).toContain('a\\.\\*b');
  });
});
