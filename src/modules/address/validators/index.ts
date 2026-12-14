import { z } from 'zod';

/**
 * Address endpoint validation. Query strings are bounded so callers cannot ask
 * for an unbounded area dump or run expensive regexes with huge inputs.
 */
export const searchAddressQuerySchema = z.object({
  q: z.string().trim().min(2).max(300),
  limit: z.coerce.number().int().min(1).max(25).optional(),
});

/**
 * Suggestion endpoint used by the mobile AddressField and the web
 * RecipientAddressInput/SmartAddressInput. It accepts the same hierarchy
 * filters as the manual area picker, so a booking form can keep suggestions
 * inside the selected district/thana instead of showing every Bangladesh area.
 */
export const suggestAddressQuerySchema = z.object({
  q: z.string().trim().min(2).max(300),
  limit: z.coerce.number().int().min(1).max(25).optional(),
  divisionId: z.string().trim().min(1).max(64).optional(),
  districtId: z.string().trim().min(1).max(64).optional(),
  upazilaId: z.string().trim().min(1).max(64).optional(),
  thanaId: z.string().trim().min(1).max(64).optional(),
  areaId: z.string().trim().min(1).max(64).optional(),
  postalCode: z.string().trim().regex(/^\d{4}$/).optional(),
  deliveryAvailable: z.enum(['true', 'false']).optional(),
  /** Allow the resolver's provider fallback when local search finds nothing. */
  geocoding: z.enum(['true', 'false']).optional(),
});

const optionalName = z.string().trim().min(2).max(120).optional();

export const addressHintsSchema = z.object({
  divisionName: optionalName,
  districtName: optionalName,
  upazilaName: optionalName,
  thanaName: optionalName,
  areaName: optionalName,
  postalCode: z.string().trim().regex(/^\d{4}$/, 'Postal code must be 4 digits').optional(),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
});

export const resolveAddressSchema = z.object({
  address: z.string().trim().min(3, 'Address is too short').max(500, 'Address is too long'),
  limit: z.coerce.number().int().min(1).max(15).optional(),
  /** Set false to force local-only matching (no external provider). */
  geocoding: z.boolean().optional(),
  hints: addressHintsSchema.optional(),
});

/**
 * Bulk resolution for CSV/Excel imports. Bounded so one request can never
 * trigger an unbounded number of resolver runs.
 */
export const resolveAddressBulkSchema = z.object({
  addresses: z.array(
    z.object({
      address: z.string().trim().min(3, 'Address is too short').max(500, 'Address is too long'),
      hints: addressHintsSchema.optional(),
    }),
  ).min(1).max(50),
});

export const listAreasQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  search: z.string().trim().max(120).optional(),
  thanaId: z.string().trim().min(1).max(64).optional(),
  upazilaId: z.string().trim().min(1).max(64).optional(),
  districtId: z.string().trim().min(1).max(64).optional(),
  divisionId: z.string().trim().min(1).max(64).optional(),
  postalCode: z.string().trim().regex(/^\d{4}$/).optional(),
  deliveryAvailable: z.enum(['true', 'false']).optional(),
  available: z.enum(['true', 'false']).optional(),
  isActive: z.enum(['true', 'false']).optional(),
});

export type ResolveAddressInput = z.infer<typeof resolveAddressSchema>;
