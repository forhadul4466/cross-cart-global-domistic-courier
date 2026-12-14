import { z } from 'zod';

export const createPricingRuleSchema = z.object({
  name: z.string().min(1).max(120),
  type: z.enum(['WEIGHT', 'DISTANCE', 'COD', 'VALUE', 'ZONE']),
  baseRate: z.number().min(0),
  perUnitRate: z.number().min(0).default(0),
  minCharge: z.number().min(0).default(0),
  maxCharge: z.number().min(0).optional(),
  zones: z.array(z.string().min(1)).default([]),
  isActive: z.boolean().default(true),
  priority: z.number().int().min(0).default(0),
  description: z.string().max(500).optional(),
});

export const updatePricingRuleSchema = createPricingRuleSchema.partial();
