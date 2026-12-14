import { z } from 'zod';

export const loginSchema = z.object({
  phone: z.string().min(1).max(120).refine(
    (val) => /^[+\d][\d\s-]{10,}$/.test(val) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
    'Must be a valid phone or email',
  ),
  password: z.string().min(6).max(128),
  totpCode: z.string().regex(/^\d{6}$/, 'TOTP code must be 6 digits').optional(),
  recoveryCode: z.string().min(6).max(32).optional(),
  deviceInfo: z.string().optional(),
  geoLocation: z.string().optional(),
});

export const registerSchema = z.object({
  fullName: z.string().min(2).max(100),
  phone: z.string().min(11).max(14),
  email: z.string().email().optional(),
  password: z.string().min(8).max(128),
  role: z.enum(['CUSTOMER', 'MERCHANT']).optional().default('CUSTOMER'),
  metadata: z
    .object({
      companyName: z.string().optional(),
      tradeName: z.string().optional(),
      businessType: z.string().optional(),
      division: z.string().optional(),
      district: z.string().optional(),
      city: z.string().optional(),
      address: z.string().optional(),
      postalCode: z.string().optional(),
      /** Verified delivery area selected in the smart address field. */
      deliveryArea: z
        .object({
          areaId: z.string().min(1),
          areaName: z.string().min(1),
          breadcrumb: z.string().min(1),
        })
        .passthrough()
        .optional(),
    })
    .optional(),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1),
});

const otpPurpose = z.enum(['LOGIN', 'VERIFICATION', 'PASSWORD_RESET', 'PARCEL_DELIVERY']);

export const otpSchema = z.object({
  identifier: z.string().min(11).max(14),
  purpose: otpPurpose,
});

export const otpVerifySchema = z.object({
  identifier: z.string().min(11).max(14),
  otp: z.string().length(6),
  purpose: otpPurpose,
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1),
  password: z.string().min(8).max(128),
});

/** TOTP code for 2FA setup-verify / disable / login challenge */
export const totpTokenSchema = z.object({
  token: z.string().regex(/^\d{6}$/, 'TOTP code must be 6 digits'),
});

/** TOTP code or a one-time recovery code (used to disable 2FA). */
export const twoFactorProofSchema = z.object({
  token: z
    .string()
    .min(6)
    .max(32)
    .refine(
      (value) => /^\d{6}$/.test(value) || /^[A-Za-z0-9-]{8,32}$/.test(value),
      'Provide a 6-digit TOTP code or a recovery code',
    ),
});

/**
 * Self-service profile fields available to every authenticated role.
 * Credentials, role, merchant/hub links and verification flags are excluded;
 * those stay with the admin-only `PUT /users/:id` endpoint.
 */
export const updateMyProfileSchema = z
  .object({
    fullName: z.string().trim().min(2).max(100).optional(),
    phone: z.string().trim().min(11).max(20).optional(),
    email: z.string().trim().email().max(200).optional().or(z.literal('')),
    avatarUrl: z.string().trim().url().max(500).optional().or(z.literal('')),
    address: z.string().trim().max(300).optional().or(z.literal('')),
    city: z.string().trim().max(100).optional().or(z.literal('')),
    district: z.string().trim().max(100).optional().or(z.literal('')),
    division: z.string().trim().max(100).optional().or(z.literal('')),
    postalCode: z.string().trim().max(20).optional().or(z.literal('')),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'Provide at least one profile field to update',
  });

/** Password change requires the current password; sessions are revoked after. */
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
});

