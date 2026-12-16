import { randomUUID } from 'node:crypto';
import { config } from '@config/index.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@core/errors/index.js';
import { AuthUser, UserRole } from '@core/types/index.js';
import { escapeRegex, parsePagination } from '@core/utils/helpers.js';
import { getRedis } from '@infra/cache/redis.js';
import { logger } from '@core/infrastructure/logger/logger.js';
import { getSocketServer, SOCKET_ROOMS } from '@core/infrastructure/socket/registry.js';
import { DeliveryAssignment, Parcel, Rider, User } from '@dbmodels/models/index.js';
import {
  RiderLocation,
  RiderLocationArchive,
  RiderTrackingSession,
  TrackingSessionStatus,
} from '@dbmodels/tracking.models.js';
import {
  canAdminTrackRider,
  isOwnRiderProfile,
  resolveTrackingScope,
} from './tracking-access.js';
import type {
  ActiveRidersQuery,
  LocationPayload,
  SessionsQuery,
  StartTrackingInput,
  StopTrackingInput,
  TrackingHistoryQuery,
} from '../validators/tracking.validator.js';

const ACTIVE_SESSION_STATUSES = [
  TrackingSessionStatus.ACTIVE,
  TrackingSessionStatus.ON_BREAK,
];

const ONLINE_RIDER_STATUSES = new Set(['ONLINE', 'BUSY', 'ON_DELIVERY', 'ON_BREAK']);

function num(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseTimestamp(value: unknown, fallback: Date): Date {
  if (!value) return fallback;
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return fallback;
  if (date.getTime() > Date.now() + 60_000) return fallback;
  return date;
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function mapSession(doc: any) {
  if (!doc) return null;
  const last = doc.lastLocation;
  return {
    id: String(doc._id),
    _id: String(doc._id),
    riderId: String(doc.riderId),
    shiftId: String(doc.shiftId),
    status: doc.status,
    startedAt: doc.startedAt ?? null,
    endedAt: doc.endedAt ?? null,
    lastLocation: last
      ? {
          latitude: Number(last.latitude),
          longitude: Number(last.longitude),
          accuracy: last.accuracy ?? null,
          altitude: last.altitude ?? null,
          speed: last.speed ?? null,
          heading: last.heading ?? null,
          timestamp: last.timestamp ?? null,
          shipmentId: last.shipmentId ?? null,
        }
      : null,
    lastLocationAt: doc.lastLocationAt ?? null,
    breakStartedAt: doc.breakStartedAt ?? null,
    totalBreakMs: Number(doc.totalBreakMs ?? 0),
    currentShipmentId: doc.currentShipmentId ?? null,
    endedReason: doc.endedReason ?? null,
    metadata: doc.metadata ?? null,
    createdAt: doc.createdAt ?? null,
    updatedAt: doc.updatedAt ?? null,
  };
}

function mapLocation(doc: any) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    _id: String(doc._id),
    riderId: String(doc.riderId),
    shiftId: String(doc.shiftId),
    shipmentId: doc.shipmentId ?? null,
    latitude: Number(doc.latitude),
    longitude: Number(doc.longitude),
    accuracy: doc.accuracy ?? null,
    altitude: doc.altitude ?? null,
    speed: doc.speed ?? 0,
    heading: doc.heading ?? 0,
    timestamp: doc.timestamp ?? doc.createdAt ?? null,
    source: doc.source ?? 'HTTP',
    clientSampleId: doc.clientSampleId ?? null,
    createdAt: doc.createdAt ?? null,
    location: doc.location ?? {
      type: 'Point',
      coordinates: [Number(doc.longitude), Number(doc.latitude)],
    },
  };
}

function mapRider(rider: any, user?: any) {
  if (!rider) return null;
  return {
    id: String(rider._id),
    riderId: String(rider._id),
    userId: rider.userId ? String(rider.userId) : null,
    name: (user as any)?.fullName ?? rider.name ?? null,
    phone: rider.phone ?? (user as any)?.phone ?? null,
    avatarUrl: (user as any)?.avatarUrl ?? null,
    hubId: rider.hubId ? String(rider.hubId) : null,
    status: rider.status ?? 'OFFLINE',
    currentLatitude: rider.currentLatitude ?? null,
    currentLongitude: rider.currentLongitude ?? null,
    lastLocationUpdate: rider.lastLocationUpdate ?? null,
  };
}

function pageMeta(total: number, page: number, limit: number) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    total,
    page,
    limit,
    totalPages,
    hasNext: page * limit < total,
    hasPrev: page > 1,
  };
}

function staleInfo(timestamp: Date | string | null | undefined) {
  if (!timestamp) return { stale: true, ageSeconds: null };
  const ms = Date.now() - new Date(timestamp).getTime();
  const ageSeconds = Math.max(0, Math.round(ms / 1000));
  return { stale: ms > config.tracking.staleAfterSeconds * 1000, ageSeconds };
}

export class RiderTrackingService {
  async resolveRider(userId: string): Promise<any> {
    const rider = await Rider.findOne({ userId, deletedAt: null }).lean();
    if (!rider) throw new NotFoundError('Rider profile not found for this account');
    return rider;
  }

  async resolveRiderForActor(userId: string): Promise<any> {
    return this.resolveRider(userId);
  }

  private async activeSession(riderId: string): Promise<any> {
    return RiderTrackingSession.findOne({
      riderId,
      status: { $in: ACTIVE_SESSION_STATUSES },
    })
      .sort({ startedAt: -1 })
      .lean();
  }

  private emitStatus(
    event: 'rider:tracking:started' | 'rider:tracking:stopped' | 'tracking:status:changed',
    rider: any,
    session: any,
    extra?: Record<string, unknown>,
  ): void {
    const io = getSocketServer();
    if (!io) return;
    const payload = {
      event,
      riderId: String(rider._id),
      userId: rider.userId ? String(rider.userId) : null,
      shiftId: session?.shiftId ?? null,
      sessionId: session?._id ? String(session._id) : null,
      status: session?.status ?? null,
      riderStatus: rider.status ?? null,
      startedAt: session?.startedAt ?? null,
      endedAt: session?.endedAt ?? null,
      shipmentId: session?.currentShipmentId ?? null,
      timestamp: new Date().toISOString(),
      ...(extra ?? {}),
    };
    const rooms = new Set<string>([
      SOCKET_ROOMS.riderTracking(String(rider._id)),
      SOCKET_ROOMS.adminTrackingAll,
    ]);
    if (rider.hubId) rooms.add(SOCKET_ROOMS.adminTrackingHub(String(rider.hubId)));
    if (session?.currentShipmentId) rooms.add(SOCKET_ROOMS.shipment(String(session.currentShipmentId)));
    for (const room of rooms) io.to(room).emit(event, payload);
    if (event !== 'tracking:status:changed') {
      for (const room of rooms) io.to(room).emit('tracking:status:changed', payload);
    }
  }

  private emitLocation(
    rider: any,
    session: any,
    location: any,
    parcelInfo?: { id: string; trackingNumber?: string; hubId?: string | null } | null,
  ): void {
    const io = getSocketServer();
    if (!io) return;
    const shipmentId = parcelInfo?.id ?? location.shipmentId ?? session?.currentShipmentId ?? null;
    const trackingNumber = parcelInfo?.trackingNumber ?? null;
    const payload = {
      riderId: String(rider._id),
      userId: rider.userId ? String(rider.userId) : null,
      shiftId: session?.shiftId ?? location.shiftId ?? null,
      sessionId: session?._id ? String(session._id) : null,
      sessionStatus: session?.status ?? null,
      shipmentId,
      parcelId: shipmentId,
      trackingNumber,
      latitude: Number(location.latitude),
      longitude: Number(location.longitude),
      accuracy: location.accuracy ?? null,
      altitude: location.altitude ?? null,
      speed: location.speed ?? 0,
      heading: location.heading ?? 0,
      timestamp: location.timestamp ?? location.createdAt ?? new Date().toISOString(),
      updatedAt: location.createdAt ?? location.timestamp ?? new Date().toISOString(),
      rider: {
        id: String(rider._id),
        name: (rider as any).name ?? null,
        phone: rider.phone ?? null,
        hubId: rider.hubId ?? null,
        status: rider.status ?? null,
      },
    };

    const rooms = new Set<string>([
      SOCKET_ROOMS.riderTracking(String(rider._id)),
      SOCKET_ROOMS.adminTrackingAll,
    ]);
    if (rider.hubId) rooms.add(SOCKET_ROOMS.adminTrackingHub(String(rider.hubId)));
    if (parcelInfo?.hubId) rooms.add(SOCKET_ROOMS.adminTrackingHub(String(parcelInfo.hubId)));
    if (shipmentId) rooms.add(SOCKET_ROOMS.shipment(String(shipmentId)));
    if (trackingNumber) rooms.add(SOCKET_ROOMS.parcel(String(trackingNumber)));

    for (const room of rooms) {
      io.to(room).emit('rider:location:updated', payload);
      if (
        shipmentId &&
        (room === SOCKET_ROOMS.shipment(String(shipmentId)) ||
          room === SOCKET_ROOMS.parcel(String(trackingNumber)))
      ) {
        io.to(room).emit('shipment:rider:location', payload);
      }
    }
    // Legacy parcel-room listeners keep working without any global broadcast.
    if (trackingNumber) {
      io.to(SOCKET_ROOMS.parcel(String(trackingNumber))).emit('rider.location.updated', payload);
      io.to(SOCKET_ROOMS.parcel(String(trackingNumber))).emit('rider:location', {
        riderId: String(rider._id),
        latitude: Number(location.latitude),
        longitude: Number(location.longitude),
        parcelId: shipmentId,
        timestamp: payload.timestamp,
      });
    }
  }

  async startSession(
    userId: string,
    input: StartTrackingInput = {},
  ): Promise<{ session: any; created: boolean; rider: any }> {
    const rider = await this.resolveRider(userId);
    let session = await this.activeSession(String(rider._id));
    let created = false;

    if (!session) {
      const shiftId = input.shiftId || randomUUID();
      const existingShift = await RiderTrackingSession.findOne({ shiftId }).lean();
      if (existingShift) {
        if (String((existingShift as any).riderId) !== String(rider._id)) {
          throw new ConflictError('shiftId is already used by another rider');
        }
        session = existingShift;
      } else {
        session = await RiderTrackingSession.create({
          riderId: String(rider._id),
          shiftId,
          startedAt: new Date(),
          status: TrackingSessionStatus.ACTIVE,
          metadata: {
            ...(input.metadata ?? {}),
            ...(input.deviceInfo ? { deviceInfo: input.deviceInfo } : {}),
          },
        }).then((doc: any) => (typeof doc.toObject === 'function' ? doc.toObject() : doc));
        created = true;
      }
    }

    if (
      session.status === TrackingSessionStatus.ACTIVE &&
      ['OFFLINE', 'ON_BREAK'].includes(String(rider.status))
    ) {
      await Rider.updateOne({ _id: rider._id }, { $set: { status: 'ONLINE' } });
    }
    const updatedRider = await Rider.findById(rider._id).lean();

    if (created) this.emitStatus('rider:tracking:started', updatedRider, session);

    if (input.initialLocation) {
      await this.recordLocation(userId, input.initialLocation, 'HTTP');
      const refreshed = await RiderTrackingSession.findById(session._id).lean();
      if (refreshed) session = refreshed;
    }

    return {
      session: mapSession(session),
      created,
      rider: mapRider(updatedRider ?? rider),
    };
  }

  async stopSession(
    userId: string,
    input: StopTrackingInput = {},
  ): Promise<{ stopped: boolean; alreadyStopped: boolean; session: any; rider: any }> {
    const rider = await this.resolveRider(userId);
    const session = await this.activeSession(String(rider._id));

    if (!session) {
      const latest = await RiderTrackingSession.findOne({ riderId: String(rider._id) })
        .sort({ startedAt: -1 })
        .lean();
      return {
        stopped: false,
        alreadyStopped: true,
        session: mapSession(latest),
        rider: mapRider(rider),
      };
    }

    if (input.latitude !== undefined && input.longitude !== undefined) {
      try {
        await this.recordLocation(
          userId,
          {
            latitude: input.latitude,
            longitude: input.longitude,
            accuracy: input.accuracy,
            speed: input.speed,
            heading: input.heading,
            timestamp: input.timestamp,
            shipmentId: input.shipmentId,
          },
          'HTTP',
          { requireActiveSession: true, skipWhenOnBreak: true },
        );
      } catch {
        // A final sample must never block ending the shift.
      }
    }

    const now = new Date();
    const breakIncrement =
      session.status === TrackingSessionStatus.ON_BREAK && session.breakStartedAt
        ? Math.max(0, now.getTime() - new Date(session.breakStartedAt).getTime())
        : 0;
    const updated = await RiderTrackingSession.findByIdAndUpdate(
      session._id,
      {
        $set: {
          status: TrackingSessionStatus.COMPLETED,
          endedAt: now,
          endedReason: input.reason ?? 'SHIFT_ENDED',
          breakStartedAt: null,
        },
        $inc: { totalBreakMs: breakIncrement },
      },
      { returnDocument: 'after' },
    ).lean();
    const updatedRider = await Rider.findByIdAndUpdate(
      rider._id,
      { $set: { status: 'OFFLINE' } },
      { returnDocument: 'after' },
    ).lean();

    this.emitStatus('rider:tracking:stopped', updatedRider ?? rider, updated ?? session);
    return {
      stopped: true,
      alreadyStopped: false,
      session: mapSession(updated ?? session),
      rider: mapRider(updatedRider ?? rider),
    };
  }

  async breakSession(userId: string, reason?: string): Promise<{ session: any; rider: any }> {
    const rider = await this.resolveRider(userId);
    const session = await this.activeSession(String(rider._id));
    if (!session) throw new BadRequestError('No active tracking shift. Start a shift first.');
    if (session.status === TrackingSessionStatus.ON_BREAK) {
      return { session: mapSession(session), rider: mapRider(rider) };
    }
    const now = new Date();
    const updated = await RiderTrackingSession.findByIdAndUpdate(
      session._id,
      {
        $set: {
          status: TrackingSessionStatus.ON_BREAK,
          breakStartedAt: now,
          ...(reason ? { 'metadata.breakReason': reason } : {}),
        },
      },
      { returnDocument: 'after' },
    ).lean();
    const updatedRider = await Rider.findByIdAndUpdate(
      rider._id,
      { $set: { status: 'ON_BREAK' } },
      { returnDocument: 'after' },
    ).lean();
    this.emitStatus('tracking:status:changed', updatedRider ?? rider, updated ?? session, {
      reason: reason ?? null,
    });
    return { session: mapSession(updated ?? session), rider: mapRider(updatedRider ?? rider) };
  }

  async resumeSession(userId: string): Promise<{ session: any; rider: any }> {
    const rider = await this.resolveRider(userId);
    const session = await this.activeSession(String(rider._id));
    if (!session) throw new BadRequestError('No active tracking shift. Start a shift first.');
    if (session.status === TrackingSessionStatus.ACTIVE) {
      return { session: mapSession(session), rider: mapRider(rider) };
    }
    const now = new Date();
    const breakIncrement = session.breakStartedAt
      ? Math.max(0, now.getTime() - new Date(session.breakStartedAt).getTime())
      : 0;
    const updated = await RiderTrackingSession.findByIdAndUpdate(
      session._id,
      {
        $set: { status: TrackingSessionStatus.ACTIVE, breakStartedAt: null },
        $inc: { totalBreakMs: breakIncrement },
      },
      { returnDocument: 'after' },
    ).lean();
    const updatedRider = await Rider.findByIdAndUpdate(
      rider._id,
      { $set: { status: 'ONLINE' } },
      { returnDocument: 'after' },
    ).lean();
    this.emitStatus('tracking:status:changed', updatedRider ?? rider, updated ?? session);
    return { session: mapSession(updated ?? session), rider: mapRider(updatedRider ?? rider) };
  }

  private async resolveShipmentForRider(
    rider: any,
    explicitShipmentId?: string,
    session?: any,
  ): Promise<{ id: string; trackingNumber?: string; merchantId?: string; hubId?: string | null } | null> {
    let parcel: any = null;
    if (explicitShipmentId) {
      const key = String(explicitShipmentId).trim();
      parcel = await Parcel.findOne({
        $or: [{ _id: key }, { trackingNumber: key.toUpperCase() }, { trackingNumber: key }],
      })
        .select('_id trackingNumber merchantId currentHubId status deliveryAssignedTo pickupAssignedTo')
        .lean();
      if (!parcel) throw new NotFoundError('Shipment not found');
      const assignedDirectly =
        String(parcel.deliveryAssignedTo || parcel.pickupAssignedTo || '') === String(rider._id);
      const assignment = await DeliveryAssignment.exists({
        parcelId: parcel._id,
        riderId: rider._id,
        status: { $in: ['ASSIGNED', 'IN_TRANSIT'] },
      });
      if (!assignedDirectly && !assignment) {
        throw new ForbiddenError('This shipment is not assigned to you');
      }
      return {
        id: String(parcel._id),
        trackingNumber: parcel.trackingNumber ? String(parcel.trackingNumber) : undefined,
        merchantId: parcel.merchantId ? String(parcel.merchantId) : undefined,
        hubId: parcel.currentHubId ? String(parcel.currentHubId) : rider.hubId ?? null,
      };
    }

    if (session?.currentShipmentId) {
      const existing = await Parcel.findById(session.currentShipmentId)
        .select('_id trackingNumber merchantId currentHubId status deliveryAssignedTo pickupAssignedTo')
        .lean();
      if (existing) {
        const parcelStatus = String((existing as any).status || '').toUpperCase();
        const terminalStatus = [
          'DELIVERED',
          'CANCELLED',
          'RETURNED',
          'FAILED_DELIVERY',
          'RETURN_REQUESTED',
          'RETURN_IN_TRANSIT',
        ].includes(parcelStatus);
        const stillAssigned =
          String((existing as any).deliveryAssignedTo || (existing as any).pickupAssignedTo || '') ===
          String(rider._id);
        const activeAssignment = await DeliveryAssignment.exists({
          parcelId: (existing as any)._id,
          riderId: rider._id,
          status: { $in: ['ASSIGNED', 'IN_TRANSIT'] },
        });
        // Keep following the session's shipment while it is still active and
        // assigned to this rider; otherwise fall through so the next active
        // assignment is picked up automatically.
        if (!terminalStatus && (stillAssigned || Boolean(activeAssignment))) {
          return {
            id: String((existing as any)._id),
            trackingNumber: (existing as any).trackingNumber,
            merchantId: (existing as any).merchantId,
            hubId: (existing as any).currentHubId ?? rider.hubId ?? null,
          };
        }
      }
    }

    const assignment: any = await DeliveryAssignment.findOne({
      riderId: rider._id,
      status: { $in: ['ASSIGNED', 'IN_TRANSIT'] },
    })
      .sort({ createdAt: -1 })
      .select('parcelId')
      .lean();
    if (!assignment?.parcelId) return null;
    parcel = await Parcel.findById(assignment.parcelId)
      .select('_id trackingNumber merchantId currentHubId status')
      .lean();
    if (!parcel) return null;
    return {
      id: String(parcel._id),
      trackingNumber: parcel.trackingNumber ? String(parcel.trackingNumber) : undefined,
      merchantId: parcel.merchantId ? String(parcel.merchantId) : undefined,
      hubId: parcel.currentHubId ? String(parcel.currentHubId) : rider.hubId ?? null,
    };
  }

  async recordLocation(
    userId: string,
    payload: LocationPayload,
    source: 'HTTP' | 'SOCKET' | 'BACKGROUND' | 'SYSTEM' = 'HTTP',
    options: { requireActiveSession?: boolean; skipWhenOnBreak?: boolean } = {},
  ) {
    const rider = await this.resolveRider(userId);
    return this.recordLocationForRider(rider, payload, source, options);
  }

  async recordLocationForRider(
    rider: any,
    payload: LocationPayload,
    source: 'HTTP' | 'SOCKET' | 'BACKGROUND' | 'SYSTEM' = 'HTTP',
    options: { requireActiveSession?: boolean; skipWhenOnBreak?: boolean } = {},
  ) {
    const latitude = Number(payload.latitude);
    const longitude = Number(payload.longitude);
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
      throw new BadRequestError('Invalid latitude');
    }
    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      throw new BadRequestError('Invalid longitude');
    }

    const now = new Date();
    const timestamp = parseTimestamp(payload.timestamp, now);
    const requireActive = options.requireActiveSession !== false;

    let session: any = null;
    if (payload.shiftId) {
      session = await RiderTrackingSession.findOne({
        riderId: String(rider._id),
        shiftId: payload.shiftId,
      }).lean();
      if (!session) {
        if (requireActive) throw new NotFoundError('Tracking shift not found');
      } else if (String(session.riderId) !== String(rider._id)) {
        throw new ForbiddenError('Tracking shift belongs to another rider');
      }
    } else {
      session = await this.activeSession(String(rider._id));
    }

    let trackingSession: any = null;
    if (requireActive) {
      if (!session || session.status === TrackingSessionStatus.COMPLETED) {
        throw new BadRequestError('No active tracking shift. Start a shift first.');
      }
      if (session.status === TrackingSessionStatus.ON_BREAK) {
        if (options.skipWhenOnBreak) {
          return {
            accepted: false,
            paused: true,
            duplicate: false,
            session: mapSession(session),
            rider: mapRider(rider),
            location: null,
          };
        }
        throw new ConflictError('Tracking is paused while the rider is on break');
      }
      trackingSession = session;
    } else if (session && session.status === TrackingSessionStatus.ACTIVE) {
      trackingSession = session;
    }

    const parcelInfo = await this.resolveShipmentForRider(
      rider,
      payload.shipmentId,
      trackingSession ?? session,
    );

    const sampleId = payload.sampleId ? String(payload.sampleId).trim().slice(0, 160) : null;
    if (sampleId) {
      const existing = await RiderLocation.findOne({ clientSampleId: sampleId }).lean();
      if (existing) {
        return {
          accepted: true,
          duplicate: true,
          paused: false,
          session: mapSession(trackingSession),
          location: mapLocation(existing),
          rider: mapRider(rider),
          shipmentId: (existing as any).shipmentId ?? parcelInfo?.id ?? null,
        };
      }
    }

    if (trackingSession?.lastLocation) {
      const last = trackingSession.lastLocation;
      const lastAt = new Date(trackingSession.lastLocationAt ?? last.timestamp ?? 0).getTime();
      const distance = haversineMeters(Number(last.latitude), Number(last.longitude), latitude, longitude);
      const elapsed = Math.abs(timestamp.getTime() - lastAt);
      const minDelta = Math.max(1000, Math.floor(config.tracking.updateIntervalMs * 0.5));
      if (distance < 1 && elapsed < minDelta) {
        await Promise.all([
          RiderTrackingSession.updateOne(
            { _id: trackingSession._id },
            { $set: { lastLocationAt: timestamp } },
          ),
          Rider.findByIdAndUpdate(rider._id, {
            $set: {
              currentLatitude: latitude,
              currentLongitude: longitude,
              lastLocationUpdate: timestamp,
            },
          }),
        ]);
        return {
          accepted: true,
          duplicate: true,
          throttled: true,
          paused: false,
          session: mapSession(trackingSession),
          location: null,
          rider: mapRider(rider),
          shipmentId: trackingSession.currentShipmentId ?? parcelInfo?.id ?? null,
        };
      }
    }

    const retentionMs = config.tracking.retentionDays * 24 * 60 * 60 * 1000;
    // When archival is enabled, give the periodic archive job a 24h grace
    // window before the TTL fallback removes the row.
    const archiveGraceMs = config.tracking.archiveEnabled ? 24 * 60 * 60 * 1000 : 0;
    const expiresAt = new Date(timestamp.getTime() + retentionMs + archiveGraceMs);
    let created: any;
    try {
      created = await RiderLocation.create({
        riderId: String(rider._id),
        shiftId: trackingSession ? String(trackingSession.shiftId) : String(payload.shiftId ?? 'unassigned'),
        shipmentId: parcelInfo?.id ?? null,
        latitude,
        longitude,
        accuracy: payload.accuracy,
        altitude: payload.altitude,
        speed: payload.speed ?? 0,
        heading: payload.heading ?? 0,
        timestamp,
        location: { type: 'Point', coordinates: [longitude, latitude] },
        source,
        clientSampleId: sampleId,
        createdAt: now,
        expiresAt,
      });
    } catch (error: any) {
      if (error?.code === 11000 && sampleId) {
        const existing = await RiderLocation.findOne({ clientSampleId: sampleId }).lean();
        return {
          accepted: true,
          duplicate: true,
          paused: false,
          session: mapSession(trackingSession),
          location: mapLocation(existing),
          rider: mapRider(rider),
          shipmentId: parcelInfo?.id ?? null,
        };
      }
      throw error;
    }

    const location = created.toObject ? created.toObject() : created;
    const snapshot = {
      latitude,
      longitude,
      accuracy: payload.accuracy,
      altitude: payload.altitude,
      speed: payload.speed ?? 0,
      heading: payload.heading ?? 0,
      timestamp,
      shipmentId: parcelInfo?.id ?? null,
    };

    const updates: Promise<any>[] = [
      Rider.findByIdAndUpdate(
        rider._id,
        {
          $set: {
            currentLatitude: latitude,
            currentLongitude: longitude,
            lastLocationUpdate: timestamp,
          },
        },
        { returnDocument: 'after' },
      ),
    ];

    if (trackingSession) {
      updates.push(
        RiderTrackingSession.findByIdAndUpdate(
          trackingSession._id,
          {
            $set: {
              lastLocation: snapshot,
              lastLocationAt: timestamp,
              ...(parcelInfo?.id ? { currentShipmentId: parcelInfo.id } : {}),
            },
          },
          { returnDocument: 'after' },
        ),
      );
    }

    const results = await Promise.all(updates);
    const updatedRider = results[0] ?? rider;
    const updatedSession = trackingSession
      ? results[1] ?? trackingSession
      : session && session.status !== TrackingSessionStatus.COMPLETED
        ? session
        : null;

    const cachePayload = {
      riderId: String(rider._id),
      latitude,
      longitude,
      accuracy: payload.accuracy ?? null,
      speed: payload.speed ?? 0,
      heading: payload.heading ?? 0,
      timestamp: timestamp.toISOString(),
      shiftId: updatedSession?.shiftId ?? null,
      sessionStatus: updatedSession?.status ?? null,
      shipmentId: parcelInfo?.id ?? null,
    };
    await getRedis()
      .setex(
        `rider:location:${String(rider._id)}`,
        Math.max(60, config.tracking.staleAfterSeconds * 2),
        JSON.stringify(cachePayload),
      )
      .catch(() => undefined);

    this.emitLocation(
      updatedRider ?? rider,
      updatedSession,
      { ...location, shipmentId: parcelInfo?.id ?? null },
      parcelInfo
        ? { id: parcelInfo.id, trackingNumber: parcelInfo.trackingNumber, hubId: parcelInfo.hubId }
        : null,
    );

    return {
      accepted: true,
      duplicate: false,
      paused: false,
      session: mapSession(updatedSession),
      location: mapLocation(location),
      rider: mapRider(updatedRider ?? rider),
      shipmentId: parcelInfo?.id ?? null,
      trackingNumber: parcelInfo?.trackingNumber ?? null,
    };
  }

  async getLatest(actor: AuthUser, query: { riderId?: string; shiftId?: string }) {
    let rider: any;
    if (actor.role === UserRole.RIDER) {
      rider = await this.resolveRider(actor.id);
      if (query.riderId && String(query.riderId) !== String(rider._id)) {
        throw new ForbiddenError('Riders may only view their own tracking data');
      }
    } else {
      const scope = resolveTrackingScope(actor);
      if (!scope.allowed) throw new ForbiddenError('Insufficient permissions to view rider tracking');
      if (!query.riderId) throw new BadRequestError('riderId is required');
      rider = await Rider.findById(query.riderId).lean();
      if (!rider) throw new NotFoundError('Rider not found');
      if (!canAdminTrackRider(actor, rider)) {
        throw new ForbiddenError('This rider is outside your tracking scope');
      }
    }

    const sessionFilter: Record<string, any> = { riderId: String(rider._id) };
    if (query.shiftId) sessionFilter.shiftId = query.shiftId;
    const session = query.shiftId
      ? await RiderTrackingSession.findOne(sessionFilter).lean()
      : (await this.activeSession(String(rider._id))) ||
        (await RiderTrackingSession.findOne(sessionFilter).sort({ startedAt: -1 }).lean());

    const locationFilter: Record<string, any> = { riderId: String(rider._id) };
    if (session?.shiftId) locationFilter.shiftId = session.shiftId;
    const location = await RiderLocation.findOne(locationFilter).sort({ timestamp: -1 }).lean();

    const lastAt = location?.timestamp ?? session?.lastLocationAt ?? rider.lastLocationUpdate ?? null;
    const { stale, ageSeconds } = staleInfo(lastAt);

    return {
      rider: mapRider(rider),
      session: mapSession(session),
      location: mapLocation(location),
      stale,
      ageSeconds,
      staleAfterSeconds: config.tracking.staleAfterSeconds,
      updateIntervalMs: config.tracking.updateIntervalMs,
      distanceThresholdM: config.tracking.distanceThresholdM,
    };
  }

  private async applyScopeToQuery(
    actor: AuthUser,
    query: TrackingHistoryQuery,
  ): Promise<Record<string, any>> {
    const filter: Record<string, any> = {};
    if (query.shiftId) filter.shiftId = query.shiftId;
    if (query.shipmentId) filter.shipmentId = query.shipmentId;
    if (query.from || query.to) {
      const range: Record<string, any> = {};
      if (query.from) {
        const from = new Date(query.from as any);
        if (!Number.isNaN(from.getTime())) range.$gte = from;
      }
      if (query.to) {
        const to = new Date(query.to as any);
        if (!Number.isNaN(to.getTime())) range.$lte = to;
      }
      if (Object.keys(range).length) filter.timestamp = range;
    }

    if (actor.role === UserRole.RIDER) {
      const own = await this.resolveRider(actor.id);
      if (query.riderId && String(query.riderId) !== String(own._id)) {
        throw new ForbiddenError('Riders may only view their own tracking data');
      }
      filter.riderId = String(own._id);
      return filter;
    }

    const scope = resolveTrackingScope(actor);
    if (!scope.allowed) throw new ForbiddenError('Insufficient permissions to view rider tracking');

    if (scope.all) {
      if (query.riderId) filter.riderId = query.riderId;
      return filter;
    }

    if (query.riderId) {
      const rider = await Rider.findById(query.riderId).select('_id hubId').lean();
      if (!rider) throw new NotFoundError('Rider not found');
      if (String((rider as any).hubId || '') !== String(scope.hubId)) {
        throw new ForbiddenError('This rider is outside your tracking scope');
      }
      filter.riderId = query.riderId;
    } else {
      const riders = await Rider.find({ hubId: scope.hubId }).select('_id').lean();
      filter.riderId = { $in: riders.map((r: any) => String(r._id)) };
    }
    return filter;
  }

  async getHistory(actor: AuthUser, query: TrackingHistoryQuery) {
    const filter = await this.applyScopeToQuery(actor, query);
    const { page, limit, skip } = parsePagination({ page: query.page, limit: query.limit });
    const [docs, total] = await Promise.all([
      RiderLocation.find(filter).sort({ timestamp: -1, _id: -1 }).skip(skip).limit(limit).lean(),
      RiderLocation.countDocuments(filter),
    ]);
    return { data: docs.map(mapLocation), meta: pageMeta(total, page, limit) };
  }

  async listSessions(actor: AuthUser, query: SessionsQuery) {
    const filter = await this.applyScopeToQuery(actor, query as any);
    if (query.status) {
      const normalized = String(query.status).toUpperCase();
      if (!Object.values(TrackingSessionStatus).includes(normalized as any)) {
        throw new BadRequestError('Invalid session status');
      }
      filter.status = normalized;
    }
    if (query.from || query.to) {
      const range: Record<string, any> = {};
      if (query.from) {
        const from = new Date(query.from as any);
        if (!Number.isNaN(from.getTime())) range.$gte = from;
      }
      if (query.to) {
        const to = new Date(query.to as any);
        if (!Number.isNaN(to.getTime())) range.$lte = to;
      }
      if (Object.keys(range).length) filter.startedAt = range;
    }
    const { page, limit, skip } = parsePagination({ page: query.page, limit: query.limit });
    const [docs, total] = await Promise.all([
      RiderTrackingSession.find(filter).sort({ startedAt: -1 }).skip(skip).limit(limit).lean(),
      RiderTrackingSession.countDocuments(filter),
    ]);
    return { data: docs.map(mapSession), meta: pageMeta(total, page, limit) };
  }

  async getSessionRoute(actor: AuthUser, sessionId: string) {
    const session = await RiderTrackingSession.findById(sessionId).lean();
    if (!session) throw new NotFoundError('Tracking session not found');
    const rider = await Rider.findById((session as any).riderId).lean();
    if (!rider) throw new NotFoundError('Rider not found');
    if (actor.role === UserRole.RIDER) {
      if (!isOwnRiderProfile(actor, rider as any)) {
        throw new ForbiddenError('Access denied to this tracking session');
      }
    } else if (!canAdminTrackRider(actor, rider as any)) {
      throw new ForbiddenError('This tracking session is outside your scope');
    }
    const locations = await RiderLocation.find({ shiftId: (session as any).shiftId })
      .sort({ timestamp: 1 })
      .limit(5000)
      .lean();
    return {
      session: mapSession(session),
      rider: mapRider(rider),
      locations: locations.map(mapLocation),
      route: {
        type: 'Feature',
        properties: {
          shiftId: (session as any).shiftId,
          riderId: String((session as any).riderId),
          pointCount: locations.length,
        },
        geometry: {
          type: 'LineString',
          coordinates: locations.map((l: any) => [Number(l.longitude), Number(l.latitude)]),
        },
      },
      stale: staleInfo((session as any).lastLocationAt).stale,
    };
  }

  async getActiveRiders(actor: AuthUser, query: ActiveRidersQuery) {
    const scope = resolveTrackingScope(actor);
    if (!scope.allowed) throw new ForbiddenError('Insufficient permissions to view active riders');

    let hubFilter: string | undefined;
    if (scope.all) {
      hubFilter = query.hubId ? String(query.hubId) : undefined;
    } else {
      if (query.hubId && String(query.hubId) !== String(scope.hubId)) {
        throw new ForbiddenError('Hubs can only view riders from their own hub');
      }
      hubFilter = scope.hubId;
    }

    let shipmentParcelId: string | null = null;
    if (query.shipmentId) {
      const key = String(query.shipmentId).trim();
      const parcel: any = await Parcel.findOne({
        $or: [{ _id: key }, { trackingNumber: key.toUpperCase() }, { trackingNumber: key }],
      })
        .select('_id trackingNumber status merchantId currentHubId')
        .lean();
      if (!parcel) throw new NotFoundError('Shipment not found');
      shipmentParcelId = String(parcel._id);
    }

    const riderFilter: Record<string, any> = { deletedAt: null };
    if (hubFilter) riderFilter.hubId = hubFilter;
    if (query.riderId) riderFilter._id = query.riderId;
    if (query.search) {
      const term = escapeRegex(String(query.search).trim());
      const matchedUsers = await User.find({
        $or: [{ fullName: { $regex: term, $options: 'i' } }, { phone: { $regex: term, $options: 'i' } }],
      })
        .select('_id')
        .lean();
      riderFilter.$or = [
        { phone: { $regex: term, $options: 'i' } },
        { userId: { $in: matchedUsers.map((u: any) => String(u._id)) } },
      ];
    }
    const riders = (await Rider.find(riderFilter).lean()) as any[];
    const riderIds = riders.map((r) => String(r._id));

    const sessionFilter: Record<string, any> = {
      riderId: { $in: riderIds },
      status: { $in: ACTIVE_SESSION_STATUSES },
    };
    if (query.status) {
      const normalized = String(query.status).toUpperCase();
      if (Object.values(TrackingSessionStatus).includes(normalized as any)) {
        sessionFilter.status = normalized;
      }
    }
    let sessions = (await RiderTrackingSession.find(sessionFilter)
      .sort({ lastLocationAt: -1 })
      .lean()) as any[];
    if (shipmentParcelId) {
      sessions = sessions.filter((s) => String(s.currentShipmentId || '') === shipmentParcelId);
    }

    const includeWithoutSession =
      query.includeWithoutSession === undefined
        ? true
        : !(
            query.includeWithoutSession === false ||
            String(query.includeWithoutSession).toLowerCase() === 'false'
          );

    const activeAssignments = await DeliveryAssignment.find({
      riderId: { $in: riderIds },
      status: { $in: ['ASSIGNED', 'IN_TRANSIT'] },
    })
      .sort({ createdAt: -1 })
      .lean();
    const assignmentByRider = new Map<string, any>();
    for (const assignment of activeAssignments as any[]) {
      if (!assignmentByRider.has(String(assignment.riderId))) {
        assignmentByRider.set(String(assignment.riderId), assignment);
      }
    }
    const parcelIds = [
      ...new Set(
        [
          ...sessions.map((s) => s.currentShipmentId).filter(Boolean),
          ...Array.from(assignmentByRider.values())
            .map((a: any) => a.parcelId)
            .filter(Boolean),
          ...(shipmentParcelId ? [shipmentParcelId] : []),
        ].map(String),
      ),
    ];
    const parcels = parcelIds.length
      ? ((await Parcel.find({ _id: { $in: parcelIds } })
          .select('_id trackingNumber status merchantId currentHubId deliveryAssignedTo')
          .lean()) as any[])
      : [];
    const parcelById = new Map(parcels.map((p: any) => [String(p._id), p]));
    const activeSessionByRider = new Map<string, any>();
    for (const session of sessions) {
      if (!activeSessionByRider.has(String(session.riderId))) {
        activeSessionByRider.set(String(session.riderId), session);
      }
    }

    const userIds = riders
      .map((r) => r.userId)
      .filter(Boolean)
      .map(String);
    const users = userIds.length
      ? ((await User.find({ _id: { $in: userIds } })
          .select('fullName phone avatarUrl')
          .lean()) as any[])
      : [];
    const userById = new Map(users.map((u: any) => [String(u._id), u]));

    const normalizedStatusFilter = query.status ? String(query.status).toUpperCase() : null;
    const requestedRiderStatuses = new Set([
      'ONLINE',
      'OFFLINE',
      'BUSY',
      'ON_DELIVERY',
      'ON_BREAK',
      'ACTIVE',
      'COMPLETED',
    ]);

    const entries = [];
    for (const rider of riders) {
      const riderId = String(rider._id);
      const session = activeSessionByRider.get(riderId) ?? null;
      const assignment = assignmentByRider.get(riderId) ?? null;
      const sessionShipment = session?.currentShipmentId
        ? parcelById.get(String(session.currentShipmentId))
        : null;
      const assignedParcel = assignment?.parcelId
        ? parcelById.get(String(assignment.parcelId))
        : null;
      const parcel = sessionShipment ?? assignedParcel ?? null;

      if (
        shipmentParcelId &&
        String(parcel?._id || '') !== shipmentParcelId &&
        String(session?.currentShipmentId || '') !== shipmentParcelId
      ) {
        continue;
      }
      if (normalizedStatusFilter && requestedRiderStatuses.has(normalizedStatusFilter)) {
        const isSessionStatus =
          normalizedStatusFilter === 'ACTIVE' || normalizedStatusFilter === 'ON_BREAK';
        if (isSessionStatus) {
          if (!session || session.status !== normalizedStatusFilter) continue;
        } else if (String(rider.status || '').toUpperCase() !== normalizedStatusFilter) {
          continue;
        }
      }

      const lastLat = num(session?.lastLocation?.latitude) ?? num(rider.currentLatitude);
      const lastLng = num(session?.lastLocation?.longitude) ?? num(rider.currentLongitude);
      const hasCoords =
        lastLat !== undefined && lastLng !== undefined && (lastLat !== 0 || lastLng !== 0);

      if (!session) {
        if (!includeWithoutSession) continue;
        if (!ONLINE_RIDER_STATUSES.has(String(rider.status || '').toUpperCase())) continue;
        if (!hasCoords) continue;
        const updatedAt = rider.lastLocationUpdate ?? null;
        const recentMs = updatedAt ? Date.now() - new Date(updatedAt).getTime() : Infinity;
        if (recentMs > Math.max(30 * 60 * 1000, config.tracking.staleAfterSeconds * 1000 * 10)) {
          continue;
        }
      }
      if (!hasCoords && !session) continue;

      const lastTimestamp =
        session?.lastLocation?.timestamp ??
        session?.lastLocationAt ??
        rider.lastLocationUpdate ??
        null;
      const { stale, ageSeconds } = staleInfo(lastTimestamp);
      const user = userById.get(String(rider.userId));
      const shipmentId = parcel?._id ? String(parcel._id) : session?.currentShipmentId ?? null;

      entries.push({
        riderId,
        id: riderId,
        userId: rider.userId ? String(rider.userId) : null,
        name: user?.fullName ?? rider.name ?? null,
        phone: rider.phone ?? user?.phone ?? null,
        avatarUrl: user?.avatarUrl ?? null,
        hubId: rider.hubId ? String(rider.hubId) : null,
        riderStatus: rider.status ?? 'OFFLINE',
        sessionId: session?._id ? String(session._id) : null,
        shiftId: session?.shiftId ?? null,
        sessionStatus: session?.status ?? null,
        startedAt: session?.startedAt ?? null,
        endedAt: session?.endedAt ?? null,
        totalBreakMs: session?.totalBreakMs ?? 0,
        currentShipmentId: shipmentId,
        shipment: parcel
          ? {
              id: String(parcel._id),
              trackingNumber: parcel.trackingNumber ?? null,
              status: parcel.status ?? null,
            }
          : null,
        lastLocation: hasCoords
          ? {
              latitude: Number(lastLat),
              longitude: Number(lastLng),
              accuracy: session?.lastLocation?.accuracy ?? null,
              speed: session?.lastLocation?.speed ?? null,
              heading: session?.lastLocation?.heading ?? null,
              timestamp: lastTimestamp,
            }
          : null,
        latitude: hasCoords ? Number(lastLat) : null,
        longitude: hasCoords ? Number(lastLng) : null,
        updatedAt: lastTimestamp,
        lastGpsAt: lastTimestamp,
        stale,
        ageSeconds,
        source: session ? 'TRACKING_SESSION' : 'LEGACY_RIDER',
      });
    }

    entries.sort((a, b) => {
      const at = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
      const bt = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
      return bt - at;
    });

    const { page, limit, skip } = parsePagination({ page: query.page, limit: query.limit });
    const paged = entries.slice(skip, skip + limit);
    return {
      data: paged,
      meta: pageMeta(entries.length, page, limit),
      summary: {
        total: entries.length,
        activeSessions: entries.filter((e) => e.sessionStatus === TrackingSessionStatus.ACTIVE).length,
        onBreak: entries.filter((e) => e.sessionStatus === TrackingSessionStatus.ON_BREAK).length,
        online: entries.filter((e) => ONLINE_RIDER_STATUSES.has(String(e.riderStatus).toUpperCase())).length,
        stale: entries.filter((e) => e.stale).length,
      },
      filters: {
        hubId: hubFilter ?? null,
        riderId: query.riderId ?? null,
        shipmentId: query.shipmentId ?? null,
        status: query.status ?? null,
      },
      staleAfterSeconds: config.tracking.staleAfterSeconds,
    };
  }

  /**
   * Archive and delete expired location rows. TTL indexes normally remove them
   * automatically; this method is for scheduled archival jobs when
   * RIDER_LOCATION_ARCHIVE_ENABLED is true.
   */
  async archiveAndCleanupExpiredLocations(now = new Date()) {
    if (!config.tracking.archiveEnabled) {
      const result = await RiderLocation.deleteMany({ expiresAt: { $lte: now } });
      return { archived: 0, deleted: result.deletedCount ?? 0 };
    }
    const cutoff = new Date(now.getTime() - config.tracking.retentionDays * 24 * 60 * 60 * 1000);
    const expired = await RiderLocation.find({ timestamp: { $lte: cutoff } }).limit(5000).lean();
    if (expired.length === 0) return { archived: 0, deleted: 0 };
    const ids = expired.map((doc: any) => doc._id);
    try {
      await RiderLocationArchive.insertMany(
        expired.map((doc: any) => ({ ...doc, _id: undefined })),
        { ordered: false },
      );
    } catch (error: any) {
      logger.warn({ err: error?.message }, 'Rider location archive insert had partial errors');
    }
    const result = await RiderLocation.deleteMany({ _id: { $in: ids } });
    return { archived: expired.length, deleted: result.deletedCount ?? 0 };
  }

  async cleanupExpiredLocations(now = new Date()) {
    const result = await RiderLocation.deleteMany({ expiresAt: { $lte: now } });
    return { deleted: result.deletedCount ?? 0 };
  }
}

export const riderTrackingService = new RiderTrackingService();
