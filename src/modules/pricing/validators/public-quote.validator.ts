import { z } from 'zod';

/**
 * Query contract for the public (unauthenticated) price checker.
 *
 * `.strict()` is deliberate: unknown parameters are rejected instead of being
 * ignored, so a caller cannot probe tenant-specific pricing by smuggling in
 * `merchantId` / `userId` (those only exist on authenticated quote routes).
 */
export const PUBLIC_QUOTE_SERVICE_TYPES = ['STANDARD', 'EXPRESS', 'SAME_DAY', 'NEXT_DAY', 'ECONOMY'] as const;

export const MAX_PUBLIC_WEIGHT_KG = 500;
export const MAX_PUBLIC_DIMENSION_CM = 500;
export const MAX_PUBLIC_COD_AMOUNT = 500_000;

export const publicQuoteQuerySchema = z
  .object({
    weight: z.coerce
      .number({ error: 'weight must be a number in kg' })
      .gt(0, 'weight must be greater than 0')
      .max(MAX_PUBLIC_WEIGHT_KG, `weight cannot exceed ${MAX_PUBLIC_WEIGHT_KG} kg`),
    length: z.coerce
      .number()
      .gt(0)
      .max(MAX_PUBLIC_DIMENSION_CM, `length cannot exceed ${MAX_PUBLIC_DIMENSION_CM} cm`)
      .optional(),
    width: z.coerce
      .number()
      .gt(0)
      .max(MAX_PUBLIC_DIMENSION_CM, `width cannot exceed ${MAX_PUBLIC_DIMENSION_CM} cm`)
      .optional(),
    height: z.coerce
      .number()
      .gt(0)
      .max(MAX_PUBLIC_DIMENSION_CM, `height cannot exceed ${MAX_PUBLIC_DIMENSION_CM} cm`)
      .optional(),
    codAmount: z.coerce
      .number()
      .min(0, 'codAmount cannot be negative')
      .max(MAX_PUBLIC_COD_AMOUNT, `codAmount cannot exceed ${MAX_PUBLIC_COD_AMOUNT}`)
      .optional(),
    serviceType: z.enum(PUBLIC_QUOTE_SERVICE_TYPES).optional(),
    district: z.string().trim().min(2).max(80).optional(),
    districtId: z.string().trim().min(1).max(64).optional(),
    areaId: z.string().trim().min(1).max(64).optional(),
    zone: z.string().trim().min(2).max(80).optional(),
  })
  .strict();

export type PublicQuoteQuery = z.infer<typeof publicQuoteQuerySchema>;
