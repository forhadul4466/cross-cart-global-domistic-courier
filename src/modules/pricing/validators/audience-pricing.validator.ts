import { z } from 'zod';

export const createAudienceRuleSchema = z.object({
  audience: z.enum(['CUSTOMER', 'MERCHANT', 'HUB_BOOKING']),
  name: z.string().min(1).max(120),
  description: z.string().max(500).optional(),
  scope: z.enum(['GLOBAL', 'ZONE', 'MERCHANT', 'HUB', 'CUSTOMER_SPECIFIC']).default('GLOBAL'),
  scopeId: z.string().min(1).optional(),
  zones: z.array(z.string().min(1)).default([]),
  serviceType: z.enum(['STANDARD', 'EXPRESS', 'SAME_DAY', 'NEXT_DAY', 'ECONOMY']).default('STANDARD'),
  weightMin: z.number().min(0).default(0),
  weightMax: z.number().min(0).default(9999),
  basePrice: z.number().min(0).default(0),
  perKgRate: z.number().min(0).default(0),
  perKmRate: z.number().min(0).default(0),
  codFeePct: z.number().min(0).default(0),
  codFeeMin: z.number().min(0).default(0),
  codFeeMax: z.number().min(0).optional(),
  pickupFee: z.number().min(0).default(0),
  deliveryFee: z.number().min(0).default(0),
  remoteSurcharge: z.number().min(0).default(0),
  fuelSurcharge: z.number().min(0).default(0),
  minCharge: z.number().min(0).default(0),
  maxCharge: z.number().min(0).optional(),
  vatPct: z.number().min(0).max(100).default(5),
  discountPct: z.number().min(0).max(100).default(0),
  priority: z.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
  effectiveFrom: z.coerce.date().optional(),
  effectiveTo: z.coerce.date().optional(),
});

export const updateAudienceRuleSchema = createAudienceRuleSchema.partial().omit({ audience: true });

export const bulkUpdateSchema = z.object({
  ids: z.array(z.string().min(1)).min(1),
  isActive: z.boolean().optional(),
  priority: z.number().int().min(0).optional(),
});

export const previewSchema = z.object({
  audience: z.enum(['CUSTOMER', 'MERCHANT', 'HUB_BOOKING']),
  merchantId: z.string().optional(),
  hubId: z.string().optional(),
  userId: z.string().optional(),
  zone: z.string().optional(),
  weight: z.number().min(0),
  length: z.number().min(0).optional(),
  width: z.number().min(0).optional(),
  height: z.number().min(0).optional(),
  distance: z.number().min(0).optional(),
  codAmount: z.number().min(0).optional(),
  serviceType: z.enum(['STANDARD', 'EXPRESS', 'SAME_DAY', 'NEXT_DAY', 'ECONOMY']).optional(),
});
