import { z } from 'zod';

const isoOrDate = z.union([z.string().min(1), z.date()]).optional();

export const locationPayloadSchema = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  accuracy: z.number().finite().min(0).max(100000).optional(),
  altitude: z.number().finite().min(-1000).max(100000).optional(),
  speed: z.number().finite().min(0).max(300).optional(),
  heading: z.number().finite().min(0).max(360).optional(),
  timestamp: isoOrDate,
  shipmentId: z.string().trim().min(1).max(120).optional(),
  shiftId: z.string().trim().min(1).max(120).optional(),
  sampleId: z.string().trim().min(1).max(160).optional(),
});

export const startTrackingSchema = z.object({
  shiftId: z.string().trim().min(1).max(120).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  deviceInfo: z.string().trim().max(500).optional(),
  initialLocation: locationPayloadSchema.omit({ shiftId: true }).optional(),
});

export const stopTrackingSchema = z.object({
  reason: z.string().trim().max(500).optional(),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
  accuracy: z.number().finite().min(0).max(100000).optional(),
  speed: z.number().finite().min(0).max(300).optional(),
  heading: z.number().finite().min(0).max(360).optional(),
  shipmentId: z.string().trim().min(1).max(120).optional(),
  timestamp: isoOrDate,
});

export const trackingActionSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export const trackingHistoryQuerySchema = z.object({
  riderId: z.string().trim().min(1).optional(),
  shiftId: z.string().trim().min(1).optional(),
  shipmentId: z.string().trim().min(1).optional(),
  from: isoOrDate,
  to: isoOrDate,
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const latestTrackingQuerySchema = z.object({
  riderId: z.string().trim().min(1).optional(),
  shiftId: z.string().trim().min(1).optional(),
});

export const activeRidersQuerySchema = z.object({
  hubId: z.string().trim().min(1).optional(),
  riderId: z.string().trim().min(1).optional(),
  shipmentId: z.string().trim().min(1).optional(),
  status: z.string().trim().min(1).optional(),
  search: z.string().trim().max(120).optional(),
  includeWithoutSession: z.union([z.boolean(), z.string()]).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export const sessionsQuerySchema = z.object({
  riderId: z.string().trim().min(1).optional(),
  shiftId: z.string().trim().min(1).optional(),
  status: z.string().trim().min(1).optional(),
  from: isoOrDate,
  to: isoOrDate,
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export type LocationPayload = z.infer<typeof locationPayloadSchema>;
export type StartTrackingInput = z.infer<typeof startTrackingSchema>;
export type StopTrackingInput = z.infer<typeof stopTrackingSchema>;
export type TrackingHistoryQuery = z.infer<typeof trackingHistoryQuerySchema>;
export type ActiveRidersQuery = z.infer<typeof activeRidersQuerySchema>;
export type SessionsQuery = z.infer<typeof sessionsQuerySchema>;
