import { z } from 'zod';

/** Verified delivery-area snapshot selected in the smart address field. */
export const deliveryAreaSchema = z
  .object({
    areaId: z.string().min(1),
    areaName: z.string().min(1),
    breadcrumb: z.string().min(1),
  })
  .passthrough();

export const createMerchantSchema = z.object({
  companyName: z.string().min(2).max(200),
  tradeName: z.string().optional(),
  businessType: z.string().optional(),
  email: z.string().email().optional(),
  phone: z.string().min(11).max(14),
  address: z.string().optional(),
  city: z.string().min(2),
  district: z.string().min(2),
  division: z.string().min(2),
  postalCode: z.string().optional(),
  deliveryArea: deliveryAreaSchema.optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  user: z.object({
    fullName: z.string().min(2).max(200),
    password: z.string().min(8).max(100),
    email: z.string().email().optional(),
  }).optional(),
});

/**
 * Admin / Super Admin merchant edit payload.
 *
 * Every editable field on the Merchant document is exposed here so admins can
 * correct any merchant information (not just a subset). System-managed fields
 * such as `_id`, `createdAt`, `updatedAt`, `deletedAt`, `verifiedAt` and
 * `verifiedBy` stay out of the payload; they are derived server-side.
 */
export const updateMerchantSchema = z.object({
  companyName: z.string().trim().min(2).max(200).optional(),
  tradeName: z.string().trim().max(200).optional().or(z.literal('')),
  businessType: z.string().trim().max(100).optional().or(z.literal('')),
  registrationNumber: z.string().trim().min(1).max(100).optional(),
  taxId: z.string().trim().max(100).optional().or(z.literal('')),
  website: z.string().trim().max(300).optional().or(z.literal('')),
  email: z.string().trim().email().max(200).optional().or(z.literal('')),
  phone: z.string().trim().min(11).max(20).optional(),
  alternatePhone: z.string().trim().max(20).optional().or(z.literal('')),
  logo: z.string().trim().max(1000).optional().or(z.literal('')),
  address: z.string().trim().max(500).optional().or(z.literal('')),
  city: z.string().trim().min(2).max(100).optional(),
  district: z.string().trim().min(2).max(100).optional(),
  division: z.string().trim().min(2).max(100).optional(),
  postalCode: z.string().trim().max(20).optional().or(z.literal('')),
  googleMapsLink: z.string().trim().max(500).optional().or(z.literal('')),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  deliveryArea: deliveryAreaSchema.nullable().optional(),
  verificationStatus: z.enum(['PENDING', 'VERIFIED', 'REJECTED', 'SUSPENDED']).optional(),
  rejectionReason: z.string().trim().max(500).optional().or(z.literal('')),
  isActive: z.boolean().optional(),
  codEnabled: z.boolean().optional(),
  codLimit: z.number().min(0).nullable().optional(),
});

/**
 * Merchant self-service business profile payload.
 *
 * Intentionally excludes trust / billing fields (verificationStatus, isActive,
 * codEnabled, codLimit, registrationNumber, taxId) so a merchant can correct
 * their own business address without being able to verify or reactivate
 * themselves.
 */
export const updateMerchantProfileSchema = z.object({
  companyName: z.string().trim().min(2).max(200).optional(),
  tradeName: z.string().trim().max(200).optional().or(z.literal('')),
  businessType: z.string().trim().max(100).optional().or(z.literal('')),
  website: z.string().trim().max(300).optional().or(z.literal('')),
  email: z.string().trim().email().max(200).optional().or(z.literal('')),
  phone: z.string().trim().min(11).max(20).optional(),
  alternatePhone: z.string().trim().max(20).optional().or(z.literal('')),
  logo: z.string().trim().max(1000).optional().or(z.literal('')),
  address: z.string().trim().max(500).optional().or(z.literal('')),
  city: z.string().trim().min(2).max(100).optional(),
  district: z.string().trim().min(2).max(100).optional(),
  division: z.string().trim().min(2).max(100).optional(),
  postalCode: z.string().trim().max(20).optional().or(z.literal('')),
  googleMapsLink: z.string().trim().max(500).optional().or(z.literal('')),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  deliveryArea: deliveryAreaSchema.nullable().optional(),
});

export const pricingRuleSchema = z.object({
  zoneType: z.enum(['LOCAL', 'IN_CITY', 'IN_DIVISION', 'OUT_OF_DIVISION']),
  weightMin: z.number().min(0),
  weightMax: z.number().min(0),
  basePrice: z.number().min(0),
  additionalWeightPrice: z.number().min(0).optional(),
  codFeePct: z.number().min(0).max(100).optional(),
  priority: z.number().int().optional(),
});

export const createApiKeySchema = z.object({
  label: z.string().min(1).max(100),
  permissions: z.array(z.string()).optional(),
});

export const createWebhookSchema = z.object({
  url: z.string().url(),
  events: z.array(z.string()).min(1),
});

export const uploadDocumentSchema = z.object({
  documentType: z.enum(['TIN', 'TRADE_LICENSE', 'BANK_ACCOUNT', 'NID', 'OTHERS']),
  documentUrl: z.string().url(),
});
