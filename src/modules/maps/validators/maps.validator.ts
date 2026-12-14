import { z } from 'zod';

// Geocoding schemas
export const geocodeSchema = z.object({
  query: z.string().min(1).max(200),
  limit: z.number().min(1).max(20).optional().default(5),
});

export const reverseGeocodeSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const resolveAddressSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

// Routing schemas
export const routeSchema = z.object({
  waypoints: z.array(
    z.object({
      latitude: z.number(),
      longitude: z.number(),
    })
  ).min(2).max(25),
  overview: z.enum(['full', 'simplified', 'false']).optional().default('simplified'),
});

export const etaSchema = z.object({
  origin: z.object({
    latitude: z.number(),
    longitude: z.number(),
  }),
  destination: z.object({
    latitude: z.number(),
    longitude: z.number(),
  }),
});

// Route optimization schema
export const optimizeRouteSchema = z.object({
  riderLatitude: z.number(),
  riderLongitude: z.number(),
  stops: z.array(
    z.object({
      id: z.string(),
      latitude: z.number(),
      longitude: z.number(),
    })
  ).min(1).max(50),
});

// Service points schema
export const nearbyServicePointsSchema = z.object({
  lat: z.number(),
  lng: z.number(),
  radiusKm: z.number().min(0.1).max(50).optional().default(10),
});

// Rider location schema
export const riderLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().optional(),
  parcelId: z.string().optional(),
});

// Export types
export type GeocodeRequest = z.infer<typeof geocodeSchema>;
export type ReverseGeocodeRequest = z.infer<typeof reverseGeocodeSchema>;
export type RouteRequest = z.infer<typeof routeSchema>;
export type EtaRequest = z.infer<typeof etaSchema>;
export type OptimizeRouteRequest = z.infer<typeof optimizeRouteSchema>;
export type NearbyServicePointsRequest = z.infer<typeof nearbyServicePointsSchema>;
export type RiderLocationRequest = z.infer<typeof riderLocationSchema>;
