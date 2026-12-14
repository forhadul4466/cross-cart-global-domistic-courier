import { Rider, DeliveryZone, Hub } from '@dbmodels/models/index.js';
import { getRedis } from '@infra/cache/redis.js';
import { NotFoundError } from '@core/errors/index.js';
import { calculateDistance, escapeRegex } from '@core/utils/helpers.js';
import { auditService } from '@core/audit/audit.service.js';
import { AuditAction } from '@core/types/index.js';

interface GeoPoint {
  latitude: number;
  longitude: number;
}

export class RouteService {
  async optimizeDeliveryRoute(data: { riderLatitude: number; riderLongitude: number; stops: { parcelId: string; latitude: number; longitude: number }[] }) {
    const stops = [...data.stops];

    // Nearest neighbor algorithm for route optimization
    const optimized: typeof stops = [];
    let current: GeoPoint = { latitude: data.riderLatitude, longitude: data.riderLongitude };

    while (stops.length > 0) {
      let nearestIdx = 0;
      let nearestDist = Infinity;

      for (let i = 0; i < stops.length; i++) {
        const dist = calculateDistance(current.latitude, current.longitude, stops[i].latitude, stops[i].longitude);
        if (dist < nearestDist) {
          nearestDist = dist;
          nearestIdx = i;
        }
      }

      const nearest = stops.splice(nearestIdx, 1)[0];
      optimized.push(nearest);
      current = { latitude: nearest.latitude, longitude: nearest.longitude };
    }

    return {
      optimizedRoute: optimized.map((stop, idx) => ({
        ...stop,
        stopOrder: idx + 1,
        estimatedDistance: idx > 0 ? calculateDistance(
          optimized[idx - 1].latitude, optimized[idx - 1].longitude,
          stop.latitude, stop.longitude,
        ) : calculateDistance(data.riderLatitude, data.riderLongitude, stop.latitude, stop.longitude),
      })),
      totalStops: optimized.length,
      totalEstimatedDistance: optimized.reduce((sum, stop, idx) => {
        if (idx === 0) return sum + calculateDistance(data.riderLatitude, data.riderLongitude, stop.latitude, stop.longitude);
        return sum + calculateDistance(optimized[idx - 1].latitude, optimized[idx - 1].longitude, stop.latitude, stop.longitude);
      }, 0),
    };
  }

  async getEta(query: { fromLat: string; fromLng: string; toLat: string; toLng: string }) {
    const fromLat = parseFloat(query.fromLat);
    const fromLng = parseFloat(query.fromLng);
    const toLat = parseFloat(query.toLat);
    const toLng = parseFloat(query.toLng);

    const distance = calculateDistance(fromLat, fromLng, toLat, toLng);
    const avgSpeed = 25; // km/h in Bangladesh cities
    const estimatedMinutes = Math.round((distance / avgSpeed) * 60);

    return {
      distanceKm: Math.round(distance * 100) / 100,
      estimatedMinutes,
      estimatedArrival: new Date(Date.now() + estimatedMinutes * 60000).toISOString(),
    };
  }

  async getDistanceMatrix(data: { points: { latitude: number; longitude: number }[] }) {
    const matrix = data.points.map((from, i) =>
      data.points.map((to, j) => {
        if (i === j) return { from: i, to: j, distance: 0, durationMinutes: 0 };
        const dist = calculateDistance(from.latitude, from.longitude, to.latitude, to.longitude);
        const avgSpeed = 25;
        return {
          from: i,
          to: j,
          distance: Math.round(dist * 100) / 100,
          durationMinutes: Math.round((dist / avgSpeed) * 60),
        };
      }),
    );

    return { matrix, size: data.points.length };
  }

  /**
   * Assign a rider to a delivery zone. There is no dedicated zone-assignment
   * model, so the assignment is persisted on the rider: the rider starts
   * serving the districts covered by the zone (added to serviceDistricts).
   * The HTTP response shape is unchanged.
   */
  async assignRiderToZone(data: { riderId: string; zoneId: string }) {
    const rider = await Rider.findById(data.riderId).lean();
    if (!rider) throw new NotFoundError('Rider not found');

    const zone = await DeliveryZone.findById(data.zoneId).lean();
    if (!zone) throw new NotFoundError('Zone not found');

    const districts = ((zone as any).districts as string[] | undefined) ?? [];
    await Rider.findByIdAndUpdate(data.riderId, {
      $addToSet: { serviceDistricts: { $each: districts } },
    });

    await auditService.record({
      action: AuditAction.USER_UPDATED,
      actorId: 'system',
      actorRole: 'SYSTEM',
      resourceType: 'rider',
      resourceId: data.riderId,
      details: {
        zoneAssignment: {
          zoneId: data.zoneId,
          zoneName: (zone as any).name,
          districts,
        },
      },
    });

    return { riderId: data.riderId, zoneId: data.zoneId, assignedAt: new Date() };
  }

  async getHubForDistrict(district: string) {
    const cacheKey = `hub:district:${district}`;
    const cached = await getRedis().get(cacheKey);
    if (cached) return JSON.parse(cached);

    // District names in the address hierarchy and hub records can differ in
    // case (for example “dhaka” vs “Dhaka”). Match case-insensitively, then
    // fall back to the verified delivery-area snapshot when available.
    const districtPattern = new RegExp(`^${escapeRegex(district.trim())}$`, 'i');
    let hub = await Hub.findOne({ district: districtPattern, isActive: true })
      .sort({ type: 1 })
      .lean();
    if (!hub) {
      hub = await Hub.findOne({ 'deliveryArea.districtName': districtPattern, isActive: true })
        .sort({ type: 1 })
        .lean();
    }

    const result = hub
      ? { hubId: hub._id, hubName: hub.name, hubCode: hub.code, type: hub.type }
      : null;

    if (result) {
      await getRedis().setex(cacheKey, 3600, JSON.stringify(result));
    }

    return result;
  }
}
