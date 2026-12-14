import { z } from 'zod';
import { UserRole } from '@core/types/index.js';

export const createUserSchema = z.object({
  fullName: z.string().min(2).max(100),
  phone: z.string().min(11).max(14),
  email: z.string().email().optional(),
  password: z.string().min(8).max(128),
  role: z.nativeEnum(UserRole),
  merchantId: z.string().uuid().optional(),
  hubId: z.string().uuid().optional(),
  pickupShopId: z.string().uuid().optional(),
});

export const updateUserSchema = z.object({
  fullName: z.string().min(2).max(100).optional(),
  phone: z.string().min(11).max(14).optional(),
  // '' clears the field (the admin panel sends '' when an optional contact
  // field is emptied), so it must not fail email/url validation.
  email: z.union([z.string().email().max(200), z.literal('')]).optional(),
  avatarUrl: z.union([z.string().url().max(500), z.literal('')]).optional(),
  password: z.string().min(8).max(128).optional(),
  isActive: z.boolean().optional(),
  merchantId: z.string().uuid().optional(),
  hubId: z.string().uuid().optional(),
  pickupShopId: z.string().uuid().optional(),
});

export const assignRoleSchema = z.object({
  role: z.nativeEnum(UserRole),
  /** Optional hub assignment — required for HUB_MANAGER / HUB_OPERATOR. */
  hubId: z.string().uuid().or(z.literal('')).optional(),
  /** Optional pickup shop assignment — required for pickup shop roles. */
  pickupShopId: z.string().uuid().or(z.literal('')).optional(),
});

export const assignPermissionSchema = z.object({
  /** Single grant (legacy callers). */
  permission: z.string().min(1).optional(),
  /** Batch grant (admin panel sends the full selection). */
  permissions: z.array(z.string().min(1)).max(200).optional(),
});
