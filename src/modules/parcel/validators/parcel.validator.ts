import { z } from 'zod';

export const createParcelSchema = z.object({
  merchantId: z.string().uuid().optional(),
  merchantOrderId: z.string().optional(),
  storeId: z.string().uuid().optional(),
  // Optional: the service falls back to the store / merchant contact when the
  // booking is made through a store or a merchant bulk upload.
  senderName: z.string().min(2).max(100).optional(),
  senderPhone: z.string().min(11).max(14).optional(),
  senderAddress: z.string().optional(),
  recipientName: z.string().min(2).max(100),
  recipientPhone: z.string().min(11).max(14),
  recipientAltPhone: z.string().optional(),
  recipientAddress: z.string().min(5),
  recipientCity: z.string().min(2),
  recipientDistrict: z.string().min(2),
  recipientDivision: z.string().min(2),
  recipientPostalCode: z.string().optional(),
  /** Verified delivery hierarchy (optional for backward compatibility). */
  recipientUpazila: z.string().max(120).optional(),
  recipientThana: z.string().max(120).optional(),
  recipientArea: z.string().max(120).optional(),
  recipientDivisionId: z.string().min(1).optional(),
  recipientDistrictId: z.string().min(1).optional(),
  recipientUpazilaId: z.string().min(1).optional(),
  recipientThanaId: z.string().min(1).optional(),
  recipientAreaId: z.string().min(1).optional(),
  recipientZoneId: z.string().min(1).optional(),
  recipientUserId: z.string().min(1).optional(),
  recipientLatitude: z.number().min(-90).max(90).optional(),
  recipientLongitude: z.number().min(-180).max(180).optional(),
  /** The booking user confirmed the receiver identity/history card. */
  receiverConfirmed: z.boolean().optional(),
  /** Sender's delivery-charge choice: wallet at booking or cash to pickup rider. */
  deliveryChargePaymentMethod: z.enum(['WALLET', 'CASH']).optional(),
  weight: z.number().min(0).max(50),
  length: z.number().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  packageType: z.enum(['DOCUMENT', 'SMALL_BOX', 'MEDIUM_BOX', 'LARGE_BOX', 'CUSTOM']).optional(),
  contents: z.string().optional(),
  declaredValue: z.number().min(0).optional(),
  codAmount: z.number().min(0).optional(),
  isFragile: z.boolean().optional(),
  isInsured: z.boolean().optional(),
  insuranceValue: z.number().optional(),
  priority: z.enum(['STANDARD', 'EXPRESS', 'SAME_DAY', 'SCHEDULED']).optional(),
  deliveryNote: z.string().max(500).optional(),
  paymentMethod: z.enum(['COD', 'ONLINE', 'WALLET', 'CREDIT', 'BANK_TRANSFER']).optional(),
  /** Optional promotion code; the discount is applied to the computed charge. */
  promotionCode: z.string().min(3).max(32).optional(),
  // Parcel-level locker booking (origin sender drop + destination recipient pickup).
  lockerMode: z.enum(['NONE', 'ORIGIN_ONLY', 'DESTINATION_ONLY', 'BOTH']).optional(),
  originLockerId: z.string().uuid().optional(),
  destinationLockerId: z.string().uuid().optional(),
  lockerSize: z.enum(['SMALL', 'MEDIUM', 'LARGE', 'XLARGE']).optional(),
  lockerFeePayer: z.enum(['SENDER', 'RECEIVER']).optional(),
});

export const updateParcelSchema = z.object({
  recipientName: z.string().min(2).optional(),
  recipientPhone: z.string().min(11).optional(),
  recipientAltPhone: z.string().optional(),
  recipientAddress: z.string().optional(),
  recipientCity: z.string().optional(),
  recipientDistrict: z.string().optional(),
  recipientDivision: z.string().optional(),
  recipientPostalCode: z.string().optional(),
  recipientUpazila: z.string().max(120).optional(),
  recipientThana: z.string().max(120).optional(),
  recipientArea: z.string().max(120).optional(),
  recipientDivisionId: z.string().min(1).optional(),
  recipientDistrictId: z.string().min(1).optional(),
  recipientUpazilaId: z.string().min(1).optional(),
  recipientThanaId: z.string().min(1).optional(),
  recipientAreaId: z.string().min(1).optional(),
  recipientZoneId: z.string().min(1).optional(),
  weight: z.number().min(0).optional(),
  length: z.number().min(0).optional(),
  width: z.number().min(0).optional(),
  height: z.number().min(0).optional(),
  packageType: z.enum(['DOCUMENT', 'SMALL_BOX', 'MEDIUM_BOX', 'LARGE_BOX', 'CUSTOM']).optional(),
  contents: z.string().optional(),
  declaredValue: z.number().min(0).optional(),
  codAmount: z.number().min(0).optional(),
  deliveryCharge: z.number().min(0).optional(),
  deliveryFee: z.number().min(0).optional(),
  priority: z.enum(['STANDARD', 'EXPRESS', 'SAME_DAY', 'SCHEDULED']).optional(),
  deliveryNote: z.string().max(500).optional(),
  internalNote: z.string().max(1000).optional(),
  isFragile: z.boolean().optional(),
  isInsured: z.boolean().optional(),
  insuranceValue: z.number().min(0).optional(),
});

export const bulkCreateParcelSchema = z.array(createParcelSchema);

export const returnRequestSchema = z.object({
  reason: z.string().min(5),
  description: z.string().optional(),
});

export const mergeParcelSchema = z.object({
  // 2-20 mirrors the service caps (min 2 to merge, max 20 parcels per merge).
  parcelIds: z.array(z.string().uuid()).min(2).max(20),
});

export const splitParcelSchema = z.object({
  parcels: z.array(
    z.object({
      weight: z.number().min(0),
      contents: z.string().optional(),
      codAmount: z.number().min(0).optional(),
      recipientName: z.string().optional(),
      recipientPhone: z.string().optional(),
      recipientAddress: z.string().optional(),
      recipientCity: z.string().optional(),
      recipientDistrict: z.string().optional(),
      recipientDivision: z.string().optional(),
      recipientPostalCode: z.string().optional(),
      recipientUpazila: z.string().optional(),
      recipientThana: z.string().optional(),
      recipientArea: z.string().optional(),
      recipientDivisionId: z.string().min(1).optional(),
      recipientDistrictId: z.string().min(1).optional(),
      recipientUpazilaId: z.string().min(1).optional(),
      recipientThanaId: z.string().min(1).optional(),
      recipientAreaId: z.string().min(1).optional(),
      recipientZoneId: z.string().min(1).optional(),
      recipientZoneCode: z.string().optional(),
      recipientZoneType: z.string().optional(),
      recipientLatitude: z.number().min(-90).max(90).optional(),
      recipientLongitude: z.number().min(-180).max(180).optional(),
    }),
  // 1-20 mirrors the service caps (at least one child, at most 20 per split).
  ).min(1).max(20),
});
