import { z } from 'zod';

const boolish = z.union([z.boolean(), z.string()]).optional();

// Geocoding / search schemas
export const searchQuerySchema = z
  .object({
    q: z.string().trim().min(2).max(200).optional(),
    query: z.string().trim().min(2).max(200).optional(),
    limit: z.coerce.number().int().min(1).max(20).optional().default(5),
    lat: z.coerce.number().finite().min(-90).max(90).optional(),
    lng: z.coerce.number().finite().min(-180).max(180).optional(),
    viewbox: z.string().trim().max(120).optional(),
    bounded: boolish,
  })
  .refine((data) => Boolean(data.q || data.query), {
    message: 'q is required',
    path: ['q'],
  });

export const geocodeSchema = z.object({
  query: z.string().trim().min(2).max(200),
  limit: z.coerce.number().int().min(1).max(20).optional().default(5),
});

export const reverseGeocodeSchema = z.object({
  lat: z.coerce.number().finite().min(-90).max(90),
  lng: z.coerce.number().finite().min(-180).max(180),
});

export const resolveAddressSchema = z.object({
  lat: z.coerce.number().finite().min(-90).max(90),
  lng: z.coerce.number().finite().min(-180).max(180),
});

// Routing schemas
export const routeWaypointSchema = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
});

export const routeSchema = z.object({
  waypoints: z.array(routeWaypointSchema).min(2).max(25),
  overview: z.enum(['full', 'simplified', 'false']).optional().default('simplified'),
  alternatives: z.boolean().optional().default(false),
  steps: z.boolean().optional().default(true),
  annotations: z.boolean().optional().default(false),
});

const latLngString = z
  .string()
  .trim()
  .regex(/^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/, 'Expected "latitude,longitude"');

export const routeQuerySchema = z
  .object({
    origin: latLngString.optional(),
    destination: latLngString.optional(),
    waypoints: z.string().trim().max(2000).optional(),
    overview: z.enum(['full', 'simplified', 'false']).optional().default('simplified'),
    alternatives: boolish,
    steps: boolish,
  })
  .refine((data) => Boolean(data.origin && data.destination) || Boolean(data.waypoints), {
    message: 'origin and destination (latitude,longitude) are required',
    path: ['origin'],
  });

export const etaSchema = z.object({
  origin: routeWaypointSchema,
  destination: routeWaypointSchema,
});

export const optimizeRouteSchema = z.object({
  riderLatitude: z.number().finite().min(-90).max(90),
  riderLongitude: z.number().finite().min(-180).max(180),
  stops: z
    .array(
      z.object({
        id: z.string(),
        latitude: z.number().finite().min(-90).max(90),
        longitude: z.number().finite().min(-180).max(180),
      }),
    )
    .min(1)
    .max(50),
});

export const nearbyServicePointsSchema = z.object({
  lat: z.coerce.number().finite().min(-90).max(90),
  lng: z.coerce.number().finite().min(-180).max(180),
  radiusKm: z.coerce.number().min(0.1).max(50).optional().default(10),
});

export const parcelRouteParamsSchema = z.object({
  parcelId: z.string().trim().min(1).max(120),
});

// Legacy rider location schema (kept for backward compatibility)
export const riderLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().optional(),
  parcelId: z.string().optional(),
});

export type GeocodeRequest = z.infer<typeof geocodeSchema>;
export type ReverseGeocodeRequest = z.infer<typeof reverseGeocodeSchema>;
export type RouteRequest = z.infer<typeof routeSchema>;
export type EtaRequest = z.infer<typeof etaSchema>;
export type OptimizeRouteRequest = z.infer<typeof optimizeRouteSchema>;
export type NearbyServicePointsRequest = z.infer<typeof nearbyServicePointsSchema>;
export type RiderLocationRequest = z.infer<typeof riderLocationSchema>;
export type SearchQuery = z.infer<typeof searchQuerySchema>;
export type RouteQuery = z.infer<typeof routeQuerySchema>;
