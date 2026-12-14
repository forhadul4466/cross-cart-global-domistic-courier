import { z } from 'zod';

export const topUpSchema = z.object({
  amount: z.number().min(10, 'Minimum top-up is ৳10').max(100000, 'Maximum top-up is ৳100,000'),
  method: z.enum(['BKASH', 'NAGAD', 'BANK', 'CASH', 'OTHER']).default('BKASH'),
});

export const paySchema = z.object({
  parcelId: z.string().min(1, 'parcelId is required'),
});

export const adminAdjustSchema = z.object({
  amount: z.number().refine((v) => v !== 0, 'Amount cannot be 0'),
  type: z.enum(['BONUS', 'ADMIN_ADJUST', 'ADMIN_DEDUCT']),
  reason: z.string().min(3, 'A reason is required').max(500),
});

export const refundSchema = z.object({
  parcelId: z.string().min(1, 'parcelId is required'),
  reason: z.string().max(500).optional(),
});
